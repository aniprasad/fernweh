import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { sign } from './architecture'
import { buildPassengerCarGeometry, buildVanGeometry } from './traffic'
import type { Stop } from './tromsoStopsDetail'
import { drift } from './tromsoStopsSurfaces'

const quarter = Math.PI / 2, rubber = 0x22282b, enamel = 0x873631, ironGrey = 0x727d82

function paymentTerminal({ k, s }: Stop) {
  const keys = sign(144, 240, ctx => {
    ctx.fillStyle = '#202a31'
    ctx.fillRect(0, 0, 144, 240)
    ctx.fillStyle = '#83b5ae'
    ctx.fillRect(12, 15, 120, 77)
    ctx.strokeStyle = '#1c4146'
    ctx.lineWidth = 4
    for (let j = 0; j < 4; j++) {
      ctx.beginPath(); ctx.arc(49, 54, 10 + j * 10, -.64, .64); ctx.stroke()
    }
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i < 9 ? '#a9afb2' : ['#bb4943', '#f1ba64', '#76ae7f'][i - 9]
      ctx.fillRect(14 + (i % 3) * 41, 107 + Math.floor(i / 3) * 31, 33, 22)
    }
  }, { emissive: .28 })
  k.rod(s.steel, [-11.172, .985, 3.795], [-11.172, 1.147, 3.795], .035)
  k.box(rubber, -11.188, 1.16, 3.795, .076, .221, .142)
  k.panel(keys, -11.229, 1.16, 3.795, .128, .21, -quarter)
  k.rod(rubber, [-11.144, 1.05, 3.78], [-11.026, .989, 3.62], .006)
}

function tickets(stop: Stop) {
  const { k, s, glass, print, pool } = stop
  const z = 3.43
  k.box(s.timberDark, -11, .46, z, .22, .92, 3.51)
  k.box(s.timberDark, -11, 2.53, z, .22, .435, 3.51)
  for (let i = -9; i <= 9; i++) k.box(s.timber, -11.11, .512, z + i * .173, .038, .159, .803, quarter)
  k.box(s.steel, -11.131, .069, z, .057, .138, 3.33)
  for (const side of [-1, 1]) {
    k.box(s.timber, -11, 1.633, z + side * 1.527, .221, .433, 1.44, quarter)
    k.box(s.steel, -11.035, 1.662, z + side * 1.323, .188, 1.412, .061)
  }
  k.panel(print.tickets, -11.127, 2.51, z, 1.56, .36, -quarter)
  k.box(s.timber, -10.94, .952, z, .646, .078, 2.96)
  k.box(s.metal, -11.06, .994, 3.04, .394, .01, .54)
  k.box(rubber, -11.051, 1, 3.04, .218, .008, .47)
  k.panel(glass, -11.04, 1.719, z, 2.627, 1.2, -quarter)
  for (const h of [1.127, 2.307]) k.box(s.metal, -11.045, h, z, .136, .053, 2.657)
  k.box(s.steel, -11.043, 1.724, 3.965, .124, 1.18, .047)
  k.box(s.steel, -10.799, 1.141, 3.653, .06, .31, .069)
  k.box(rubber, -10.791, 1.357, 3.677, .078, .335, .551, 0, -.19)
  k.box(0x395360, -10.749, 1.357, 3.686, .015, .299, .509, 0, -.19)
  k.box(rubber, -10.726, 1.025, 3.563, .152, .036, .477)
  k.box(0xa8a8a2, -10.782, 1.071, 2.434, .235, .161, .164)
  k.box(rubber, -10.784, 1.154, 2.434, .024, .008, .128)
  k.box(0xf5e9d9, -10.776, 1.189, 2.434, .003, .076, .091, 0, 0, -.31)
  for (const side of [-1, 1]) {
    k.beam(s.steel, [-11.129, .706, z + side * 1.198], [-11.228, .918, z + side * 1.198], .034)
  }
  paymentTerminal(stop)

  k.box(s.timberDark, -8.425, 1.8, 3.54, .106, 3.61, 3.08)
  for (const y of [1.14, 1.57, 2]) {
    k.box(s.timber, -8.653, y, 3.59, .402, .037, 2.47)
    for (const side of [-1, 1]) k.box(s.steel, -8.484, y - .116, 3.56 + side, .041, .247, .053)
  }
  for (let i = 0; i < 8; i++) {
    const height = .274 + .041 * Math.sin(7 * i)
    k.box([0x4e565d, 0x23333e, 0x873a32][i % 3], -8.682, 1.589 + height / 2, 3.306 + i * .087, .24, height, .078)
    k.box(0xc7bfa8, -8.805, 1.77, 3.306 + i * .087, .009, .116, .045)
  }
  k.box(s.light, -8.82, 1.973, 3.59, .046, .028, 2.23)
  pool(-8.994, 1.937, 3.6, 1.5, 2.58)
  k.rod(rubber, [-10.31, 2.39, 3.19], [-10.31, 3.68, 3.19], .011)
  k.rod(enamel, [-10.31, 2.289, 3.19], [-10.31, 2.462, 3.19], .21, 20)
  k.rod(s.light, [-10.31, 2.26, 3.19], [-10.31, 2.29, 3.19], .188, 20)
  pool(-10.39, 2.238, 3.19, 2.42, 3.27, .065)
}

