import * as THREE from 'three'
import { Architecture } from './architecture.ts'
import { loadVisitors, type Visitor } from './visitors.ts'
import { footpaths } from './walkers.ts'

export const winterCast = {
  parka: 'f004', cardigan: 'f017', friend: 'f012', birder: 'm009', shell: 'm022', red: 'm024',
}
type Person = keyof typeof winterCast
type Place = Awaited<ReturnType<typeof loadVisitors<Person>>>['place']
type Wardrobe = [site: Visitor<Person>, wool?: number, scarf?: number, coat?: number]

// Centimetres in the head/neck bone frames: +X up, +Y forward. Separate
// collars let people turn their heads inside the folds of their scarves.
function knit(rig: THREE.Object3D, person: Person, dye: number, collar: boolean) {
  const bone = rig.getObjectByName(`${winterCast[person][0]}_Bip01_${collar ? 'Neck' : 'Head'}`)!
  const band = !collar && person === 'parka' // leave the hair knot exposed
  const broad = person === 'red'
  const color = new THREE.Color(dye)
  const rings = collar ? [
    [-9, .71, .44], [-6.8, .94, .78], [-4.4, .98, 1], [-2.8, .94, .56],
    [-2, 1, .92], [.3, 1.02, 1], [1.4, .94, .74], [2, .93, .59], [3, .96, 1], [5.4, .83, .96], [5.7, .54, .41],
  ] : [
    [8.9, .84, .4], [8.6, 1, .7], [9.2, 1.05, 1], [12.9, 1.05, .95], [13.7, 1.03, .78],
    [14, .97, .58], ...(band ? [[13.8, .79, .32]] : [
      [14.7, .98, .88], [16.3, .97, 1], [19, .94, .97], [22, .84, .93], [24.8, .67, 1],
      [26.6, .39, .87], [27, .14, .85], [26.6, 0, .65],
    ]),
  ]
  const points: number[] = [], colors: number[] = [], indices: number[] = []
  const sides = 40
  for (const [i, [height, size, light]] of rings.entries()) {
    for (let j = 0; j < sides; j++) {
      const a = j * Math.PI * 2 / sides, c = Math.cos(a), s = Math.sin(a)
      const pleat = Math.sin(3 * a + i * .24) + .5 * Math.sin(7 * a + .9)
      const r = size * (1 + (collar ? .043 : .015) * pleat)
      if (collar) {
        points.push(height - 1.6 * c + 1.2 * Math.sin(a + .56 * i), 1.8 + r * c * 14.7, r * s * 13.4)
      } else if (band) {
        const taper = (height - 8.6) / 5.4
        points.push(height - .7 + c * 4.3 + .46 * s, r * c * (11.7 - .9 * taper) - 1.43 - .43 * taper,
          r * s * (8.9 - .35 * taper))
      } else {
        const tilt = 1 - THREE.MathUtils.smoothstep(height, 14, 25)
        points.push(height + c * tilt * 5.25 + .45 * s + (broad ? 1.6 : 0),
          r * c * (broad ? 14.2 : 12.1) - (broad ? 2.3 : .78) - (1 - tilt) * 2.7, r * s * (broad ? 11.3 : 10.1))
      }
      const value = light * (.96 + .075 * pleat)
      colors.push(color.r * value, color.g * value, color.b * value)
      if (i) {
        const p = i * sides + j, q = i * sides + (j + 1) % sides
        indices.push(p - sides, q - sides, p, p, q - sides, q)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const wool = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .93 })
  wool.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 yarn;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nyarn = position;')
    shader.fragmentShader = 'varying vec3 yarn;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float angle = atan(yarn.y, yarn.z);
      float rib = cos(83.*angle + .31*sin(8.*yarn.x));
      float stitch = cos(17.*yarn.x + .61*abs(rib));
      diffuseColor.rgb *= 1.+(.16*rib+.07*stitch)*(1.-smoothstep(.15,.73,length(fwidth(yarn))));
    `)
  }
  const mesh = new THREE.Mesh(geometry, wool)
  mesh.name = collar ? 'Ullhals' : band ? 'Pannebånd' : 'Lue'
  mesh.castShadow = mesh.receiveShadow = true
  bone.add(mesh)
}

function uniform(rig: THREE.Object3D, clerk: boolean) {
  const k = new Architecture()
  if (clerk) {
    for (const side of [-1, 1]) {
      k.beam(0x9f3830, [5.7 * side, 147, 0], [5.2 * side, 137, 9.3], .84, .24)
      k.beam(0x9f3830, [5.2 * side, 137, 9.3], [3.2 * side, 130, 12.67], .84, .24)
      k.beam(0x9f3830, [3.2 * side, 130, 12.67], [0, 125.1, 12.09], .84, .24)
    }
    k.box(0x24333a, 0, 122.9, 11.97, 6.38, 4.31, .48, .162)
    k.box(0xf6e8d1, 0, 122.64, 12.21, 5.83, 3.18, .08, .162)
    k.box(0x28465a, -.97, 122.66, 12.3, 2.91, .61, .08, .162)
  } else {
    const canvas = 0x2c393a, leather = 0x905738
    k.box(canvas, 0, 122, 14.2, 19.3, 32, .54)
    k.box(0x405153, 0, 124, 14.59, 13, 7.8, .34)
    k.box(leather, 0, 127.9, 14.79, 13, .32, .17)
    for (const side of [-1, 1]) {
      k.box(canvas, 13.16 * side, 122, 11.59, 9.2, 32, .54, 0, side * .584)
      k.beam(leather, [9.55 * side, 152, 2], [7.51 * side, 143, 11.9], 2.31, .46)
      k.beam(leather, [7.51 * side, 143, 11.9], [7.38 * side, 135.6, 14.66], 2.31, .46)
      k.rod(0xbfa572, [7.4 * side, 136.86, 14.36], [7.4 * side, 136.86, 14.88], .56)
    }
  }
  const garment = k.finish()
  rig.add(garment)
  rig.getObjectByName(`${clerk ? 'f' : 'm'}_Bip01_Spine2`)!.attach(garment)
}

// Tailor only this instance, never the shared body used by the other cast.
function dress(rig: THREE.Object3D, [site, hat, scarf, coat]: Wardrobe) {
  const person = Array.isArray(site) ? site[0] : site.person
  const outside = hat || scarf
  const body = rig.children.find(o => o instanceof THREE.SkinnedMesh)!
  const geometry = body.geometry = body.geometry.clone()
  const positions = geometry.getAttribute('position')
  const hand = new THREE.Color(outside ? 0x344854 : 0xffffff), shell = new THREE.Color(coat)
  const shades = new Float32Array(positions.count * 3)
  const cuff = winterCast[person][0] === 'f' ? 48 : 55
  const fabric = new THREE.Color()
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i)
    const padding = THREE.MathUtils.smoothstep(y, 86, 101) * (1 - THREE.MathUtils.smoothstep(y, 135, 145))
    const loft = outside ? padding * (1 - THREE.MathUtils.smoothstep(Math.abs(x), 15, 23)) : 0
    positions.setXYZ(i, x + 1.4 * loft * Math.tanh(.15 * x), y, z + 2.3 * loft * Math.tanh(.14 * z))
    fabric.setRGB(1, 1, 1).lerp(shell, padding)
    if (Math.abs(x) > cuff) fabric.copy(hand)
    fabric.toArray(shades, i * 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(shades, 3))
  const material = body.material.clone()
  material.vertexColors = true
  body.material = material
  if (hat) knit(rig, person, hat, false)
  if (scarf) knit(rig, person, scarf, true)
  if (!outside) uniform(rig, person === 'cardigan')
}

function party(place: Place, ...visitors: Wardrobe[]) {
  const people = place(visitors.map(([site]) => site))
  visitors.forEach((guest, i) => {
    if (guest[1] || guest[2] || guest[3]) dress(people.group.children[i], guest)
  })
  return people
}

// The offline preview samples the same four riders and the same poses.
export function placeRiders(place: Place) {
  const riders = party(place,
    [['shell', 'picture', -.94, .006, -1.89, -2.39, 0, 1.012, 0x644332], 0x415369, 0xb06836, 0x97b5be],
    [['parka', 'phone', -.52, .011, -.59, -.86, 5.12, .946], 0x70908c, 0xd6b998],
    [['birder', 'watch', -1.16, .006, 1.93, -.82, 8.37, .958, 0x384852], 0xaa4a31, 0x334051, 0x95a7a2],
    [['red', 'talk', .21, .006, 1.36, -2.69, 5, 1.003], 0x333941, 0x53647b],
  )
  return {
    group: riders.group,
    update(secondsFromPass: number, eye: THREE.Vector3) {
      // Use the second shutter cycle: everyone is already moving as the
      // cars come into range, even if we waited several minutes to board.
      riders.update(29 + secondsFromPass, eye)
    },
  }
}

export async function tromsoVisitors() {
  const { place } = await loadVisitors('wengen', winterCast)
  const [platform] = footpaths([[3.9,0,-3.18],[4.02,0,-1.75],[4.04,0,1.63],[3.90,0,3.29]], .96, 3)
  const lower = party(place,
    [['cardigan', 'listen', -10.08, .004, 3.08, -1.69, 3.2], undefined, undefined, 0x759bb4],
    [['parka', 'phone', -14.04, .004, -4.27, 1.19, 5.9, .984, 0x333d42], 0x537880, 0x824439],
    [['shell', 'watch', -5.12, 0, 3.43, 2.06, 11.3, .962, 0x6d4329], undefined, 0x334155, 0x96b9aa],
    [{ person: 'red', walk: platform, scale: .976 }, 0x2b333a, 0x47515c],
  )
  const upper = party(place,
    [['birder', 'picture', -25.28, 0, -6.88, 2.83, 3.7, 1, 0x38454c], 0x354e55, 0x933e26, 0x95ad93],
    [['parka', 'watch', -10.44, .005, -6.39, -2.68, .47, .95], 0x975438, 0xc2b49a],
    [['cardigan', 'bench', -20.71, .007, 6.34, 1.56, 1.47]],
    [['friend', 'bench', -19.19, .007, 6.34, -1.64, 17.31]],
    [['red', 'wait', -15.3, 0, 9.08, -2.92, 8.7, .978], undefined, undefined, 0xc49c81],
  )
  return { lower, upper, riders: placeRiders(place) }
}
