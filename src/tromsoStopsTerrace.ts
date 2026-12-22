import * as THREE from 'three'
import { decking } from './architecture'
import type { Stop } from './tromsoStopsDetail'
import { drift } from './tromsoStopsSurfaces'

const quarter = Math.PI / 2, black = 0x252d30, ash = 0x9b623e, copper = 0xa35631
const porcelain = 0xe7e2d2
const cups = [[-20.251, .786, 6.178, 0x55717a], [-19.665, .786, 6.48, porcelain], [-15.66, 1.091, 5.548, porcelain]]

// The older lookout is the flat roof of a timber-clad cantilever, with a
// short return to the side of the lift rather than a new peak above it.
function cantilever({ k, s, floor }: Stop) {
  k.box(floor, -18.565, -.06, -1.4, 14.97, .12, 13.3)
  k.box(floor, -10.06, -.06, -6.59, 2.04, .12, 2.92)
  k.box(s.steel, -17.545, -.283, -6.59, 17.01, .318, 2.92)
  k.box(s.timberDark, -18.565, -2.45, 1.73, 14.86, 4.58, 19.25)
  k.box(s.timberDark, -10.11, -2.45, -6.52, 2.09, 4.51, 2.77)
  k.box(s.concrete, -18.42, -13.74, 5.68, 14.08, 18.38, 10.15)
  for (let j = 0; j < 24; j++) {
    k.box(s.timber, -17.554, -.448 - j * .18, -7.973, 16.97, .174, .088)
    k.box(s.timber, -26.014, -.448 - j * .18, 1.65, 19.26, .174, .079, 0, quarter)
  }
  for (const x of [-25.36, -21.42, -17.4, -13.37, -9.85]) {
    k.box(s.steel, x, -4.75, -.372, .407, .4, 14.73)
    k.box(s.concrete, x, -15.24, .32, .89, 21.21, 1.12)
    k.beam(0x51585b, [x, -13.82, .32], [x, -4.718, -7.32], .38, .41)
    k.beam(s.steel, [x, -9.82, -2.98], [x, -4.725, -.41], .214, .293)
    k.box(s.metal, x, -4.728, -7.39, .456, .487, .731)
    k.box(s.timberDark, x, -2.52, -8.024, .158, 4.301, .077)
  }
}

function glazedRail({ k, s, glass }: Stop, x: number, z: number, x1: number, z1: number, count: number) {
  const dx = (x1 - x) / count, dz = (z1 - z) / count, span = Math.hypot(dx, dz)
  const along = dx === 0 ? quarter : 0
  k.beam(s.steel, [x, .051, z], [x1, .051, z1], .114, .102)
  k.beam(black, [x, 1.048, z], [x1, 1.048, z1], .066, .036)
  k.beam(s.steel, [x, 1.078, z], [x1, 1.078, z1], .146, .049)
  for (const side of [-1, 1]) {
    const u = (x + x1) / 2 + side * .039 * Math.sin(along), v = (z + z1) / 2 + side * .039 * Math.cos(along)
    k.box(s.metal, u, 1.106, v, span * count, .015, .079, side * .092, along)
  }
  for (let j = 0; j <= count; j++) {
    const u = x + dx * j, v = z + dz * j
    k.box(s.steel, u, .557, v, .049, 1.056, .074, 0, along)
    k.box(s.metal, u, .074, v, .118, .148, .126)
    k.box(s.metal, u, 1.03, v, .078, .071, .089)
    k.rod(s.metal, [u, 1.112, v], [u, 1.121, v], .013, 12)
    k.rod(black, [u, 1.12, v], [u, 1.122, v], .005, 6)
    if (j === count) continue
    k.panel(glass, u + dx / 2, .568, v + dz / 2, span - .042, .953, along)
    for (const h of [.196, .926]) k.box(s.metal, u, h, v, .139, .044, .046, 0, along)
  }
}

