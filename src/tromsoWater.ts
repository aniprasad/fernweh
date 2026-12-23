import * as THREE from 'three'
import { Architecture } from './architecture'
import { boatyard } from './boatyard'
import { halos, type Lamp } from './lamps'
import { shorelineReflection, waterHeight, waterMirror } from './tidalWater'
import { harborField, northernLights, tromsoHaze, type TromsoLight } from './tromsoLight'

// A coastal steamer in the main channel, on a course through the high span.
// Keep its wake in the boat's frame, including when the clock is stopped.
function coastalExpress(light: TromsoLight) {
  const yard = boatyard()
  const deck = new Architecture()
  const white = 0xeee9d9, black = 0x1b2129, vermilion = 0xb13129
  const rim: [number, number][] = [[-1,.45],[-.97,.75],[-.84,.97],[-.67,1],[.52,1],[.75,.92],[.9,.59],[1,.02]]
  yard.shell(0, 0, 14.5, 78, rim, [
    [-1.1,.91,-1,black],[.4,.99,0,black],[1,1,0,vermilion],
    [4.7,1,0,black],[5,1,0,white],[5.4,1,0,0x82533a],
  ])
  const windows = new THREE.MeshBasicMaterial({ color: 0xffce83 })
  const lamps: Lamp[] = []
  for (let level = 0; level < 3; level++) {
    const y = 5.4 + level * 2.8
    const length = 54 - level * 8, w = 13 - level * .82
    const z = 18 - length / 2 - level * 1.3
    deck.box(white, 0,y+1.36,z, w,2.72,length)
    deck.box(white, 0,y+2.73,z, w+.94,.26,length+1)
    for (const side of [-1,1]) {
      deck.box(black, side*w*.5,y+1.47,z, .16,1.29,length-.45)
      for (let j=1; j<length/2.45; j++) {
        const along = z+length/2-j*2.45
        if ((j+level*3)%7 !== 4) deck.box(windows, side*(w*.5+.09),y+1.54,along, .05,1,1.67)
      }
    }
  }
  deck.box(black,0,14.4,11,13.4,1.5,8)
  deck.box(white,0,15.3,11,14.6,.55,8.5)
  deck.box(vermilion,0,15,-6,4.2,5,6,-.17)
  deck.box(black,0,17.5,-6.4,4.25,1.1,6.1,-.17)
  deck.rod(white,[0,15.6,10],[0,21.5,10],.28)
  deck.rod(white,[-2.4,19,10],[2.4,19,10],.23)
  for (const side of [-1,1]) {
    for (const z of [-16,-9]) deck.box(0xd55a28,side*6,12.2,z,2.54,2.32,6.13)
    lamps.push([side*6.5,14,14.8,side<0 ? 0x47e9bf : 0xff4433,.54,1.88])
    for (const z of [-29,-20,-8,2,12]) lamps.push([7*side,7.4,z,0xffb469,.66,1.52])
  }
  lamps.push([0,21.5,10,0xffecd9,.61,2],[0,6.8,34,0xffedce,.69,2.25])
  const group = deck.finish()
  group.name = 'Tromsøysundet · coastal express'
  group.add(new THREE.Mesh(yard.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })))
  group.children.forEach(child => { child.castShadow = false })
  group.add(halos(lamps, light.lamps))
  const dir = new THREE.Vector2(.535,-1).normalize()
  const course = new THREE.Vector4(0,0,dir.x,dir.y)
  return {
    group, course,
    update() {
      const t = light.time.value
      // The 80 m fairway is offset from the centre of Tromsøbrua. A
      // passenger walking straight out to the rail can see the crossing.
      const z = 5200 - (4688.54 + t*6.12) % 10400
      const x = -562.69 - .535*(z+1373.5)
      course.set(x,z,dir.x,dir.y)
      const y = waterHeight(x,z,t)
      group.position.set(x,y,z)
      group.rotation.set(.002*Math.sin(.94*t), Math.atan2(dir.x,dir.y), y*.053, 'YXZ')
      group.scale.setScalar(1 - THREE.MathUtils.smoothstep(Math.abs(z), 4400, 5100))
      group.visible = group.scale.x > 0
    },
  }
}

