import * as THREE from 'three'

const base = `${import.meta.env.BASE_URL}wengen/`

async function binary(name: string) {
  const response = await fetch(base + name)
  if (!response.ok) throw new Error(`${name}: ${response.status} ${response.statusText}`)
  return response.arrayBuffer()
}

async function photo(name: string, anisotropy = 1) {
  const texture = await new THREE.TextureLoader().loadAsync(base + name)
  texture.flipY = false
  texture.anisotropy = anisotropy
  return texture
}

// The source images and this grade are in display (sRGB) space. Fade distant
// faces towards blue, retaining the contrast of the snow above the valley mist.
const atmosphere = `
  varying vec3 world;
  vec3 aerial(vec3 rgb) {
    float d = distance(world, cameraPosition);
    float low = 1.0 - smoothstep(950., 3450., world.y);
    float haze = 1. - exp(-d * (.000052 + .000081 * low));
    vec3 air = mix(vec3(.40, .59, .77), vec3(.79, .86, .93), smoothstep(0., 21000., d));
    vec3 shaded = mix(rgb, air, haze * (1. - .62 * smoothstep(.56, .94, rgb.b)));
    return mix(shaded, vec3(.77, .85, .91), smoothstep(14500., 20100., d));
  }
`

function ground(buffer: ArrayBuffer, slope: THREE.Texture, valley: THREE.Texture, peaks: THREE.Texture, limestone: THREE.Texture) {
  // Horizontal offsets are signed metres; altitudes are unsigned decimetres.
  const count = new Uint16Array(buffer, 0, 1)[0]
  const xy = new Int16Array(buffer, 2, count * 2)
  const heights = new Uint16Array(buffer, 2 + count * 4, count)
  const indices = new Uint16Array(buffer, 2 + count * 6)
  const mesh = new THREE.BufferGeometry()
  const points = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  for (let i = 0; i < count; i++) {
    points.setXYZ(i, xy[i * 2], heights[i] * .1, xy[i * 2 + 1])
  }
  mesh.setAttribute('position', points)
  mesh.setIndex(new THREE.BufferAttribute(indices, 1))
  mesh.computeVertexNormals()
  limestone.wrapS = limestone.wrapT = THREE.RepeatWrapping
  return new THREE.Mesh(mesh, new THREE.ShaderMaterial({
    uniforms: { slope: { value: slope }, valley: { value: valley }, peaks: { value: peaks }, limestone: { value: limestone } },
    vertexShader: `
      varying vec3 world;
      varying vec3 facing;
      void main() {
        world = position;
        facing = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      ${atmosphere}
      uniform sampler2D slope, valley, peaks, limestone;
      varying vec3 facing;
      void main() {
        float d = length(world.xz);
        vec3 closeUp = texture2D(slope, world.xz / 1280. + .5).rgb;
        vec3 mid = texture2D(valley, (world.xz - vec2(300.,100.)) / 8000. + .5).rgb;
        vec3 farView = texture2D(peaks, world.xz / 35840. + .5).rgb;
        vec3 rgb = mix(closeUp, mid, smoothstep(440., 625., d));
        rgb = mix(rgb, farView, smoothstep(3100., 3670., d));

        vec3 n = normalize(facing);
        float sun = dot(n, vec3(.60, .73, .33));
        // Aerial images stretch across near-vertical faces. Project limestone
        // on the two vertical axes instead, keeping the actual snow line.
        vec2 coord = vec2(world.x + world.z*.46, -world.y);
        float crag = mix(texture2D(limestone, coord / 370.).r,
                         texture2D(limestone, vec2(world.z, -world.y) / 490.).r, n.x*n.x);
        float rock = smoothstep(.36, .80, 1. - n.y + .22*(crag-.6));
        vec3 stone = vec3(.98,.96,.92) * (.21 + .49*crag) * (.74 + .44*sun);
        rgb = mix(rgb, stone, rock * (.94 - .56*smoothstep(2450.,3650.,world.y)));
        float luma = dot(rgb, vec3(.25, .62, .13));
        vec3 lit = rgb * vec3(1.32,1.35,1.20) + vec3(.008,.015,.025);
        lit = mix(lit, rgb * 1.06, smoothstep(.56, .9, luma));
        lit *= .89 + .19 * sun;
        // Staubbach Falls at LV95 2635749 / 1159922.
        if (world.x > -1984. && world.x < -1860.) {
          float fall = clamp((1128. - world.y)/297., 0., 1.);
          float stream = abs(world.z - 2178. + fall*fall*13.) / (5. + 29.*fall*fall);
          float spray = (1. - smoothstep(.05,1.,stream)) * smoothstep(0.,.045,fall) * (1. - smoothstep(.42,1.,fall));
          lit = mix(lit, vec3(.93,.97,1.), spray * (.6+.38*crag));
        }
        gl_FragColor = vec4(aerial(lit), 1.);
      }`,
  }))
}

