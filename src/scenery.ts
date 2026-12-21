import * as THREE from 'three'
import { soaringBirds } from './birds'
import { forest } from './forest'
import { meadow } from './meadow'
import { village } from './village'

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

// Use the same direction for the photographed sun, baked relief and moving cars.
const daylight = `
  const vec3 sunDirection = normalize(vec3(9., 11., 5.));
  uniform float time;
  uniform sampler2D skyMap;
  vec2 skyUV(vec3 dir) {
    float facing = max(0., dot(dir, sunDirection));
    // Let higher clouds cross the view faster, keeping the sun and horizon fixed.
    float drift = .52 * sin(time*.0021) * (1. - smoothstep(.68,.99,facing));
    dir = normalize(dir + vec3(.98,0.,-.21) * drift * max(0., dir.y));
    return vec2(atan(dir.z,dir.x) / 6.283185 + .515, 1. - asin(clamp(dir.y,0.,1.)) * .63662);
  }
  vec3 horizon(vec3 ray) {
    float warm = pow(max(dot(ray, sunDirection), 0.), 2.);
    return mix(vec3(.74,.829,.91), vec3(.978,.931,.864), warm);
  }
`

// The lower air over the valley is denser than the air over the snow line.
// All the landscape imagery and shading below are in display space.
const atmosphere = `${daylight}
  varying vec3 world;
  uniform sampler2D relief;
  vec3 terrainLight(vec3 point) {
    return texture2D(relief, point.xz / 40010. + .5).rgb;
  }
  float sunVisibility(vec3 point) {
    return smoothstep(.1, .93, terrainLight(point).g);
  }
  vec3 aerial(vec3 rgb) {
    vec3 delta = world - cameraPosition;
    float d = length(delta);
    vec3 ray = delta / max(.01, d);
    float low = exp(-max(0., mix(cameraPosition.y, world.y, .61) - 850.) * .0012);
    float sun = max(0., dot(ray, sunDirection));
    float haze = 1. - exp(-d * (.000064 + .000192 * low) * (1. + .52 * sun * sun));
    vec3 sky = horizon(ray);
    vec3 air = mix(vec3(.405,.562,.753), sky, .13 + .77 * smoothstep(1500., 19000., d) + .28 * sun);
    float white = smoothstep(.53, .99, rgb.r);
    vec3 result = mix(rgb, air, haze * (1. - .68 * white));
    return mix(result, sky, smoothstep(14900., 19300., d));
  }
`

interface LandscapeMaps {
  slope: THREE.Texture
  valley: THREE.Texture
  peaks: THREE.Texture
  limestone: THREE.Texture
  alpine: THREE.Texture
  relief: THREE.Texture
  contact: THREE.Texture
  skyMap: THREE.Texture
}

