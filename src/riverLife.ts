import * as THREE from 'three'
import { Architecture } from './architecture'
import { trail } from './walkers'

function randomSource(seed: number) {
  let state = seed
  return () => (state = Math.imul(state,1664525) + 1013904223 >>> 0) / 4294967296
}

// The red channel carries the crown lighting. Splitting clusters into
// patches maintains a broken edge when viewed from a tram window.
function leaves() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Cannot draw street trees.')
  const random = randomSource(2015)
  for (let species = 0; species < 2; species++) {
    const center = species * 512 + 256
    for (let i = 0; i < 156; i++) {
      const angle = random()*Math.PI*2
      const radius = Math.sqrt(random()) * 173
      const u = center + Math.cos(angle)*radius
      const v = 257 + Math.sin(angle)*radius
      const cluster = 22 + 48*random()
      const color = .50+.43*random() - (v-256)*.0009
      for (let leaf = 0; leaf < 122; leaf++) {
        const a = random()*Math.PI*2
        const r = Math.sqrt(random())*cluster
        const y = Math.sin(a)*r
        const light = Math.floor(222 * color * (.86 + .28*random() - .3*y/cluster))
        ctx.fillStyle = `rgb(${light},0,0)`
        ctx.beginPath()
        ctx.ellipse(u+Math.cos(a)*r,v+y,2+random()*7,1.7+random()*5,a,0,2*Math.PI)
        ctx.fill()
      }
    }
  }
  return new THREE.CanvasTexture(canvas)
}

export function streetTrees(buffer: ArrayBuffer, streets: THREE.Texture) {
  const data = new Int16Array(buffer)
  if (!data.length || data.length % 4) throw new Error('Invalid street tree survey.')
  const shape = new THREE.InstancedBufferGeometry()
  const pos: number[] = [], uv: number[] = [], indices: number[] = []
  // Crossed trunk strips stay visible edge-on. A horizontal leaf card
  // fills in the canopy from above without a peaked roof at street level.
  for (let plane = 0; plane < 6; plane++) {
    const start = pos.length / 3
    const angle = plane * 1.057
    const horizontal = Math.cos(angle), vertical = Math.sin(angle)
    for (const y of [0,1]) for (const x of [-.5,.5]) {
      if (plane === 3) pos.push(x,.55,y-.5)
      else if (plane > 3) pos.push(plane === 4 ? x*.043 : 0, y*.94-.53, plane === 5 ? x*.043 : 0)
      else pos.push(x*horizontal+.08*vertical, .92*y+.032*plane, x*vertical-.08*horizontal)
      uv.push(plane > 3 ? -1 : .5+x*.98, y)
    }
    indices.push(start,start+1,start+2,start+2,start+1,start+3)
  }
  shape.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  shape.setAttribute('root', new THREE.InstancedBufferAttribute(data, 4))
  shape.setIndex(indices)
  shape.instanceCount = data.length / 4
  const trees = new THREE.Mesh(shape, new THREE.ShaderMaterial({
    uniforms: { leaves: {value:leaves()}, streets: {value:streets} },
    side: THREE.DoubleSide, alphaToCoverage: true,
    vertexShader: `
      attribute vec4 root;
      uniform sampler2D streets;
      varying vec3 tint;
      varying vec2 st;
      varying float haze, coverage;
      void main() {
        vec3 anchor = root.xyz * .1;
        float h = root.w*.1;
        float seed = fract(dot(root.xz,vec2(.0381,.0173)));
        float a = 6.283185*seed;
        vec2 offset = mat2(cos(a),sin(a),-sin(a),cos(a))*position.xz;
        float spread = .66+.33*fract(31.7*seed);
        vec3 p = anchor + h*vec3(offset.x*spread,.34+.72*position.y,offset.y*spread);
        vec3 toEye = normalize(cameraPosition - anchor - vec3(0.,.7*h,0.));
        int plane = gl_VertexID / 4;
        float angle = a + float(plane)*1.057;
        float facing = abs(dot(toEye.xz,vec2(sin(angle),-cos(angle))));
        coverage = plane == 3 ? smoothstep(.22,.66,abs(toEye.y)) : smoothstep(.045,.31,facing);
        vec2 street = (anchor.xz-vec2(0.,480.))/1536.+.5;
        float light = smoothstep(.18,.56,textureLod(streets,street,3.).g);
        light = mix(light,.73,smoothstep(.41,.5,max(abs(street.x-.5),abs(street.y-.5))));
        float glow = .66+.36*light - .32*offset.x - .17*offset.y + .52*position.y;
        tint = mix(vec3(.135,.275,.172),vec3(.455,.526,.19),seed) * glow;
        st = uv;
        if (st.x >= 0.) st.x = (st.x*.98+.01+step(.5,fract(23.7*seed+float(min(gl_VertexID/4,3))*.38)))*.5;
        haze = 1.-exp(-dot(p-cameraPosition,p-cameraPosition)*.00031*.00031);
        gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 st;
      varying vec3 tint;
      varying float haze, coverage;
      uniform sampler2D leaves;
      void main() {
        vec4 sampleLeaf = texture2D(leaves,st);
        bool stem = st.x < 0.;
        if (!stem && sampleLeaf.a*coverage < .32) discard;
        vec3 rgb = stem ? vec3(.205,.185,.16) : tint*sampleLeaf.r;
        gl_FragColor = vec4(mix(rgb,vec3(.906,.851,.776),haze),
          stem ? 1. : smoothstep(.31,.69,sampleLeaf.a*coverage));
      }`,
  }))
  trees.frustumCulled = false
  return trees
}

