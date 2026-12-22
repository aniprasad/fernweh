// Invoked by rio_visitors.py. Keep the full rigs, not the source FBX scenes
// or their redundant per-frame transforms. One skin layout per body type.
import { readFileSync, writeFileSync } from 'node:fs'
import * as THREE from 'three'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

const { route = 'rio', models, clips, size } = JSON.parse(readFileSync(0, 'utf8'))
const manager = new THREE.LoadingManager()
// Pillow has already decoded and packed the maps.
manager.addHandler(/\.tga$/i, { setPath() {}, load: () => new THREE.Texture() })
const fbx = new FBXLoader(manager)
function load(name) {
  const data = readFileSync(`.cache/cast/${name}`)
  return fbx.parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '')
}

const scene = new THREE.Scene()
const rigs = new Map()
const material = new THREE.MeshStandardMaterial()
for (const { name, code, regions } of models) {
  const source = load(`${name}.fbx`)
  source.updateMatrixWorld(true)
  const mesh = source.getObjectByProperty('isSkinnedMesh', true)
  const sex = code[0]
  if (!rigs.has(sex)) {
    const group = new THREE.Group()
    group.name = sex
    group.add(source.getObjectByName('Bip01'))
    group.getObjectByName('Bip01_Footsteps').removeFromParent()
    group.traverse(node => { node.userData = {} })
    scene.add(group)
    rigs.set(sex, { group, skeleton: mesh.skeleton })
  }
  const { group, skeleton } = rigs.get(sex)
  const remap = mesh.skeleton.bones.map(bone => skeleton.bones.findIndex(b => b.name === bone.name))
  if (remap.includes(-1)) throw new Error(`Incompatible skeleton: ${code}`)
  const geo = mesh.geometry.applyMatrix4(mesh.bindMatrix)
  if (geo.index) throw new Error('Expected non-indexed FBX material groups')
  const { uv, skinIndex, skinWeight } = geo.attributes
  for (const { start, count, materialIndex } of geo.groups) {
    const part = mesh.material[materialIndex].name.slice(5)
    const [x, y, width] = regions[part]
    for (let i = start; i < start + count; i++) {
      const u = THREE.MathUtils.clamp(uv.getX(i), 0, 1)
      const v = THREE.MathUtils.clamp(uv.getY(i), 0, 1)
      uv.setXY(i, (x + 1 + u * (width - 2)) / size[0], (y + 1 + (1 - v) * (width - 2)) / size[1])
    }
  }
  geo.clearGroups()
  for (const name of ['color', 'uv1', 'uv2']) geo.deleteAttribute(name)
  const weights = Uint8Array.from(skinWeight.array, x => Math.round(x * 255))
  for (let i = 0; i < weights.length; i += 4) {
    let max = i, sum = 0
    for (let j = i; j < i + 4; j++) {
      if (weights[j] > weights[max]) max = j
      sum += weights[j]
    }
    weights[max] += 255 - sum
  }
  geo.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(weights, 4, true))
  geo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(skinIndex.array.map(i => remap[i]), 4))
  geo.setAttribute('uv', new THREE.Uint16BufferAttribute(Uint16Array.from(uv.array, x => Math.round(65535*x)), 2, true))
  const person = new THREE.SkinnedMesh(mergeVertices(geo), material)
  person.name = code
  person.bind(skeleton, new THREE.Matrix4())
  group.add(person)
}

// Bound the error between retained keys by checking every source frame,
// including the faster motion of fingers, heels and camera grips.
function simplify(track, bone) {
  const field = track.name.split('.')[1]
  const quaternion = field === 'quaternion'
  const a = bone[field].clone(), b = a.clone(), actual = a.clone(), estimate = a.clone()
  const stride = track.getValueSize()
  const { times, values } = track
  const read = (out, i) => out.fromArray(values, i * stride)
  const error = target => quaternion ? actual.angleTo(target) : actual.distanceTo(target)
  const tolerance = quaternion ? .006 : field === 'scale' ? .0002 : .065
  if (times.every((_, i) => {
    read(actual, i)
    return error(bone[field]) < tolerance
  })) return
  const keep = new Set([0, times.length - 1])
  function segment(lo, hi) {
    read(a, lo)
    read(b, hi)
    let worst = tolerance, split = -1
    for (let i = lo + 1; i < hi; i++) {
      const t = (times[i] - times[lo]) / (times[hi] - times[lo])
      if (quaternion) estimate.slerpQuaternions(a, b, t)
      else estimate.lerpVectors(a, b, t)
      read(actual, i)
      const e = error(estimate)
      if (e > worst) { worst = e; split = i }
    }
    if (split < 0) return
    keep.add(split)
    segment(lo, split)
    segment(split, hi)
  }
  segment(0, times.length - 1)
  track.times = times.filter((_, i) => keep.has(i))
  track.values = values.filter((_, i) => keep.has(Math.floor(i / stride)))
  return track
}

const animations = []
for (const [name, file] of Object.entries(clips)) {
  const { group } = rigs.get(name[0])
  const [clip] = load(file).animations
  const tracks = []
  for (const track of clip.tracks) {
    const bone = group.getObjectByName(track.name.split('.')[0])
    if (!bone) continue
    if (name.endsWith('_walk') && track.name === 'Bip01.position') {
      const distance = track.values.at(-1) - track.values[2]
      group.userData.stride = distance / 100
      for (let i = 0; i < track.times.length; i++) {
        track.values[3*i+2] -= distance * track.times[i] / clip.duration
      }
    }
    if (simplify(track, bone)) {
      track.name = `${name[0]}_${track.name}`
      tracks.push(track)
    }
  }
  animations.push(new THREE.AnimationClip(name, clip.duration, tracks))
}
for (const [sex, { group }] of rigs) {
  group.traverse(node => {
    if (node.name.startsWith('Bip01')) node.name = `${sex}_${node.name}`
  })
}
// GLTFExporter uses this browser API to assemble its binary chunk.
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend()
  }
}
const credits = readFileSync('public/rio/credits.txt','utf8').replaceAll('\r\n','\n')
const source = credits.indexOf('Microsoft Rocketbox (MIT)')
if (source < 0) throw new Error('Missing Rocketbox notice')
const notice = credits.slice(source).trim()
const cast = { 'new-york': 'The New York cast', wengen: 'The Alpine cast' }[route]
const exporter = new GLTFExporter()
exporter.register(writer => ({
  afterParse() { writer.json.asset.copyright = cast ? notice.replace('The full journey', cast) : notice },
}))
const data = await exporter.parseAsync(scene, { binary: true, animations })
writeFileSync(`public/${route}/visitors.glb`, new Uint8Array(data))
