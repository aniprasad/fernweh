import * as THREE from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { urcaDeck } from './rioWalk.ts'
import { loadVisitors, visitorCast, type Visitor as Site } from './visitors.ts'

const cast = {
  clerk: 'f002', orchid: 'f003', grey: 'f008', mint: 'f006', runner: 'f013',
  polo: 'm001', stripes: 'm002', denim: 'm007', navy: 'm017', blue: 'm019',
  singlet: 'm026', umber: 'm027',
}
export type Visitor = Site<keyof typeof cast>

export function stroll(person: 'runner' | 'blue', z: number, start: number, scale: number): Visitor {
  const end = z + (z < 60 ? 54 : 49)
  const path = new THREE.CatmullRomCurve3([
    [-2.5,z],[-3.55,z+6],[-3.81,end-8],[-3.26,end-1],[-2.1,end],[-1.32,end-2],
    [-1.56,z+25],[-1.13,z+4],[-1.6,z+.46],
  ].map(([x,s]) => new THREE.Vector3(x,urcaDeck.height(s)-urcaDeck.start.y,s)),true)
  const length = path.getLength(), rate = .9+.09*Math.sin(start*7.39)
  const position = new THREE.Vector3(), tangent = new THREE.Vector3()
  return {
    person, scale,
    walk(time) {
      const distance = (time*rate+start)*(person==='blue' ? .96 : 1.07)
      const u = distance % length / length
      path.getPointAt(u,position)
      path.getTangentAt(u,tangent)
      const gradeZ = position.z>86 && position.z<140 ? -4/54 : 0
      return { position, yaw: Math.atan2(tangent.x,tangent.z), distance, speed:1, gradeX:0, gradeZ, incline:0 }
    },
  }
}

export async function loadRioVisitors() {
  return (await loadVisitors('rio',cast)).place
}

export function rioVisitors(models: GLTF, atlas: THREE.Texture) {
  return visitorCast(models,atlas,cast).place
}