export function quays(buffer: ArrayBuffer) {
  const banks = new Int16Array(buffer)
  if (banks.length < 6 || banks.length % 3) throw new Error('Invalid riverbank survey.')
  const kit = new Architecture()
  const iron = 0x334442
  const paths: [number, number, number][][] = [[], []]
  for (const side of [1, 2]) {
    const inland = side === 1 ? -1 : 1
    for (let j = 0; j < banks.length - 3; j += 3) {
      const x = banks[j], z = banks[j+side], x1 = banks[j+3], z1 = banks[j+side+3]
      if (x1 <= x || banks[j+1] >= banks[j+2]) throw new Error('Invalid East River cross section.')
      const along = (color: number, inset: number, y: number, w: number, h: number) =>
        kit.beam(color,[x,y,z+inland*inset],[x1,y,z1+inland*inset],w,h)
      along(0x393d34, .29, .12, .72, 1.3)
      along(0x847969, .29, 1.46, .64, 1.42)
      along(0xc1b29c, .29, 2.21, .84, .22)
      kit.box(0x5f574e, x, 1.05, z, .3, 2.3, .43)
      if (Math.abs(x) > 640) continue
      for (const y of [2.82,3.36]) along(iron,.52,y,.081,.081)
      for (const t of [0,.5]) {
        kit.box(iron, x+(x1-x)*t, 2.83, z+(z1-z)*t+inland*.52, .1, 1.1, .1)
      }
      if (x%32 === 0 && !(side === 1 && x > 10 && x < 75)) {
        const curb = z+inland*4.4
        kit.box(iron,x,4.39,curb,.118,4.4,.118)
        kit.box(iron,x,6.54,curb-inland*.46,.27,.16,1.16)
        kit.box(0xffe8ae,x,6.42,curb-inland*.7,.21,.08,.52)
      }
      if ((side === 1 && x > -230 && x < 8) || (side === 2 && x > -22 && x < 182)) {
        paths[side-1].push([x,2.24,z+inland*2.67])
      }
    }
  }
  if (paths.some(path => path.length < 2)) throw new Error('Incomplete riverbank survey.')
  const group = kit.finish()
  const west = trail(paths[0],1.37,70,[0x335673,0xb37528],[-.86,-.42])
  const east = trail(paths[1],1.19,43,[0xa55234,0x355251],[-.86,-.42])
  group.add(west.group,east.group)
  return {
    group,
    update(time: number) {
      west.update(time)
      east.update(time)
    },
  }
}

