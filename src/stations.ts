import * as THREE from 'three'
import { Architecture, loadSurfaces, wornPaving, type Surfaces } from './architecture'
import { sceneryFiles } from './assets'
import { perchedChough } from './birds'
import type { Journey } from './journey'
import { placeStation } from './lift'
import { createMaennlichen } from './maennlichen'
import { createWengen, villageGreen } from './wengen'
import { loadVisitors } from './visitors'
import { footpaths, hikingPaths } from './walkers'

// The same six-course stone scan runs through both halls. Lay it in station
// metres so the joints and the paler, worn aisle continue across slab boundaries.
function platformStone(s: Surfaces) {
  wornPaving(s)
  const floor = s.paving
  floor.bumpScale = .012
  const finish = floor.onBeforeCompile.bind(floor)
  floor.customProgramCacheKey = () => 'wengen-platform'
  floor.onBeforeCompile = (shader, renderer) => {
    finish(shader, renderer)
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      if (normal.y > .9) {
        vMapUv = (position.xz + vec2(10.,0.)) / vec2(2.7,-2.88);
        vBumpMapUv = vRoughnessMapUv = vMapUv;
      }`)
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 block = vMapUv * vec2(3.,6.);
      block.x += .5*mod(floor(block.y),2.);
      float fleck = fract(dot(floor(block),vec2(.38197,.71413)));
      vec2 gap = abs(fract(block+.5)-.5)*vec2(.9,.48);
      float seam = min(gap.x,gap.y);
      float pixel = max(.001,length(fwidth(vArchPos.xz)));
      float bevel = 1.-smoothstep(.001,.006+pixel,seam);
      float approach = 1.-smoothstep(-2.5,-2.,vArchPos.x);
      float outer = smoothstep(1.44-pixel,1.44+pixel,abs(vArchPos.z));
      vec3 stone = mix(vec3(1.06,1.045,1.),vec3(.66,.71,.77),outer);
      stone *= (.85+.3*fleck)*(1.-.68*bevel/(1.+pixel*72.));
      diffuseColor.rgb *= mix(vec3(1.),stone,approach*max(0.,vArchNorm.y));`)
  }
}

function villageSpruces(atlas: THREE.Texture, planting: ArrayBuffer) {
  const kit = new Architecture()
  const grove = new THREE.Group()
  const foliage = new THREE.MeshStandardMaterial({
    map: atlas, vertexColors: true, roughness: .84, envMapIntensity: .62,
    emissiveMap: atlas, emissive: 0x526648, emissiveIntensity: .55,
    alphaTest: .34, alphaToCoverage: true, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide,
  })
  const data = new Int16Array(planting)
  if (!data.length || data.length%4) throw new Error('Invalid village planting.')
  const trees = Array.from({length:data.length/4}, (_,i) =>
    Array.from(data.subarray(i*4,i*4+4),cm=>cm*.01))
  let seed = 1283
  const random = () => (seed = Math.imul(seed,1664525) + 1013904223 >>> 0) / 4294967296
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = []
  const flex: number[] = [], starts = [0]
  for (const [x, z, height, ground] of trees) {
    for (let k = 0; k < 4; k++) {
      kit.rod(k ? 0x493526 : 0x594433, [x, ground + (k ? height*k*.25 : -1), z],
        [x, ground + height*(k+1)*.25, z], height*(.014-.0039*k))
    }
    // A loose spiral of arching, drooping limbs with an upturned leader.
    // Each spray folds along its midrib, rather than pivoting to face the viewer.
    const layers = 14 + Math.round(height*.81)
    const spread = height*(.215+random()*.043)
    for (let layer = 0; layer < layers; layer++) {
      const h = .16 + .81*layer/(layers-1)
      const arms = 5 + Math.floor(random()*3)
      const reach = spread * ((1-h)/.84)**.75 * (.9+.18*Math.sin(h*Math.PI))
      for (let arm = 0; arm < arms; arm++) {
        const a = layer*2.39996 + (arm+random()*.45)*Math.PI*2/arms
        const c = Math.cos(a), s = Math.sin(a)
        const length = reach*(.74+.41*random())
        const width = length*(.34+.18*random())
        const pitch = -.39+.49*h+.17*(random()-.5)
        const twist = (random()-.5)*.68
        const bow = .069+.094*random()
        const start = ground + height*(h+.019*(random()-.5))
        const tint = .83+.30*random(), col = Math.floor(random()*4)
        const joint = flex.length+4
        for (const t of [0,.48,.79,1]) {
          const v = positions.length/3
          const y = start + length*(pitch*t - bow*Math.sin(t*Math.PI))
          for (const side of [-1,0,1]) {
            const offset = width*(side+twist*t*t)
            positions.push(x+length*t*c-s*offset, y-width*(.42*Math.abs(side)+side*twist), z+length*t*s+c*offset)
            uv.push((col+.5+side*.493)*.25,(.992-.985*t)*.5)
            const light = tint*(.31+.58*t+.32*h)
            colors.push(light*.73,light,light*1.07)
            flex.push(t*(.34+.66*h)*(.79+twist))
          }
          if (t) for (const j of [v,v+1]) indices.push(j-3,j-2,j, j-2,j+1,j)
        }
        // Older side shoots hang like a fringe below the main branch.
        if (h > .86 || random() < .17) continue
        const v = flex.length, curtain = length*(.18+.25*random())
        for (const t of [0,1]) for (const side of [-1,1]) {
          const offset = curtain*(side*.44+twist*t)
          positions.push(positions[joint*3]+curtain*c*t*.64-s*offset,
            positions[joint*3+1]-t*curtain,positions[joint*3+2]+curtain*s*t*.64+c*offset)
          uv.push(((col+1)%4+.5+side*.493)*.25,(.992-.985*t)*.5)
          const light = tint*(.36+.21*t+.23*h)
          colors.push(.69*light,light,1.16*light)
          flex.push(flex[joint]+t*.16)
        }
        indices.push(v,v+1,v+2, v+2,v+1,v+3)
      }
    }
    starts.push(flex.length)
  }
  const geometry = new THREE.BufferGeometry()
  const vertices = new THREE.Float32BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', vertices)
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const crowns = new THREE.Mesh(geometry, foliage)
  crowns.castShadow = crowns.receiveShadow = true
  grove.add(kit.finish(), crowns)
  let lastTime = -1
  return {
    grove,
    update(time: number) {
      if (lastTime === time) return
      lastTime = time
      // Keep the alpha-tested shadow and the moving branch tips coincident.
      trees.forEach(([x, z, height], i) => {
        const drift = height * (.009 * Math.sin(time * .67 + z * .1) + .004 * Math.sin(time * 1.57 + x))
        for (let v = starts[i]; v < starts[i+1]; v++) {
          const d = drift*flex[v]
          vertices.setX(v, positions[v*3] + d*.27)
          vertices.setZ(v, positions[v*3+2] - d)
        }
      })
      vertices.needsUpdate = true
    },
  }
}

