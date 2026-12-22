import * as THREE from 'three'
import { tromsoHaze, type TromsoLight } from './tromsoLight.ts'

const Vec = THREE.Vector3
const turn = 2.39996323

function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

// A measured height scales a clump of leaning stems. Only the outermost
// sprays are textured; each folds away from its own parent branch in 3-D.
function birch(level: number, variant: number) {
  const random = seeded(3871+variant*387)
  const xyz: number[] = [], normal: number[] = [], tex: number[] = [], indices: number[] = []
  const up = new Vec(0, 1, 0)
  function point(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number) {
    xyz.push(p.x, p.y, p.z)
    normal.push(n.x, n.y, n.z)
    tex.push(u, v)
  }
  function quad(a: number, b: number, pitch: number) {
    indices.push(a, b, a+pitch, b, b+pitch, a+pitch)
  }
  function wood(path: THREE.Vector3[], radii: number[], sides: number) {
    for (let j = 0; j < path.length; j++) {
      const axis = path[Math.min(path.length-1, j+1)].clone().sub(path[Math.max(0,j-1)]).normalize()
      const radial = new Vec(1,0,0).cross(axis).normalize()
      const start = xyz.length/3
      for (let i = 0; i < sides; i++) {
        const n = radial.clone().applyAxisAngle(axis, 2*Math.PI*i/sides)
        point(path[j].clone().addScaledVector(n, radii[j]), n, -1, radii[j])
        if (j) quad(start-sides+i, start-sides+(i+1)%sides, sides)
      }
    }
  }
  function spray(start: THREE.Vector3, tip: THREE.Vector3, width: number, spin: number, tile: number) {
    const axis = tip.clone().sub(start).normalize()
    const right = axis.clone().cross(up).normalize().applyAxisAngle(axis, spin)
    for (let j = 0; j < 3; j++) {
      const t = j*.5
      const side = right.clone().applyAxisAngle(axis, (t-.5)*1.06)
      const n = axis.clone().cross(side)
      const center = start.clone().lerp(tip, t*1.02-.01)
      if (j === 1) center.addScaledVector(n, width*.145)
      const k = xyz.length/3
      for (const edge of [0, 1]) {
        const p = center.clone().addScaledVector(side, (edge-.5)*width*(j ? 1 : .52))
        point(p, n, (tile%4+edge)*.25, (Math.floor(tile/4)+1-t)*.5)
      }
      if (j) quad(k-2,k-1,2)
    }
  }
  function offset(p: THREE.Vector3, angle: number, r: number, h: number) {
    return new Vec(p.x+Math.cos(angle)*r, p.y+h, p.z+Math.sin(angle)*r)
  }

  const base = new Vec(0, -.036, 0)
  const fork = new Vec(-.018, .132+.022*variant, .008)
  for (let k = 0; k < 3; k++) {
    // The near branches must keep their sockets on the middle-distance
    // stems regardless of how many twigs the previous stem generated.
    const stem = seeded(821+k*2777+variant*323)
    const a = turn*k + variant*.67
    const reach = k ? .145+.04*stem() : .052
    const rise = k ? .75+.17*stem() : 1
    const root = k ? fork : base
    const bend = k ? offset(root,a+.27,reach*.47,.195) : fork
    const elbow = offset(fork,a-.19,reach*.72,.34+.057*stem())
    const leader = offset(fork,a+.1,reach,rise-fork.y)
    const shoulder = elbow.clone().lerp(leader,.34)
    const path = [root,bend,elbow,shoulder]
    if (level === 0) {
      spray(base, leader, k ? .37 : .41, k*.51-.48, 4+k)
    } else if (level === 1) {
      wood(path, k ? [.0067,.005,.003,.0019] : [.012,.0095,.007,.0038], k ? 3 : 5)
      spray(shoulder,leader,.235,a,4+(k+variant)%4)
      for (let j = 0; j < 3; j++) {
        const yaw = a+(j-1)*1.51 + .24
        const foot = j === 2 ? elbow.clone().lerp(shoulder, .46) : bend.clone().lerp(elbow,.44+.41*j)
        const tip = offset(foot,yaw,.185-j*.016,.244+.047*j)
        spray(foot,tip,.215,a-j*.83,4+(k+j)%4)
      }
    } else {
      for (let j = 0; j < 6; j++) {
        const yaw = a+j*turn
        const first = j < 3 ? bend : elbow, next = j < 3 ? elbow : shoulder
        const foot = first.clone().lerp(next, (j%3+random())/3)
        const length = .08+.065*random()
        const joint = offset(foot,yaw,length*.39,.038)
        const end = offset(joint,yaw-.24,length*.41,.035+.04*random())
        wood([foot,joint,end],[.0029,.00185,.001],3)
        const tip = offset(end,yaw+.2,length,.109+random()*.122)
        spray(end,tip,.147,a+j*.95,j%4)
        spray(joint,offset(joint,yaw+1.1,length*.75,.15),.12,a-j*.67,(j+1)%4)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2))
  g.setAttribute('detail', new THREE.Uint8BufferAttribute(new Uint8Array(xyz.length/3).fill(level), 1))
  g.setIndex(indices)
  return g
}

function winter(light: TromsoLight, twigs: THREE.Texture, streets: THREE.Texture) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, alphaToCoverage: true,
    uniforms: { ...light, twigs: { value: twigs }, streets: { value: streets } },
    vertexShader: `
      attribute vec4 root, shape;
      attribute float detail;
      uniform float time;
      uniform sampler2D streets;
      varying vec2 tex;
      varying vec3 world, sun;
      varying float fade, coverage;
      void main() {
        float height = root.w;
        float d = distance(cameraPosition, root.xyz+vec3(0.,.51*height,0.));
        float mid = d/(38.+10.2*height), nearD = d/(18.+3.45*height);
        fade = detail < .5 ? smoothstep(.47,.93,mid)
             : detail < 1.5 ? 1.-smoothstep(.67,1.,mid) : 1.-smoothstep(.66,1.,nearD);
        if (fade < .01) {
          gl_Position = vec4(2.,2.,2.,1.);
          return;
        }
        mat2 rotate = mat2(shape.x,shape.y,-shape.y,shape.x);
        vec3 p = position*height, n = normal;
        p.xz = rotate*p.xz*shape.z;
        n.xz = rotate*n.xz;
        p.x += p.y*position.y*(.024*shape.x+.003*sin(time*.83+shape.y*4.));
        world = root.xyz+p;
        float warm = root.y < 110. ? textureLod(streets,(root.xz+vec2(1280.,400.))/12288.+.5,1.).r : 0.;
        float diffuse = max(0.,dot(n,vec3(-.88,.31,.363)));
        sun = vec3(shape.w*(.68+.27*position.y+.34*diffuse), n.y, warm);
        tex = uv;
        coverage = 1.57 + 2.07*smoothstep(4.,66.,d/height);
        gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      ${tromsoHaze}
      uniform sampler2D twigs;
      varying vec2 tex;
      varying vec3 world, sun;
      varying float fade, coverage;
      float fleck(vec3 p) {
        p = fract(floor(p)*vec3(.1031,.103,.0973));
        p += dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      void main() {
        float alpha = fade, silver, rime;
        if (tex.x < 0.) {
          // Scales of pale bark interrupted by dark horizontal lenticels.
          float scar = fleck(world*vec3(6.,32.,6.));
          float flake = fleck(world*vec3(8.,4.,8.));
          silver = (.41+.47*flake)*smoothstep(.001,.006,tex.y)*(1.-smoothstep(.74,.96,scar));
          rime = smoothstep(.32,.83,sun.y)*(.4+.54*flake);
        } else {
          vec4 twig = texture2D(twigs,tex);
          alpha *= clamp((twig.a-.019)*coverage,0.,1.);
          silver = .38*smoothstep(.20,.55,twig.r);
          rime = smoothstep(.49,.81,twig.r);
        }
        if (alpha < .115) discard;
        vec3 wood = mix(vec3(.132,.108,.114),vec3(.038,.045,.068),night);
        vec3 bark = mix(vec3(.573,.556,.567),vec3(.11,.149,.22),night);
        vec3 snow = mix(vec3(.79,.825,.93),vec3(.16,.213,.316),night);
        vec3 color = mix(mix(wood,bark,silver),snow,rime)*sun.x;
        color += vec3(.38,.19,.071)*lamps*sun.z*(.43+silver);
        gl_FragColor = vec4(polarAir(color,world),alpha);
      }`,
  })
}

