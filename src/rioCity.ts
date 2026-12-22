import * as THREE from 'three'
import { Architecture } from './architecture'
import { rioHazeGlsl } from './rioLand'
import { overlapsStation } from './rioWalk'

type Elevation = (x: number, z: number) => number

// Keep individual balcony lines out of the distance, where they would shimmer.
const facades = `
  ${rioHazeGlsl}
  varying vec3 wall, size, at;
  varying vec2 panel;
  varying float seed;

  float band(float coord, float width, float footprint) {
    float distance = abs(fract(coord) - .5);
    float halfPixel = max(.01, .5 * footprint);
    float stripe = 1. - smoothstep(.5 * width - halfPixel, .5 * width + halfPixel, distance);
    return mix(stripe, width, smoothstep(.32, .93, footprint));
  }

  void main() {
    vec2 grid = panel * max(vec2(1.), floor(size.xy / vec2(3.,3.12)));
    vec2 footprint = fwidth(grid);
    vec3 normal = wall;
    float color = fract(seed * 13.31);
    float glaze = fract(seed * 112.65);
    float tile = step(size.y, 14.) * step(.33, color);
    vec3 plaster = mix(vec3(.48,.525,.56), vec3(1.,.96,.855), .16+.84*color);
    if (size.y < 18. && glaze > .65) plaster *= vec3(1.18,.83,.66);
    if (glaze < .19) plaster *= vec3(.74,.94,1.03);
    float opening = band(grid.y,.55,footprint.y);
    float panes = opening * band(grid.x,.63,footprint.x);
    float balcony = band(grid.y+.24,.155,footprint.y);
    float ao;
    vec3 albedo;
    if (wall.y > .5) {
      vec2 edge = min(panel,1.-panel) * size.xz;
      float parapet = 1.-smoothstep(.15,.62,min(edge.x,edge.y));
      vec3 stone = mix(vec3(.43,.46,.475),vec3(.82,.785,.70),seed);
      vec3 terracotta = mix(vec3(.48,.25,.156),vec3(.76,.429,.265),glaze);
      albedo = mix(mix(stone, plaster, parapet), terracotta, tile);
      float ridge = min(edge.x,edge.y);
      normal = normalize(wall + tile * vec3(.33*sign(panel.x-.5)*step(edge.x,edge.y),
                                             0.,.33*sign(panel.y-.5)*step(edge.y,edge.x)));
      vec2 hut = abs(panel - vec2(.31 + seed*.34, .35 + glaze*.24)) * size.xz;
      float equipment = max(hut.x-1.9,hut.y-2.4);
      float roofDetail = smoothstep(1.6,2.6,ridge) * (1.-tile);
      albedo *= 1. - .51*roofDetail*smoothstep(-.3,.15,equipment)*(1.-smoothstep(.5,1.8,equipment));
      albedo += vec3(.18,.155,.11) * roofDetail * (1.-smoothstep(-.4,.1,equipment));
      ao = .92 + .08*parapet;
    } else {
      vec3 glass = mix(vec3(.115,.176,.201),vec3(.39,.52,.595),glaze);
      float ribbon = step(18., size.y) * step(.54, seed);
      float nearby = 1. - smoothstep(.5,1.25,max(footprint.x,footprint.y));
      float shutter = fract(dot(floor(grid),vec2(.327,.658)) + seed*532.7);
      glass += nearby * (smoothstep(.76,.91,shutter)*.28 - .058);
      albedo = mix(plaster, glass, .88*mix(panes,opening,ribbon));
      albedo += vec3(.13,.11,.082) * balcony * ribbon;
      ao = (.415 + .585 * smoothstep(.10,.84,panel.y)) * (.92 + .14*seed);
    }
    float light = max(0., dot(normal,sunDir));
    float side = .185 * dot(normal, vec3(.36, .25, .71));
    vec3 rgb = albedo * (vec3(.54,.577,.61) + side + light*vec3(.91,.735,.51)) * ao;
    gl_FragColor = vec4(rioAerial(rgb,at),1.);
  }
`