// The last visible stretch of the Holenstein gondola, across the ridge from
// the lookout. The terminal hides the turnaround, the hillside hides the far end.
function gondolas(s: Surfaces) {
  const line = new THREE.Group()
  const terminal = new Architecture()
  const offsets = [0, 27, 43, 173, 340]
  const heights = [0, -1.2, -4, -49, -117]
  const span = offsets[offsets.length - 1]
  function height(z: number) {
    const i = offsets.findIndex(end => end >= z)
    if (i <= 0) return 0
    const along = (z - offsets[i - 1]) / (offsets[i] - offsets[i - 1])
    return THREE.MathUtils.lerp(heights[i - 1], heights[i], along) - (i > 2 ? 13 : .4) * along * (1 - along)
  }
  terminal.box(s.concrete, 0, -5, 0, 14, 10, 23)
  terminal.box(s.steel, 0, 2.7, -2, 14, 5.4, 18)
  terminal.box(s.metal, 0, 6.1, 0, 15, 1.5, 24)
  terminal.box(0x2e464d, 0, 3.7, -.8, 14.3, 2.9, 18)
  for (let i = 1; i < offsets.length - 1; i++) {
    const z = offsets[i]
    const y = height(z) + 4.5
    terminal.rod(s.steel, [0, y - 23, z], [0, y, z], .46)
    terminal.box(s.metal, 0, y, z, 7, .5, 1.7)
  }
  for (const x of [-2.6, 2.6]) {
    for (let z = 0; z < span; z += 4) {
      const end = Math.min(z + 4, span)
      terminal.rod(s.steel, [x, height(z) + 4.7, z], [x, height(end) + 4.7, end], .055)
    }
  }
  line.add(terminal.finish())
  line.position.set(932.6, 2225, -240.2)
  line.rotation.y = Math.atan2(.924, -.383)

  const pod = new Architecture()
  pod.box(s.metal, 0, .22, 0, 2.4, .44, 2.28)
  pod.box(0x203239, 0, 1.32, 0, 2.48, 1.8, 2.34)
  pod.box(s.metal, 0, 2.3, 0, 2.4, .24, 2.3)
  pod.rod(s.steel, [0, 2.4, 0], [0, 4.7, 0], .085)
  const template = pod.finish()
  const cabins = Array.from({ length: 16 }, () => template.clone())
  line.add(...cabins)
  return {
    line,
    update(clock: number) {
      cabins.forEach((car, index) => {
        const direction = index % 2 ? -1 : 1
        const t = (Math.floor(index / 2) / 8 + clock * 5 / span) % 1
        const z = (direction === 1 ? t : 1 - t) * span
        car.position.set(direction * 2.6, height(z), z)
      })
    },
  }
}