function noticeboard({ k, s, print, pool }: Stop) {
  const z = -3.414
  k.box(s.timberDark, -11, 1.35, z, .22, 2.7, 3.51)
  for (let i = -9; i <= 9; i++) k.box(s.timber, -11.113, 1.41, z + i * .173, .054, .164, 2.58, quarter)
  k.box(s.steel, -11.157, 1.561, z, .073, 1.499, 2.166)
  k.panel(print.poster, -11.198, 1.561, z, 2.064, 1.401, -quarter)
  for (const side of [-1, 1]) {
    k.box(s.metal, -11.18, 1.561 + side * .725, z, .042, .024, 2.133)
    k.box(s.steel, -11.218, 2.39, z + side * .719, .292, .037, .037)
  }
  k.box(rubber, -11.355, 2.38, z, .126, .089, 1.81)
  k.box(s.light, -11.36, 2.332, z, .072, .016, 1.76)
  pool(-11.421, 2.319, z, 1.16, 2.19)

  // A small switch room behind the queue glazing.
  k.box(s.steel, -8.957, 1.148, -4.563, 2.836, 2.288, .811)
  for (const x of [-9.882, -8.957, -8.032]) {
    k.box(ironGrey, x, 1.162, -4.131, .898, 2.155, .036)
    k.box(rubber, x, 1.738, -4.105, .562, .204, .025)
    k.box(s.steel, x + .316, 1.088, -4.069, .042, .29, .093)
    for (const u of [-.178, 0, .178]) {
      k.rod(u ? 0xa94033 : 0x83b48d, [x + u, 1.737, -4.106], [x + u, 1.737, -4.063], .033)
      k.rod(ironGrey, [x + u, 2.292, -4.581], [x + u, 3.686, -4.581], .032)
    }
    for (let i = 0; i < 9; i++) k.box(0x41494b, x, .35 + i * .033, -4.108, .451, .013, .019)
  }
  k.box(s.light, -8.96, 3.554, -3.12, 2.27, .054, .12)
  pool(-8.97, 3.51, -3.13, 3.01, 3.81)
}

function benches({ k, s, snow }: Stop) {
  for (const [x, z, side] of [[-17.6, 4.45, 1], [-4.74, -3.78, -1]]) {
    for (const sign of [-1, 1]) {
      const u = x + sign * .926
      k.box(s.steel, u, .217, z, .064, .434, .441)
      k.beam(s.steel, [u, .3, z + side * .189], [u, .894, z + side * .274], .06)
      k.box(s.metal, u, .027, z, .165, .054, .59)
    }
    for (let j = 0; j < 5; j++) {
      k.box(s.timber, x, .451, z + (j - 2) * .103, 2.339, .056, .095)
      if (j < 3) k.box(s.timber, x, .602 + j * .116, z + side * (.191 + j * .016), 2.339, .106, .047, side * .13)
    }
    if (side > 0) k.box(snow, x, .9, z + .239, 2.32, .042, .109)
    k.contactPad(x, .003, z, 3.5, 1.36)
  }
}

