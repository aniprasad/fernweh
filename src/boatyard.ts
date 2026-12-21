import * as THREE from 'three'

// Each horizontal section can flare, taper or overhang the one below.
// All the painted sections share a vertex-colour batch per vessel.
export function boatyard() {
  const positions: number[] = [], colors: number[] = []
  const tint = new THREE.Color()
  function face(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, paint: number) {
    positions.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z)
    tint.setHex(paint)
    for (let j = 0; j < 3; j++) colors.push(tint.r,tint.g,tint.b)
  }
  function shell(x: number, z: number, beam: number, length: number,
    outline: [along: number, halfWidth: number][],
    levels: [y: number, scale: number, shift: number, paint: number][]) {
    const rim = [...outline, ...[...outline].reverse().map(([along,w]) => [along,-w])]
    let previous: THREE.Vector3[] = []
    for (const [y, scale, shift, paint] of levels) {
      const ring = rim.map(([s,w]) => new THREE.Vector3(x+w*scale*beam*.5, y, z+shift+s*scale*length*.5))
      if (previous.length) {
        for (let i = 0; i < rim.length; i++) {
          const next = (i+1)%rim.length
          face(previous[i], ring[i], ring[next], paint)
          face(previous[i], ring[next], previous[next], paint)
        }
      }
      previous = ring
    }
    const cap = levels[levels.length-1][3]
    for (let j = 2; j < rim.length; j++) face(previous[0], previous[j], previous[j-1], cap)
  }
  function geometry() {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
    geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
    geo.computeVertexNormals()
    return geo
  }
  return { shell, face, geometry }
}
