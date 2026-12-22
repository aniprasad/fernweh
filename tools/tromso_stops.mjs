// Pose the redistributable Rocketbox skins once, then keep just a compact,
// vertex-coloured surface for the few seconds of window-to-window preview.
import { readFileSync, writeFileSync } from 'node:fs'
import { MeshoptSimplifier } from 'meshoptimizer'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { placeRiders, winterCast } from '../src/tromsoVisitors.ts'
import { visitorCast } from '../src/visitors.ts'

const data = readFileSync('public/wengen/visitors.glb')
const atlas = readFileSync(0)
const width = 1792
if (atlas.length !== width * 1920 * 4) throw new Error('Unexpected Wengen atlas')
const models = await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '')
const riders = placeRiders(visitorCast(models, new THREE.Texture(), winterCast).place)
riders.update(0, new THREE.Vector3())
const vertices = [], triangles = []
const point = new THREE.Vector3(), color = new THREE.Color()
await MeshoptSimplifier.ready
riders.group.traverse(object => {
  if (!object.isMesh || object.isInstancedMesh) return
  const shape = object.geometry.index ? object.geometry : mergeVertices(object.geometry)
  const count = shape.attributes.position.count
  const pos = new Float32Array(3 * count)
  const colors = [], opaque = []
  for (let i = 0; i < count; i++) {
    if (object.isSkinnedMesh) object.getVertexPosition(i, point)
    else point.fromBufferAttribute(shape.attributes.position, i)
    point.applyMatrix4(object.matrixWorld).toArray(pos, 3 * i)
    const uv = object.material.map ? shape.attributes.uv : null
    color.fromBufferAttribute(shape.attributes.color, i).convertLinearToSRGB()
    const index = uv ? 4 * (THREE.MathUtils.clamp(Math.floor(uv.getY(i) * 1920), 0, 1919) * width +
                            THREE.MathUtils.clamp(Math.floor(uv.getX(i) * width), 0, width - 1)) : 0
    const channel = (offset, tint) => Math.round((uv ? atlas[index + offset] : 255) * tint)
    colors.push((channel(0, color.r) >> 3) << 11 | (channel(1, color.g) >> 2) << 5 | channel(2, color.b) >> 3)
    opaque.push(!uv || atlas[index + 3] > 96)
  }
  const faces = [], source = shape.index.array
  for (let i = 0; i < source.length; i += 3) {
    const a = source[i], b = source[i + 1], c = source[i + 2]
    if (opaque[a] && opaque[b] && opaque[c]) faces.push(a, b, c)
  }
  const budget = object.isSkinnedMesh ? 1900 : 220
  const [indices] = MeshoptSimplifier.simplify(Uint32Array.from(faces), pos, 3, Math.min(faces.length, 3 * budget), .018)
  const remap = new Map()
  for (const i of indices) {
    if (!remap.has(i)) {
      remap.set(i, vertices.length / 4)
      for (let k = 0; k < 3; k++) vertices.push(Math.round(pos[3 * i + k] * 1000))
      vertices.push(colors[i])
    }
    triangles.push(remap.get(i))
  }
})
if (!vertices.length || vertices.length / 4 >= 32768) throw new Error('Invalid preview vertex count')
writeFileSync('public/tromso/stops/riders.bin', new Uint16Array([vertices.length / 4, ...vertices, ...triangles]))
