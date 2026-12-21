import * as THREE from 'three'
import { sceneryFiles } from './assets'
import { soaringBirds } from './birds'
import { queensboro } from './queensboro'
import { skyline } from './skyline'
import { createTramStops } from './tramStops'
import { avenueTraffic, ferryService, quays, streetTrees } from './riverLife'

const { binary, photo } = sceneryFiles('new-york')

const light = `
  varying vec3 world;
  uniform float time;
  const vec3 sun = normalize(vec3(-.86,.68,-.42));
  const vec3 air = vec3(.906,.851,.776);
  vec3 aerial(vec3 color) {
    vec3 delta = world - cameraPosition;
    float visibility = exp(-dot(delta,delta) * .00031 * .00031);
    return mix(air, color, visibility);
  }
`

const vertex = `
  varying vec3 world;
  void main() {
    world = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }`

const noise = `
  float noise(vec2 p) {
    vec3 q = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    q += dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float wave(vec2 uv) {
    vec2 a = floor(uv), f = fract(uv);
    f = f*f*(3.-2.*f);
    return mix(mix(noise(a),noise(a+vec2(1.,0.)),f.x),
               mix(noise(a+vec2(0.,1.)),noise(a+1.),f.x),f.y)-.5;
  }`

function afternoon(sky: THREE.Texture, time: THREE.IUniform<number>) {
  sky.wrapS = THREE.RepeatWrapping
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 18), new THREE.ShaderMaterial({
    uniforms: { clouds: { value: sky }, time },
    side: THREE.BackSide, depthWrite: false,
    vertexShader: `
      varying vec3 world;
      void main() {
        world = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix)*position,1.)).xyww;
      }`,
    fragmentShader: `
      ${light}
      uniform sampler2D clouds;
      void main() {
        vec3 eye = normalize(world);
        float facing = max(0.,dot(eye,sun));
        vec3 ray = normalize(eye + vec3(.06,0.,.04)*sin(time*.003)*eye.y);
        vec2 uv = vec2(atan(ray.z,ray.x)/6.283185+.018,1.-asin(clamp(ray.y,0.,1.))*.63662);
        vec2 dx = dFdx(uv), dy = dFdy(uv);
        dx.x -= round(dx.x);
        dy.x -= round(dy.x);
        vec3 cloud = textureGrad(clouds,uv,dx,dy).rgb;
        float mist = 1.-exp(-max(0.,eye.y)*5.2);
        float edge = smoothstep(-.18,.04,cloud.r-cloud.b);
        vec3 blue = cloud * vec3(1.04,1.25,1.27)+vec3(.04,.025,.035);
        vec3 cream = mix(vec3(.62,.67,.73),vec3(1.,.925,.814),smoothstep(.43,.98,cloud.g));
        vec3 sky = mix(blue, cream, edge);
        vec3 gold = vec3(1.,.85,.65);
        sky = mix(sky,gold,.40*pow(facing,7.));
        sky += vec3(.54,.38,.25)*pow(facing,125.);
        gl_FragColor = vec4(mix(air,sky,mist),1.);
      }`,
  }))
  dome.renderOrder = 10
  dome.frustumCulled = false
  return dome
}