function village(buffer: ArrayBuffer) {
  const raw = new Int16Array(buffer)
  const positions = new Float32Array(raw.length * .75)
  const colors = new Uint8Array(positions.length)
  for (let i = 0, j = 0; i < raw.length; i += 12) {
    for (let k = 0; k < 9; k++, j++) {
      positions[j] = raw[i + k] * .1
      colors[j] = raw[i + 9 + k % 3]
    }
  }
  const mesh = new THREE.BufferGeometry()
  mesh.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  mesh.setAttribute('roof', new THREE.BufferAttribute(colors, 3, true))
  mesh.computeVertexNormals()
  return new THREE.Mesh(mesh, new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec3 roof;
      varying vec3 world, paint;
      varying vec2 facade;
      void main() {
        world = position;
        vec3 n = normal.y < -.1 ? -normal : normal;
        float sun = max(0., dot(n, vec3(.60, .73, .33)));
        float shade = dot(roof, vec3(.35, .4, .25));
        if (abs(n.y) < .1) {
          paint = mix(vec3(.46,.33,.24), vec3(.98,.90,.78), smoothstep(.32,.68,shade));
          paint *= .73 + .35 * sun;
          facade = vec2(dot(position.xz, vec2(-n.z, n.x)) / 2.7, position.y / 3.1);
        } else {
          paint = mix(vec3(.39,.31,.28), roof, .61) * (.73 + .58 * sun);
          facade = vec2(0.);
        }
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      ${atmosphere}
      varying vec3 paint;
      varying vec2 facade;
      void main() {
        vec2 edge = abs(fract(facade) - .5);
        float win = 1. - smoothstep(.15, .32, max(edge.x, edge.y));
        win = mix(win, .2, smoothstep(.2, .75, fwidth(facade.x)));
        gl_FragColor = vec4(aerial(mix(paint, vec3(.105,.14,.16), win * .82)), 1.);
      }`,
  }))
}

function forest(buffer: ArrayBuffer, spruce: THREE.Texture, valley: THREE.Texture) {
  const raw = new Int16Array(buffer)
  const quad = new THREE.PlaneGeometry(1, 1)
  const mesh = new THREE.InstancedBufferGeometry()
  mesh.index = quad.index
  mesh.attributes = quad.attributes
  mesh.instanceCount = raw.length / 4
  mesh.setAttribute('tree', new THREE.InstancedBufferAttribute(Float32Array.from(raw, x => x * .1), 4))
  const stand = new THREE.Mesh(mesh, new THREE.ShaderMaterial({
    uniforms: { spruce: { value: spruce }, valley: { value: valley } },
    vertexShader: `
      attribute vec4 tree;
      uniform sampler2D valley;
      varying vec3 world;
      varying vec2 vUv;
      varying float tint;
      void main() {
        float seed = fract(sin(dot(tree.xz, vec2(12.9898,78.233))) * 43758.5453);
        vec3 eye = normalize(cameraPosition - tree.xyz);
        vec3 side = normalize(vec3(eye.z, 0., -eye.x));
        vec3 up = mix(vec3(0.,1.,0.), cross(eye, side), max(0.,eye.y)*.45);
        vec3 center = tree.xyz + vec3(0.,tree.w * .5,0.);
        world = center + tree.w * (position.x * side * (.37 + seed*.22) + position.y * up);
        vUv = vec2((uv.x + floor(seed*4.))*.25, 1.-uv.y);
        float green = texture2D(valley, (tree.xz-vec2(300.,100.))/8000. + .5).g;
        tint = .28 + seed*.34 + min(.86, green * 2.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: `
      ${atmosphere}
      uniform sampler2D spruce;
      varying vec2 vUv;
      varying float tint;
      void main() {
        vec4 texel = texture2D(spruce, vUv);
        if (texel.a < .47) discard;
        vec3 rgb = texel.rgb * vec3(1.07,1.,.92) * tint * (1.20 - .68*vUv.y);
        gl_FragColor = vec4(aerial(rgb), 1.);
      }`,
  }))
  stand.frustumCulled = false
  return stand
}

function skyDome(sky: THREE.Texture) {
  sky.wrapS = THREE.RepeatWrapping
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 18), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthTest: false, depthWrite: false,
    uniforms: { sky: { value: sky } },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww;
      }`,
    fragmentShader: `
      uniform sampler2D sky;
      varying vec3 ray;
      void main() {
        vec3 dir = normalize(ray);
        vec2 uv = vec2(atan(dir.z,dir.x) / 6.283185 + .52, 1. - asin(max(0., dir.y)) * .63662);
        vec3 rgb = texture2D(sky, uv).rgb;
        rgb = rgb * vec3(.87, 1.02, 1.02) + vec3(.025,.065,.05);
        gl_FragColor = vec4(mix(vec3(.77,.85,.91), rgb, smoothstep(-.03,.23,dir.y)), 1.);
      }`,
  }))
  dome.frustumCulled = false
  dome.renderOrder = -10
  return dome
}

export async function addScenery(scene: THREE.Scene, progress: (percent: number) => void) {
  let complete = 0
  function loaded<T>(asset: T) {
    progress(++complete / 10)
    return asset
  }
  const [terrain, houses, trees, slope, valley, peaks, spruce, sky, limestone, reflection] = await Promise.all([
    binary('terrain.bin').then(loaded), binary('village.bin').then(loaded), binary('trees.bin').then(loaded),
    photo('slope.webp', 2).then(loaded), photo('valley.webp', 2).then(loaded), photo('peaks.webp', 2).then(loaded),
    photo('spruce.webp').then(loaded), photo('sky.webp').then(loaded), photo('limestone.webp').then(loaded),
    photo('reflection.webp').then(loaded),
  ])
  scene.add(skyDome(sky), ground(terrain, slope, valley, peaks, limestone), village(houses), forest(trees, spruce, valley))
  reflection.flipY = true
  reflection.mapping = THREE.EquirectangularReflectionMapping
  reflection.colorSpace = THREE.SRGBColorSpace
  scene.environment = reflection
  scene.environmentIntensity = .95
}