// Sub-pixel bulbs often disappear from the lower-resolution mirror. Project
// just the exposed quay and bridge lamps onto the surface. Their reflection
// centres depend on eye height, not on screen coordinates or photo tiling.
function lightTrails(light: TromsoLight, sources: Lamp[], waves: THREE.Texture) {
  const position: number[] = [], color: number[] = []
  const tint = new THREE.Color()
  for (const [x,y,z,paint,r,gain=1] of sources) {
    position.push(x,y,z,r)
    tint.setHex(paint, THREE.LinearSRGBColorSpace)
    color.push(tint.r, tint.g, tint.b, gain)
  }
  const quad = new THREE.PlaneGeometry(2,1).translate(0,.5,0)
  const g = new THREE.InstancedBufferGeometry()
  g.setIndex(quad.index)
  g.setAttribute('position',quad.getAttribute('position'))
  g.setAttribute('source',new THREE.InstancedBufferAttribute(new Float32Array(position),4))
  g.setAttribute('tint',new THREE.InstancedBufferAttribute(new Float32Array(color),4))
  g.instanceCount = sources.length
  const material = new THREE.ShaderMaterial({
    uniforms: { ...light, waves: { value: waves } },
    transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    depthWrite: false, forceSinglePass: true, polygonOffset: true, polygonOffsetUnits: -1,
    vertexShader: `
      attribute vec4 source, tint;
      uniform float lamps, night;
      varying vec2 water, ribbon;
      varying vec3 energy;
      void main() {
        vec2 toEye = cameraPosition.xz-source.xz;
        float d = max(1.,length(toEye));
        vec2 fwd = toEye/d;
        float run = d*source.y/(cameraPosition.y+source.y);
        float bridge = smoothstep(16.,35.,source.y);
        float reach = .81*run+31.+.014*d;
        float stretch = min(.84*d,run+2.24*reach);
        float width = 7.4+min(11.,.035*run)+.0021*d;
        ribbon = vec2(position.x, (position.y*stretch-run)/reach);
        water = source.xz+fwd*(stretch*position.y)+vec2(fwd.y,-fwd.x)*(width*position.x);
        float air = exp(-.000342*d)*(1.-smoothstep(3600.,5800.,d));
        float gain = air*source.w*tint.w*lamps*(.71+1.46*night);
        energy = tint.rgb*tint.rgb*gain*mix(1.,.61,bridge);
        gl_Position = projectionMatrix*viewMatrix*vec4(water.x,.036,water.y,1.);
      }`,
    fragmentShader: `
      uniform sampler2D waves, streaks;
      uniform float time;
      varying vec2 water, ribbon;
      varying vec3 energy;
      void main() {
        vec2 flow = mat2(.472,.882,-.882,.472)*water - vec2(.82*time,0.);
        vec2 tide = texture2D(streaks,flow/vec2(249.,83.)).rg-.5;
        vec2 wind = texture2D(waves,(flow+time*vec2(.1,1.1))/215.).rg-.5;
        vec2 chop = texture2D(waves,(water-time*vec2(.7,-.21))/71.).gr-.5;
        float axis = ribbon.x+.57*tide.y+.79*wind.y+.48*chop.x;
        float bands = clamp(.51+2.7*wind.x+3.6*chop.y+.94*tide.x,.009,1.41);
        float beam = exp(-1.17*ribbon.y*ribbon.y);
        float soft = exp(-5.2*axis*axis);
        float hard = exp(-31.*axis*axis);
        float falloff = 1.-smoothstep(.7,1.,abs(ribbon.x));
        gl_FragColor = vec4(energy*beam*falloff*(.34*soft+1.11*hard)*bands,1.);
      }`,
  })
  const mesh = new THREE.Mesh(g, material)
  mesh.frustumCulled = false
  mesh.name = 'Quay and span reflections'
  return mesh
}

