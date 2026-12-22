import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { Architecture } from './architecture.ts'
import { sceneryFiles } from './assets.ts'
import { urcaDeck } from './rioWalk.ts'

const cast = {
  clerk: 'f002', orchid: 'f003', grey: 'f008', mint: 'f006', runner: 'f013',
  polo: 'm001', stripes: 'm002', denim: 'm007', navy: 'm017', blue: 'm019',
  singlet: 'm026', umber: 'm027',
} as const
type Gesture = 'watch' | 'talk' | 'listen' | 'work' | 'wait' | 'table' | 'bench' | 'picture' | 'phone' | 'walk'
export type Visitor = [keyof typeof cast, Gesture, x: number, floor: number, z: number,
  yaw: number, offset: number, scale?: number]

// Both props are in centimetres, in the grip frame of the animated right hand.
function handheld(rig: THREE.Object3D, name: string, camera: boolean) {
  const hand = rig.getObjectByName(name)
  if (!hand) throw new Error(`Missing hand on Rio visitor: ${name}`)
  const k = new Architecture()
  if (camera) {
    k.box(0x202125,0,0,0,14.8,8.9,5)
    k.box(0x99948a,0,3.87,0,14.9,1.3,5.1)
    k.box(0x14191b,.7,4.67,0,4,2.5,5.6)
    k.rod(0x242428,[.7,0,2.4],[.7,0,9.3],3.62,18)
    k.rod(0x393d3f,[.7,0,5.8],[.7,0,7.1],3.72,18)
    k.rod(0x122834,[.7,0,9.3],[.7,0,9.44],2.94,18)
    k.box(0x394949,.8,0,-2.6,8.5,5.86,.38)
  } else {
    k.box(0x2f3435,0,0,0,7.25,14.6,.95)
    k.box(0x829aa5,0,0,-.5,6.64,13.7,.09)
    k.rod(0x151a20,[2,5.63,.44],[2,5.63,.64],.68,12)
  }
  const prop = k.finish()
  if (camera) {
    prop.position.set(11.574,9.196,4.697)
    prop.rotation.set(-3.065,.502,-.879)
  } else {
    prop.position.set(9.123,.689,1.743)
    prop.rotation.set(1.602,.523,-.969)
  }
  hand.add(prop)
}

function contacts(count: number) {
  const shade = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: `
      varying vec2 offset;
      void main() {
        offset = 2.*uv-1.;
        gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 offset;
      void main() {
        float shade = max(0.,1.-dot(offset,offset));
        gl_FragColor = vec4(.031,.024,.019,.46*shade*shade*shade);
      }`,
  })
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),shade,count*3)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  return mesh
}

function stroll(z: number) {
  const end = z + (z < 60 ? 54 : 49)
  return new THREE.CatmullRomCurve3([
    [-2.5,z],[-3.55,z+6],[-3.81,end-8],[-3.26,end-1],[-2.1,end],[-1.32,end-2],
    [-1.56,z+25],[-1.13,z+4],[-1.6,z+.46],
  ].map(([x,s]) => new THREE.Vector3(x,urcaDeck.height(s)-urcaDeck.start.y,s)),true)
}

export async function loadRioVisitors() {
  const files = sceneryFiles('rio')
  const [models, atlas] = await Promise.all([
    files.binary('visitors.glb').then(data => new GLTFLoader().parseAsync(data,'')),
    files.photo('visitors.webp',4),
  ])
  return rioVisitors(models,atlas)
}

