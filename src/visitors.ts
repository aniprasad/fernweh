import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { Architecture } from './architecture.ts'
import { sceneryFiles } from './assets.ts'
import { daypack } from './daypack.ts'
import type { Footpath } from './walkers.ts'

type Gesture = 'watch' | 'talk' | 'listen' | 'work' | 'wait' | 'table' | 'bench' | 'picture' | 'phone'
  | { clip: THREE.AnimationClip, sample: (clipTime: number) => void }
export type Visitor<Name extends string> =
  | [Name, Gesture, x: number, floor: number, z: number, yaw: number, offset: number, scale?: number, pack?: number]
  | { person: Name, walk: Footpath, scale?: number, pack?: number }

// Both props are in centimetres, in the grip frame of the animated right hand.
function handheld(rig: THREE.Object3D, name: string, camera: boolean) {
  const hand = rig.getObjectByName(name)
  if (!hand) throw new Error(`Missing hand on visitor: ${name}`)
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

export async function loadVisitors<Name extends string>(folder: 'wengen' | 'new-york' | 'rio', cast: Record<Name,string>) {
  const files = sceneryFiles(folder)
  const [models, atlas] = await Promise.all([
    files.binary('visitors.glb').then(data => new GLTFLoader().parseAsync(data,'')),
    files.photo('visitors.webp',4),
  ])
  return visitorCast(models,atlas,cast)
}

export function visitorCast<Name extends string>({ scene, animations }: GLTF, atlas: THREE.Texture, cast: Record<Name,string>) {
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
  function actor(site: Visitor<Name>) {
    const path = Array.isArray(site) ? undefined : site.walk
    const [person,gesture,x,y,z,yaw,start,scale=1,pack] = Array.isArray(site)
      ? site : [site.person,'walk',0,0,0,0,0,site.scale,site.pack] as const
    const code = cast[person], id = code[0]
    const template = scene.getObjectByName(id)
    const clip = typeof gesture === 'string' ? THREE.AnimationClip.findByName(animations,`${id}_${gesture}`) : gesture.clip
    const shape = shapes.get(code)
    if (!template || !shape || !clip) throw new Error(`Missing visitor or action: ${code} ${gesture}`)
    const rig = clone(template)
    const body = rig.children.find(o => o instanceof THREE.SkinnedMesh)
    if (!body) throw new Error(`No skinned mesh for ${person}`)
    body.geometry = shape
    body.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,93,0),126)
    body.castShadow = body.receiveShadow = true
    if (pack !== undefined) daypack(rig,id,pack)
    rig.name = `${person} · ${typeof gesture === 'string' ? gesture : clip.name}`
    rig.scale.setScalar(.01*scale)
    rig.position.set(x,y,z)
    rig.rotation.y = yaw
    if (gesture === 'picture' || gesture === 'phone') handheld(rig,`${id}_Bip01_R_Hand`,gesture === 'picture')
    const feet = body.skeleton.bones.filter(b => b.name.endsWith('_Foot'))
    const mixer = new THREE.AnimationMixer(rig)
    const action = mixer.clipAction(clip).play()
    const restClip = THREE.AnimationClip.findByName(animations,`${id}_listen`)
    const rests = gesture === 'picture' || gesture === 'watch' || path
    if (rests && !restClip) throw new Error(`Missing resting pose for ${person}`)
    const rest = rests && restClip ? mixer.clipAction(restClip).play() : null
    const stride = Number(rig.userData.stride) * scale
    if (path && (!Number.isFinite(stride) || stride<=0)) throw new Error(`Missing stride for ${person}`)
    // The thighs are children of Spine on these rigs. Bending Spine1 keeps
    // the planted foot fixed while the chest and pack lean into the grade.
    const spine = path && rig.getObjectByName(`${id}_Bip01_Spine1`)
    if (path && !spine) throw new Error(`Missing walking spine for ${person}`)
    const pose = spine?.quaternion.clone()
    const balance = new THREE.Quaternion()
    const lateral = new THREE.Vector3(0,0,1)
    const base = new THREE.Vector3()
    const rate = .9 + .09*Math.sin(start * 7.39)
    const seat = gesture === 'bench' || gesture === 'table'
    const update = (time: number, eye: THREE.Vector3, shade: THREE.InstancedMesh) => {
      let t = time * rate + start
      const step = path?.(time)
      if (step) {
        rig.position.copy(step.position)
        rig.rotation.set(0,step.yaw,0)
        if (step.incline) {
          rig.rotation.set(-Math.atan(step.gradeZ),0,Math.atan(step.gradeX),'XYZ')
          rig.rotateY(step.yaw)
        }
      }
      const range = rig.position.distanceToSquared(eye)
      rig.visible = range < (step ? 185 : 93)**2
      if (!rig.visible) return
      body.castShadow = range < 32**2
      // Let the gaze settle between glances or photographs. Sampling both
      // actions absolutely also makes a paused camera pan frame-stable.
      if (rest) {
        rest.time = t % rest.getClip().duration
        if (step) {
          t = step.distance / stride * clip.duration
          action.weight = step.speed
        } else {
          t %= gesture === 'picture' ? 23 : 16
          action.weight = THREE.MathUtils.smoothstep(Math.min(t,clip.duration-t),0,.65)
        }
        rest.weight = 1-action.weight
      }
      action.time = t % clip.duration
      if (typeof gesture !== 'string') gesture.sample(action.time)
      // The mixer can skip an unchanged track when the ride is paused.
      // Undo the previous lean before sampling the new walking pose.
      if (spine && pose) spine.quaternion.copy(pose)
      mixer.update(0)
      if (spine && pose) {
        pose.copy(spine.quaternion)
        if (step) {
          const pitch = Math.atan(step.incline)
          const load = pack === undefined ? 0 : .061*step.speed
          spine.quaternion.premultiply(balance.setFromAxisAngle(lateral,load+pitch*(pitch > 0 ? 1.86 : 1.33)))
        }
      }
      rig.updateMatrixWorld(true)
      // A skin leaving the shadow frustum can still have the previous
      // shadow pass's bone texture. Upload the pose at the new car position.
      body.skeleton.update()
      if (range > 33**2) return
      const dx = step?.gradeX ?? 0, dz = step?.gradeZ ?? 0
      const floor = rig.position.y
      const { x: px, z: pz } = rig.position
      const facing = step?.yaw ?? yaw
      shadow(shade,px,floor,pz,facing,.96,seat ? 1.14 : .79,dx,dz)
      for (const foot of feet) {
        base.setFromMatrixPosition(foot.matrixWorld).applyMatrix4(inverse)
        const height = floor+dx*(base.x-px)+dz*(base.z-pz)
        const pressure = 1-THREE.MathUtils.smoothstep(base.y-height,.11,.21)
        if (pressure > 0) shadow(shade,base.x,height,base.z,facing,.31*pressure,.59*pressure,dx,dz)
      }
    }
    return {rig,update}
  }
  const inverse = new THREE.Matrix4()
  const imprint = new THREE.Object3D()
  function shadow(patches: THREE.InstancedMesh, x: number, y: number, z: number, yaw: number, w: number, h: number,
    dx: number, dz: number) {
    imprint.position.set(x,y+.006,z)
    imprint.rotation.set(-Math.atan(dz),0,Math.atan(dx),'XYZ')
    imprint.rotateY(yaw)
    imprint.scale.set(w,1,h)
    imprint.updateMatrix()
    patches.setMatrixAt(patches.count++,imprint.matrix)
  }
  function place(sites: Visitor<Name>[]) {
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
  return { place, clothing, animations }
}
