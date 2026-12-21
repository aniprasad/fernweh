import * as THREE from 'three'
import {
  applyStandPose,
  applyWalkPose,
  buildFigureBatch,
  hashInt,
  resolveFigureSpec,
} from './humanFigure'

type Site = [east: number, elevation: number, south: number]
export type BystanderSite = [x: number, y: number, z: number, yaw: number, style: number]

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

/** Soft ground contact + sun-projected shadow shader for trail walkers. */
function createTrailShadowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: `
      varying vec2 vUv;
      varying float vDist;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vDist = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying float vDist;
      void main() {
        // PlaneGeometry rotated -PI/2 around X maps vUv.y=1 -> z=-0.36 (under feet) and vUv.y=0 -> z=+1.68 (cast tip).
        float v = 1.0 - vUv.y;
        vec2 c = (vec2(vUv.x, v) - vec2(0.5, 0.18)) * vec2(2.7, 5.0);
        float contact = exp(-dot(c, c) * 1.7) * 0.44;

        float along = (v - 0.16) / 0.80;
        float lateral = abs(vUv.x - 0.5) * 2.0;
        float taper = mix(0.46, 0.20, clamp(along, 0.0, 1.0));
        float bodyMask = smoothstep(-0.06, 0.10, along) * (1.0 - smoothstep(0.62, 1.0, along));
        float castAlpha = exp(-pow(lateral / max(0.08, taper), 2.0) * 1.9) * bodyMask * mix(0.29, 0.07, clamp(along, 0.0, 1.0));

        float fade = 1.0 - smoothstep(220.0, 480.0, vDist);
        float alpha = clamp(max(contact, castAlpha) + min(contact, castAlpha) * 0.30, 0.0, 0.48) * fade;
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(0.075, 0.095, 0.135, alpha);
      }`,
  })
}