// A parked spark: two long spring-steel runners, a slatted ash seat and
// a foot pad on each runner behind the uprights.
function kicksled({ k, s }: Stop) {
  const x = -18.47, z = -4.34
  for (const side of [-1, 1]) {
    const u = z + side * .219
    k.box(s.steel, x - .066, .031, u, 1.59, .054, .019)
    k.box(rubber, x - .54, .071, u, .296, .026, .067)
    k.beam(s.steel, [x + .726, .03, u], [x + .875, .101, u], .018, .052)
    k.beam(s.steel, [x + .875, .101, u], [x + .956, .341, u], .016, .052)
    k.beam(enamel, [x, .055, u], [x - .069, .963, u], .041, .038)
    k.beam(s.metal, [x + .734, .058, u], [x + .371, .354, u], .024)
    k.beam(enamel, [x + .371, .354, u], [x - .02, .354, u], .036)
    k.rod(rubber, [x - .069, .974, u], [x - .069, .974, u + side * .115], .023)
    k.contactPad(x - .051, .002, u, 2.48, .243)
  }
  for (let j = 0; j < 5; j++) k.box(s.timber, x + j * .083, .384, z, .075, .024, .488)
  for (const y of [.493, .61, .75]) k.box(s.timber, x - .039, y, z, .027, .093, .43)
  k.rod(s.timber, [x - .069, .974, z - .242], [x - .069, .974, z + .242], .02)
  k.rod(ironGrey, [x + .956, .341, z - .22], [x + .956, .341, z + .22], .017)
}

function plough({ k, s, snow }: Stop) {
  const x = -12.39, z = -4.246
  k.box(ironGrey, x, .315, z, .648, .61, .724)
  k.box(s.steel, x, .637, z, .714, .087, .78)
  k.box(snow, x, .694, z, .697, .034, .765)
  k.box(rubber, x, .536, z + .369, .218, .03, .028)
  k.box(rubber, x - .325, .318, z, .019, .172, .421)
  k.panel(sign(304, 120, ctx => {
    ctx.fillStyle = '#353c40'
    ctx.fillRect(0, 0, 304, 120)
    ctx.fillStyle = '#e3d69b'
    ctx.font = '600 56px Arial'
    ctx.fillText('Strøsand', 27, 79)
  }, { emissive: .05 }), x - .337, .318, z, .41, .162, -quarter)
  k.box(0xa84d32, x - .71, .18, z, .55, .366, .049, -.122)
  k.box(s.metal, x - .71, .022, z + .021, .551, .041, .05)
  for (const dx of [-.239, -.123, 0, .123, .239]) k.box(enamel, x - .71 + dx, .182, z + .034, .024, .316, .047, -.122)
  k.rod(s.timber, [x - .71, .264, z], [x - .517, 1.386, z - .151], .019, 10)
  for (const side of [-1, 1]) {
    k.rod(rubber, [x - .52, 1.361, z - .15], [x - .49 + .092 * side, 1.474, z - .171], .015)
  }
  k.rod(rubber, [x - .591, 1.474, z - .171], [x - .389, 1.474, z - .171], .022)
  k.contactPad(x, .008, z, 1.42, 1.27)
}

