import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

type Point = [number, number, number]

function flightShape(gull: boolean) {
  const vertices: number[] = []
  const triangles: number[] = []
  function strip(ribs: [number, number, number, number][]) {
    for (const [j, [x, y, back, front]] of ribs.entries()) {
      const i = vertices.length / 3
      vertices.push(x, y, back, x, y, front)
      if (j) triangles.push(i - 2, i - 1, i, i, i - 1, i + 1)
    }
  }
  for (const side of [-1, 1]) {
    strip([[0, .022, -.2, .2], [side * .034, 0, -.192, .15], [side * .05, -.009, -.08, .087],
      [side * .19, .025, -.082, .1], [side * .29, .014, -.065, .084]])
    strip([[0, -.037, -.094, .16], [side * .045, 0, -.106, .1]])
    if (gull) {
      strip([[side*.26,.018,-.072,.083], [side*.42,.007,-.09,.029], [side*.56,-.022,-.14,-.123]])
      continue
    }
    for (let i = 0; i < 5; i++) {
      const z = -.077 + i * .032
      strip([[side * .267, .018, z, z + .041],
        [side * (.411 - .009 * (i - 3) ** 2), -.012, z - .042, z - .025]])
    }
  }
  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  shape.setIndex(triangles)
  return shape
}

export function soaringBirds(time: THREE.IUniform<number>, atmosphere: string,
  species: 'chough' | 'gull' | 'vulture' = 'chough') {
  const gull = species === 'gull'
  const rio = species === 'vulture'
  // The gulls fly above ferry masts and beneath the bridge deck.
  const thermals = rio ? [
    [84, 243, -59, 49, 40, .208, .49],
    [106, 251, -73, 41, 48, .202, -.22],
    [-103, 259, -78, 48, 41, .184, 2.59],
    [-143, 264, -72, 63, 54, .16, .29],
    [-450, 207, 297, 53, 51, .137, 1.83],
    [-378, 226, 289, 68, 64, .119, -.47],
    [-257, 236, 200, 42, 54, .18, 2.1],
    [257, 371, 61, 59, 63, .148, 1.76],
  ] : gull ? [
    [-98, 19, 642, 36, 24, .27, 1.7],
    [-75, 23, 661, 30, 27, .31, -.32],
    [69, 17, 716, 42, 26, .18, .42],
    [-38, 18, 788, 36, 25, .24, .69],
    [-51, 16, 798, 29, 18, .25, 1.34],
  ] : [
    [-784, 1322, 389, 32, 27, .237, 1.3],
    [-95, 1649, 47, 28, 20, .31, 2.12],
    [-105, 1657, 61, 32, 26, .249, .43],
    [798, 2241, -371, 22, 28, .317, -.46],
    [759, 2239, -342, 40, 31, .217, .57],
  ]
  const wings = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { time },
    vertexShader: `
      uniform float time;
      varying vec3 world;
      varying float wing;
      void main() {
        float seed = float(gl_InstanceID) * 13.7;
        float beat = smoothstep(.77,.97,sin(time*1.12+seed));
        vec3 p = position;
        wing = abs(p.x);
        float span = max(0., abs(p.x) - .05);
        float flap = ${rio ? '.07*sin(time*1.72+seed) + .52*beat*sin(time*14. + seed - span*2.)'
                           : '.065*sin(time*2.3 + seed) + .81*beat*sin(time*24. + seed - span*2.)'};
        p.x += sign(p.x)*span*(cos(flap)-1.);
        p.y += span*sin(flap);
        p *= 1. - smoothstep(190.,365.,distance(cameraPosition,instanceMatrix[3].xyz));
        world = (instanceMatrix * vec4(p,1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
      }`,
    fragmentShader: `
      ${atmosphere}
      varying float wing;
      void main() {
        vec3 plumage = vec3(.08,.098,.12);
        ${gull ? 'plumage = mix(vec3(.84,.83,.78),plumage,smoothstep(.36,.40,wing));' : ''}
        gl_FragColor = vec4(aerial(plumage), 1.);
      }`,
  })
  const birds = new THREE.InstancedMesh(flightShape(gull), wings, thermals.length)
  birds.name = rio ? 'Urca thermals' : gull ? 'East River gulls' : 'Alpine choughs'
  birds.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  birds.frustumCulled = false
  const bird = new THREE.Object3D()
  if (rio) bird.scale.setScalar(1.82)
  return {
    birds,
    update(t: number) {
      thermals.forEach(([x, y, z, rx, rz, rate, phase], i) => {
        const a = rate * t + phase + .16 * Math.sin(.37 * t + i)
        const lift = t * .31 + i * 1.4
        bird.position.set(x + rx * Math.cos(a), y + 4.2 * Math.sin(lift) + 2 * Math.cos(.115 * t + i),
          z + rz * Math.sin(a))
        bird.rotation.set(-.16 * Math.cos(lift), Math.atan2(-rx * Math.sin(a), rz * Math.cos(a)),
          .36 + .24 * Math.sin(a * 2 + i), 'YXZ')
        bird.updateMatrix()
        birds.setMatrixAt(i, bird.matrix)
      })
      birds.instanceMatrix.needsUpdate = true
    },
  }
}