/** Shoe contacts follow the person's stance rather than the axes of the platform. */
function createContactShadowMesh(sites: BystanderSite[], origin: THREE.Vector3): THREE.Mesh {
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  for (const [sx, sy, sz, yaw, style] of sites) {
    const dx = Math.cos(yaw), dz = Math.sin(yaw)
    const y = sy - origin.y + 0.008
    for (const side of [-1, 1]) {
      const base = pos.length / 3
      for (const [u, v] of [[0,0],[1,0],[1,1],[0,1]]) {
        const across = side*.113 + (u-.5)*.385 + (style%2 ? .022 : -.022)
        const forward = .046 + (v-.5)*.526
        pos.push(sx-origin.x+dx*across+dz*forward, y, sz-origin.z-dz*across+dx*forward)
        uv.push(u, v)
      }
      idx.push(base, base + 2, base + 1, base, base + 3, base + 2)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      void main() {
        vec2 d = (vUv - 0.5) * 2.0;
        float r2 = dot(d, d);
        if (r2 > 1.0) discard;
        float soft = exp(-r2 * 2.45) * (1.0 - smoothstep(0.58, 1.0, r2));
        float alpha = soft * 0.64;
        if (alpha < 0.006) discard;
        gl_FragColor = vec4(0.06, 0.075, 0.105, alpha);
      }`,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.castShadow = false
  mesh.receiveShadow = false
  return mesh
}

function trailSeed(samples: Site[], start: number, jacket: number, i: number): number {
  const p = samples[0] ?? [0, 0, 0]
  return hashInt(
    Math.imul(Math.round(p[0] * 10), 73856093)
    ^ Math.imul(Math.round(p[2] * 10), 19349663)
    ^ Math.imul(Math.round(start * 10), 83492791)
    ^ jacket
    ^ Math.imul(i + 1, 2654435761),
  ) % 100000
}

export function trail(
  samples: Site[],
  pace: number,
  start: number,
  jackets: [number, number],
  sun: [number, number] = [9, 5],
  crossing?: { cycle: number, offset: number },
) {
  const points = samples.map(p => new THREE.Vector3(p[0], p[1], p[2]))
  const path = new THREE.CatmullRomCurve3(points)
  const length = path.getLength()
  const sunLen = Math.hypot(sun[0], sun[1]) || 1
  const shadowDirX = -sun[0] / sunLen
  const shadowDirZ = -sun[1] / sunLen
  const shadowYaw = Math.atan2(shadowDirX, shadowDirZ)

  // Swiss trails live above 1000m; NYC sidewalks and East River quays live near sea level.
  const hiker = samples.length > 0 && samples[0][1] > 100

  const bounds = new THREE.Sphere().setFromPoints(points)
  const origin = bounds.center.clone()
  const localSphere = new THREE.Sphere(new THREE.Vector3(), bounds.radius + 3)

  const specs = jackets.map((jacket, i) =>
    resolveFigureSpec(trailSeed(samples, start, jacket, i), hiker ? 'hiker' : 'urban', jacket, false),
  )
  const { mesh: people, rigs, clock } = buildFigureBatch(specs)
  people.position.copy(origin)
  people.boundingSphere = localSphere

  // Quad spans x in [-0.55, 0.55], z in [-0.36, 1.68] around (0, 0, 0) in shadow local space
  const shadowGeo = new THREE.PlaneGeometry(1.10, 2.04)
  shadowGeo.rotateX(-Math.PI / 2)
  shadowGeo.translate(0, 0, 0.66)
  const shadows = new THREE.InstancedMesh(shadowGeo, createTrailShadowMaterial(), jackets.length)
  shadows.position.copy(origin)
  shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  shadows.boundingSphere = localSphere
  shadows.castShadow = false
  shadows.receiveShadow = false

  const group = new THREE.Group()
  group.add(people, shadows)

  const walkerParams = jackets.map((_, i) => {
    const walkerPace = pace * (i === 0 ? 1.0 : hiker ? 0.965 : 0.935)
    const duration = length / walkerPace + 1
    const rest = crossing ? crossing.cycle - duration : hiker ? (i === 0 ? 8.8 : 10.6) : (i === 0 ? 7.5 : 9.8)
    // Hikers stroll as a loosely separated pair (~5.5m apart); urban pedestrians pass each other naturally.
    let offset: number
    if (crossing) {
      // Walkers leave opposite curbs on red, then wait for the next cycle.
      offset = crossing.offset + i*crossing.cycle - start
    } else if (i === 0) {
      offset = start
    } else if (hiker) {
      offset = start + 5.2
    } else {
      // Place walker 1 on the opposing return leg near the visible mid-stretch at t = 0
      const targetTravel = Math.max(2, Math.min(length - 2, length - pace * start - Math.min(12, length * 0.25)))
      offset = duration + rest + targetTravel / walkerPace
    }
    const strideFreq = (1 / (0.68 * (specs[i].height / 1.72))) * Math.PI
    const baseLane = i === 0 ? (hiker ? -0.32 : -0.40) : (hiker ? 0.34 : 0.42)
    return { walkerPace, duration, rest, offset, strideFreq, baseLane }
  })

  const point = new THREE.Vector3()
  const tangent = new THREE.Vector3()
  const shadowObj = new THREE.Object3D()
  shadowObj.rotation.order = 'YXZ'
  function update(time: number) {
    if (time === clock.value) return
    clock.value = time

    for (let i = 0; i < rigs.length; i++) {
      const rig = rigs[i]
      const { walkerPace, duration, rest, offset, strideFreq, baseLane } = walkerParams[i]
      const cycle = 2 * (duration + rest)
      const t = (((time + offset) % cycle) + cycle) % cycle
      const back = t >= duration + rest
      const leg = back ? t - duration - rest : t
      const speed = Math.max(0, Math.min(leg, 1, duration - leg))
      const travel = leg < 1
        ? walkerPace * leg * leg * 0.5
        : leg > duration - 1
          ? length - walkerPace * speed * speed * 0.5
          : walkerPace * (leg - 0.5)
      const u = THREE.MathUtils.clamp(back ? 1 - travel / length : travel / length, 0, 1)

      path.getPointAt(u, point)
      path.getTangentAt(u, tangent)
      const horizLen = Math.hypot(tangent.x, tangent.z) || 1
      const heading = Math.atan2(tangent.x, tangent.z)
      const lane = baseLane + Math.sin(u * Math.PI * 3 + i * 2.1) * 0.08
      const px = point.x + lane * Math.cos(heading)
      const py = point.y
      const pz = point.z - lane * Math.sin(heading)

      const turnStart = rest * 0.52
      const turnEnd = rest * 0.88
      const turn = THREE.MathUtils.smoothstep(leg - duration, turnStart, turnEnd)
      const yaw = heading + Math.PI * (Number(back) + turn)

      // Slope along walking direction (uphill positive, downhill negative)
      const dirSign = back ? -1 : 1
      const walkSlope = (tangent.y / horizLen) * dirSign
      const phase = travel * strideFreq + i * 1.93

      applyWalkPose(rig, px - origin.x, py - origin.y, pz - origin.z, yaw, phase, speed, walkSlope, time)

      // Ground-hugging shadow aligned with supplied sun vector and local terrain slope along shadowDir
      const pathDirX = tangent.x / horizLen
      const pathDirZ = tangent.z / horizLen
      const grade = tangent.y / horizLen
      const shadowSlope = grade * (shadowDirX * pathDirX + shadowDirZ * pathDirZ)
      const shadowPitch = -Math.atan(Math.max(-0.45, Math.min(0.45, shadowSlope)))
      shadowObj.position.set(px - origin.x, py - origin.y + 0.016, pz - origin.z)
      shadowObj.rotation.set(shadowPitch, shadowYaw, 0, 'YXZ')
      const hRatio = rig.hScale
      shadowObj.scale.set(hRatio, 1, hRatio)
      shadowObj.updateMatrix()
      shadows.setMatrixAt(i, shadowObj.matrix)
    }

    shadows.instanceMatrix.needsUpdate = true
  }

  update(0)
  return { group, update }
}

export function bystanders(sites: BystanderSite[], castShadow = false) {
  const group = new THREE.Group()
  if (sites.length === 0) {
    return {
      group,
      update(_time: number) {},
    }
  }

  const pts = sites.map(([x, y, z]) => new THREE.Vector3(x, y, z))
  const bounds = new THREE.Sphere().setFromPoints(pts)
  const origin = bounds.center.clone()
  const localSphere = new THREE.Sphere(new THREE.Vector3(), bounds.radius + 2.5)

  const specs = sites.map(([, , , , style]) =>
    resolveFigureSpec(style, 'urban', undefined, true),
  )
  const { mesh: people, rigs, clock } = buildFigureBatch(specs)
  people.position.copy(origin)
  people.boundingSphere = localSphere
  people.castShadow = castShadow
  people.receiveShadow = castShadow

  const contactShadows = createContactShadowMesh(sites, origin)
  contactShadows.position.copy(origin)
  contactShadows.geometry.boundingSphere = localSphere

  group.add(people, contactShadows)

  function update(time: number) {
    if (time === clock.value) return
    clock.value = time
    for (let i = 0; i < rigs.length; i++) {
      const [sx, sy, sz, yaw] = sites[i]
      applyStandPose(rigs[i], sx - origin.x, sy - origin.y, sz - origin.z, yaw, time)
    }
  }

  update(0)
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