// Ruts and tyre shadows on the ploughed apron use the same parking bays
// in tools/tromso_stops.py. The ground here is the level 49.6 m station cut.
function parking({ group, s }: Stop) {
  const cars = [
    ['van',-7.2,-9.1,3.19,0xc3bdb4], ['sedan',-2.97,-8.7,.03,0x98372c],
    ['suv',.25,-8.8,3.11,0xd4d8dc], ['suv',6.19,-8.8,-.068,0x4a6173],
    ['sedan',9.4,-8.6,3.2,0x637787],
  ] as const
  const parked = cars.map(([kind,x,z,yaw,paint]) => {
    const car = kind === 'van' ? buildVanGeometry() : buildPassengerCarGeometry(kind,true)
    const { color, aSurface } = car.attributes
    const tint = new THREE.Color(paint), base = new THREE.Color()
    for (let j=0; j<color.count; j++) {
      if (!aSurface.getZ(j)) continue
      base.fromBufferAttribute(color,j).multiply(tint)
      color.setXYZ(j,base.r,base.g,base.b)
    }
    car.deleteAttribute('aAxle')
    return car.rotateY(yaw).translate(x,-.417,z)
  })
  const material = new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.43, metalness:.19 })
  material.onBeforeCompile = shader => {
    shader.uniforms.powder = { value: s.concrete.map }
    shader.vertexShader = `attribute vec4 aSurface; varying vec3 dust; varying vec2 grain;\n` + shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      grain = position.xz+position.y*vec2(.52,.19);
      dust = vec3(normal.y,position.y,aSurface.x);`)
    shader.fragmentShader = `uniform sampler2D powder; varying vec3 dust; varying vec2 grain;\n` + shader.fragmentShader.replace(
      '#include <color_fragment>', `#include <color_fragment>
      float fleck = texture2D(powder,grain*.79).r;
      float flake = smoothstep(.72,.94,dust.x+.54*(fleck-.29))*smoothstep(.15,.8,dust.y);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.75,.81,.9)*(.61+fleck), flake);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(dust.z,.92,flake);')
  }
  const mesh = new THREE.Mesh(mergeGeometries(parked),material)
  mesh.name = 'Solliveien · parking'
  mesh.castShadow = mesh.receiveShadow = true
  group.add(mesh)
}

function approach({ k, s, snow, group, pool }: Stop) {
  const steel = 0x4c585c
  for (const [x, z, ground] of [[-23.4,-7.4,-.4],[13.73,4.5,-.4],[12,-10,-.4],[-2.8,-23.5,-1.2]]) {
    const y = ground+4.91
    k.rod(steel,[x,ground-.18,z],[x,y,z],.07,10)
    k.rod(rubber,[x,ground-.16,z],[x,ground+.43,z],.117,10)
    k.box(steel,x,y,z,.54,.138,.58)
    k.box(s.light,x,y-.078,z,.46,.03,.52)
    k.box(snow,x,y+.087,z,.53,.065,.55)
    pool(x,y-.122,z,8,6.5,.21)
  }
  // Snow-shed wall, maintenance steps and the timber snow fence above
  // the ploughed cut. The outer bolts sit on the exposed downhill face.
  k.box(s.concrete,18.51,.19,.32,1.14,2.07,24.74)
  k.box(steel,17.922,.36,.32,.06,1.61,24.74)
  for (let j=0;j<13;j++) {
    const z = -11.77+2.014*j
    k.box(s.timberDark,17.81,.391,z,.134,1.63,.155)
    for (const y of [.12,.96]) k.rod(s.metal,[17.73,y,z],[17.78,y,z],.046,6)
    k.box(s.steel,18.27,1.686,z,.082,1.34,.083)
  }
  for (const y of [1.55,2.28]) k.box(s.timber,18.234,y,.32,.085,.14,24.77)
  for (let j=0;j<7;j++) k.box(s.timberDark,17.86,-.27+j*.219,.32,.072,.213,24.64)
  drift(group,snow,[18.25,-12.03],[18.25,12.77],1.06,.24,1.224)
  drift(group,snow,[17.76,-11.73],[17.64,10.29],2.37,.73,-.36,.32)
  for (let j=0;j<14;j++) {
    const z=8.77+j*.39, y=-.109+j*.154
    k.box(s.concrete,13.64,y-.446,z,1.87,.84,.43)
    k.box(snow,13.64,y,z,1.84,.055,.39)
    if (!(j%4)) k.box(steel,14.51,y+.47,z,.067,1.07,.069)
  }
  k.beam(steel,[14.51,.851,8.66],[14.51,2.845,13.76],.071)
  // Short guard on the uphill side of the pedestrian ramp.
  for (let j=0;j<5;j++) {
    const z = 2.21+j*1.44
    k.box(steel,-24.94,.16,z,.108,1.31,.092)
    k.box(enamel,-24.94,.614,z,.128,.165,.117)
  }
  k.box(s.timberDark,-24.94,.492,5.06,.14,.23,6.13)
  k.box(snow,-24.94,.656,5.06,.153,.118,6.09)
  k.rod(s.timber,[-25.02,.785,2.06],[-25.02,.785,8.11],.067,10)
  const stop = sign(512,170,ctx => {
    ctx.fillStyle = '#164477'
    ctx.fillRect(0,0,512,170)
    ctx.strokeStyle = ctx.fillStyle = '#fcfaf3'
    ctx.lineWidth = 6
    ctx.strokeRect(6,6,500,158)
    ctx.font = 'bold 61px Arial'
    ctx.fillText('Til sentrum',33,108)
    ctx.lineWidth = 11
    ctx.beginPath()
    ctx.moveTo(395,85); ctx.lineTo(474,85)
    ctx.moveTo(444,55); ctx.lineTo(474,85); ctx.lineTo(444,115)
    ctx.stroke()
  })
  k.rod(s.metal,[-24.94,-.44,2.21],[-24.94,2.28,2.21],.042)
  k.box(steel,-24.94,1.941,2.21,.09,.564,1.7)
  k.panel(stop,-24.89,1.941,2.21,1.675,.551,quarter)
  k.box(snow,-24.94,2.249,2.21,.11,.065,1.7)
  drift(group,snow,[-25.06,2.57],[-25.33,8.13],1.46,.307,-.194,.24)
  drift(group,snow,[-25.52,-9.91],[-15.4,-14.97],1.56,.48,-.37,.27)
}