export function birchWoods(scene: THREE.Scene, light: TromsoLight, buffer: ArrayBuffer,
  twigs: THREE.Texture, streets: THREE.Texture, height: (x: number, z: number) => number) {
  if (!buffer.byteLength || buffer.byteLength%6) throw new Error('Invalid Tromsø tree positions.')
  const sites = new Int16Array(buffer)
  const count = sites.length/3
  const records = new Float32Array(count*8)
  const cells = new Map<number, number[]>()
  const random = seeded(654880)
  for (let i = 0; i < count; i++) {
    const x = sites[3*i]*.5, z = sites[3*i+1]*.5, h = sites[3*i+2]*.1
    const yaw = random()*Math.PI*2, spread = .81+.34*random()+.22*Math.max(0,1-h*.125)
    records.set([x,height(x,z),z,h, Math.cos(yaw),Math.sin(yaw),spread,.77+.37*random()],i*8)
    const key = Math.max(Math.abs(x),Math.abs(z)) < 600 ? Math.floor(x/300)*10+Math.floor(z/300)
      : 100+Math.floor(Math.atan2(x,z)*4/Math.PI)
    const cell = cells.get(key)
    if (cell) cell.push(i)
    else cells.set(key,[i])
  }
  const material = winter(light,twigs,streets)
  function batch(shape: THREE.BufferGeometry, capacity: number, bounds?: THREE.Sphere) {
    const g = new THREE.InstancedBufferGeometry()
    g.setIndex(shape.index)
    for (const [name, value] of Object.entries(shape.attributes)) g.setAttribute(name,value)
    const data = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity*8),8)
    if (!bounds) data.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('root', new THREE.InterleavedBufferAttribute(data,4,0))
    g.setAttribute('shape', new THREE.InterleavedBufferAttribute(data,4,4))
    g.instanceCount = 0
    const mesh = new THREE.Mesh(g,material)
    if (bounds) g.boundingSphere = bounds
    else mesh.frustumCulled = false
    scene.add(mesh)
    return {
      reset() { g.instanceCount = 0 },
      plant(i: number) {
        const offset = g.instanceCount++ * 8
        for (let k = 0; k < 8; k++) data.array[offset+k] = records[i*8+k]
      },
      send() {
        mesh.visible = g.instanceCount > 0
        data.clearUpdateRanges()
        data.addUpdateRange(0, g.instanceCount*8)
        data.needsUpdate = true
      },
    }
  }
  const distant = birch(0,0)
  const p = new Vec()
  for (const ids of cells.values()) {
    const box = new THREE.Box3()
    for (const i of ids) box.expandByPoint(p.fromArray(records, i*8))
    const grove = batch(distant, ids.length, box.expandByScalar(20).getBoundingSphere(new THREE.Sphere()))
    ids.forEach(grove.plant)
  }
  // Island trees can only ever be in the distant batch. Keep them out
  // of the CPU walk and dynamic buffers, even with a panorama zoom.
  const near: number[] = []
  for (let i=0; i<count; i++) {
    if (Math.max(Math.abs(records[i*8]),Math.abs(records[i*8+2])) < 600) near.push(i)
  }
  const variants = [0, 1, 2]
  const capacity = Math.ceil(near.length/variants.length)
  const stems = variants.map(i => batch(birch(1,i), capacity))
  const limbs = variants.map(i => batch(birch(2,i), capacity))
  const mobile = [...stems,...limbs]
  const last = new Vec(Infinity,0,0)
  // Only refill the high-detail instance buffers after appreciable travel.
  // The shader fades the branches out before they leave those buffers.
  return (eye: THREE.Vector3) => {
    if (last.distanceToSquared(eye) < 2.25) return
    last.copy(eye)
    for (const b of mobile) b.reset()
    for (let j=0; j<near.length; j++) {
      const i = near[j]
      const k = i*8, h = records[k+3]
      const dx = records[k]-eye.x, dy = records[k+1]+h*.51-eye.y, dz = records[k+2]-eye.z
      const d2 = dx*dx + dy*dy + dz*dz
      if (d2 < (40+10.2*h)**2) stems[j%3].plant(i)
      if (d2 < (20+3.45*h)**2) limbs[j%3].plant(i)
    }
    for (const b of mobile) b.send()
  }
}