function promenade(stop: Stop) {
  const { k, s, group, snow, glass, pool, print } = stop
  glazedRail(stop, -25.935, -7.937, -9.155, -7.937, 14)
  glazedRail(stop, -25.935, -7.937, -25.935, 5.35, 11)
  glazedRail(stop, -9.155, -7.937, -9.155, -5.11, 3)
  drift(group, snow, [-25.93, -7.831], [-9.103, -7.831], .418, .106)
  drift(group, snow, [-25.829, -7.93], [-25.829, 5.17], .375, .154)
  drift(group, snow, [-25.85, 5.103], [-24.291, 5.103], .26, .134)
  drift(group, snow, [-20.71, 5.122], [-11.345, 5.122], .254, .105)
  for (const z of [-5.524, .505, 4.137]) {
    k.box(s.steel, -25.85, .365, z, .133, .536, .152)
    k.box(s.light, -25.776, .292, z, .016, .057, .11)
    pool(-25.728, .275, z, 1.59, 2.88, .029)
  }
  for (const x of [-22.86,-17.07,-12.29]) {
    k.box(s.steel,x,.296,-7.828,.102,.407,.127)
    k.box(s.light,x,.27,-7.758,.091,.083,.019)
    pool(x,.25,-7.686,1.52,2.79,.024)
    k.contactPad(x,.005,-7.72,.71,.57)
  }
  for (const side of [-1, 1]) {
    const z = side * 3.453
    k.box(s.timber, -11, .384, z, .216, .768, 3.41)
    for (const dz of [-1.55, -.497, .495, 1.55]) k.box(s.steel, -11.043, 1.695, z + dz, .167, 1.924, .087)
    for (const y of [.738, 2.633]) k.box(s.steel, -11.043, y, z, .169, .082, 3.23)
    k.panel(glass, -11.04, 1.661, z, 3.18, 1.966, -quarter)
    k.rod(s.metal, [-11.195, .891, z - 1.47], [-11.195, .891, z + 1.47], .028, 12)
    for (const dz of [-1.398, 1.398]) k.rod(s.metal, [-11.195, .891, z + dz], [-11.04, .668, z + dz], .016)
  }
  k.box(black, -10.24, 2.46, -5.238, .258, .407, .184)
  k.box(s.light, -10.24, 2.386, -5.344, .193, .199, .071)
  pool(-10.22, 2.388, -5.391, 2.47, 4.11, .074)
  // A real topographic map at the exit, outside the clear width of the walk.
  k.box(s.timberDark,-11.123,1.726,-3.46,.121,1.527,2.644)
  k.panel(print.chart,-11.188,1.726,-3.46,2.523,1.434,-quarter)
  k.box(s.steel,-11.218,2.526,-3.46,.225,.073,2.673)
  k.box(s.light,-11.28,2.482,-3.46,.056,.023,2.493)
  pool(-11.362,2.396,-3.46,1.57,2.34)
  // Waxed wooden skis and leather toe straps in the sheltered bay.
  k.box(s.timberDark,-9.27,.29,3.38,2.54,.48,3.03)
  for (const [z,tint] of [[2.45,0x8c382a],[3.46,0xb47c3c],[4.42,0x2f5856]]) {
    const x = -10.29
    for (const side of [-1,1]) {
      const u = z+.091*side
      k.box(tint,x,1.49,u,.031,1.96,.126)
      k.box(s.timber,x-.017,1.51,u,.008,1.82,.085)
      k.box(black,x-.03,1.28,u,.053,.294,.097)
      k.box(s.metal,x-.05,1.36,u,.049,.062,.131)
      k.box(tint,x-.035,2.533,u,.037,.177,.126,0,0,.43)
      k.rod(s.timber,[x+.01,.54,u+side*.111],[x-.031,1.93,u+side*.143],.012)
      k.rod(black,[x,.63,u+side*.111],[x,.659,u+side*.111],.068)
    }
    pool(x-.13,2.861,z,1.55,3.28)
  }
  k.box(s.light,-10.368,2.814,3.433,.071,.034,2.83)
}

function pendant({ k, s, pool }: Stop, x: number, y: number, z: number) {
  k.rod(black, [x, y + .11, z], [x, 3.134, z], .009)
  k.rod(black, [x, 3.01, z], [x, 3.078, z], .088, 12)
  k.rod(copper, [x, y + .079, z], [x, y + .218, z], .107, 20)
  k.rod(copper, [x, y + .053, z], [x, y + .144, z], .189, 22)
  k.rod(copper, [x, y + .029, z], [x, y + .071, z], .28, 24)
  k.rod(s.light, [x, y, z], [x, y + .03, z], .237, 24)
  pool(x, y - .034, z, 4.18, 4.21, .083)
}