export function neighborhoods(data: ArrayBuffer, elevation: Elevation, sun: THREE.Vector3) {
  if (!data.byteLength || data.byteLength % 8) throw new Error('Invalid Rio building data.')
  const group = new THREE.Group()
  const box = new THREE.BoxGeometry()
  const surface = new THREE.ShaderMaterial({
    uniforms: { sunDir: { value: sun } },
    vertexShader: `
      varying vec3 wall, size, at;
      varying vec2 panel;
      varying float seed;
      void main() {
        panel = uv;
        size = vec3(length(instanceMatrix[0].xyz), instanceMatrix[1].y, length(instanceMatrix[2].xyz));
        if (abs(normal.x) > .5) size.x = size.z;
        wall = normalize(mat3(instanceMatrix)*normal);
        at = (instanceMatrix * vec4(position,1.)).xyz;
        seed = fract(dot(instanceMatrix[3].xz, vec2(.17921,.07381)));
        gl_Position = projectionMatrix * viewMatrix * vec4(at,1.);
      }`,
    fragmentShader: facades,
  })
  const view = new DataView(data)
  const sectors = Array.from({ length: 48 }, () => [] as number[])
  for (let i = 0; i < data.byteLength; i += 8) {
    const x = view.getInt16(i, true), z = view.getInt16(i + 2, true)
    const angle = Math.atan2(z, x) + Math.PI
    const radius = Math.hypot(x,z)
    const ring = radius < 1400 ? 0 : radius < 3600 ? 1 : radius < 6800 ? 2 : 3
    sectors[12*ring + Math.floor(angle * 6 / Math.PI) % 12].push(i)
  }

  const block = new THREE.Object3D()
  for (const indices of sectors) {
    if (!indices.length) continue
    const buildings = new THREE.InstancedMesh(box, surface, indices.length)
    buildings.count = 0
    for (const offset of indices) {
      const x = view.getInt16(offset, true), z = view.getInt16(offset + 2, true)
      const y = elevation(x, z)
      if (y <= .5 || y > 225 || (x > -416 && x < 640 && Math.abs(z) < 250 && y > 80)) continue
      const width = view.getUint8(offset + 4) / 2, depth = view.getUint8(offset + 5) / 2
      const height = view.getUint8(offset + 7)
      if (!width || !depth || !height) throw new Error('Invalid Rio building dimensions.')
      if (overlapsStation(x, z, Math.hypot(width, depth) / 2)) continue
      // IPP has several overlapping roof levels here. The plaza builds
      // the two facades once, rather than drawing coincident box faces.
      if (Math.hypot(x+642,z-665) < 30 || Math.hypot(x+762,z-562) < 12) continue
      const sink = Math.min(14, 1 + .095 * depth + .09 * y)
      block.rotation.y = -view.getUint8(offset + 6) * Math.PI / 256
      block.position.set(x, y + (height - sink) * .5, z)
      block.scale.set(width, height + sink, depth)
      block.updateMatrix()
      buildings.setMatrixAt(buildings.count++, block.matrix)
    }

    if (buildings.count) group.add(buildings)
  }
  group.name = 'Guanabara neighborhoods'
  return group
}

// At the standard field of view this far skyline detail spans only a few
// pixels. Anchor the plinth on the crest, not on a fixed sea-level plane.
export function corcovado(elevation: Elevation) {
  const ridge = new THREE.Vector3(-5240, 0, 238)
  for (let x = -5350; x < -5120; x += 6) {
    for (let z = 134; z < 338; z += 6) {
      const y = elevation(x,z)
      if (y > ridge.y) ridge.set(x,y,z)
    }
  }
  const kit = new Architecture()
  const stone = 0xd2d2c3
  kit.box(0x998e7c, 0,-3,0, 19,10,16)
  kit.box(0x696961, 0,4,0, 10,9,10)
  kit.rod(stone, [0,8,0], [0,30,0], 3.15)
  kit.rod(stone, [0,30,0], [0,38,0], 1.85)
  for (const s of [-1,1]) kit.beam(stone, [0,29,0],[0,30,14*s], 3.1, 3.5)
  const landmark = kit.finish()
  landmark.position.copy(ridge)
  landmark.name = 'Corcovado'
  return landmark
}
