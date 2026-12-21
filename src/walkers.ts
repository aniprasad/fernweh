import * as THREE from 'three'

type Site = [east: number, elevation: number, south: number]

// Footpaths traced on SWISSIMAGE, with elevations sampled on the rendered
// terrain. Both paths are outside the playable station and cabin floors.
const ridge: Site[] = [
  [861, 2221.98, -418], [862.5, 2222, -416.5], [865.25, 2221.83, -413.75],
  [866.75, 2221.83, -412.25], [869, 2222, -410], [869.83, 2222.12, -407.25],
  [872, 2222.12, -400], [872.55, 2222.09, -398], [875.6, 2221.28, -387],
  [876.08, 2221.14, -385], [878.98, 2220.9, -373], [880.61, 2220.48, -366.25],
  [881.4, 2220.5, -363], [885, 2220.74, -347], [886.01, 2221.06, -342.5],
  [886.8, 2221.19, -339], [887.29, 2221.29, -336.75], [888.48, 2221.71, -331.25],
  [890.7, 2222.73, -321], [891.7, 2223.04, -316], [892.7, 2223.24, -311],
]
const village: Site[] = [
  [-689, 1282.5, 263], [-689, 1281.48, 268], [-688.75, 1281.24, 269],
  [-687, 1280, 276], [-685, 1279.42, 280], [-683.5, 1279.2, 283],
  [-682.5, 1278.97, 285], [-682, 1278.95, 286], [-679.85, 1278.7, 290],
  [-678.5, 1278.7, 292.5], [-675.67, 1278.47, 297.75], [-675, 1278.5, 299],
  [-672.54, 1278.3, 303], [-667, 1278.15, 312],
]

export function trail(samples: Site[], pace: number, start: number, jackets: [number, number], sun: [number, number] = [9, 5]) {
  const path = new THREE.CatmullRomCurve3(samples.map(p => new THREE.Vector3(...p)))
  const towardSun = new THREE.Vector2(...sun).normalize().multiplyScalar(.6)
  const length = path.getLength()
  const duration = length / pace + 1
  const group = new THREE.Group()
  const people = new THREE.InstancedMesh(new THREE.SphereGeometry(.5, 8, 6),
    new THREE.MeshLambertMaterial(), jackets.length * 16)
  const shadows = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x151b28, transparent: true, opacity: .38, depthWrite: false }), jackets.length)
  for (const mesh of [people, shadows]) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.boundingSphere = new THREE.Sphere().setFromPoints(path.points)
    mesh.boundingSphere.radius += 2
    group.add(mesh)
  }
  const body = new THREE.Object3D()
  const part = new THREE.Object3D()
  const color = new THREE.Color()
  const point = new THREE.Vector3()
  const tangent = new THREE.Vector3()
  let count = 0
  let painted = false

  function piece(tint: number, x: number, y: number, z: number, w: number, h: number, d: number, pitch = 0) {
    part.position.set(x, y, z)
    part.scale.set(w, h, d)
    part.rotation.set(pitch, 0, 0)
    part.updateMatrix()
    people.setMatrixAt(count, part.matrix.premultiply(body.matrix))
    if (!painted) people.setColorAt(count, color.setHex(tint))
    count++
  }

  function update(time: number) {
    count = 0
    jackets.forEach((jacket, i) => {
      // Ease into a rest at each junction, then turn before heading back.
      const t = (time + start + 3.6 * i) % (2 * (duration + 9))
      const back = t >= duration + 9
      const leg = back ? t - duration - 9 : t
      const speed = Math.max(0, Math.min(leg, 1, duration - leg))
      const travel = leg < 1 ? pace * leg * leg / 2 : leg > duration - 1
        ? length - pace * speed * speed / 2 : pace * (leg - .5)
      const u = back ? 1 - travel / length : travel / length
      path.getPointAt(u, point)
      path.getTangentAt(u, tangent)
      const heading = Math.atan2(tangent.x, tangent.z)
      const lane = i ? .3 : -.3
      point.x += lane * Math.cos(heading)
      point.z -= lane * Math.sin(heading)
      const turn = THREE.MathUtils.smoothstep(leg - duration, 5, 8)
      body.position.copy(point)
      body.rotation.y = heading + Math.PI * (Number(back) + turn)
      body.scale.setScalar(i ? .95 : 1.03)
      body.updateMatrix()

      const phase = travel * (i ? 4.89 : 4.6)
      const hip = .905 - .034 * speed * Math.cos(phase) ** 2
      const pack = i ? 0x903f2a : 0x253347
      piece(0x30353a, 0, hip, 0, .34, .27, .25)
      piece(jacket, 0, hip + .32, .03, .41, .69, .31, .12)
      piece(pack, 0, hip + .33, -.16, .37, .56, .29, .13)
      piece(0xbc8261, 0, hip + .738, .094, .205, .25, .22)
      piece(0x453932, 0, hip + .815, .06, .23, .15, .23)
      piece(i ? 0x23384a : 0xe5d7b7, 0, hip + .855, .1, .24, .11, .3)
      for (const side of [-1, 1]) {
        const swing = side * speed * Math.cos(phase)
        const lift = Math.max(0, -side * Math.sin(phase)) * speed
        const thigh = .06 + swing * .32 + lift * .27
        const shin = thigh - .11 - lift * .61
        const kneeY = hip - .415 * Math.cos(thigh)
        const kneeZ = .415 * Math.sin(thigh)
        const ankleY = kneeY - .407 * Math.cos(shin)
        const ankleZ = kneeZ + .407 * Math.sin(shin)
        piece(0x353b44, side * .095, (hip + kneeY) / 2, kneeZ / 2, .18, .55, .19, -thigh)
        piece(0x262c36, side * .095, (kneeY + ankleY) / 2, (kneeZ + ankleZ) / 2, .137, .52, .14, -shin)
        piece(0x302823, side * .095, Math.max(.064, ankleY), ankleZ + .055, .145, .14, .29, lift * .45)
        piece(jacket, side * .207, hip + .38, .03 - swing * .055, .147, .39, .15, swing * .42)
        piece(jacket, side * .217, hip + .12, .085 - swing * .154, .115, .32, .124, swing * .4 - .48)
      }
      part.position.set(point.x - towardSun.x, point.y + .09 - tangent.y * .45, point.z - towardSun.y)
      part.rotation.set(-tangent.y, Math.atan2(towardSun.x, towardSun.y), 0, 'YXZ')
      part.scale.set(.23, 1, .82)
      part.updateMatrix()
      shadows.setMatrixAt(i, part.matrix)
    })
    painted = true
    people.instanceMatrix.needsUpdate = shadows.instanceMatrix.needsUpdate = true
  }
  return { group, update }
}

export function walkers() {
  const high = trail(ridge, 1.07, 38, [0xd34822, 0x21809b])
  const low = trail(village, 1.24, 16, [0xd6a035, 0x367563])
  const group = new THREE.Group()
  group.add(high.group, low.group)
  return {
    group,
    update(time: number, fraction: number) {
      high.group.visible = fraction > .6
      low.group.visible = fraction < .4
      if (high.group.visible) high.update(time)
      if (low.group.visible) low.update(time)
    },
  }
}
