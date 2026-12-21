import * as THREE from 'three'
import { Architecture, loadSurfaces, type Surfaces } from './architecture'
import { perchedChough } from './birds'
import type { Journey } from './journey'
import { placeStation } from './lift'
import { createMaennlichen } from './maennlichen'
import { createWengen } from './wengen'
import { walkers } from './walkers'

function villageSpruces(atlas: THREE.Texture) {
  const kit = new Architecture()
  const grove = new THREE.Group()
  // Three intersecting crowns keep the silhouette when walking around a tree.
  const foliage = new THREE.MeshLambertMaterial({
    map: atlas, color: 0xdaf5c6, alphaTest: .42, side: THREE.DoubleSide,
  })
  const trees = [
    [-35, -12, 11], [-34, -8, 6], [-13, -14, 13], [-11, -17, 8],
    [6, -17, 10], [17, -14, 12], [17, 9, 12], [-12, 15, 11],
    [5, 17, 10], [-35, 16, 14], [-16, 13, 7], [-37, -6, 9],
  ]
  const positions: number[] = []
  const uv = []
  const indices = []
  for (const [i, [x, z, height]] of trees.entries()) {
    const ground = x > 0 || z >= 15 ? -2.4 : -1
    kit.rod(0x4c3928, [x, ground - 1, z], [x, ground + height * .85, z], height * .013)
    for (let j = 0; j < 3; j++) {
      const a = (i + j * Math.PI) / 3
      const dx = Math.sin(a) * height * .255
      const dz = Math.cos(a) * height * .255
      const v = positions.length / 3
      const u = ((i + j) % 4) / 4
      for (const y of [ground, ground + height]) {
        positions.push(x - dx, y, z - dz, x + dx, y, z + dz)
      }
      uv.push(u, 1, u + .25, 1, u, 0, u + .25, 0)
      indices.push(v, v + 1, v + 2, v + 2, v + 1, v + 3)
    }
  }
  const geometry = new THREE.BufferGeometry()
  const vertices = new THREE.Float32BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', vertices)
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const crowns = new THREE.Mesh(geometry, foliage)
  crowns.castShadow = true
  grove.add(kit.finish(), crowns)
  return {
    grove,
    update(time: number) {
      // Only the six upper vertices per crown move. The same geometry
      // casts the shadow, so the dappled light follows the branches.
      trees.forEach(([x, z, height], i) => {
        const drift = height * (.009 * Math.sin(time * .67 + z * .1) + .004 * Math.sin(time * 1.57 + x))
        for (let v = i * 12; v < (i + 1) * 12; v++) {
          if (v % 4 >= 2) {
            vertices.setX(v, positions[v * 3] + drift * .27)
            vertices.setZ(v, positions[v * 3 + 2] - drift)
          }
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

export async function createStations(spruce: THREE.Texture) {
  const surfaces = await loadSurfaces()
  const lower = createWengen(surfaces)
  const atlas = spruce.clone()
  atlas.colorSpace = THREE.SRGBColorSpace
  const spruces = villageSpruces(atlas)
  const chough = perchedChough()
  lower.group.add(spruces.grove, chough.body)
  const upper = createMaennlichen(surfaces)
  const nearby = gondolas(surfaces)
  const hikers = walkers()
  placeStation(lower.group, 'Wengen')
  placeStation(upper.group, 'Männlichen')
  const group = new THREE.Group()
  group.add(lower.group, upper.group, nearby.line, hikers.group)
  return {
    group,
    update(trip: Journey, sway: boolean) {
      const fraction = trip.fraction
      const time = sway ? trip.clock : 0
      hikers.update(time, fraction)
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
