import * as THREE from 'three'
import { Architecture, makeCanvas, type Surfaces } from './architecture'
import { halos, type Lamp } from './lamps'
import type { RioLight } from './rioLight'
import { summitRise, urcaDeck } from './rioWalk'

// Red is contact shade, green the soft footprint of a fixture, blue the
// bright centre. One local texture lights all the static batches at a stop.
export function stationLights(k: Architecture, s: Surfaces, light: RioLight, station: number) {
  const deck = station === 0
  const [canvas,ctx] = makeCanvas(deck ? 384 : 768,deck ? 1536 : 448)
  ctx.fillStyle = '#000'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  const scale = deck ? 8 : 10
  const left = deck ? -21 : -51, front = deck ? -20 : -22
  ctx.scale(scale,scale)
  ctx.translate(-left,-front)
  ctx.globalCompositeOperation = 'lighter'
  const lamps: Lamp[] = []
  function pool(x: number, z: number, width: number, depth: number, gain: number, shade = false) {
    ctx.save()
    ctx.translate(x,z)
    ctx.scale(width,depth)
    ctx.globalAlpha = gain
    const falloff = ctx.createRadialGradient(0,0,0,0,0,1)
    falloff.addColorStop(0,shade ? '#ff0000' : '#00ffff')
    falloff.addColorStop(.34,shade ? '#a00000' : '#00ad4b')
    falloff.addColorStop(.72,shade ? '#240000' : '#002807')
    falloff.addColorStop(1,'#000')
    ctx.fillStyle = falloff
    ctx.fillRect(-1,-1,2,2)
    ctx.restore()
  }
  function lightPost(x: number, y: number, z: number, h: number) {
    const top = y+h
    k.rod(s.steel,[x,y,z],[x,top-.25,z],.052)
    k.rod(0x25453d,[x,y,z],[x,y+.22,z],.118)
    k.rod(s.light,[x,top-.3,z],[x,top-.08,z],.107)
    k.rod(s.steel,[x,top-.08,z],[x,top,z],.184)
    lamps.push([x,top-.19,z,0xffc682,.082,.97])
    pool(x,z,1.65+h,1.6+h,.91)
    pool(x,z,.5,.6,.81,true)
  }
  if (deck) {
    const floor = (z: number) => urcaDeck.height(z)-urcaDeck.start.y
    for (let z=-5; z<=160; z+=10.5) {
      if ((z<66 || z>84) && Math.abs(z-48.37)>2) lightPost(-6.23,floor(z),z,1.61)
      if (z>51 && z<146 && Math.abs(z+4-75)>6) lightPost(3.78,floor(z+4),z+4,2.93)
    }
    for (const z of [67.1,82.9]) lightPost(-12.18,0,z,1.56)
    for (let i=0;i<10;i++) {
      const z = 18.92+i*3.8
      pool(6.45,z,7.8,4.7,.76)
      pool(5.1,z,.85,1.2,.83,true)
      lamps.push([6.38,5.25,z,0xffd494,.068,.9])
    }
    for (const z of [24,34,36,44,49,75]) pool(5,z,6.6,5.35,.69)
    for (const z of [44,49]) {
      pool(7.18,z,2.42,1.83,.62,true)
      pool(7.18,z,1.19,.86,.51,true)
    }
    for (const z of [20.6,23.8,26.9]) pool(8.53,z,2.9,3.5,.74,true)
    for (const z of [32.8,35,37.2]) pool(7.26,z,3.12,2.62,.9,true)
    for (const z of [14,55,64,145]) pool(3.53,z,.96,2.12,.73,true)
    for (const z of [16,28,51,86,106,125]) pool(3.62,z,1.86,3.2,.67,true)
    pool(7,35,4,5.7,.9,true)
    pool(3.5,75,4.3,9,.51,true)
    for (let z=94; z<130; z+=6.3) {
      pool(5.4,z,8.9,4.6,.93)
      k.box(s.steel,5.82,floor(z)+2.87,z,.24,.26,.22)
      k.box(s.light,5.68,floor(z)+2.84,z,.065,.18,.15)
      lamps.push([5.73,floor(z)+2.84,z,0xffce89,.097,1])
    }
    for (let z=3;z<150;z+=15) pool(-1.3,z,9.9,11,.15)
  } else {
    pool(-6.5,0,9.5,7,.60,true)
    pool(-2.74,0,1.8,5,.63,true)
    for (const side of [-1,1]) {
      pool(-8.66,1.5*side,2.5,.79,.83,true)
      pool(-6.6,3.15*side,5.4,3.9,.97)
      pool(-8.3,1.3*side,4.92,3.12,.78)
      lamps.push([-7.74,3.38,1.55*side,0xffe2b9,.046,.68])
      if (station === 1) {
        pool(-14,4.33*side,5.74,2.17,.67,true)
        pool(-14,3.93*side,3.35,.88,.91,true)
        pool(-13.72,4.28*side,5.42,3.57,.98)
        pool(-18.21,3.53*side,6.64,5.56,.87)
        pool(-22.82,3.2*side,2.32,6.13,.86,true)
        for (let i=0;i<4;i++) {
          const x = -20.3+i*2.19, z = side*3.61, y = 3.8+(i%2)*.35
          k.rod(s.steel,[x,y,z],[x,5.25,z],.016)
          k.rod(0xc1783e,[x,y-.15,z],[x,y+.1,z],.216,16)
          k.rod(s.light,[x,y-.177,z],[x,y-.144,z],.196,16)
          lamps.push([x,y-.19,z,0xffce89,.087,.96])
          pool(x,z,3.4,4.43,.44)
        }
      } else if (station === 4) {
        for (const x of [-13,-20,-27,-33]) lightPost(x,summitRise(x),1.64*side,1.42)
        for (const z of [-15.8,-9,-2,3.8]) lightPost(-39.37+4.75*side,3,z,1.43)
      } else {
        for (const x of [-13.3,-18.25,-23.2]) {
          const z = side*1.49
          k.box(s.light,x,2.12,z,.113,.36,.08)
          lamps.push([x,2.1,z,0xffbe74,.06,.95])
          pool(x,z,3.9,3.29,.92)
          pool(x,z,.76,.86,.89,true)
        }
      }
    }
    pool(-1,0,4.5,3.86,.83)
    pool(5.4,0,6.4,6.3,.66)
    if (station === 1) {
      pool(-22.88,0,4.76,8,.91)
      for (const z of [-2.8,2.8]) pool(-16.2,z,2.91,3.29,.6,true)
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.flipY = false
  const atlas = new THREE.Vector4(left,front,scale/canvas.width,scale/canvas.height)
  const ramp = deck ? new THREE.Vector4(0,1/54,-86/54,-4)
    : new THREE.Vector4(-1/24,0,-11/24,station === 4 ? 3 : 0)
  const finishes = new Map<THREE.MeshStandardMaterial,THREE.MeshStandardMaterial>()
  const local = new THREE.Matrix4()
  function shade(source: THREE.MeshStandardMaterial) {
    const material = source.clone()
    if (!finishes.size) material.addEventListener('dispose', () => map.dispose())
    const key = source.customProgramCacheKey()
    material.customProgramCacheKey = () => `${key}-rio-fixtures`
    material.onBeforeCompile = (shader,renderer) => {
      source.onBeforeCompile(shader,renderer)
      shader.uniforms.pools = { value: map }
      shader.uniforms.floorMap = { value: atlas }
      shader.uniforms.grade = { value: ramp }
      shader.uniforms.power = light.lampPower
      shader.uniforms.worldToStop = { value: local }
      // Sample the same light pools on moving people and their surroundings.
      // Skinned vertices are in the actor's bind frame until <skinning_vertex>.
      shader.vertexShader = 'varying vec3 localSite;\nuniform mat4 worldToStop;\n'+shader.vertexShader.replace(
        '#include <project_vertex>', `#include <project_vertex>
        localSite = (worldToStop * modelMatrix * vec4(transformed,1.)).xyz;`)
      shader.fragmentShader = `
        varying vec3 localSite;
        uniform sampler2D pools;
        uniform vec4 floorMap, grade;
        uniform float power;
      `+shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 glow = texture2D(pools,(localSite.xz-floorMap.xy)*floorMap.zw).rgb;
        float level = grade.w*clamp(dot(localSite.xz,grade.xy)+grade.z,0.,1.);
        float y = localSite.y-level;
        float falloff = smoothstep(-1.4,0.,y)*(1.-smoothstep(2.3,5.7,y));
        float shadow = 1. - .71*glow.r*falloff*(1.-.78*smoothstep(.05,1.12,y));
        float spotRim = .006*glow.b+.012*power*glow.g;
        vec3 bulbs = vec3(1.,.625,.321)*(.36*glow.g+.39*glow.b);
        outgoingLight *= 1.-.22*falloff;
        outgoingLight += (diffuseColor.rgb*bulbs*(.081+.81*power) + spotRim*vec3(1.,.62,.31))*falloff;
        outgoingLight *= shadow;
        #include <opaque_fragment>`)
    }
    finishes.set(source,material)
    return material
  }
  return (group: THREE.Group) => {
    group.updateMatrix()
    local.copy(group.matrix).invert()
    group.traverse(obj => {
      if (!(obj instanceof THREE.Mesh)) return
      const mat = obj.material
      if (mat instanceof THREE.MeshStandardMaterial && !mat.transparent) {
        obj.material = finishes.get(mat) ?? shade(mat)
      }
    })
    group.add(halos(lamps,light.lampPower))
  }
}

export function stationClock() {
  let last = -1
  const [face,ctx] = makeCanvas(512,144)
  const map = new THREE.CanvasTexture(face)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  const material = new THREE.MeshBasicMaterial({ map })
  return {
    material,
    update(seconds: number) {
      const minute = Math.floor(seconds/60)
      if (minute === last) return
      last = minute
      const time = new Date(seconds*1000).toISOString().slice(11,16)
      ctx.fillStyle = '#0a1b1b'
      ctx.fillRect(0,0,512,144)
      ctx.fillStyle = '#ffcf82'
      ctx.font = 'bold 101px Consolas, monospace'
      ctx.fillText(time,23,105)
      ctx.fillStyle = '#d4e0d5'
      ctx.font = 'bold 30px Inter, Arial'
      ctx.fillText('HORA',353,62)
      ctx.fillText('LOCAL',353,102)
      map.needsUpdate = true
    },
  }
}