function ground(buffer: ArrayBuffer, maps: LandscapeMaps, time: THREE.IUniform<number>) {
  // Horizontal offsets are signed metres; altitudes are unsigned decimetres.
  const count = new Uint32Array(buffer, 0, 1)[0]
  const start = 4 + count * 6 + count % 2 * 2
  if (count < 3 || buffer.byteLength <= start || (buffer.byteLength - start) % 12 !== 0) {
    throw new Error('Invalid Wengen terrain mesh. Reload the updated scenery.')
  }
  const xy = new Int16Array(buffer, 4, count * 2)
  const heights = new Uint16Array(buffer, 4 + count * 4, count)
  const indices = new Uint32Array(buffer, start)
  if (indices.some(index => index >= count)) throw new Error('Invalid Wengen terrain triangle.')
  const mesh = new THREE.BufferGeometry()
  const points = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  for (let i = 0; i < count; i++) {
    points.setXYZ(i, xy[i * 2], heights[i] * .1, xy[i * 2 + 1])
  }
  mesh.setAttribute('position', points)
  mesh.setIndex(new THREE.BufferAttribute(indices, 1))
  mesh.computeVertexNormals()
  maps.limestone.wrapS = maps.limestone.wrapT = THREE.RepeatWrapping
  maps.alpine.wrapS = maps.alpine.wrapT = THREE.RepeatWrapping
  const locations = {
    wengen: { value: maps.valley },
    ridge: { value: maps.valley },
    showStations: { value: false },
  }
  const car = { value: new THREE.Vector3() }
  const passing = { value: new THREE.Vector3() }
  const terrain = new THREE.Mesh(mesh, new THREE.ShaderMaterial({
    uniforms: {
      ...Object.fromEntries(Object.entries(maps).map(([key, value]) => [key, { value }])),
      ...locations,
      time, car, passing,
    },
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
      uniform sampler2D slope, valley, peaks, limestone, alpine, wengen, ridge, contact;
      uniform bool showStations;
      uniform vec3 car, passing;
      varying vec3 facing;

      // Take derivatives before deciding which survey crops a pixel needs.
      vec3 ortho(float d) {
        vec2 dx = dFdx(world.xz), dy = dFdy(world.xz);
        vec2 region = (world.xz - vec2(300.,100.)) / 8000. + .5;
        vec3 rgb = textureGrad(valley, region, dx / 8000., dy / 8000.).rgb;
        if (d < 625.) {
          vec3 closeUp = textureGrad(slope, world.xz / 1280. + .5, dx / 1280., dy / 1280.).rgb;
          rgb = mix(closeUp, rgb, smoothstep(440., 625., d));
        }
        if (d > 3100.) {
          vec3 farView = textureGrad(peaks, world.xz / 35840. + .5, dx / 35840., dy / 35840.).rgb;
          rgb = mix(rgb, farView, smoothstep(3100., 3670., d));
        }
        if (showStations && d < 1700.) {
          vec2 lower = world.xz - vec2(-705., 325.);
          vec2 upper = world.xz - vec2(772., -447.);
          vec2 town = lower + vec2(160.,0.);
          if (length(town) < 755.) {
            vec3 village = textureGrad(wengen, town / 1536. + .5, dx / 1536., dy / 1536.).rgb;
            rgb = mix(village, rgb, smoothstep(495., 755., length(town)));
          }
          if (length(upper) < 250.) {
            vec3 meadow = textureGrad(ridge, upper / 512. + .5, dx / 512., dy / 512.).rgb;
            rgb = mix(meadow, rgb, smoothstep(175., 250., length(upper)));
          }
          // Suppress the roofs in the orthoimage directly below each 3D station.
          vec2 site = vec2(dot(lower, vec2(-.461,-.887)), dot(lower, vec2(.887,-.461)));
          float base = 1. - smoothstep(0., 5., max(abs(site.x - 5.) - 11., abs(site.y) - 12.));
          float top = 1. - smoothstep(10., 21., length(upper));
          rgb = mix(rgb, vec3(.35,.36,.32), base);
          rgb = mix(rgb, vec3(.32,.34,.23), top);
        }
        return rgb;
      }

      // Aerial imagery is nearly edge-on at the cliff faces. Project strata
      // on two vertical planes with a little geological tilt, not from above.
      vec3 geology(vec3 n, out float seams) {
        float axis = n.x*n.x / max(.001, dot(n.xz,n.xz));
        float y = -world.y + dot(world.xz, vec2(.081,-.105));
        y += 5.2 * sin(dot(world.xz,vec2(.012,.021))) + 1.7 * sin(.085*world.x + .064*world.z);
        vec2 u = vec2(world.x + .20*world.z, y);
        vec2 v = vec2(world.z - .15*world.x, y);
        float strata = mix(texture2D(alpine, u/184.).r, texture2D(alpine, v/204.).r, axis);
        float fault = mix(texture2D(limestone, u/46.).r, texture2D(limestone, v/54.).r, axis);
        float crag = texture2D(alpine, vec2(world.x+world.z, y) / 685.).b;
        float cracks = mix(texture2D(alpine, u/22.).r, texture2D(alpine, v/25.).r, axis);
        seams = (strata-.5)*.67 + (fault-.66)*.64 + (crag-.5)*.49 + (cracks-.5)*.38;
        vec3 stone = mix(vec3(.325,.33,.336), vec3(.565,.522,.464), crag);
        return stone * clamp(1. + 1.58*seams, .21, 1.55);
      }

      // Project the cabin onto the surveyed slope, feathering the edge with
      // distance to approximate the size of the solar disc.
      float cabinShade(vec3 floorCenter) {
        vec3 delta = floorCenter - world + vec3(0.,1.35,0.);
        vec2 shadow = delta.xz - delta.y * sunDirection.xz / sunDirection.y;
        vec2 box = abs(vec2(dot(shadow,vec2(-.461,-.887)),dot(shadow,vec2(.887,-.461)))) - vec2(2.9,3.65);
        float blur = .12 + max(delta.y, 0.) * .006;
        return smoothstep(0.,6.,delta.y) * (1.-smoothstep(-blur, blur, max(box.x,box.y)));
      }

      void main() {
        float d = length(world.xz);
        vec3 rgb = ortho(d);
        vec3 n = normalize(facing);
        vec3 light = terrainLight(world);
        float visibility = smoothstep(.1, .93, light.g);
        float incidence = mix(dot(n,sunDirection), light.r*2.-1., smoothstep(360.,1750.,d));
        vec3 contactMap = texture2D(contact, world.xz / 3072. + .5).rgb;
        float local = 1. - smoothstep(1360., 1535., max(abs(world.x),abs(world.z)));
        incidence = mix(incidence, contactMap.g*2.-1., local * .72);
        float occlusion = mix(1., contactMap.r, local);
        float ao = (.82 + .18*occlusion) * (.56 + .44*light.b);
        float sun = max(0., incidence) * visibility * occlusion;
        if (d < 1900.) sun *= 1. - .87 * max(cabinShade(car), cabinShade(passing));
        // Filter the same clouds seen in the sky for broad pools of light on
        // the distant slopes. The immediate cableway stays in the clearing.
        if (d > 1650.) {
          vec3 toCloud = world - vec3(0.,1711.,0.) + sunDirection * ((4850.-world.y)/sunDirection.y);
          vec3 cloud = textureLod(skyMap,skyUV(normalize(toCloud)),5.6).rgb;
          float shadow = smoothstep(-.21,-.028,cloud.r-cloud.b) * smoothstep(1650.,3600.,d);
          sun *= 1. - .53*shadow;
          ao *= 1. - .055*shadow;
        }

        float seams;
        vec3 stone = geology(n, seams);
        float grey = dot(rgb,vec3(.24,.64,.12));
        float snow = smoothstep(2220.,2890.,world.y) * smoothstep(.43,.79,grey);
        float meadow = smoothstep(.006,.074, rgb.g - .49*rgb.r - .51*rgb.b);
        float steep = 1. - mix(n.y,contactMap.b, local*.68) - .32*seams;
        float rock = smoothstep(.22,.615,steep) * (1. - .81*snow);
        vec2 rug = vec2(world.x + world.y*.27, world.z - world.y*.185);
        float blades = texture2D(alpine, rug/18.).g - .5;
        float grass = texture2D(alpine, (world.xz * mat2(.8,.6,-.6,.8))/6.75).g - .5;
        float scree = texture2D(alpine, world.xz/88.).b - .5;
        float high = smoothstep(1650.,2050.,world.y) * (1.-snow);
        rgb = mix(rgb, vec3(.239,.258,.183), high * (1.-smoothstep(.036,.185,grey)) * .45);
        rgb *= 1. + (blades*.68 + grass*.51 + scree*.33) * (.42 + .58*meadow);
        rgb *= mix(vec3(1.06,1.10,1.1), vec3(1.16,1.18,.986), meadow);
        rgb = mix(rgb, stone, rock * .96);
        rgb = mix(rgb, vec3(.90,.93,.986) * (1. + seams*.25), snow * .36);
        vec3 shade = vec3(.715,.79,.92);
        vec3 lit = rgb * (shade + vec3(.735,.58,.362)*sun) * ao;
        lit += vec3(.017,.028,.039) * (1. - smoothstep(.08,.45,grey));
        lit = mix(lit, vec3(1.) - .16 * exp(-max(vec3(0.),lit-.84)*6.25), step(vec3(.84),lit));

        // Staubbach Falls at LV95 2635749 / 1159922.
        if (world.x > -1984. && world.x < -1860. && abs(world.z-2178.) < 70.) {
          float fall = clamp((1128. - world.y)/297., 0., 1.);
          float streak = textureLod(alpine, vec2(world.z*.045, sqrt(fall)*3.6-time*.42), 3.).g;
          float stream = abs(world.z - 2178. + fall*fall*13. + 4.*streak) / (5. + 29.*fall*fall);
          float spray = (1. - smoothstep(.05,1.,stream)) * smoothstep(0.,.045,fall) * (1. - smoothstep(.42,1.,fall));
          lit = mix(lit, vec3(.93,.97,1.), spray * (.55+.47*streak));
        }
        gl_FragColor = vec4(aerial(lit), 1.);
      }`,
  }))
  return {
    terrain, car, passing,
    async loadCloseups() {
      const [wengen, ridge, tufts] = await Promise.all([
        photo('village.webp', 2), photo('ridge.webp', 4), binary('meadow.bin'),
      ])
      locations.wengen.value = wengen
      locations.ridge.value = ridge
      return meadow(tufts, time)
    },
    showStations: locations.showStations,
  }
}

function skyDome(sky: THREE.Texture, time: THREE.IUniform<number>) {
  sky.wrapS = THREE.RepeatWrapping
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 18), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { skyMap: { value: sky }, time },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww;
      }`,
    fragmentShader: `
      ${daylight}
      varying vec3 ray;
      void main() {
        vec3 dir = normalize(ray);
        float facing = max(0., dot(dir, sunDirection));
        vec2 uv = skyUV(dir);
        // An atan seam is a full u turn, not a jump to the coarsest mip.
        vec2 dx = dFdx(uv), dy = dFdy(uv);
        dx.x -= round(dx.x);
        dy.x -= round(dy.x);
        vec3 photo = textureGrad(skyMap, uv, dx, dy).rgb;
        float cloud = smoothstep(.05, .28, photo.r - photo.b + .34);
        vec3 blue = photo * vec3(.94,1.08,1.115) + vec3(-.026,.036,.045);
        vec3 white = vec3(.55,.617,.70) + vec3(.465,.39,.305)*smoothstep(.37,1.,photo.g);
        vec3 rgb = mix(blue,white,cloud) + vec3(.13,.094,.043)*pow(facing,64.);
        vec3 rolloff = .84 + .152 * (1. - exp(-max(vec3(0.), rgb-.84)/.152));
        rgb = mix(rgb, rolloff, step(vec3(.84),rgb));
        gl_FragColor = vec4(mix(horizon(dir),rgb,1.-exp(-max(0.,dir.y)*7.6)),1.);
      }`,
  }))
  dome.frustumCulled = false
  dome.renderOrder = 10
  return dome
}