export function avenueTraffic(buffer: ArrayBuffer) {
  const data = new Int16Array(buffer)
  const samples = 121
  if (!data.length || data.length % (samples*3)) throw new Error('Invalid avenue data.')
  const random = randomSource(1960)
  const group = new THREE.Group()
  const lanes = Array.from({length:data.length/(3*samples)}, (_, i) => {
    const line = Array.from({length:samples}, (_, j) =>
      new THREE.Vector3().fromArray(data,(i*samples+j)*3).multiplyScalar(.1))
    return { line, velocity: (7+random()*4)/line[0].distanceTo(line[samples-1]) }
  })
  const cars = lanes.flatMap(({line,velocity}) => {
    const count = Math.floor(line[0].distanceTo(line[samples-1])/24)
    return Array.from({length:count}, (_, i) => ({
      line, velocity, offset: (i + .46*random()) / count, taxi: random()<.22,
      color: [0xc7c3ba,0x2b3540,0xeee8d7,0x828992,0x414044,0x813932][i%6],
    }))
  })
  const vehicles = new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({
    metalness:.18, roughness:.44,
  }),cars.length*11)
  const tires = new THREE.InstancedMesh(new THREE.CylinderGeometry(.315,.315,1.89,8).rotateZ(Math.PI/2),
    new THREE.MeshLambertMaterial({color:0x212329}),cars.length*2)
  const glass = new THREE.BoxGeometry(1.74,.63,3.04)
  const shape = glass.attributes.position
  for (let i = 0; i < shape.count; i++) {
    if (shape.getY(i)<0) continue
    shape.setX(i,shape.getX(i)*.91)
    shape.setZ(i,shape.getZ(i)*.67)
  }
  glass.computeVertexNormals()
  const windows = new THREE.InstancedMesh(glass,new THREE.MeshStandardMaterial({
    color:0x1e3441, metalness:.39, roughness:.20,
  }),cars.length)
  const shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.9,6.5).rotateX(-Math.PI/2),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: `
        varying vec2 st;
        void main() {
          st = uv;
          gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec2 st;
        void main() {
          vec2 d = abs(st-.5) * vec2(1.28,1.);
          gl_FragColor = vec4(.055,.063,.075,.51*(1.-smoothstep(.26,.48,max(d.x,d.y))));
        }`,
    }),cars.length)
  for (const mesh of [vehicles,tires,windows,shadows]) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
    group.add(mesh)
  }
  const pose = new THREE.Object3D()
  const part = new THREE.Object3D()
  const tint = new THREE.Color()
  let painted = false
  let index = 0
  function box(color: number, y: number, z: number, w: number, h: number, d: number, x = 0) {
    part.position.set(x,y,z)
    part.scale.set(w,h,d)
    part.updateMatrix()
    vehicles.setMatrixAt(index,part.matrix.premultiply(pose.matrix))
    if (!painted) vehicles.setColorAt(index,tint.setHex(color))
    index++
  }
  return {
    group,
    update(time: number) {
      index = 0
      cars.forEach(({line,velocity,offset,taxi,color}, car) => {
        const at = ((time*velocity+offset)%1)*(samples-1)
        const i = Math.floor(at)
        pose.position.lerpVectors(line[i],line[i+1],at-i)
        pose.lookAt(line[i+1])
        pose.scale.set(1,car%4 === 0 ? 1.12 : 1,car%5 === 0 ? .89 : 1)
        pose.updateMatrix()
        const paint = taxi ? 0xffad14 : color
        part.scale.set(1,1,1)
        for (let j = 0; j < 2; j++) {
          part.position.set(0,.31,j ? 1.38 : -1.38)
          part.updateMatrix()
          tires.setMatrixAt(2*car+j,part.matrix.premultiply(pose.matrix))
        }
        part.position.set(0,1.175,-.15)
        part.updateMatrix()
        windows.setMatrixAt(car,part.matrix.premultiply(pose.matrix))
        part.position.set(.26,.075,.07)
        part.updateMatrix()
        shadows.setMatrixAt(car,part.matrix.premultiply(pose.matrix))
        box(0x23242a,.31,0,1.64,.22,4.28)
        box(paint,.618,0,1.85,.527,4.54)
        box(paint,1.486,-.15,1.6,.075,2.09)
        box(0x23242a,.58,2.27,1.1,.255,.045)
        for (const side of [-1,1]) {
          box(0x21242b,1.17,-.26,.084,.62,.13,side*.835)
          box(0xffeed1,.72,2.27,.355,.14,.055,side*.679)
          box(0xa32921,.73,-2.27,.39,.17,.045,side*.68)
        }
        if (taxi) box(0xffedca,1.58,-.22,.23,.235,1.14)
      })
      painted = true
      vehicles.count = index
      for (const mesh of [vehicles,tires,windows,shadows]) mesh.instanceMatrix.needsUpdate = true
    },
  }
}