export function perchedChough() {
  const plumage = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .68 })
  const parts: THREE.BufferGeometry[] = []
  function paint(part: THREE.BufferGeometry, color: number) {
    const rgb = new THREE.Color(color)
    const colors = new Float32Array(part.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i)
    part.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    parts.push(part)
  }
  function oval(color: number, x: number, y: number, z: number, w: number, h: number, d: number, pitch = 0) {
    const part = w < .015 ? new THREE.SphereGeometry(1, 8, 6) : new THREE.SphereGeometry(1, 20, 14)
    paint(part.scale(w, h, d).rotateX(pitch).translate(x, y, z), color)
  }
  function taper(color: number, a: Point, b: Point, base: number, tip: number) {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b)
    const part = new THREE.CylinderGeometry(tip, base, start.distanceTo(end), 9)
    part.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0), end.clone().sub(start).normalize()))
    const mid = start.lerp(end, .5)
    paint(part.translate(mid.x, mid.y, mid.z), color)
  }
  function finish() {
    const shape = mergeGeometries(parts)
    if (!shape) throw new Error('Cannot assemble the Wengen chough.')
    parts.length = 0
    const mesh = new THREE.Mesh(shape, plumage)
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
  oval(0x181f28, 0, .128, .005, .059, .065, .116, -.45)
  oval(0x161d27, 0, .174, .066, .045, .044, .061, -.81)
  oval(0x101621, 0, .09, -.139, .041, .009, .107, -.19)
  for (const side of [-1, 1]) {
    const foot: Point = [.025 * side, .006, .011 * side]
    oval(0x161921, side * .023, .082, -.002, .014, .034, .016, .8)
    taper(0xad4123, foot, [side * .026, .066, -.025], .0036, .0045)
    for (const dx of [-.015, 0, .015]) {
      const toe: Point = [foot[0] + dx, .002, foot[2] + (dx ? .022 : .03)]
      taper(0x963423, foot, toe, .003, .0018)
      taper(0x171517, toe, [toe[0], -.001, toe[2] + .007], .0018, .0002)
    }
    taper(0x91311e, foot, [foot[0], .002, foot[2] - .024], .0034, .0011)
    oval(0x202936, side * .042, .14, -.026, .022, .041, .093, -.31)
    for (let j = 0; j < 8; j++) {
      oval(j % 2 ? 0x1a2230 : 0x131b29, side * (.041 + .002 * j), .132 - .005 * j,
        -.086 + .006 * j, .007, .007, .091 - .005 * j, -.2 - j * .031)
    }
    for (let j = 0; j < 7; j++) {
      oval(j % 2 ? 0x1e2735 : 0x242c39, side * (.056 + .001 * j), .155 - .006 * j,
        -.039 + .006 * j, .005, .009, .049, -.35 - j * .035)
    }
  }
  const body = finish()
  oval(0x121821, 0, .026, 0, .041, .039, .054, .13)
  taper(0xe9ac20, [0, .023, .036], [0, .023, .071], .013, .0065)
  taper(0xffc42e, [0, .023, .07], [0, .015, .093], .0067, .0006)
  for (const side of [-1, 1]) {
    oval(0x06070a, side * .037, .034, .017, .005, .0055, .0055)
    oval(0x93a2ad, side * .041, .036, .019, .001, .001, .001)
  }
  const head = finish()
  head.position.set(0, .185, .077)
  body.add(head)
  body.position.set(-16.92, 1.08, -5.58)
  body.rotation.y = .58
  return {
    body,
    update(t: number) {
      const glance = Math.sin(t * 1.31) + .5 * Math.sin(t * 3.74 + 1.9)
      head.rotation.y = .95 * Math.tanh(glance * 2.3)
      head.rotation.x = .09 + .43 * Math.max(0, Math.sin(t * 2.7)) ** 8
      body.scale.y = 1 + .014 * Math.sin(t * 4.6)
    },
  }
}