export async function createStations(spruce: THREE.Texture, passing: THREE.Group) {
  const { photo, binary } = sceneryFiles('wengen')
  const [surfaces, boxes, planting, { place }] = await Promise.all([
    loadSurfaces(), photo('planters.webp',4), binary('spruces.bin'),
    loadVisitors('wengen',{
      parka:'f004', fleece:'f012', cardigan:'f017', vest:'m009', shell:'m022', runner:'m024',
    }),
  ])
  platformStone(surfaces)
  surfaces.glass.opacity = .155
  const lower = createWengen(surfaces,boxes)
  const atlas = spruce.clone()
  atlas.colorSpace = THREE.SRGBColorSpace
  const spruces = villageSpruces(atlas,planting)
  const chough = perchedChough()
  lower.group.add(spruces.grove, chough.body)
  const upper = createMaennlichen(surfaces)
  const nearby = gondolas(surfaces)
  placeStation(lower.group, 'Wengen')
  placeStation(upper.group, 'Männlichen')
  const rust = 0xaa4d2c, pine = 0x284d4f, marine = 0x34435c
  // Local paths stay off the passenger floor: behind the kiosk, across
  // the tracks and along the recessed edge of the lookout.
  const [queue] = footpaths([
    [-15.25,0,6.03], [-13.18,0,6.19], [-11.82,0,5.94], [-11.37,0,5.14], [-11.31,0,3.71], [-10.92,0,3.58],
  ], 1.03, 1.2)
  const [island] = footpaths([
    [3.82,.015,6.12], [3.64,.015,1.24], [3.78,.015,-3.22], [3.06,0,-5.57], [.37,0,-5.84],
  ], 1.08, -4)
  const [rim] = footpaths([[-25.96,0,-2.48],[-25.96,0,-5.17]], .78, 3.1)
  const village = place([
    ['fleece','bench',-16.18,.006,-5.18,0,4.91,1.016],
    ['parka','watch',-11.14,0,-3.26,1.51,1.7,.969],
    ['shell','listen',-11.18,0,2.87,1.72,9.1,1.019,rust],
    ['cardigan','talk',-9.38,0,3.04,-1.48,5.13,.964],
    {person:'runner',walk:queue,scale:.961},
    {person:'shell',walk:island,scale:.965},
    ['vest','watch',-4.87,0,3.32,1.92,12.06,.975,marine],
  ])
  const lookout = place([
    ['shell','watch',4.06,0,-.35,-1.85,7.18],
    ['cardigan','bench',-6.55,0,3.17,Math.PI,21.13],
    ['parka','bench',-25.02,0,3.47,-Math.PI/2,9.32],
    {person:'runner',walk:rim,scale:.99},
    ['vest','picture',-34.26,0,4.43,-1.95,2.17,.99,rust],
    ['fleece','listen',-35.69,0,3.53,-1.29,16.17,.957,pine],
  ])
  lower.group.add(village.group)
  upper.group.add(lookout.group)
  const { high, low } = hikingPaths()
  const hikers = place([
    {person:'runner',walk:high[0],pack:marine},
    {person:'shell',walk:high[1],scale:.96,pack:rust},
    {person:'vest',walk:low[0],pack:pine},
    {person:'fleece',walk:low[1],scale:.948,pack:marine},
  ])
  const passengers = place([
    ['runner','watch',-1.09,.01,-1.72,-1.86,3.7,.985,marine],
    ['parka','listen',-1.12,.01,.74,-1.13,6.7,.957],
    ['vest','picture',-1.01,.01,2.04,-1.80,12.4],
    ['fleece','phone',.37,.01,-1.91,2.22,3.31,.96],
    ['shell','talk',1.12,.01,-.49,.26,12.03,1.02],
    ['cardigan','listen',1.04,.01,.64,-2.83,9.68],
  ])
  passing.add(passengers.group)
  const group = new THREE.Group()
  group.add(lower.group, upper.group, nearby.line, hikers.group, villageGreen())
  return {
    group,
    update(trip: Journey, sway: boolean, eye: THREE.Vector3) {
      group.visible = !trip.quick
      passengers.group.visible = !trip.quick && passing.position.distanceToSquared(eye) < 100**2
      if (trip.quick) return
      const fraction = trip.fraction
      const time = sway ? trip.clock : 0
      if (passengers.group.visible) passengers.update(time,eye)
      hikers.update(time,eye)
      // Don't sample local footpaths mid-flight. The 200 m approach
      // includes the visitors' individual 185 m visibility cutoff.
      village.group.visible = fraction < .12
      lookout.group.visible = fraction > .88
      if (village.group.visible) village.update(time,eye)
      if (lookout.group.visible) lookout.update(time,eye)
      const nearWengen = fraction < .08
      chough.body.visible = nearWengen
      if (nearWengen) {
        lower.update(trip.stationSeconds, time)
        spruces.update(time)
        chough.update(time)
      }
      if (fraction > .93) upper.update(time)
      nearby.line.visible = fraction > .7
      if (nearby.line.visible) nearby.update(time)
    },
  }
}
