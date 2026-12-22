import * as THREE from 'three'
import { sceneryFiles } from './assets'
import { soaringBirds } from './birds'
import { parkGrass } from './meadow'
import { queensboro } from './queensboro'
import { skyline } from './skyline'
import { createTramStops } from './tramStops'
import { tidalWater } from './tidalWater'
import { avenueTraffic } from './traffic'
import { streetTrees } from './cityTrees'
import type { commuters } from './commuters'
import { bystanders } from './walkers'
import { ferryService, quays } from './riverLife'
import { halos, lightMap, lightPaving, streetSpill, type StreetLighting } from './lamps'

const { binary, photo } = sceneryFiles('new-york')

const light = `
  varying vec3 world;
  uniform float time;
  uniform bool blueHour;
  const vec3 sun = normalize(vec3(-.86,.68,-.42));
  vec3 atmosphere() {
    return blueHour ? vec3(.32,.395,.562) : vec3(.906,.851,.776);
  }
  vec3 aerial(vec3 color) {
    vec3 delta = world - cameraPosition;
    float visibility = exp(-dot(delta,delta) * .00031 * .00031);
    return mix(atmosphere(), color, visibility);
  }
`

const vertex = `
  varying vec3 world;
  void main() {
    world = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }`

function skyOverRiver(sky: THREE.Texture, time: THREE.IUniform<number>, blueHour: THREE.IUniform<boolean>) {
  sky.wrapS = THREE.RepeatWrapping
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 18), new THREE.ShaderMaterial({
    uniforms: { clouds: { value: sky }, time, blueHour },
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
      vec3 twilight(vec3 ray, vec3 clouds) {
        float h = max(0.,ray.y);
        float west = max(0.,dot(ray.xz,vec2(-.22,-.975)));
        float glow = pow(west,3.);
        float late = smoothstep(0.,660.,time);
        vec3 horizon = mix(vec3(.48,.56,.72),vec3(1.,.735,.49),glow);
        vec3 violet = mix(vec3(.217,.36,.65),vec3(.89,.498,.62),glow);
        vec3 sky = mix(vec3(.022,.054,.143),vec3(.117,.337,.698),exp(-h*2.46));
        sky = mix(sky,violet,exp(-h*4.08));
        sky = mix(sky,horizon,exp(-h*6.36));
        sky += vec3(.37,.208,.024)*glow*exp(-5.*h);
        // Relight the photographed cloud cover from below. The last warm
        // light is over Manhattan, with a cool shadow on high cloud tops.
        float cloud = smoothstep(.14,.48,clouds.r-.45*clouds.b);
        float silver = smoothstep(.55,.99,clouds.r);
        float rim = exp(-3.4*h)*(.14+.86*glow);
        vec3 vapor = sky*vec3(.61,.63,.74) + silver*vec3(.11,.084,.091);
        vapor += vec3(.81,.282,.113)*rim*(.32+.68*silver);
        sky = mix(sky,vapor,cloud*smoothstep(.02,.11,h));
        return sky*mix(vec3(1.),vec3(.67,.81,.90),late);
      }
      void main() {
        vec3 eye = normalize(world);
        float facing = max(0.,dot(eye,sun));
        vec3 ray = normalize(eye + vec3(.06,0.,.04)*sin(time*.003)*eye.y);
        vec2 uv = vec2(atan(ray.z,ray.x)/6.283185+.018,1.-asin(clamp(ray.y,0.,1.))*.63662);
        if (blueHour) uv.x += .41;
        vec2 dx = dFdx(uv), dy = dFdy(uv);
        dx.x -= round(dx.x);
        dy.x -= round(dy.x);
        vec3 cloud = textureGrad(clouds,uv,dx,dy).rgb;
        if (blueHour) {
          gl_FragColor = vec4(twilight(ray,cloud),1.);
          return;
        }
        float mist = 1.-exp(-max(0.,eye.y)*5.2);
        float edge = smoothstep(-.18,.04,cloud.r-cloud.b);
        vec3 blue = cloud * vec3(1.04,1.25,1.27)+vec3(.04,.025,.035);
        vec3 cream = mix(vec3(.62,.67,.73),vec3(1.,.925,.814),smoothstep(.43,.98,cloud.g));
        vec3 sky = mix(blue, cream, edge);
        vec3 gold = vec3(1.,.85,.65);
        sky = mix(sky,gold,.40*pow(facing,7.));
        sky += vec3(.54,.38,.25)*pow(facing,125.);
        gl_FragColor = vec4(mix(atmosphere(),sky,mist),1.);
      }`,
  }))
  dome.renderOrder = 10
  dome.frustumCulled = false
  return dome
}

function cityGround(data: ArrayBuffer, districts: THREE.Texture, streets: THREE.Texture, stops: THREE.Texture,
  scans: THREE.Texture, wear: THREE.Texture, time: THREE.IUniform<number>, lighting: StreetLighting) {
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
    uniforms: {
      districts: { value: districts }, streets: { value: streets }, car: { value: car }, other: { value: other },
      stops: { value: stops }, scans: { value: scans }, wear: { value: wear }, time, ...lighting,
    },
    vertexShader: vertex,
    fragmentShader: `
      ${light}
      ${streetSpill}
      uniform sampler2D streets, districts, stops, scans, wear;
      uniform vec3 car, other;
      float shade(vec3 p) {
        vec3 d = p + vec3(0.,1.5,0.) - world;
        vec2 shadow = abs(d.xz - sun.xz * d.y / sun.y) - vec2(3.3,3.6);
        float blur = .24 + .016*abs(d.y);
        return smoothstep(0.,5.,d.y)*(1.-smoothstep(-blur,blur,max(shadow.x,shadow.y)));
      }

      float slabJoints(vec2 p) {
        vec2 slab = p/1.524;
        vec2 fw = fwidth(slab)+.001;
        vec2 seam = fract(slab+.5)-.5;
        vec2 joint = (1.-smoothstep(vec2(0.),fw+.009,abs(seam)))*min(vec2(1.),.015/fw);
        vec3 q = fract(floor(slab.xyx)*vec3(.1031,.1030,.0973));
        q += dot(q,q.yzx+33.33);
        float batch = fract((q.x+q.y)*q.z)-.5;
        return .112*batch-.49*max(joint.x,joint.y)+.09*dot(joint,sign(seam));
      }

      vec3 finishSurface(vec3 rgb, vec3 mask, float mapped) {
        // Signed distances keep the five-foot sidewalk joints out of the
        // crosswalks, including the white stripes in deep building shade.
        float grass = smoothstep(.024,.095,rgb.g-dot(rgb.rb,vec2(.47,.53)));
        float road = (1.-grass)*(1.-smoothstep(.34,.42,rgb.r));
        grass = mix(grass,smoothstep(.45,.55,mask.g),mapped);
        road = mix(road,smoothstep(.45,.55,mask.r),mapped);
        vec2 p = mat2(.9994,-.035,.035,.9994)*world.xz;
        float detail = 1.-smoothstep(.11,1.52,length(fwidth(p)));
        // World-metre scans: asphalt, turf, exposed pebble aggregate.
        vec3 grit = texture2D(scans,p/4.13).rgb-.5;
        vec3 coarse = texture2D(scans,mat2(.81,-.586,.586,.81)*p/16.8).rgb-.5;
        vec3 stain = texture2D(scans,(p.yx+p*vec2(.23,-.39))/46.3).rgb-.5;

        float track = clamp((mask.b-.505)*3.,0.,1.)*mapped;
        float repair = clamp((.495-mask.b)*2.45,0.,1.)*mapped;
        float gutter = (1.-smoothstep(.52,.91,mask.r))*mapped;
        float paint = smoothstep(.365,.483,max(rgb.r,rgb.g));
        float flake = smoothstep(.036,.25,.137*track-.76*grit.r-coarse.r-.31*stain.r);
        float cracks = smoothstep(.14,.28,-coarse.r);
        float grain = .88*grit.r+1.28*coarse.r+.81*stain.r;
        float asphalt = grain-.17*cracks-.25*repair-.13*gutter-.115*track;
        asphalt = mix(asphalt,grain*.53-.04-.40*flake,paint);
        // A polished wheel path picks up sky at a grazing angle.
        float sky = 1.-clamp(normalize(cameraPosition-world).y,0.,1.);
        vec3 sheen = vec3(.055,.076,.10)*(track+.14)*sky*sky*sky;

        float verge = (1.-smoothstep(.55,.99,mask.g))*mapped;
        float dry = smoothstep(-.04,.21,coarse.g*.69+stain.g+.12*verge);
        float breeze = sin(dot(world.xz,vec2(.42,.15))-.9*time);
        vec3 hay = mix(vec3(.92,1.025,.97),vec3(1.16,.97,.89),dry);
        vec3 lawn = hay*(1.+.86*grit.g+.78*coarse.g+.51*stain.g+.023*breeze);
        float stone = .63*grit.b+.51*coarse.b+.48*stain.b+slabJoints(p);
        vec3 finish = mix(vec3(1.+stone),vec3(1.+asphalt),road);
        finish = clamp(mix(finish,lawn,grass),.32,1.78);
        return rgb*mix(vec3(1.),finish,detail)+sheen*road*detail;
      }

      void main() {
        vec2 here = world.xz-vec2(0.,480.);
        vec3 wide = texture2D(districts, world.xz / 6400. + .5).rgb;
        vec3 detail = texture2D(streets, here / 1536. + .5).rgb;
        vec3 rgb = mix(detail,wide,smoothstep(620.,764.,max(abs(here.x),abs(here.y))));
        float island = step(480.,world.z);
        vec2 site = world.xz - vec2(0.,48.+864.*island);
        float nearby = 1.-smoothstep(69.,94.,max(abs(site.x),abs(site.y)));
        vec2 uv = (site/192.+.5+vec2(0.,island))*vec2(.75,.5);
        rgb = mix(rgb,texture2D(stops,uv).rgb,nearby);
        vec2 approach = world.xz-vec2(-8.,294.);
        vec2 ends = smoothstep(vec2(22.,172.),vec2(31.,191.),abs(approach));
        vec2 road = approach/vec2(256.,384.)+vec2(.875,.5);
        float ramp = 1.-max(ends.x,ends.y);
        rgb = mix(rgb,texture2D(stops,road).rgb,ramp);
        float mapped = mix(nearby,1.,ramp);
        vec3 mask = mix(texture2D(wear,uv).rgb,texture2D(wear,road).rgb,ramp/max(.001,mapped));
        rgb = finishSurface(rgb,mask,mapped);
        if (blueHour) {
          rgb = atDusk(rgb, world.xz);
        } else {
          rgb *= 1.-.42*max(shade(car),shade(other));
        }
        rgb = mix(vec3(.235,.242,.22),rgb,smoothstep(.8,2.3,world.y));
        gl_FragColor = vec4(aerial(rgb),1.);
      }`,
  }))
  return { land, car, other }
}

export async function eastRiver(scene: THREE.Scene, passing: THREE.Group, progress: (fraction: number) => void,
  blueHour: THREE.IUniform<boolean>) {
  let loaded = 0, total = 0
  async function track<T>(request: Promise<T>) {
    total++
    const value = await request
    progress(++loaded / total)
    return value
  }
  const shared = sceneryFiles('wengen')
  const surfaces = sceneryFiles('rio')
  const [ground, buildings, trees, roads, districts, sky, stations, lanes, environment, shade, banks, ripples,
    grass, stops, scans, wear, sprigs, crowns, wind] = await Promise.all([
    track(binary('ground.bin')), track(binary('blocks.bin')), track(binary('trees.bin')),
    track(photo('streets.webp', 4)), track(photo('districts.webp', 2)),
    track(shared.photo('sky.webp')), track(createTramStops(blueHour)), track(binary('lanes.bin')),
    track(photo('skyline.webp')), track(photo('shade.png')), track(binary('quays.bin')), track(photo('ripples.png', 2)),
    track(binary('lawns.bin')), track(photo('stops.webp', 6)), track(surfaces.photo('ground.webp', 4)),
    track(photo('wear.webp', 2)), track(photo('sprigs.webp', 4)), track(photo('crowns.webp', 2)),
    track(surfaces.photo('bay/streaks.png', 2)),
  ])
  environment.flipY = true
  environment.mapping = THREE.EquirectangularReflectionMapping
  environment.colorSpace = THREE.SRGBColorSpace
  scene.environment = environment
  const time = { value: 0 }
  const visible = new THREE.Frustum()
  const view = new THREE.Matrix4()
  const eye = new THREE.Vector3()
  scans.wrapS = scans.wrapT = THREE.RepeatWrapping
  const bridge = queensboro(shade, blueHour, scans)
  const waterfront = quays(banks, blueHour)
  const fixtures = [...stations.lamps,...waterfront.lamps,...bridge.curbLamps]
  const lighting = { blueHour, lampMap: { value: lightMap(fixtures,lanes) } }
  lightPaving(stations.surfaces.planks, lighting)
  lightPaving(stations.surfaces.paving, lighting)
  const { land, car, other } = cityGround(ground, districts, roads, stops, scans, wear, time, lighting)
  const verges = parkGrass(grass, time, stops, lighting)
  const gulls = soaringBirds(time, light, 'gull')
  gulls.birds.material.uniforms.blueHour = blueHour
  const ferries = ferryService(blueHour)
  const traffic = avenueTraffic(lanes, shade, blueHour)
  const riders = bystanders([
    [-1.18,.01,-1.76,-1.98,5], [-1.26,.01,-1.09,-1.08,12],
    [-1.05,.01,1.49,-1.38,27], [-.07,.01,2.28,.34,9],
    [.98,.01,1.74,1.34,18], [1.20,.01,-1.29,1.94,31],
  ])
  passing.add(riders.group, halos([
    [-1.18,.44,-2.93,0xffe6b8,.099], [1.18,.44,-2.93,0xffe6b8,.099],
    [-1.18,.44,2.93,0xff351e,.089], [1.18,.44,2.93,0xff351e,.089],
  ], blueHour))
  const river = tidalWater(scene, light, time, ferries.wakes, ripples, wind, banks, shade, car, other, blueHour)
  scene.fog = new THREE.FogExp2(0xe7d9c6, .00031)
  const city = skyline(buildings, shade, time, blueHour, scans)
  const skyDome = skyOverRiver(sky, time, blueHour)
  scene.traverse(item => {
    if (item instanceof THREE.DirectionalLight || item instanceof THREE.HemisphereLight) item.layers.enable(1)
  })
  for (const item of [city, skyDome, bridge.structure, ferries.group, waterfront.group, gulls.birds]) {
    item.traverse((object: THREE.Object3D) => object.layers.enable(1))
  }
  scene.add(city, skyDome, bridge.group, ferries.group, waterfront.group, gulls.birds)
  scene.add(land, stations.group, traffic.group, streetTrees(trees, { roads, shade, sprigs, crowns }, time, lighting), verges)
  let updateCommuters: Awaited<ReturnType<typeof commuters>> | undefined
  return {
    async loadCommuters() {
      if (updateCommuters) return
      const { commuters } = await import('./commuters')
      updateCommuters = await commuters(stations,passing,lighting)
    },
    reflect: river.reflect,
    dispose() {
      river.dispose()
      bridge.dispose()
    },
    ferrySound: ferries.sound,
    update(seconds: number, cabin: THREE.Vector3, camera: THREE.PerspectiveCamera, stationSeconds: number, quick: boolean) {
      time.value = seconds
      eye.setFromMatrixPosition(camera.matrixWorld)
      visible.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
      car.copy(cabin)
      other.copy(passing.position)
      riders.group.visible = quick && other.distanceToSquared(eye) < 250*250
      if (riders.group.visible) riders.update(seconds)
      verges.visible = car.z < 139 || car.z > 802
      stations.update(seconds, stationSeconds, eye)
      updateCommuters?.(seconds,eye,quick)
      gulls.update(seconds)
      bridge.update(seconds, eye, visible)
      ferries.update(seconds, eye)
      waterfront.update(seconds)
      traffic.update(seconds, eye, visible)
    },
  }
}