export async function addScenery(scene: THREE.Scene, progress: (percent: number) => void) {
  let complete = 0
  const geometry = [binary('terrain.bin'), binary('village.bin'), binary('trees.bin')]
  const textures = [
    photo('slope.webp', 2), photo('valley.webp', 2), photo('peaks.webp', 2),
    photo('spruce.webp', 2), photo('sky.webp'), photo('limestone.webp'),
    photo('reflection.webp'), photo('chalets.webp', 2), photo('alpine.webp'),
    photo('relief.webp'), photo('contact.webp'),
  ]
  const tracked = <T>(asset: T) => {
    progress(++complete / (geometry.length + textures.length))
    return asset
  }
  const [[heights, houses, trees], [slope, valley, peaks, spruce, sky, limestone,
    reflection, chalets, alpine, relief, contact]] = await Promise.all([
    Promise.all(geometry.map(asset => asset.then(tracked))),
    Promise.all(textures.map(asset => asset.then(tracked))),
  ])
  const time = { value: 0 }
  const flock = soaringBirds(time, atmosphere)
  const { terrain, loadCloseups, car, passing, showStations } = ground(
    heights, { slope, valley, peaks, limestone, alpine, relief, contact, skyMap: sky }, time)
  scene.add(skyDome(sky, time), terrain, flock.birds,
    village(houses, chalets, atmosphere, relief),
    forest(trees, spruce, valley, atmosphere, relief, time))
  reflection.flipY = true
  reflection.mapping = THREE.EquirectangularReflectionMapping
  reflection.colorSpace = THREE.SRGBColorSpace
  scene.environment = reflection
  scene.environmentIntensity = .95
  return {
    spruce, loadCloseups,
    update(seconds: number, cabin: THREE.Vector3, other: THREE.Vector3, full: boolean) {
      time.value = seconds
      flock.update(seconds)
      showStations.value = full
      car.value.copy(cabin)
      passing.value.copy(other)
    },
  }
}