function coffee({ k, s }: Stop, x: number, y: number, z: number, cup: number) {
  k.rod(porcelain, [x, y, z], [x, y + .011, z], .086, 18)
  k.rod(cup, [x, y + .011, z], [x, y + .103, z], .044, 20)
  k.rod(0x542a16, [x, y + .103, z], [x, y + .104, z], .04, 20)
  k.rod(0xe1b477, [x + .002, y + .104, z], [x + .002, y + .105, z], .031, 18)
  k.rod(porcelain, [x + .005, y + .105, z], [x + .005, y + .106, z], .016, 12)
  const handle = (i: number): [number, number, number] =>
    [x + .04 + .029 * Math.sin(i * Math.PI / 7), y + .06 + .027 * Math.cos(i * Math.PI / 7), z]
  for (let i = 0; i < 7; i++) k.rod(cup, handle(i), handle(i + 1), .006, 6)
  k.rod(s.metal, [x - .058, y + .013, z - .063], [x - .054, y + .015, z + .062], .003, 6)
  k.rod(s.metal, [x - .054, y + .015, z + .063], [x - .054, y + .018, z + .063], .013, 8)
  k.contactPad(x, y + .001, z, .26, .25)
}

function steam(time: THREE.IUniform<number>) {
  const mist = new THREE.ShaderMaterial({
    uniforms: { time }, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `
      varying vec2 at;
      varying float phase;
      void main() {
        at = vec2(2.*uv.x-1.,uv.y);
        phase = instanceMatrix[3].x;
        gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 at;
      varying float phase;
      uniform float time;
      void main() {
        float y = at.y;
        float f = 12.*y - 2.5*time + phase;
        float x = at.x + y*(.37*sin(f*.63)+.16*sin(1.37*f));
        float wisp = exp(-x*x/(.018+.16*y));
        float vapor = .115*wisp*(1.-y)*smoothstep(.0,.13,y)*(.65+.35*cos(f+3.*x));
        gl_FragColor = vec4(1.,.947,.869,vapor);
      }`,
  })
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(.178, .213), mist, cups.length)
  cups.forEach(([x, y, z], i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, y + .212, z)))
  mesh.renderOrder = 1
  return mesh
}

function roll({ k }: Stop, x: number, y: number, z: number) {
  k.rod(0xc07a39, [x, y, z], [x, y + .036, z], .061, 12)
  k.rod(0x874521, [x, y + .036, z], [x, y + .044, z], .054, 12)
  for (let i = 0; i < 13; i++) {
    const radius = .045 - .0034 * i, u = x + radius * Math.cos(i * .83), v = z + radius * Math.sin(i * .83)
    k.rod(0xdf9748, [u, y + .043, v], [u, y + .049 + i * .0007, v], .013, 6)
  }
}

function table(stop: Stop, x: number, z: number) {
  const { k, s } = stop
  k.box(s.timber, x, .753, z, 1.038, .064, .801)
  k.box(s.timberDark, x, .685, z, .868, .084, .68)
  for (const side of [-1, 1]) {
    const chair = x + side * .76
    k.box(s.timber, chair - side * .035, .429, z, .442, .056, .432)
    k.box(0x654138, chair - side * .035, .463, z, .416, .022, .397)
    for (const t of [-1, 1]) {
      k.box(s.timberDark, x + side * .396, .352, z + t * .298, .068, .704, .068)
      k.beam(ash, [chair - side * .213, .011, z + t * .19], [chair - side * .202, .42, z + t * .18], .038)
      k.beam(ash, [chair + side * .158, .005, z + t * .195], [chair + side * .253, .944, z + t * .195], .039)
    }
    for (let i = 0; i < 3; i++) k.box(s.timber, chair + side * (.214 + i * .009), .71 + i * .094, z, .042, .079, .416)
    k.contactPad(chair, .005, z, 1.36, .953)
  }
  k.contactPad(x, .007, z, 2.173, 1.6)
  k.rod(0x956b43, [x, .787, z + .229], [x, .872, z + .229], .046, 12)
  k.rod(s.light, [x, .871, z + .229], [x, .897, z + .229], .024)
  pendant(stop, x, 2.1, z)
}