export function rioVisitors({ scene, animations }: GLTF, atlas: THREE.Texture) {
  atlas.colorSpace = THREE.SRGBColorSpace
  const clothing = new THREE.MeshStandardMaterial({
    map: atlas, roughness: .79, envMapIntensity: .56, side: THREE.DoubleSide,
    shadowSide: THREE.FrontSide, alphaTest: .39, alphaToCoverage: true,
  })
  // Keep just one mesh under each template skeleton; clones share the packed
  // geometry and atlas, never the pose or the animation clock.
  const shapes = new Map<string, THREE.BufferGeometry>()
  for (const rig of scene.children) {
    const bodies = rig.children.filter(o => o instanceof THREE.SkinnedMesh)
    if (!bodies.length) throw new Error(`Empty visitor rig: ${rig.name}`)
    for (const body of bodies) shapes.set(body.name,body.geometry)
    for (const body of bodies.slice(1)) rig.remove(body)
    bodies[0].material = clothing
  }
  function actor([person,gesture,x,y,z,yaw,start,scale=1]: Visitor) {
    const code = cast[person], id = code[0]
    const template = scene.getObjectByName(id)
    const clip = THREE.AnimationClip.findByName(animations,`${id}_${gesture}`)
    const shape = shapes.get(code)
    if (!template || !shape || !clip) throw new Error(`Missing Rio visitor or action: ${code} ${gesture}`)
    const rig = clone(template)
    const body = rig.children.find(o => o instanceof THREE.SkinnedMesh)
    if (!body) throw new Error(`No skinned mesh for ${person}`)
    body.geometry = shape
    body.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,93,0),126)
    body.castShadow = body.receiveShadow = true
    rig.name = `${person} · ${gesture}`
    rig.scale.setScalar(.01*scale)
    rig.position.set(x,y,z)
    rig.rotation.y = yaw
    if (gesture === 'picture' || gesture === 'phone') handheld(rig,`${id}_Bip01_R_Hand`,gesture === 'picture')
    const feet = body.skeleton.bones.filter(b => b.name.endsWith('_Foot'))
    const mixer = new THREE.AnimationMixer(rig)
    const action = mixer.clipAction(clip).play()
    const restClip = THREE.AnimationClip.findByName(animations,`${id}_listen`)
    const rests = gesture === 'picture' || gesture === 'watch'
    if (rests && !restClip) throw new Error(`Missing resting pose for ${person}`)
    const rest = rests && restClip ? mixer.clipAction(restClip).play() : null
    const path = gesture === 'walk' ? stroll(z) : null
    const length = path?.getLength() ?? 0
    const stride = rig.userData.stride * scale
    if (path && (!Number.isFinite(stride) || stride<=0)) throw new Error(`Missing stride for ${person}`)
    const tangent = new THREE.Vector3()
    const base = new THREE.Vector3()
    const rate = .9 + .09*Math.sin(start * 7.39)
    const seat = gesture === 'bench' || gesture === 'table'
    const update = (time: number, eye: THREE.Vector3, shade: THREE.InstancedMesh) => {
      let t = time * rate + start
      if (path) {
        const distance = t*(id === 'm' ? .96 : 1.07)
        const u = distance % length / length
        path.getPointAt(u,rig.position)
        path.getTangentAt(u,tangent)
        rig.rotation.y = Math.atan2(tangent.x,tangent.z)
        t = distance / stride * clip.duration
      }
      const range = rig.position.distanceToSquared(eye)
      rig.visible = range < 93**2
      if (!rig.visible) return
      body.castShadow = range < 32**2
      // Let the gaze settle between glances or photographs. Sampling both
      // actions absolutely also makes a paused camera pan frame-stable.
      if (rest) {
        rest.time = t % rest.getClip().duration
        t %= gesture === 'picture' ? 23 : 16
        action.weight = THREE.MathUtils.smoothstep(Math.min(t,clip.duration-t),0,.65)
        rest.weight = 1-action.weight
      }
      action.time = t % clip.duration
      mixer.update(0)
      if (range > 33**2) return
      rig.updateMatrixWorld(true)
      const slope = path && rig.position.z > 86 && rig.position.z < 140 ? -4/54 : 0
      const floor = rig.position.y
      const { x: px, z: pz } = rig.position
      shadow(shade,px,floor,pz,rig.rotation.y,.96,seat ? 1.14 : .79,slope)
      for (const foot of feet) {
        base.setFromMatrixPosition(foot.matrixWorld).applyMatrix4(inverse)
        const height = floor+slope*(base.z-pz)
        const pressure = 1-THREE.MathUtils.smoothstep(base.y-height,.11,.21)
        if (pressure > 0) shadow(shade,base.x,height,base.z,rig.rotation.y,.31*pressure,.59*pressure,slope)
      }
    }
    return {rig,update}
  }
  const inverse = new THREE.Matrix4()
  const imprint = new THREE.Object3D()
  function shadow(patches: THREE.InstancedMesh, x: number, y: number, z: number, yaw: number, w: number, h: number, slope: number) {
    imprint.position.set(x,y+.006,z)
    imprint.rotation.set(-Math.atan(slope),yaw,0,'XYZ')
    imprint.scale.set(w,1,h)
    imprint.updateMatrix()
    patches.setMatrixAt(patches.count++,imprint.matrix)
  }
  return (sites: Visitor[]) => {
    const people = sites.map(actor)
    const group = new THREE.Group()
    const shade = contacts(people.length)
    group.add(...people.map(p => p.rig),shade)
    const localEye = new THREE.Vector3()
    return {
      group,
      update(t: number, eye: THREE.Vector3) {
        group.updateWorldMatrix(true,false)
        inverse.copy(group.matrixWorld).invert()
        localEye.copy(eye).applyMatrix4(inverse)
        shade.count = 0
        for (const p of people) p.update(t,localEye,shade)
        shade.instanceMatrix.needsUpdate = true
      },
    }
  }
}