function cityGround(data: ArrayBuffer, districts: THREE.Texture, streets: THREE.Texture) {
  const count = new DataView(data).getUint32(0, true)
  const start = 4 + count * 6
  if (!count || start >= data.byteLength || (data.byteLength - start) % 6) throw new Error('Invalid New York ground.')
  const coords = new Int16Array(data, 4, count * 3)
  const triangles = new Uint16Array(data, start)
  if (triangles.some(i => i >= count)) throw new Error('Invalid New York ground triangle.')
  const geo = new THREE.BufferGeometry()
  const pos = new THREE.Float32BufferAttribute(new Float32Array(coords.length), 3)
  for (let i = 0; i < count; i++) pos.setXYZ(i, coords[3*i], .01 * coords[3*i+1], coords[3*i+2])
  geo.setAttribute('position', pos)
  geo.setIndex(new THREE.BufferAttribute(triangles, 1))
  const car = new THREE.Vector3(), other = new THREE.Vector3()
  const land = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { districts: { value: districts }, streets: { value: streets }, car: { value: car }, other: { value: other } },
    vertexShader: vertex,
    fragmentShader: `
      ${light}
      ${noise}
      uniform sampler2D streets, districts;
      uniform vec3 car, other;
      float shade(vec3 p) {
        vec3 d = p + vec3(0.,1.5,0.) - world;
        vec2 shadow = abs(d.xz - sun.xz * d.y / sun.y) - vec2(3.3,3.6);
        float blur = .24 + .016*abs(d.y);
        return smoothstep(0.,5.,d.y)*(1.-smoothstep(-blur,blur,max(shadow.x,shadow.y)));
      }
      void main() {
        vec2 here = world.xz-vec2(0.,480.);
        vec3 wide = texture2D(districts, world.xz / 6400. + .5).rgb;
        vec3 detail = texture2D(streets, here / 1536. + .5).rgb;
        vec3 rgb = mix(detail,wide,smoothstep(620.,764.,max(abs(here.x),abs(here.y))));
        float grass = smoothstep(.016,.074,rgb.g-rgb.r);
        float close = 1.-smoothstep(.08,.42,length(fwidth(world.xz)));
        float grain = wave(world.xz*3.5) + .55*wave(world.xz*.27);
        rgb *= 1. + close * (.12+.27*grass) * grain;
        rgb *= 1.-.42*max(shade(car),shade(other));
        rgb = mix(vec3(.235,.242,.22),rgb,smoothstep(.8,2.3,world.y));
        gl_FragColor = vec4(aerial(rgb),1.);
      }`,
  }))
  return { land, car, other }
}

// A single low-resolution reflected view supplies the *current* skyline and
// the bridge trusses to the ripples, even when looking out the side window.
function channel(scene: THREE.Scene, time: THREE.IUniform<number>, wakes: THREE.Vector4[]) {
  const mirror = new THREE.PerspectiveCamera()
  mirror.layers.set(1)
  mirror.matrixAutoUpdate = false
  const flip = new THREE.Matrix4().makeScale(1,-1,1)
  const projected = new THREE.Matrix4()
  const target = new THREE.WebGLRenderTarget(640, 384)
  const geometry = new THREE.PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2)
  const surface = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { time, reflected: { value: target.texture }, projected: { value: projected }, wakes: { value: wakes } },
    vertexShader: vertex,
    fragmentShader: `
      ${light}
      ${noise}
      uniform sampler2D reflected;
      uniform mat4 projected;
      uniform vec4 wakes[2];
      void main() {
        vec2 p = world.xz;
        vec3 eye = normalize(cameraPosition-world);
        float range = length(cameraPosition-world);
        vec2 flow = vec2(time*.51,time*.12);
        float swell = wave((p + flow)*vec2(.11,.36));
        float roll = wave((p - flow)*vec2(.41,.95));
        float ripple = wave(mat2(.77,.64,-.64,.77) * (p + flow) * vec2(.83,2.5));
        float detail = 1.-smoothstep(210.,720.,range);
        vec3 n = normalize(vec3(.062*roll+.087*swell,1.,.16*roll+.081*swell+.13*ripple*detail));
        vec4 clip = projected * vec4(world,1.);
        vec2 uv = .5*clip.xy/clip.w+.5;
        vec2 warp = n.xz * vec2(.095,.17);
        vec3 reflection = texture2D(reflected,clamp(uv+warp, .001,.999)).rgb;
        float fresnel = .13 + .72*pow(1.-clamp(dot(eye,n),0.,1.),3.6);
        vec3 base = mix(vec3(.09,.248,.266),vec3(.22,.397,.434),.52+roll*.37+swell*.52);
        vec3 water = mix(base,reflection*vec3(.83,.945,1.),fresnel);
        water += (swell*.056+roll*.081+ripple*.08*detail)*vec3(.6,.88,1.);
        float glint = max(0.,dot(reflect(-eye,n),sun));
        water += vec3(1.,.828,.51) * (.35*pow(glint,56.)+1.35*pow(glint,540.));
        float span = abs(p.x + 27. + p.y*.033 - 56.);
        water *= 1.-.205*(1.-smoothstep(11.,20.,span+2.*roll));
        for (int i=0;i<2;i++) {
          vec2 delta = p - wakes[i].xy;
          vec2 along = wakes[i].zw;
          float back = -dot(delta,along);
          float side = abs(dot(delta,vec2(-along.y,along.x)));
          float foam = 1.-smoothstep(.1,2.1+max(0.,back)*.021,abs(side-3.-back*.18+roll*1.25));
          foam += .74*(1.-smoothstep(2.,6.,side))*(1.-smoothstep(12.,90.,back));
          water = mix(water,vec3(.92,.93,.87),.58*foam*smoothstep(1.,10.,back)
            *(1.-smoothstep(20.,135.,back))*(.67+.76*ripple));
        }
        gl_FragColor = vec4(mix(aerial(water),air,smoothstep(2000.,3350.,range)),1.);
      }`,
  }))
  surface.renderOrder = 2
  scene.add(surface)
  return {
    reflect(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) {
      mirror.matrix.copy(flip).multiply(camera.matrixWorld).multiply(flip)
      mirror.updateMatrixWorld(true)
      mirror.projectionMatrix.copy(camera.projectionMatrix)
      projected.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
      const previous = renderer.getRenderTarget()
      const shadows = renderer.shadowMap.enabled
      try {
        // Before the first main render no depth texture exists for the
        // mirror's shadow samplers. The reflection needs only direct light.
        renderer.shadowMap.enabled = false
        renderer.setRenderTarget(target)
        renderer.render(scene, mirror)
      } finally {
        renderer.setRenderTarget(previous)
        renderer.shadowMap.enabled = shadows
      }
    },
    dispose() { target.dispose() },
  }
}