function bakery(stop: Stop) {
  const { k, s, print, glass, pool } = stop
  k.box(s.timberDark, -15.2, .493, 7.975, 5.696, .983, .789)
  k.box(s.steel, -15.2, .085, 7.567, 5.69, .166, .047)
  for (let i = 0; i < 53; i++) k.box(s.timber, -17.988 + i * .107, .563, 7.557, .08, .755, .062)
  k.box(s.timber, -15.2, 1.016, 7.967, 5.85, .097, .941)
  k.box(s.light, -15.2, .954, 7.536, 5.57, .027, .027)
  k.contactStrip(-15.2, .004, 7.319, .65, 6.38, quarter)
  for (const x of [-17.16, -15.16, -13.16]) {
    pendant(stop, x, 2.27, 7.94)
    pool(x, .912, 7.475, .64, 1.39)
  }
  k.box(s.timberDark, -15.21, .51, 10.617, 6.583, 1.02, .79)
  k.box(s.metal, -15.21, 1.033, 10.571, 6.69, .069, .81)
  k.box(s.timberDark, -16.105, 2.079, 11.039, 1.456, 1.692, .118)
  k.panel(print.menu, -16.105, 2.079, 10.977, 1.356, 1.596, Math.PI)
  pool(-16.11, 2.87, 10.41, 2.91, 3.17)
  for (const x of [-14.04, -17.81]) {
    for (const y of [1.86, 2.316]) {
      k.box(s.timber, x, y, 10.883, 1.648, .044, .346)
      for (let i = 0; i < 8; i++) {
        const u = x - .668 + .192 * i, h = y + .218 + .072 * Math.sin(4 * u)
        k.rod([porcelain, 0x4b605c, 0x835441][i % 3], [u, y + .021, 10.837], [u, h, 10.837], .075, 12)
        k.rod(copper, [u, h, 10.837], [u, h + .032, 10.837], .076, 12)
        if (i % 3) k.rod(0xc9ac83, [u, y + .056, 10.837], [u, y + .118, 10.837], .076, 12)
      }
    }
    pool(x, 2.87, 10.38, 2.21, 3.07)
  }
  // Espresso group, steam wands and the cups warming on the top plate.
  k.box(black, -13.994, 1.106, 10.57, .986, .079, .519)
  k.box(s.metal, -13.994, 1.284, 10.712, .987, .401, .243)
  k.box(0x993629, -13.994, 1.466, 10.574, 1.024, .213, .53)
  for (const x of [-14.204, -13.79]) {
    k.rod(s.metal, [x, 1.291, 10.453], [x, 1.37, 10.453], .062)
    k.rod(black, [x, 1.319, 10.455], [x, 1.301, 10.229], .017)
    k.rod(s.metal, [x + .188, 1.19, 10.393], [x + .152, 1.392, 10.431], .011)
  }
  for (let i = 0; i < 7; i++) {
    const u = -14.393 + .131 * i
    k.rod(porcelain, [u, 1.572, 10.49], [u, 1.667, 10.49], .043)
  }
  k.box(black, -15.288, 1.187, 8.036, .059, .253, .057)
  k.box(black, -15.288, 1.334, 8.045, .454, .292, .038, -.117)
  k.box(0x5e7378, -15.288, 1.339, 8.069, .438, .276, .007, -.117)
  k.box(s.steel, -17.048, 1.081, 7.905, 1.411, .039, .564)
  for (const x of [-17.731, -16.366]) {
    for (const z of [7.659, 8.163]) k.box(black, x, 1.349, z, .025, .542, .025)
  }
  k.box(s.timberDark, -17.048, 1.618, 7.905, 1.438, .037, .574)
  k.box(s.light, -17.048, 1.59, 7.675, 1.293, .018, .053)
  k.panel(glass, -17.048, 1.349, 7.658, 1.365, .541, Math.PI)
  for (const y of [1.132, 1.367]) {
    k.box(porcelain, -17.048, y, 7.907, 1.33, .024, .471)
    for (let i = 0; i < 6; i++) roll(stop, -17.582 + i * .196, y + .013, 7.789 + .097 * (i % 2))
  }
  pool(-17.04, 1.52, 7.725, .96, 1.22)
}

