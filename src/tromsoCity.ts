import * as THREE from 'three'
import { sceneryFiles } from './assets'
import { neighborhoods } from './tromsoCityHomes'
import { Town, type Ground, type Path } from './tromsoCityParts'
import { waterfront } from './tromsoCityPort'
import { streets } from './tromsoCityRoads'
import type { TromsoLight } from './tromsoLight'

function network(data: ArrayBuffer) {
  const rows = new Int16Array(data)
  const paths: Path[] = []
  for (let i=0; i<rows.length;) {
    const tag = rows[i++], n = rows[i++]
    if (tag < 0 || tag > 15 || !(n >= 2) || i+n*2 > rows.length) throw new Error('Invalid Tromsø road survey')
    const scale = tag & 8 ? .125 : .5
    const points: THREE.Vector3[] = []
    for (let j=0; j<n; j++) points.push(new THREE.Vector3(rows[i++]*scale,0,rows[i++]*scale))
    paths.push({ kind: tag & 7, points })
  }
  if (!paths.some(p => p.kind === 3)) throw new Error('Tromsø bridge missing from survey')
  return paths
}

export async function tromsoCity(scene: THREE.Scene, light: TromsoLight, height: Ground) {
  const files = sceneryFiles('tromso/city')
  const [roofs, routes, rooms] = await Promise.all([
    files.binary('roofs.bin'), files.binary('streets.bin'), files.photo('rooms.webp'),
  ])
  const paths = network(routes)
  const town = new Town(light,height)
  neighborhoods(town,roofs,rooms)
  waterfront(town,paths)
  const update = streets(town,paths)
  town.finish()
  update(new THREE.Vector3())
  scene.add(town.group)
  return { update, shore: town.shore }
}