const fragmentShader = `
  uniform sampler2D waves, reflected, depthMap, duskMap;
  uniform vec2 depthScale;
  uniform vec4 course;
  uniform mat4 projected;
  varying vec3 world;
  ${tromsoHaze}
  ${harborField}
  ${northernLights}

  vec3 wash(vec2 p, vec2 ripple, vec2 eye, float footprint) {
    vec2 delta = p-course.xy;
    vec2 across = vec2(-course.w,course.z);
    float along = 38.-dot(delta,course.zw);
    float lateral = dot(delta,across);
    float side = abs(lateral);
    if (along < -10. || along > 476. || side > 175.) return vec3(0.);
    float width = 1.+.24*footprint;
    float trail = max(0.,along-72.);
    float adrift = ripple.x*(3.+.12*trail);
    float r = side-5.-.312*along+adrift;
    float foam = exp(-abs(r)/(width+.014*trail))*(1.-smoothstep(114.,465.,along));
    foam += exp(-abs(side-6.-.18*trail+adrift)/(width+.009*trail))*(1.-smoothstep(64.,240.,along));
    float wash = abs(lateral+adrift)/(4.+.042*trail+width);
    foam += (1.-smoothstep(.13,1.,wash))*smoothstep(68.,79.,along)*(1.-smoothstep(118.,344.,along));
    foam *= smoothstep(-3.,9.,along)*clamp(.52+ripple.y*2.2,.08,1.);
    vec2 point = delta-8.*eye;
    float edge = max(abs(dot(point,course.zw))+7.*ripple.y-24.,abs(dot(point,across))+4.*ripple.x-6.);
    float lamp = exp(-max(0.,edge)*.14)*smoothstep(-.06,.3,ripple.x+.03);
    return vec3(foam, lamp, 1.-smoothstep(0.,6.,edge))*(1.-smoothstep(4400.,5100.,abs(course.y)));
  }

  void main() {
    vec2 p = world.xz;
    vec3 port = waterfront(p);
    vec3 sight = world-cameraPosition;
    float range = length(sight);
    vec3 ray = sight/range;
    float span = max(length(dFdx(p)),length(dFdy(p)));
    // The tide runs along the sound; the wind cuts across it. The big
    // slicks outlive individual capillary waves, even through a zoom lens.
    vec2 flow = mat2(.472,.882,-.882,.472)*p - vec2(time*.82,0.);
    vec3 gust = texture2D(streaks,(flow-vec2(1.5,-.73)*time)/vec2(1480.,860.)).rgb-.5;
    vec2 q = flow + gust.gr*vec2(64.,47.);
    vec3 bands = texture2D(streaks,(q-vec2(.16,.42)*time)/vec2(641.,206.)).rgb-.5;
    vec3 threads = texture2D(streaks,(q+bands.rg*14.)/vec2(235.,39.)).rgb-.5;
    float slick = smoothstep(-.17,.19,gust.r*.83+.66*bands.r+.25*threads.g);
    vec3 longWave = texture2D(waves,(flow+gust.rg*12.+vec2(.1,1.1)*time)/215.).rgb-.5;
    vec3 grain = texture2D(waves,(p-vec2(.7,-.21)*time)/71.).rgb-.5;
    float chop = (.93-.53*slick+.42*bands.y+.35*threads.b)*(1.-.43*port.r);
    vec2 slope = (longWave.rg*.174+grain.rg*.106+threads.xy*.047)*chop;
    vec3 n = normalize(vec3(slope.x,1.,slope.y));
    vec3 bounce = reflect(ray,n);
    vec2 skyUV = vec2(.27+atan(-bounce.x,-bounce.z)*.159155,1.-asin(clamp(bounce.y,0.,1.))*.63662);
    vec3 sky = textureLod(duskMap,skyUV,5.2+chop).rgb;
    sky = mix(sky,vec3(.033,.079,.155)+vec3(.1,.13,.17)*exp(-4.*max(0.,bounce.y)),night);
    sky = mix(horizon(bounce),sky,smoothstep(.006,.135,bounce.y));
    sky += .78*borealis(bounce,3.7);

    // Distort the *remaining* part of the reflected ray. The bottom of
    // every pier stays attached to the deck above its moving reflection.
    vec4 hit = projected*vec4(world,1.);
    vec2 screen = hit.xy/hit.w;
    vec2 uv = screen*.5+.5;
    float z = textureLod(depthMap,uv,0.).r;
    float travel = clamp(1.-hit.w*(depthScale.x+z*depthScale.y),0.,1.);
    vec4 delta = projected*vec4(bounce-vec3(ray.x,-ray.y,ray.z),0.);
    vec2 wobble = (delta.xy-screen*delta.w)*vec2(.32,.64)+threads.xy*vec2(.006,.023);
    float farBank = smoothstep(3350.,5900.,range);
    vec2 sampleAt = clamp(uv+wobble*(.028+.85*travel)/(1.+4.7*length(wobble)),.002,.998);
    vec4 reflection = textureLod(reflected,sampleAt,.22+1.25*chop+travel*.72+2.35*farBank);
    vec3 landscape = reflection.rgb+sky*(1.-reflection.a);
    // Do not turn the reflected snow ridges into bands of light.
    float warm = smoothstep(.024,.27,reflection.r-reflection.b);
    vec3 light = max(vec3(0.),landscape-vec3(.49,.36,.27))*reflection.a*warm;
    float grazing = clamp(1.+dot(ray,n),0.,1.);
    float fresnel = .063+.69*pow(grazing,4.);
    float wind = .756+.16*slick+.26*bands.g+.29*threads.x+.33*longWave.g+.36*grain.x;
    vec3 sea = mix(vec3(.075,.172,.253),vec3(.025,.053,.099),night);
    sea += (1.-.48*night) * (vec3(.014,.104,.112)*port.r + vec3(.043,.063,.077)*slick);
    sea *= 1.-.45*smoothstep(.62,1.,port.r);
    vec3 color = sqrt(mix(sea*sea,landscape*landscape,fresnel)) * wind;
    color += light*(.44+.96*night)*(.8+.68*threads.g);
    color += port.g*vec3(.29,.146,.07)*lamps*max(0.,.7+1.87*threads.r+1.42*grain.g);
    vec3 wake = wash(p,bands.xy+grain.yz,-ray.xz/max(.054,-ray.y),span);
    color *= 1.-.44*wake.z;
    color += wake.x*mix(vec3(.36,.39,.42),vec3(.105,.14,.167),night);
    color += wake.y*vec3(.77,.394,.152)*lamps;
    gl_FragColor = vec4(mix(polarAir(color,world),horizon(ray),smoothstep(11000.,22000.,range)),1.);
  }`

export function tromsoWater(scene: THREE.Scene, light: TromsoLight, dusk: THREE.Texture,
  curtains: THREE.Texture, waves: THREE.Texture, sources: Lamp[], harbor: THREE.Texture) {
  waves.wrapS = waves.wrapT = THREE.RepeatWrapping
  waves.anisotropy = 4
  const mirror = waterMirror(scene, 896, 504)
  const ship = coastalExpress(light)
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(64000,64000).rotateX(-Math.PI/2), new THREE.ShaderMaterial({
    uniforms: {
      ...mirror.uniforms, ...light, course: { value: ship.course }, duskMap: { value: dusk },
      curtains: { value: curtains }, waves: { value: waves }, harbor: { value: harbor },
    },
    vertexShader: `
      varying vec3 world;
      void main() {
        world = position;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader,
  }))
  surface.name = 'Tromsøysundet · tide'
  surface.renderOrder = 2
  scene.add(surface, ship.group, lightTrails(light,sources,waves))
  return {
    ...shorelineReflection(mirror, () => light.night.value),
    update: ship.update,
  }
}
