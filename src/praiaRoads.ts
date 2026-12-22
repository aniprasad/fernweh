import * as THREE from 'three'
import { rioLower } from './lift.ts'

export function road(points: [number,number][], loop = false) {
  return new THREE.CatmullRomCurve3(points.map(([x,z]) => new THREE.Vector3(x,0,z)),loop)
}

// IPP Logradouros, in the boarding frame of Estacao I. The distant city
// layer omits square perimeters. Use one alignment for paint, traffic and roots.
export const ring = road([
  [38,141],[17,157],[-51,187],[-90,207],[-103,196],[-106,192],[-112,128],[-123,104],
  [-126,95],[-125,85],[-120,76],[-114,72],[-99,69],[4,89],[17,96],[28,105],[39,105],[50,115],[53,129],
],true)

export const paths = [
  ring, road([[27,105],[30,82],[24,41],[1,40],[-19,40],[-32,52],[-45,79]]),
  road([[50,115],[103,109],[190,99]]),road([[53,129],[68,126],[120,119],[191,112]]),
  road([[-90,207],[-106,219],[-114,245],[-114,283]]),
  road([[-114,72],[-135,63],[-153,50],[-146,36],[-126,42],[-107,70]]),
]

const streets = paths.flatMap(path => path.getSpacedPoints(Math.ceil(path.getLength())))
export function clearOfRoad(x: number,z: number,r: number) {
  return !streets.some(p => (x-p.x)**2+(z-p.z)**2 < r*r)
}

const c = Math.cos(rioLower.heading), s = Math.sin(rioLower.heading)
export function onPraiaRoad(east: number,south: number) {
  const dx = east-rioLower.bottom.x, dz = south-rioLower.bottom.z
  if (Math.abs(dx)>340 || Math.abs(dz)>340) return false
  return !clearOfRoad(c*dx-s*dz,s*dx+c*dz,6)
}