function cafe(stop: Stop) {
  const { k, s, snow, glass, print, pool, group } = stop
  k.box(decking(s, 'x'), -18.565, -.123, 8.33, 14.97, .246, 6.16)
  k.box(s.timber, -18.565, 1.622, 11.208, 14.871, 3.26, .21)
  for (const [x, map] of [[-23.48,print.chart],[-20.725,print.poster]] as const) {
    k.box(s.timberDark,x,1.838,11.052,2.24,1.38,.073)
    k.box(porcelain,x,1.838,11.006,2.152,1.289,.021)
    k.panel(map,x,1.838,10.991,1.992,1.131,Math.PI)
    k.box(s.metal,x,2.647,10.855,1.19,.074,.118)
    k.box(s.light,x,2.602,10.863,1.136,.025,.06)
    pool(x,2.539,10.691,1.32,2.77)
  }
  k.box(s.timberDark, -11.161, 1.636, 8.25, .166, 3.327, 6.337)
  k.box(s.timber, -18.565, 3.182, 8.325, 15.09, .24, 6.963)
  k.box(s.steel, -18.565, 3.35, 8.325, 15.47, .213, 7.193)
  k.box(snow, -18.565, 3.522, 8.325, 15.463, .181, 7.184)
  drift(group, snow, [-26.24, 5.141], [-11.207, 5.141], .684, .169, 3.61)
  k.box(s.timberDark, -18.565, 2.87, 5.271, 14.94, .532, .224)
  k.panel(print.cafe, -19.958, 2.874, 5.151, 2.055, .472, Math.PI)
  const bay = 1.647
  for (let j = 0; j <= 9; j++) {
    const x = -25.978 + j * bay, u = x + bay / 2
    k.box(s.steel, x, 1.337, 5.316, .098, 2.678, .178)
    k.box(s.timberDark, x, 2.989, 8.364, .131, .193, 5.87)
    if (j === 9) continue
    if (j === 1) {
      k.panel(glass, u, 1.302, 5.298, bay, 2.581, Math.PI)
      k.box(s.metal, u, .122, 5.268, bay, .237, .105)
      k.box(s.steel, u, 1.301, 5.281, .059, 2.625, .12)
      for (const x of [u - .129, u + .129]) {
        k.rod(s.metal, [x, .878, 5.131], [x, 1.447, 5.131], .017)
        for (const y of [.93, 1.395]) k.rod(s.metal, [x, y, 5.131], [x, y, 5.332], .014)
      }
    } else {
      k.box(s.timberDark, u, .17, 5.307, bay - .05, .353, .139)
      k.box(s.metal, u, .369, 5.292, bay - .041, .054, .167)
      k.panel(glass, u, 1.511, 5.305, bay - .052, 2.247, Math.PI)
    }
  }
  k.box(s.timberDark, -25.955, .171, 8.25, .158, .342, 5.926)
  k.panel(glass, -25.95, 1.694, 8.25, 5.9, 2.782, quarter)
  for (let j = 1; j <= 4; j++) k.box(s.steel, -25.954, 1.57, 5.29 + j * 1.467, .146, 3.152, .094)
  k.contactStrip(-18.46, .006, 4.933, .697, 14.65, quarter)
  for (const x of [-24.78, -21.44, -17.661, -14.445]) {
    k.rod(s.light, [x, 3.043, 4.998], [x, 3.067, 4.998], .071, 12)
    pool(x, 3.006, 4.998, 2.91, 5.51, .049)
  }
  table(stop, -19.95, 6.34)
  table(stop, -23.84, 8.677)
  table(stop, -20.126, 9.792)
  k.rod(porcelain, [-20.061, .786, 6.375], [-20.061, .801, 6.375], .105, 20)
  roll(stop, -20.06, .801, 6.375)
  k.box(0x273339, -19.693, .794, 6.13, .157, .013, .078, 0, .28)
  k.box(0x465158, -19.693, .801, 6.13, .144, .003, .069, 0, .28)
  k.box(s.timber, -14.886, 1.049, 5.601, 5.62, .083, .472)
  for (const x of [-17.06, -15.731, -14.402, -13.073]) {
    k.box(black, x, .813, 5.433, .066, .47, .078)
    k.rod(black, [x, .012, 6.245], [x, .765, 6.245], .046)
    k.rod(s.steel, [x, .007, 6.245], [x, .037, 6.245], .192, 14)
    k.rod(ash, [x, .729, 6.245], [x, .812, 6.245], .209, 18)
    k.contactPad(x, .005, 6.245, .72, .71)
  }
  for (const [x, y, z, color] of cups) coffee(stop, x, y, z, color)
  bakery(stop)
}

export function terrace(stop: Stop, time: THREE.IUniform<number>) {
  cantilever(stop)
  promenade(stop)
  cafe(stop)
  stop.group.add(steam(time))
}
