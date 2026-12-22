import * as THREE from 'three'
import { Architecture, loadSurfaces, wornPaving, type Surfaces } from './architecture'
import { sceneryFiles } from './assets'
import { cableSpacing, fjellheisen, hangerHeight } from './lift'
import type { TromsoLight } from './tromsoLight'
import { forecourt } from './tromsoStopsEntrance'
import { signs, type Signs } from './tromsoStopsSigns'
import { coldGlass, fixtures, snowFinish, winterFloor, type Pool } from './tromsoStopsSurfaces'
import { terrace } from './tromsoStopsTerrace'
import { tromsoVisitors } from './tromsoVisitors'

export type Stop = {
  k: Architecture, s: Surfaces, group: THREE.Group, upper: boolean, print: Signs,
  floor: THREE.Material, snow: THREE.Material, glass: THREE.Material, pool: Pool,
}

const quarter = Math.PI / 2, iron = 0x2d353b, grey = 0x737d7e, amber = 0xe9af42
const spacing = 2 * fjellheisen.offset
const berths = [0, spacing]
const platforms = [[-11.08, -1.985], [1.985, spacing - 1.985], [spacing + 1.985, 11.53]]

function guard({ k, s }: Stop, x: number, z: number, endX: number, endZ: number) {
  const n = Math.ceil(Math.hypot(endX - x, endZ - z) / 1.36)
  const posts = x === endX ? [0, .126, .578, 1] : Array.from({ length: n + 1 }, (_, i) => i / n)
  for (const t of posts) {
    const px = x + (endX - x) * t, pz = z + (endZ - z) * t
    k.box(s.steel, px, .53, pz, .053, 1.06, .053)
    k.box(s.metal, px, .023, pz, .124, .046, .124)
  }
  k.beam(iron, [x, .096, z], [endX, .096, endZ], .05, .13)
  for (const y of [.238, .568, .814, 1.05]) k.rod(s.metal, [x, y, z], [endX, y, endZ], y > 1 ? .029 : .013)
}

// Separate piers leave the descending cabins' swept volumes open underneath
// Storsteinen. The outer edge of the steel bridge on car 01 is at x=-1.97.
function landing(stop: Stop) {
  const { k, s, upper } = stop
  const front = upper ? -1 : 1
  for (const [left, right] of platforms) {
    const x = (left + right) / 2, w = right - left
    k.box(s.concrete, x, -.444, 0, w, .744, 9.82)
    k.box(s.paving, x, -.036, 0, w, .072, 9.82)
    k.box(s.steel, x, -.17, front * 4.93, w, .34, .095)
    guard(stop, Math.max(left + .12, -6.71), front * 4.35, right - .12, front * 4.35)
    if (upper) {
      k.box(s.concrete, x, -13.68, 2.61, w - .5, 26, 4.26)
      for (const offset of [-1, 1]) {
        const dx = x + offset * (w / 2 - .53)
        k.beam(grey, [dx, -8.68, 1.1], [dx, -.61, -4.1], .48, .55)
        k.box(s.steel, dx, -1.02, -.18, .32, .42, 9.4)
      }
    }
  }
  for (const lane of berths) {
    if (!upper) {
      k.box(iron, lane, -.423, 0, 3.97, .178, 9.75)
      for (const side of [-1,1]) {
        k.box(s.steel, lane+side*1.74, -.307, 0, .127, .061, 9.51)
        k.box(0x978754, lane+side*1.84, -.303, 0, .039, .067, 9.51)
      }
      for (let j=-17; j<=17; j++) {
        k.box(0x414447, lane, -.322, j*.27, 3.61, .021, .173)
      }
    }
    for (const side of [-1, 1]) {
      const x = lane + side * 2.11
      k.box(iron, lane + side * 2.01, -.11, 0, .043, .206, 9.76)
      k.box(amber, x, .004, 0, .092, .008, 8.56)
      for (let i = -10; i <= 10; i++) k.box(grey, x, .0083, .409 * i, .09, .001, .013)
      for (const end of [-1, 1]) {
        guard(stop, x, end * 1.12, x, end * 4.35)
        k.box(amber, x, .95, end * 1.12, .061, .17, .061)
      }
    }
  }
  k.box(s.metal, -2.359, .002, 0, .74, .006, 1.99)
  for (let j = 0; j < 26; j++) k.box(iron, -2.706 + j * .027, .006, 0, .012, .002, 1.966)
  for (const side of [-1, 1]) {
    k.box(amber, -2.382, .007, side * .956, .67, .009, .068)
    k.contactStrip(-2.57, .005, side * 2.68, 1.1, 3.6, Math.PI)
  }
}

