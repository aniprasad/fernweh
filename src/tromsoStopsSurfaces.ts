import * as THREE from 'three'
import { decking, type Surfaces } from './architecture'
import { halos, type Lamp } from './lamps'
import type { TromsoLight } from './tromsoLight'

type Source = [x: number, y: number, z: number, power: number, radius: number]

// A quarter-metre light field in each building. RGB stores the weighted
// direction to the luminaires; A stores their combined irradiance. One
// lookup per fragment, including on the moving skins, no extra scene lights.
function irradiance(sources: Source[]) {
  const nx = 192, ny = 48, nz = 124
  const min = new THREE.Vector3(-29, -2, -17)
  const size = new THREE.Vector3(nx / 4, ny / 4, nz / 4)
  const samples = new Float32Array(nx * ny * nz * 4)
  for (const [x, y, z, power, radius] of sources) {
    const cx = 4 * (x - min.x) - .5, cy = 4 * (y - min.y) - .5, cz = 4 * (z - min.z) - .5
    const lo = (v: number) => Math.max(0, Math.floor(v - radius * 4))
    for (let k = lo(cz); k < Math.min(nz, cz + radius * 4); k++) {
      for (let j = lo(cy); j < Math.min(ny, cy + radius * 4); j++) {
        for (let i = lo(cx); i < Math.min(nx, cx + radius * 4); i++) {
          const dx = (cx - i) * .25, dy = (cy - j) * .25, dz = (cz - k) * .25
          const d2 = dx * dx + dy * dy + dz * dz
          if (d2 >= radius * radius) continue
          const inv = 1 / Math.sqrt(d2 + .06)
          const falloff = (1 - d2 / (radius * radius)) ** 2 / (.86 + .65 * d2)
          const gain = power * falloff * (.41 + .59 * Math.max(0, dy * inv))
          const p = 4 * (i + nx * (j + ny * k))
          samples[p] += dx * inv * gain
          samples[p + 1] += dy * inv * gain
          samples[p + 2] += dz * inv * gain
          samples[p + 3] += gain
        }
      }
    }
  }
  const data = new Uint8Array(samples.length)
  for (let p = 0; p < data.length; p += 4) {
    const power = samples[p + 3]
    for (let j = 0; j < 3; j++) data[p + j] = 128 + 127 * samples[p + j] / Math.max(.001, power)
    data[p + 3] = Math.min(255, Math.round(255 * Math.sqrt(power / 2.4)))
  }
  const field = new THREE.Data3DTexture(data, nx, ny, nz)
  field.minFilter = field.magFilter = THREE.LinearFilter
  field.needsUpdate = true
  return { field, min, size }
}

export function fixtures(light: TromsoLight) {
  const sources: Source[] = [], bulbs: Lamp[] = []
  function pool(x: number, y: number, z: number, power: number, radius: number, glow = 0) {
    sources.push([x, y, z, power, radius])
    if (glow) bulbs.push([x, y, z, 0xffc082, glow, .63])
  }
  function apply(group: THREE.Group, root: THREE.Group) {
    const { field, min, size } = irradiance(sources)
    root.updateWorldMatrix(true, false)
    const local = root.matrixWorld.clone().invert()
    const materials = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>()
    function lit(source: THREE.MeshStandardMaterial) {
      const material = source.clone()
      if (!materials.size) material.addEventListener('dispose', () => field.dispose())
      material.customProgramCacheKey = () => `${source.customProgramCacheKey()}-fjord`
      material.onBeforeCompile = (shader, renderer) => {
        source.onBeforeCompile(shader, renderer)
        Object.assign(shader.uniforms, {
          stopFrame: { value: local }, field: { value: field }, fieldStart: { value: min },
          fieldSize: { value: size }, lampLevel: light.lamps,
        })
        const common = 'uniform mat4 stopFrame; varying vec3 atStop;\n'
        shader.vertexShader = common + shader.vertexShader.replace('#include <project_vertex>', `
          #include <project_vertex>
          atStop = (stopFrame * modelMatrix * vec4(transformed, 1.)).xyz;`)
        shader.fragmentShader = common + `
          uniform highp sampler3D field;
          uniform vec3 fieldStart, fieldSize;
          uniform float lampLevel;
        ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
          vec3 cell = (atStop-fieldStart)/fieldSize;
          vec4 lightField = texture(field, cell);
          vec3 toLamp = lightField.rgb*2.-1.;
          vec3 n = mat3(stopFrame)*inverseTransformDirection(normal, viewMatrix);
          vec3 eye = normalize((stopFrame*vec4(cameraPosition,1.)).xyz-atStop);
          float spot = max(0.,dot(n,toLamp));
          float sheen = pow(max(0.,dot(reflect(-eye,n),toLamp)),18.)*(1.-roughnessFactor);
          vec3 filament = mix(vec3(1.,.48,.19),vec3(1.,.68,.41),smoothstep(-11.,-6.,atStop.x));
          float gain = lampLevel*2.4*lightField.a*lightField.a;
          vec3 inset = min(cell,1.-cell);
          gain *= smoothstep(0.,.16,inset.y)*smoothstep(0.,.055,min(inset.x,inset.z));
          outgoingLight += gain*filament*(diffuseColor.rgb*(.32+.73*spot)+sheen*.37);
          outgoingLight *= 1.-.36*(1.-abs(n.y))*(1.-smoothstep(.01,.31,abs(atStop.y)));
          #include <opaque_fragment>`)
      }
      materials.set(source, material)
      return material
    }
    group.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return
      const mat = object.material
      if (mat instanceof THREE.MeshStandardMaterial && !mat.transparent) object.material = materials.get(mat) ?? lit(mat)
    })
    group.add(halos(bulbs, light.lamps))
  }
  return { pool, apply }
}
export type Pool = ReturnType<typeof fixtures>['pool']

