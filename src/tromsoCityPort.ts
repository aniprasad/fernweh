import * as THREE from 'three'
import { seedAt, Town, type Path } from './tromsoCityParts'

function frame(x: number, y: number, z: number, angle: number) {
  const c = Math.cos(angle), s = Math.sin(angle)
  return (u: number, v: number, up: number) =>
    new THREE.Vector3(x+c*u-s*v,y+up,z+s*u+c*v)
}

function arcticCathedral(town: Town) {
  const angle = .886, x = -202, z = -1050
  const y = town.height(x,z)+.49
  const p = frame(x,y,z,angle)
  town.box(x,y-2.45,z,51,4.9,22.6,angle,0x87868a)
  town.box(x,y+.03,z,51.4,.35,23.3,angle,0xe6e7e6)
  // Eleven overlapping concrete leaves. The west end towers above the
  // road; the lower, stained-glass east end faces the cableway.
  const ridges = [31.4,29,26.3,24.1,21.6,19.4,17.1,15.3,16.9,19.3,21.4]
  for (let i=0; i<ridges.length; i++) {
    const h = ridges[i], w = 6.58+h*.23
    const start = -26+i*4.51, end = start+4.16
    for (const side of [-1,1]) {
      const v = w*side
      town.panel([p(start,v,0),p(end,v,0),p(end,0,h),p(start,0,h)],0xf1eee1,.46)
      for (const u of [start,end]) {
        town.beam(p(u,v,0),p(u,0,h),.32,.44,0xecf0f4,.27)
      }
      town.beam(p(start,v,.1),p(end,v,.1),.53,.68,0xc6c5bc)
      if (i) {
        const h0 = ridges[i-1], v0 = side*(6.58+h0*.23)
        town.panel([p(start-.39,v0,0),p(start,v,0),p(start,0,h),p(start-.39,0,h0)],0x66472c,1.04)
        const light = p(start,v+side*.2,.94)
        town.bulbs.add(light.x,light.y,light.z,0xffdca0,.31,.83)
      }
    }
  }
  const front = -26, back = 23.26
  town.panel([p(front,-13.8,0),p(front,13.8,0),p(front,0,31.4)],0x43362c,.9)
  for (let i=-5; i<=5; i++) {
    const v = i*2.36
    town.beam(p(front-.13,v,0),p(front-.13,v,31*(1-Math.abs(v)/13.8)),.15,.19,0x43444b)
  }
  town.beam(p(front-.38,0,.4),p(front-.38,0,30),.78,.72,0xf4f4eb,.45)
  town.beam(p(front-.38,-5.7,17.3),p(front-.38,5.7,17.3),.8,.62,0xf4f4eb,.45)
  const glass = [0x41668b,0xe9a863,0x3c738f,0x885239,0x665e91,0xc4c5a8]
  for (let i=0; i<14; i++) {
    const a = (i-7)*1.64, b = a+1.64
    const top = (v: number) => 21.4*(1-Math.abs(v)/11.5)
    town.panel([p(back,a,0),p(back,b,0),p(back,b,top(b))],glass[i%6],.9)
    town.panel([p(back,a,0),p(back,b,top(b)),p(back,a,top(a))],glass[(i*5+1)%6],.73)
    town.beam(p(back+.1,a,0),p(back+.1,a,top(a)),.14,.14,0x38343c)
  }
  for (let i=0; i<5; i++) {
    const step = p(front-1.4-i*.87,0,-.69-i*.25)
    town.box(step.x,step.y,step.z,1.6,1.44,12+i*.61,angle,0xc2c7d0)
  }
}

function downtown(town: Town) {
  // Domkirken: timber nave, transepts and the dark copper spire.
  const x = -1397, z = -1054, a = .217, y = town.height(x,z)
  const p = frame(x,y,z,a)
  town.box(x,y+3.28,z,38,12.6,15.6,a,0xac9568)
  town.box(x,y+3.58,z,10.8,12.1,24,a,0xb29d76)
  for (const side of [-1,1]) {
    town.panel([p(-20,0,16),p(20,0,16),p(20,side*8.42,9.5),p(-20,side*8.42,9.5)],0xc7cdd4)
    town.panel([p(side*19,-8,9.5),p(side*19,8,9.5),p(side*19,0,16)],0x997859)
    town.panel([p(0,-12,14),p(0,12,14),p(6*side,12,9.5),p(6*side,-12,9.5)],0x979da3)
    for (const u of [-14,-10,-7,7,10,14,17]) {
      const q = p(u,side*7.85,5.6)
      town.box(q.x,q.y,q.z,1.44,4.8,.1,a,0xffbf69,.94)
    }
  }
  const bell = p(-18.4,0,10)
  town.box(bell.x,bell.y,bell.z,7.5,24.6,7.5,a,0xb6a480)
  town.box(bell.x,y+21.6,bell.z,8.6,.7,8.6,a,0x524538)
  const apex = p(-18.4,0,36.6)
  for (const s of [-1,1]) {
    town.panel([p(-18.4+s*4.4,-4.4,22),p(-18.4+s*4.4,4.4,22),apex],0x404c49)
    town.panel([p(-22.8,s*4.4,22),p(-14,s*4.4,22),apex],0x58625e)
    const q = p(-18.4,s*3.81,17.9)
    town.box(q.x,q.y,q.z,2.6,3.7,.13,a,0xe4a44b,.79)
  }
  town.box(apex.x,apex.y+1.2,apex.z,.28,3.3,.28,a,0xe5ba72,.48)
  town.box(apex.x,apex.y+1.66,apex.z,.21,.24,2.1,a,0xe5ba72,.48)

  // Polaria, a row of tilted ice floes by the small-boat basin.
  const ice = frame(-1631,2.9,-471,.889)
  for (let i=0; i<6; i++) {
    const h = 7.6+i*.7, u = (i-2.5)*9.7
    const q = ice(u,0,h*.35)
    town.box(q.x,q.y,q.z,10.7,h+3,25,.889,0x284254,.15)
    town.box(q.x,q.y+.45,q.z,7.3,h+4,28.9,.889,0xd6d9d6,.17,.21+i*.043)
  }
  for (const [bx,bz,h] of [[-1385,-899,39],[-1059,-1619,38],[-1283,-1092,35.2]]) {
    town.bulbs.add(bx,town.height(bx,bz)+h+2,bz,0xff4931,.35,.87)
  }
}