function ropeWorks({ k, s, upper }: Stop) {
  const grade = Math.tan(fjellheisen.sample(new THREE.Vector3(), upper ? 1 : 0, 0))
  const line = (z: number) => hangerHeight + grade * z
  const front = upper ? -1 : 1, start = -front * 3.85, end = front * (upper ? 6.2 : 5.1)
  for (const lane of berths) {
    // Continue the actual track and haul lines into their sockets at the
    // back wall. Neither the walks nor the roof ties cross a hanger slot.
    for (const cable of [-cableSpacing, 0, cableSpacing]) {
      const x = lane + cable, y = (z: number) => line(z) - (cable ? 0 : .15)
      const tail = -front * 4.92
      k.rod(0x343835, [x, y(0), 0], [x, y(tail), tail], cable ? .038 : .022)
      if (cable) {
        for (const [a, b, r] of [[2.62, 3.41, .086], [3.37, 4.92, .124]]) {
          const z = -front * a, t = -front * b
          k.rod(s.metal, [x, y(z), z], [x, y(t), t], r, 12)
        }
      }
    }
    const wheel = -front * 3.78, hub = line(wheel) - .15 - .65 * Math.hypot(1, grade)
    k.rod(s.steel, [lane - .114, hub, wheel], [lane + .114, hub, wheel], .65, 28)
    k.rod(amber, [lane - .13, hub, wheel], [lane + .13, hub, wheel], .54, 28)
    k.rod(s.metal, [lane - .78, hub, wheel], [lane + .78, hub, wheel], .115, 14)
    for (const side of [-1, 1]) {
      const x = lane + side * 1.44
      k.box(s.steel, lane + side * .68, hub, -front * 4.25, .15, .36, 1.51)
      for (const dx of [-.28, .28]) {
        const u = x + dx
        k.beam(s.steel, [u, line(start) - 1.03, start], [u, line(end) - 1.03, end], .096, .17)
        k.rod(s.metal, [u, line(start), start], [u, line(end), end], .026)
      }
      const count = Math.ceil(Math.abs(end - start) / .33)
      for (let i = 0; i <= count; i++) {
        const z = start + (end - start) * i / count, y = line(z)
        k.box(grey, x, y - .92, z, .63, .048, .231)
        if (i % 4 === 0 || i === count) {
          for (const dx of [-.28, .28]) k.box(s.metal, x + dx, y - .5, z, .042, 1.023, .042)
        }
      }
      for (const z of [-front * 2.89, 0, front * 4.62]) {
        k.beam(s.steel, [x, line(z) - 1.21, z], [lane + side * 2.53, line(z) - 1.21, z], .133, .17)
        k.rod(grey, [x, line(z) - 1.24, z], [x, 9.56 + z * .36, z], .049)
      }
    }
  }
}