export function forecourt(stop: Stop) {
  const { k, s, group, floor, snow, pool } = stop
  k.box(s.concrete, -16.4, -.41, 0, 10.64, .567, 10.55)
  k.box(floor, -16.4, -.065, 0, 10.64, .13, 10.55)
  k.box(floor, -23.272, -.265, 0, Math.hypot(3.12, .4), .13, 10.55, 0, 0, Math.atan(.4 / 3.12))
  for (const side of [-1, 1]) {
    const z = side * 4.55
    drift(group, snow, [-25.67, side * 5.84], [-10.64, side * 5.84], 2.91, .688, 0, .68)
    drift(group, snow, [-21.65, side * 5.22], [-16.14, side * 5.22], 1.19, .28)
    k.box(s.timberDark, -12.907, 1.824, z, .189, .189, 3.67, quarter)
    k.box(s.metal, -12.907, .132, z, .216, .264, .215)
    k.beam(s.timber, [-12.907, 2.752, z], [-11.986, 3.635, z], .143)
    for (const h of [.085, .205, 2.793]) k.rod(rubber, [-13.023, h, z], [-12.991, h, z], .015, 6)
    k.rod(s.steel, [-11.304, .16, z + side * .47], [-11.304, 3.69, z + side * .47], .061)
    for (const h of [.38, 1.84, 3.39]) k.rod(s.metal, [-11.304, h, z + side * .47], [-11.104, h, z + side * .47], .023)
    k.contactPad(-12.907, .005, z, .943, .84)
    for (const x of [-20.77, -15.688]) {
      const h = x < -18 ? 2.49 : 1.081
      k.rod(s.steel, [x, .01, z], [x, h, z], .064, 12)
      k.rod(ironGrey, [x, 0, z], [x, .265, z], .11, 12)
      k.rod(s.light, [x, h - .242, z], [x, h - .048, z], .091, 16)
      k.rod(s.steel, [x, h - .05, z], [x, h + .041, z], .148, 16)
      k.rod(snow, [x, h + .041, z], [x, h + .078, z], .147, 16)
      for (const u of [-.098, .098]) k.box(s.steel, x + u, h - .154, z, .019, .23, .024)
      pool(x, h - .136, z, h * 1.41, h + 2.78, .088)
      k.contactPad(x, .006, z, .76, .74)
    }
  }
  drift(group, snow, [-13.09, -5.45], [-13.09, 5.45], .703, .136, 4.205)
  tickets(stop)
  noticeboard(stop)
  benches(stop)
  kicksled(stop)
  plough(stop)
  parking(stop)
  approach(stop)
}