function ferry(hull: number) {
  const kit = new Architecture()
  const white = 0xf3efe0, navy = 0x203c53
  for (const side of [-1,1]) {
    const x = side*3.55
    kit.box(hull,x,.13,0,1.47,2.16,22)
    kit.beam(hull,[x,.14,10],[x,.93,13],1.45,1.44)
    kit.box(white,x,1.56,.3,1.34,.83,22.5)
    kit.box(navy,side*3.49,2.96,.16,.25,1.43,15.1)
    kit.box(hull,side*3.61,2.19,.1,.18,.18,15.5)
    for (let i = -7; i <= 7; i+=2) kit.box(white,side*3.62,3,i,.14,1.55,.13)
    for (let i = -11; i < 12; i+=1.95) kit.rod(white,[side*4.05,2,i],[side*4.05,2.96,i],.035)
    kit.rod(white,[side*4.05,2.96,-11],[side*4.05,2.96,11.5],.052)
    kit.box(white,side*2.88,4.3,-6.7,.95,1.81,1.34)
    kit.box(navy,side*2.88,5.12,-6.7,1,.21,1.4)
  }
  kit.box(white,0,1.62,.5,8.38,.68,23.4)
  kit.box(navy,0,2.86,.1,6.8,1.72,15.3)
  kit.box(white,0,3.76,0,7.55,.31,17.4)
  kit.box(white,0,4.29,4.38,5.1,.76,4.3)
  kit.box(navy,0,5.22,4.44,5.06,1.13,4.36)
  kit.box(white,0,5.91,4.48,5.74,.26,4.92)
  kit.rod(white,[0,5.95,3.9],[0,8.4,3.9],.08)
  kit.box(white,0,7.42,3.9,1.81,.22,.28)
  return kit.finish()
}

export function ferryService() {
  const ships = [ferry(0x20769b), ferry(0xd48034)]
  const group = new THREE.Group()
  group.add(...ships)
  const wakes = ships.map(() => new THREE.Vector4())
  return {
    group, wakes,
    update(time: number) {
      ships.forEach((ship,i) => {
        const direction = i ? -1 : 1
        const x = ((time*(i ? 7.9 : 6.65) + (i ? 2940 : 740))%3400-1700)*direction
        const z = 718+.153*x-direction*28
        const yaw = Math.atan2(direction,.153*direction)
        ship.position.set(x,.058*Math.sin(time*1.8+i),z)
        ship.rotation.set(.008*Math.sin(time*.91+i),yaw,.017*Math.sin(time*1.42+i),'YXZ')
        wakes[i].set(x,z,Math.sin(yaw),Math.cos(yaw))
      })
    },
  }
}