// Unique snow/compaction masks, not repeated boot stamps in every tile.
// Keep the scanned boards and pavers visible through damp, polished patches.
export function winterFloor(s: Surfaces, wear: THREE.Texture, upper: boolean) {
  const floor = upper ? decking(s, 'z', 0xf1dbbb) : s.paving.clone()
  wear.wrapS = THREE.MirroredRepeatWrapping
  floor.roughnessMap = wear
  const finish = floor.onBeforeCompile.bind(floor)
  floor.customProgramCacheKey = () => upper ? 'storsteinen-boards' : 'tromsdalen-paving'
  floor.onBeforeCompile = (shader, renderer) => {
    finish(shader, renderer)
    shader.uniforms.aggregate = { value: s.concrete.map }
    shader.vertexShader = 'varying vec2 walkway;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      walkway = position.xz;
      ${upper ? '' : 'vMapUv = vBumpMapUv = position.xz*.49;'}
    `)
    shader.fragmentShader = 'uniform sampler2D aggregate; varying vec2 walkway;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        float cover = texture2D(roughnessMap,(walkway+vec2(26.5,8.))*.0625).r;
        float sand = texture2D(aggregate,walkway*1.38).r-.25;
        float crystal = texture2D(aggregate,walkway*3.78).r-.37;
        float powder = smoothstep(.13,.81,cover+.54*sand+.34*crystal);
        vec3 ice = vec3(.81,.86,.92)*(.72+.33*cover+.53*sand);
        diffuseColor.rgb = mix(diffuseColor.rgb*(.65+.41*cover),ice,powder);
        ${upper ? `diffuseColor.rgb *= .65+.35*smoothstep(.06,.64,min(7.96+walkway.y,25.94+walkway.x));` : ''}`)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = clamp(.44+powder*.43+sand+.16*crystal,.28,.95);`)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        normal = perturbNormalArb(-vViewPosition,normal,.29*vec2(dFdx(cover),dFdy(cover)),faceDirection);`)
  }
  return floor
}

export function snowFinish(s: Surfaces) {
  const snow = new THREE.MeshStandardMaterial({
    color: 0xe3e9f4, roughness: .93, bumpMap: s.concrete.map, bumpScale: .055,
  })
  snow.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vBumpMapUv = (position.xz + position.y*vec2(.59,.42))*.95;`)
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float granules = texture2D(bumpMap,vBumpMapUv).r;
      float grime = texture2D(bumpMap,vBumpMapUv*.44).r;
      diffuseColor.rgb *= .66+.66*granules+.53*grime;`)
  }
  return snow
}

export function drift(group: THREE.Group, snow: THREE.Material, start: [number, number], end: [number, number],
  width: number, height: number, floor = 0, skirt = .025) {
  const [x, z] = start, dx = end[0] - x, dz = end[1] - z
  const length = Math.hypot(dx, dz)
  const shape = new THREE.PlaneGeometry(length, width, Math.ceil(length * 10), Math.max(8, Math.ceil(width * 9))).rotateX(-Math.PI / 2)
  const pos = shape.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / length + .5, v = pos.getZ(i) * 2 / width
    const t = length * u + x + z
    const roll = Math.sin(.93 * t + v) + .56 * Math.sin(2.51 * t - v) + .24 * Math.sin(6.1 * t + 3 * v)
    const fleck = Math.sin(8.7 * t - 7 * v) + .71 * Math.sin(21.8 * t + v * 17)
    const side = (v + .128 * roll * (1 - v * v)) * width / 2
    const crest = Math.max(0, 1 - v * v) ** 1.39
    const h = crest * (height * (1 + .141 * roll + .034 * fleck) + skirt) * THREE.MathUtils.smoothstep(Math.min(u, 1 - u), 0, .09)
    pos.setXYZ(i, x + dx * u - dz * side / length, floor + h - skirt, z + dz * u + dx * side / length)
  }
  shape.computeVertexNormals()
  const mesh = new THREE.Mesh(shape, snow)
  mesh.receiveShadow = mesh.castShadow = true
  group.add(mesh)
}

export function coldGlass(s: Surfaces, light: TromsoLight) {
  const pane = new THREE.MeshStandardMaterial({
    color: 0xa4c5cf, metalness: .12, roughness: .16, opacity: .105, transparent: true,
    depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, envMapIntensity: 1.6,
  })
  pane.onBeforeCompile = shader => {
    shader.uniforms.polarNight = light.night
    shader.uniforms.rimeMap = { value: s.concrete.map }
    shader.vertexShader = 'varying vec2 sash;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nsash = uv;')
    shader.fragmentShader = 'varying vec2 sash; uniform float polarNight; uniform sampler2D rimeMap;\n' + shader.fragmentShader
      .replace('#include <opaque_fragment>', `
        float edge = min(sash.x,1.-sash.x);
        float grain = texture2D(rimeMap,sash*vec2(1.71,1.03)).r;
        float fog = .35+grain+.11*cos(31.*sash.x)+.14*cos(117.*sash.x);
        float rime = (1.-smoothstep(.0,.21*fog,sash.y))+.36*(1.-smoothstep(0.,.065,edge));
        float glint = 1.-abs(dot(normalize(vViewPosition),normal));
        diffuseColor.a += (.16+.5*grain)*rime+.33*glint*glint;
        outgoingLight += mix(vec3(.28,.34,.39),vec3(.031,.069,.12),polarNight)*(.76+.41*rime);
        #include <opaque_fragment>`)
  }
  return pane
}
