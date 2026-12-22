import * as THREE from 'three'

export type Lamp = [x: number, y: number, z: number, color: number, radius: number, gain?: number]

export type StreetLighting = {
  blueHour: THREE.IUniform<boolean>
  lampMap: THREE.IUniform<THREE.Texture>
}

const width = 1280

export const streetSpill = `
  uniform sampler2D lampMap;
  vec3 spill(vec2 ground) {
    vec2 p = (ground-vec2(0.,480.))/${width}.;
    float edge = max(abs(p.x),abs(p.y));
    return textureLod(lampMap,p+.5,0.).rgb*(1.-smoothstep(.49,.50,edge));
  }
  vec3 atDusk(vec3 surface, vec2 ground) {
    vec3 fill = vec3(.196,.31,.493) + spill(ground)*vec3(1.35,1.05,.76);
    return pow(max(surface,vec3(0.)),vec3(.81))*fill;
  }
`

// One metre per texel. The streets, grass and leaves see the same spill
// without running a lighting loop over hundreds of posts in every shader.
export function lightMap(lamps: Lamp[], lanes: ArrayBuffer) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = width
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Cannot prepare the New York lighting map.')
  ctx.fillStyle = '#000'
  ctx.fillRect(0,0,width,width)
  ctx.translate(width/2, width/2-480)
  ctx.globalCompositeOperation = 'lighter'
  const pool = (x: number, z: number, radius: number, color: number, gain: number) => {
    const tint = `#${color.toString(16).padStart(6,'0')}`
    const light = ctx.createRadialGradient(x,z,0,x,z,radius)
    light.addColorStop(0,tint)
    light.addColorStop(.36,tint+'a8')
    light.addColorStop(.81,tint+'14')
    light.addColorStop(1,tint+'00')
    ctx.globalAlpha = Math.min(1,gain)
    ctx.fillStyle = light
    ctx.fillRect(x-radius,z-radius,2*radius,2*radius)
  }
  for (const [x,,z,color,r,gain=1] of lamps) {
    pool(x,z,Math.max(1.32, r*59),color,.59*gain)
  }
  // Additional light from street frontage along the surveyed city blocks.
  const paths = new Int16Array(lanes)
  for (const lane of [1,4,6,8,10,11,12,15]) {
    for (let j = 2; j < 121; j += lane < 10 ? 5 : 11) {
      const i = (lane*121+j)*3
      const x = paths[i]*.1, z = paths[i+2]*.1
      const side = j%2 ? 1 : -1
      pool(x,z+side*4,17,j%3 ? 0xffb46f : 0xffe7bf,.35)
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.flipY = false
  map.generateMipmaps = false
  map.minFilter = THREE.LinearFilter
  return map
}

export function lightPaving(material: THREE.MeshStandardMaterial, lighting: StreetLighting) {
  const finish = material.onBeforeCompile.bind(material)
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => `${key}-platform`
  material.onBeforeCompile = (shader, renderer) => {
    finish(shader, renderer)
    Object.assign(shader.uniforms, lighting)
    shader.vertexShader = 'varying vec2 onDeck;\n' + shader.vertexShader.replace(
      '#include <project_vertex>', '#include <project_vertex>\n onDeck = (modelMatrix*vec4(transformed,1.)).xz;')
    shader.fragmentShader = `uniform bool blueHour; varying vec2 onDeck;\n${streetSpill}\n` + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (blueHour) totalEmissiveRadiance += diffuseColor.rgb * spill(onDeck) * vec3(.54,.45,.34);
      `)
  }
}

// Project the entire halo, not a point sprite: a lamp outside a print tile
// can still cast light across its edge. World depth hides lamps behind steel.
export function halos(lamps: Lamp[], power: THREE.IUniform<boolean | number>) {
  const geo = new THREE.InstancedBufferGeometry()
  const quad = new THREE.PlaneGeometry(2, 2)
  geo.setAttribute('position', quad.getAttribute('position'))
  geo.setIndex(quad.index)
  geo.instanceCount = lamps.length
  const sources: number[] = [], colors: number[] = []
  const tint = new THREE.Color()
  for (const [x, y, z, color, radius, gain = 1] of lamps) {
    sources.push(x, y, z, radius)
    tint.setHex(color, THREE.LinearSRGBColorSpace)
    colors.push(tint.r, tint.g, tint.b, gain)
  }
  geo.setAttribute('source', new THREE.InstancedBufferAttribute(new Float32Array(sources), 4))
  geo.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(colors), 4))
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { brightness: { get value() { return Number(power.value) } } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec4 source, tint;
      uniform float brightness;
      varying vec3 light;
      varying vec2 offset;
      void main() {
        vec4 at = modelViewMatrix * vec4(source.xyz, 1.);
        float d = length(at.xyz);
        float core = source.w * length(modelMatrix[0].xyz);
        float radius = max(core, d*.00125);
        at.xyz *= 1. - min(.25,core * 1.24 / max(d,.01));
        offset = position.xy * 10.;
        at.xy += offset * radius;
        light = tint.rgb * tint.a * brightness * min(1., 3.45*core/radius) * exp(-.00058*d);
        gl_Position = brightness > .001 ? projectionMatrix * at : vec4(2.,2.,2.,1.);
      }`,
    fragmentShader: `
      varying vec3 light;
      varying vec2 offset;
      void main() {
        float r2 = dot(offset,offset);
        float glow = 1.43*exp(-1.42*r2) + .23*exp(-.25*r2) + .066*exp(-.041*r2);
        gl_FragColor = vec4(light*glow,1.);
      }`,
  }))
  mesh.name = 'Lamp glow'
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  return mesh
}