function skiff(town: Town, point: THREE.Vector3, a: number, seed: number) {
  const p = frame(point.x,0,point.z,a)
  const w = 1.12+seed*.57, l = 3.11+seed*2.1
  const bow = p(l,0,1.45)
  for (const s of [-1,1]) {
    const v = s*w, stern = p(-l,v,1.18), shoulder = p(l*.33,v,1.27)
    town.panel([p(-l,0,1.18),stern,shoulder,bow],0xd3d9df)
    town.panel([stern,shoulder,p(l*.33,v*.87,-.14),p(-l,v*.87,-.14)],seed < .19 ? 0x833826 : 0x434b58)
    town.panel([shoulder,bow,p(l*.8,0,-.09),p(l*.33,v*.87,-.14)],0xbbbfc4)
  }
  town.box(point.x,1.74,point.z,l*.95,1.05,w*1.54,a,seed < .45 ? 0x585d6a : 0xa2a7b2)
  town.box(point.x,2.36,point.z,l*1.06,.22,w*1.64,a,0xe5e8ee)
  if (seed > .63) town.box(point.x,6.23,point.z,.106,8.1,.106,a,0x6b6464)
}

export function waterfront(town: Town, paths: Path[]) {
  arcticCathedral(town)
  downtown(town)
  for (const { points, kind } of paths) {
    if (kind < 5) continue
    const pontoon = kind === 7, mole = kind === 6
    let chain = 0, next = 4
    for (let i=1; i<points.length; i++) {
      const a = points[i-1], b = points[i]
      const length = a.distanceTo(b)
      const angle = Math.atan2(b.z-a.z,b.x-a.x)
      const top = pontoon ? .57 : mole ? 1.68 : 2.62
      const p = frame(a.x,top,a.z,angle)
      const half = pontoon ? .97 : mole ? 2.09 : 1.46
      town.panel([p(0,-half,0),p(length,-half,0),p(length,half,0),p(0,half,0)],0xbcc1ca)
      for (const s of [-1,1]) {
        const v = s*half, toe = mole ? s*5.36 : v
        town.panel([p(0,v,0),p(length,v,0),p(length,toe,-top-.9),p(0,toe,-top-.9)],
          mole ? 0x575464 : 0x534c48)
      }
      while (next < chain+length) {
        const u = next-chain
        const seed = seedAt(a.x+u,a.z)
        const q = p(u,0,0)
        if (pontoon) {
          const side = seed > .5 ? 1 : -1
          const boat = p(u,side*(5.27+seed*2.5),0)
          if (town.height(boat.x,boat.z) < .3) skiff(town,boat,angle+side*Math.PI/2,seed)
          if (seed < .32) town.box(q.x,1.14,q.z,.32,2.58,.32,angle,0x66635b)
        } else if (!mole) {
          const h = seed > .8 ? 10.7 : 5.86
          town.box(q.x,top+h*.5,q.z,.16,h,.16,angle,0x484d58)
          town.box(q.x,top+h,q.z,.61,.32,.67,angle,0xffdbb5,1.13)
          const color = seed > .69 ? 0xffb564 : seed > .18 ? 0xffd4a3 : 0xc2deff
          town.harborLight(q.x,top+h,q.z,color,.37+seed*.38,.78+.66*seedAt(q.z,q.x))
          for (const s of [-1,1]) {
            const fender = p(u,s*1.56,-1.25)
            town.box(fender.x,fender.y,fender.z,1.3,3.47,.51,angle,0x2a282d)
          }
        }
        next += pontoon ? 5.71+seed*2.95 : 18+seed*21
      }
      chain += length
    }
    if (mole) {
      const a = points[0], b = points[points.length-1]
      const p = town.height(a.x,a.z) > town.height(b.x,b.z) ? b : a
      town.box(p.x,3.4,p.z,1.91,4.62,1.91,0,0xdddbd9)
      town.box(p.x,4.92,p.z,1.99,.91,1.99,0,0xad3930)
      town.harborLight(p.x,5.94,p.z,p === a ? 0xff471a : 0x62ffbb,.46,1.17)
    }
  }
}
