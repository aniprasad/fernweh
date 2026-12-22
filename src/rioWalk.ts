import { rioLower, rioUpper } from './lift.ts'

type Point = [x: number, z: number]

// The two boarding aisles meet one straight promenade at an angle. Use the
// same frame for its railings, floor, camera and walkable openings.
const aisle = 30
const start = rioLower.top.clone().addScaledVector(rioLower.right, -aisle)
const end = rioUpper.bottom.clone().addScaledVector(rioUpper.right, -aisle)
const heading = Math.atan2(end.x - start.x, end.z - start.z)
const length = Math.hypot(end.x - start.x, end.z - start.z)
const edge = 2.8
const lookout = 75
const outside = -5.65
const extension = -14.55

function entrance(angle: number, offset: number) {
  const c = Math.cos(angle), s = Math.sin(angle)
  return {
    angle, offset,
    along(x: number, z = 0) { return offset + (s * x + z) / c },
    toDeck(x: number, z: number): Point {
      return [c * (x + aisle) - s * z, offset + s * (x + aisle) + c * z]
    },
    toCar(x: number, z: number): Point {
      return [c * x + s * (z - offset) - aisle, c * (z - offset) - s * x]
    },
  }
}

const west = entrance(heading - rioLower.heading, 0)
const east = entrance(heading - rioUpper.heading, length)
export const urcaDeck = {
  start, heading, length, edge, lookout, outside, extension,
  from: (upper: boolean) => upper ? east : west,
  height(z: number) {
    const ramp = Math.max(0, Math.min(1, (z - 86) / 54))
    return start.y + (end.y - start.y) * ramp
  },
}

export function moveOnDeck(upper: boolean, current: Point, x: number, z: number) {
  const frame = urcaDeck.from(upper)
  let [across, along] = frame.toDeck(x, z)
  along = Math.max(-9, Math.min(length + 9, along))
  if (across > edge) {
    const hall = along > length / 2
    const [, aisleZ] = urcaDeck.from(hall).toCar(across, along)
    if (Math.abs(aisleZ) <= 1.15) return { x, z, hall }
    across = edge
  }
  if (current[0] < outside && Math.abs(along - lookout) > 7) along = current[1]
  across = Math.max(Math.abs(along - lookout) <= 7 ? extension : outside, across)
  const [nextX, nextZ] = frame.toCar(across, along)
  return { x: nextX, z: nextZ }
}

export function summitRise(x: number) {
  return Math.max(0, Math.min(3, (-x - 11) / 8))
}

// The municipal blocks and forest billboards predate the walkable floors.
// Clear their footprints, not the whole summit behind the promenade.
export function overlapsStation(x: number, z: number, radius: number) {
  if (x < -810 || x > 432 || z < -102 || z > 727) return false
  if (z > 575) return Math.hypot(x + 713, z - 642) < 24 + radius
  if (x > 280) return Math.hypot(x - 361, z + 28) < 32 + radius
  if (x < -600 || x > -280 || z < 65 || z > 280) return false
  if (Math.hypot(x + 514, z - 196) < 22 + radius || Math.hypot(x + 353, z - 129) < 22 + radius) return true
  const dx = x - start.x, dz = z - start.z
  const along = dx * Math.sin(heading) + dz * Math.cos(heading)
  const across = dx * Math.cos(heading) - dz * Math.sin(heading)
  const outer = Math.abs(along - lookout) < 10 + radius ? extension - 1 : outside - 1
  return along >= -10 - radius && along <= length + 10 + radius && across > outer - radius && across < 17 + radius
}