function shed({ k, s, upper, snow, glass, pool }: Stop) {
  const front = upper ? -1 : 1, back = -front * 4.94
  const tilt = -Math.atan(.36)
  k.box(s.steel, 2.32, 9.8, 0, 19.51, .42, 12, tilt)
  k.box(snow, 2.32, 10.14, 0, 19.46, .31, 11.98, tilt)
  for (const z of [-4.62, -2.89, 0, 2.89, 4.62]) {
    const y = 9.26 + z * .36
    k.box(iron, 2.32, y, z, 18.61, .53, .133)
    for (const h of [-.247, .247]) k.box(grey, 2.32, y + h, z, 18.63, .053, .41)
    if (Math.abs(z) !== 4.62) continue
    for (const x of [-6.57, -2.54, 3.6, 9.74, 11.34]) {
      if (x === 3.6 && front * z > 0) continue
      k.box(s.steel, x, y / 2, z, .237, y, .237)
      k.box(s.metal, x, .064, z, .43, .125, .43)
      for (const sign of [-1, 1]) {
        k.box(grey, x, y * .5, z + sign * .123, .34, y, .042)
        if (x + 1.46 * sign > -6.8 && x + 1.46 * sign < 11.5) {
          k.beam(s.steel, [x, y - 1.9, z], [x + sign * 1.46, y - .25, z], .17, .22)
        }
      }
    }
  }
  const peak = 9.14 + front * 4.61 * .36
  for (const side of [-1, 1]) {
    const x = 3.6 + side * 1.26
    k.rod(s.metal, [x, .12, front * 4.63], [3.6, 4.82, front * 4.63], .11, 12)
    k.rod(grey, [x, peak, front * 4.63], [3.6, 4.82, front * 4.63], .092, 12)
    k.box(s.steel, x, .121, front * 4.63, .43, .242, .42)
  }
  k.box(iron, 3.6, 4.82, front * 4.63, .58, .68, .25)
  for (const x of [3.44, 3.76]) {
    for (const y of [4.61, 5.03]) k.rod(s.metal, [x, y, 4.47 * front], [x, y, 4.79 * front], .046, 6)
  }
  const height = 9.76 + .36 * back
  k.box(s.concrete, 2.34, (height + 3.27) / 2, back, 18.38, height - 3.27, .39)
  k.box(s.concrete, 2.34, -4.84, back, 18.38, 10.58, .48)
  k.panel(glass, 2.34, 1.84, back, 18.27, 2.91)
  for (let j = 0; j <= 15; j++) k.box(iron, -6.8 + j * 1.22, 1.88, back, .084, 2.93, .23)
  for (const h of [.44, 2.67, 3.27]) k.box(s.steel, 2.34, h, back, 18.4, .092, .26)
  k.box(s.timberDark, 3.6, 1.8, back, 2.96, 3.61, .39)
  for (const x of [-6.89, 11.46]) {
    for (let j = 0; j < 42; j++) {
      const z = -5.02 + j * .245, h = 6.06 + z * .36
      k.box(s.timberDark, x, 3.63 + h / 2, z, .23, .242, h, quarter)
      k.box(upper ? 0x805639 : 0x7c332d, x, 3.63 + h / 2, z, .296, h, .061)
    }
    k.box(s.steel, x, 9.51, 0, .31, .21, 11.41, tilt)
  }
  k.box(s.concrete, 11.46, .35, 0, .29, .81, 10.18)
  k.panel(glass, 11.46, 2.21, 0, 10.21, 2.95, -quarter)
  for (let i = -4; i <= 4; i++) k.box(iron, 11.46, 2.19, i * 1.24, .28, 3.22, .106)
  for (const x of [-4.56, 3.6, 10.3]) {
    const w = x < 0 ? 3.45 : 1.86
    for (const z of [-2.34, 2.34]) {
      for (const sign of [-1, 1]) {
        const u = x + sign * w * .41
        k.rod(iron, [u, 3.64, z], [u, 9.72 + z * .36, z], .016)
      }
      k.box(s.steel, x, 3.64, z, w, .137, .24)
      k.box(s.light, x, 3.555, z, w - .16, .037, .16)
      pool(x, 3.50, z, 5.82, 6.16, .047)
    }
    for (const x of [-2.54, 9.74]) {
      const z = 4.66*front
      k.box(iron, x, 3.88, z, .47, .53, .36)
      k.box(s.light, x, 3.82, z+.188*front, .341, .206, .052)
      k.box(iron, x, 4.004, z+.23*front, .48, .041, .224)
      pool(x,3.7,z+.32*front,6.24,6.16,.176)
      for (const sign of [-1,1]) {
        k.rod(s.metal, [x+sign*.052,3.69,z], [x+sign*.052,.17,z], .023)
      }
      k.box(s.steel, x, 1.24, z, .34, .57, .34)
      for (let i=0;i<4;i++) k.box(amber, x, .27+.147*i, z, .296, .068, .311)
    }
  }
}

function scanners({ k, s, glass }: Stop) {
  for (const sign of [-1, 1]) {
    const z = sign * 1.624
    k.box(s.steel, -8.83, .13, z, 1.51, .26, .38)
    k.box(s.metal, -8.83, .593, z, 1.68, .79, .393)
    k.box(iron, -8.83, 1.01, z, 1.72, .058, .41)
    k.box(0x181f23, -9.42, 1.09, z, .431, .13, .33, 0, 0, .19)
    k.box(0x49646d, -9.437, 1.157, z, .325, .008, .264, 0, 0, .19)
    k.box(s.steel, -9.69, .825, z, .058, .203, .261)
    k.box(s.light, -9.724, .892, z, .012, .016, .182)
    k.box(0x182023, -9.723, .809, z, .023, .057, .184)
    k.panel(glass, -8.50, 1.3, z, .91, .56)
    for (const t of [-9.5, -8.16]) {
      k.box(grey, t, .55, z - sign * .2, .025, .76, .017)
      for (const y of [.242, .868]) {
        k.rod(iron, [t, y, z - sign * .203], [t, y, z - sign * .216], .014, 6)
      }
    }
    for (let i = 0; i < 6; i++) k.box(iron, -8.34, .307 + i * .028, z - sign * .198, .258, .009, .01)
    for (const x of [-11, -9.78, -7.87, -7.13]) {
      k.rod(s.metal, [x, 0, z], [x, .97, z], .035)
      k.rod(s.steel, [x, .003, z], [x, .046, z], .089)
    }
    for (const [a, b] of [[-11, -9.78], [-7.87, -7.13]]) k.rod(s.metal, [a, .966, z], [b, .966, z], .037)
    k.contactPad(-8.83, .006, z, 2.73, 1.18)
  }
}