export async function eastRiver(scene: THREE.Scene, progress: (fraction: number) => void) {
  let loaded = 0, total = 0
  async function track<T>(request: Promise<T>) {
    total++
    const value = await request
    progress(++loaded / total)
    return value
  }
  const [ground, buildings, trees, roads, districts, sky, stations, lanes, environment, shade, banks] = await Promise.all([
    track(binary('ground.bin')), track(binary('blocks.bin')), track(binary('trees.bin')),
    track(photo('streets.webp', 4)), track(photo('districts.webp', 2)),
    track(sceneryFiles('wengen').photo('sky.webp')), track(createTramStops()), track(binary('lanes.bin')),
    track(photo('skyline.webp')), track(photo('shade.png')), track(binary('quays.bin')),
  ])
  environment.flipY = true
  environment.mapping = THREE.EquirectangularReflectionMapping
  environment.colorSpace = THREE.SRGBColorSpace
  scene.environment = environment
  scene.environmentIntensity = 1.15
  const time = { value: 0 }
  const { land, car, other } = cityGround(ground, districts, roads)
  const bridge = queensboro()
  const gulls = soaringBirds(time, light, true)
  const ferries = ferryService()
  const waterfront = quays(banks)
  const traffic = avenueTraffic(lanes)
  const river = channel(scene, time, ferries.wakes)
  scene.fog = new THREE.FogExp2(0xe7d9c6, .00031)
  const city = skyline(buildings, shade)
  const skyDome = afternoon(sky, time)
  scene.traverse(item => {
    if (item instanceof THREE.Light) item.layers.enable(1)
  })
  for (const item of [city, skyDome, bridge.group, ferries.group, waterfront.group, gulls.birds]) {
    item.traverse((object: THREE.Object3D) => object.layers.enable(1))
    scene.add(item)
  }
  scene.add(land, stations.group, traffic.group, streetTrees(trees, roads))
  return {
    ...river,
    update(seconds: number, cabin: THREE.Vector3, passing: THREE.Vector3, stationSeconds: number) {
      time.value = seconds
      car.copy(cabin)
      other.copy(passing)
      stations.update(seconds, stationSeconds)
      gulls.update(seconds)
      bridge.update(seconds)
      ferries.update(seconds)
      waterfront.update(seconds)
      traffic.update(seconds)
    },
  }
}