function passage(stop: Stop) {
  const { k, s, print, upper, snow, pool, glass } = stop
  const entry = upper ? print.peak : print.base
  // Recessed glazed passage. Keep the mouths wider than the walkable aisle.
  k.box(s.timber, -9.94, 3.733, 0, 6.93, .198, 10.78)
  k.box(s.steel, -9.94, 3.91, 0, 7.09, .157, 10.98)
  k.box(snow, -9.94, 4.088, 0, 7.07, .235, 10.96)
  k.box(s.timberDark, -10.99, 3.152, 0, .22, .984, 10.4)
  k.box(iron, -11.176, 3.114, 0, .146, .85, 4.83)
  k.panel(entry, -11.252, 3.114, 0, 4.747, .798, -quarter)
  k.box(iron, -7.08, 2.933, 0, .234, .674, 3.37)
  k.panel(upper ? print.valley : print.peak, -7.204, 2.93, 0, 3.29, .616, -quarter)
  k.panel(upper ? print.terrace : print.valley, -6.955, 2.93, 0, 3.29, .616, quarter)
  k.box(s.steel, -7.08, 3.463, 0, .25, .411, 3.44)
  for (const sign of [-1, 1]) {
    const side = sign * 3.434
    k.box(s.timberDark, -7.08, 1.855, side, .255, 3.71, 3.51)
    k.box(s.timberDark, -9.05, 1.81, sign * 5.09, 4.02, 3.62, .16)
    for (const x of [-11.01, -7.08]) {
      k.box(s.timber, x, 1.815, sign * 1.748, .243, 3.63, .226)
      k.box(s.steel, x, .156, sign * 1.748, .259, .312, .244)
    }
    const z = sign * 1.948
    k.box(s.timberDark, -9.05, .413, z, 4.02, .826, .125)
    k.box(s.timberDark, -9.05, 3.211, z, 4.02, .89, .125)
    k.panel(glass, -9.05, 1.797, z, 4.01, 2.03)
    for (const x of [-10.87, -9.55, -8.39, -7.22]) k.box(s.steel, x, 1.84, z, .079, 2.08, .162)
    for (const h of [.835, 2.795]) k.box(s.timber, -9.05, h, z, 3.98, .081, .208)
    k.box(s.light, -9.05, 3.62, sign * 1.22, 3.72, .034, .09)
    pool(-9.05, 3.49, sign * 1.22, 5.6, 5.3, .041)
    k.box(s.steel, -11.07, 1.32, sign * 1.637, .196, 2.64, .048)
    k.contactStrip(-11.45, .01, side, .81, 3.66, Math.PI)
    k.contactStrip(-6.487, .005, side, 1.03, 3.58)
    k.contactStrip(-8.87, .005, z - sign * .27, .54, 4.21, sign * quarter)
    for (const dz of [.79, 3.55]) {
      const z = dz * sign
      k.rod(iron, [-12.19, 3.57, z], [-12.19, 3.64, z], .148, 16)
      k.rod(s.light, [-12.19, 3.558, z], [-12.19, 3.577, z], .112, 16)
      pool(-12.19, 3.50, z, 4.63, 5.42, .055)
    }
  }
  k.rod(s.steel, [-6.99, 2.22, -2.71], [-6.849, 2.22, -2.71], .306, 32)
  k.panel(print.clock.material, -6.844, 2.22, -2.71, .56, .56, quarter)
  k.box(s.metal, -11.055, .003, 0, .16, .006, 3.26)
  k.box(iron, -10.356, .005, 0, 1.35, .01, 2.55)
  for (let i = 0; i < 31; i++) k.box(grey, -10.977 + i * .042, .011, 0, .016, .006, 2.54)
  scanners(stop)
}

export async function detailedStops(light: TromsoLight, roots: THREE.Group[]) {
  const files = sceneryFiles('tromso/stops')
  const [s, cast, approach, rooftop, map] = await Promise.all([
    loadSurfaces(), tromsoVisitors(), files.photo('approach.webp', 8), files.photo('terrace.webp', 8),
    files.photo('island.webp'),
  ])
  s.timberDark.color.setHex(0xb28c77)
  s.metal.metalness = .56
  s.steel.metalness = .47
  s.light.color.setHex(0xffe4b3)
  wornPaving(s)
  const glass = coldGlass(s, light), snow = snowFinish(s), print = signs(map.image)
  map.dispose()
  const halls = roots.map((root, i) => {
    const upper = i === 1, k = new Architecture(), group = new THREE.Group()
    const people = upper ? cast.upper : cast.lower
    const floor = winterFloor(s, upper ? rooftop : approach, upper)
    const { pool, apply } = fixtures(light)
    const stop = { upper, k, group, s, print, glass, snow, floor, pool }
    landing(stop)
    ropeWorks(stop)
    shed(stop)
    passage(stop)
    if (upper) terrace(stop, light.time)
    else forecourt(stop)
    group.add(k.finish(), people.group)
    group.visible = false
    apply(group, root)
    return { group, people }
  })
  return { halls, riders: cast.riders, clock: print.clock }
}
