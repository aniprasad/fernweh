import * as THREE from 'three'
import type { Lamp } from './lamps'
import { tromsoHaze, type TromsoLight } from './tromsoLight'

export type Ground = (x: number, z: number) => number
export type Path = { kind: number, points: THREE.Vector3[] }

export const winter = `
  ${tromsoHaze}
  vec3 skylight(vec3 n) {
    float pink = max(0.,dot(n,vec3(-.88,.34,.34)));
    float up = n.y*.5+.5;
    vec3 dusk = mix(vec3(.238,.289,.385),vec3(.586,.666,.799),up)
              + pink*vec3(.295,.15,.081);
    vec3 moon = mix(vec3(.043,.045,.075),vec3(.139,.173,.261),up)
              + pink*vec3(.046,.045,.065);
    return mix(dusk,moon,night);
  }
`

export function seedAt(x: number, z: number) {
  const a = Math.sin(172.31*x + 61.49*z)*43758.5453
  return a - Math.floor(a)
}

function rgb(buffer: number[], color: number, power: number) {
  buffer.push((color >> 16)/255, ((color >> 8) & 255)/255, (color & 255)/255, power)
}

// World-space, depth-tested cores with a faint, air-scattered skirt.
// Preserve destination alpha in the premultiplied water reflection.
export class Bulbs {
  private positions: number[] = []
  private colors: number[] = []

  add(x: number, y: number, z: number, color: number, radius: number, power = 1) {
    this.positions.push(x, y, z, radius)
    rgb(this.colors, color, power)
  }

  install(town: Town, name: string) {
    const source = new THREE.InstancedBufferAttribute(new Float32Array(this.positions), 4)
    const geo = new THREE.InstancedBufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0], 3))
    geo.setIndex([0,1,2,0,2,3])
    geo.setAttribute('source', source)
    geo.setAttribute('bulb', new THREE.InstancedBufferAttribute(new Float32Array(this.colors), 4))
    geo.instanceCount = source.count
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { ...town.light },
      vertexShader: `
        uniform float lamps;
        attribute vec4 source, bulb;
        varying vec3 energy;
        varying vec2 offset;
        void main() {
          vec4 p = viewMatrix * vec4(source.xyz,1.);
          float d = max(1.,length(p.xyz));
          float farLight = smoothstep(260.,1670.,d);
          float core = length(vec2(source.w,d*(.00062+.00014*farLight)));
          float air = exp(-.000144*d)*min(1.,.32+5.*source.w/core);
          float gain = (1.+.43*farLight)*smoothstep(.0,.135,source.w);
          energy = bulb.rgb*bulb.a*(lamps*lamps)*air*gain;
          p.xyz *= 1.-source.w*.86/d;
          offset = position.xy*5.8;
          p.xy += offset*core;
          gl_Position = projectionMatrix*p;
        }`,
      fragmentShader: `
        varying vec3 energy;
        varying vec2 offset;
        void main() {
          float r = dot(offset,offset);
          float halo = 1.47*exp(-1.72*r)+.26*exp(-.346*r)+.106*exp(-.094*r);
          gl_FragColor = vec4(energy*halo,0.);
        }`,
    }))
    mesh.frustumCulled = false
    mesh.renderOrder = 1
    town.add(name, mesh)
    return source
  }
}

// Batches for the fittings: one instanced solid and one folded sheet mesh.
// Bearings are clockwise from grid east, i.e. positive towards world +Z.
export class Town {
  readonly group = new THREE.Group()
  readonly bulbs = new Bulbs()
  readonly shore: Lamp[] = []
  private part = new THREE.Object3D()
  private matrices: number[] = []
  private finishes: number[] = []
  private positions: number[] = []
  private colors: number[] = []
  private indices: number[] = []

  constructor(readonly light: TromsoLight, readonly height: Ground) {
    this.group.name = 'Tromsdalen · Tromsøya · Kvaløya'
  }

  harborLight(...lamp: Lamp) {
    this.bulbs.add(...lamp)
    this.shore.push(lamp)
  }

  add(name: string, mesh: THREE.Mesh) {
    mesh.name = name
    mesh.layers.enable(1)
    this.group.add(mesh)
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number,
    angle: number, color: number, glow = 0, slope = 0, pitch = 0) {
    // Beyond the lower station a lamp shaft is subpixel even at 3x.
    // Keep its full projected width, not twelve nearly coincident faces.
    if (w < .38 && d < .38 && h > .6 && !pitch && !slope && Math.hypot(x+196,z+273) > 180) {
      const k = Math.max(w,d)*.5/Math.max(1,Math.hypot(x,z))
      const point = (u: number, v: number) => new THREE.Vector3(x+z*k*u,y+h*v*.5,z-x*k*u)
      this.panel([point(-1,-1),point(1,-1),point(1,1),point(-1,1)],color,glow)
      return
    }
    this.part.position.set(x,y,z)
    this.part.rotation.set(pitch,-angle,slope,'YXZ')
    this.part.scale.set(w,h,d)
    this.part.updateMatrix()
    this.part.matrix.toArray(this.matrices, this.matrices.length)
    rgb(this.finishes, color, glow)
  }

  beam(a: THREE.Vector3, b: THREE.Vector3, h: number, w: number, color: number, glow = 0) {
    const dx = b.x-a.x, dz = b.z-a.z
    if (Math.max(h,w) < .24 && Math.hypot(dx,dz) > .7 && Math.hypot(a.x+196,a.z+273) > 175) {
      const half = new THREE.Vector3(0,Math.max(h,w)*.5,0)
      this.panel([a.clone().add(half),b.clone().add(half),b.clone().sub(half),a.clone().sub(half)],color,glow)
      return
    }
    this.box((a.x+b.x)/2, (a.y+b.y)/2, (a.z+b.z)/2, a.distanceTo(b), h, w,
      Math.atan2(dz,dx), color, glow, Math.atan2(b.y-a.y,Math.hypot(dx,dz)))
  }

  panel(points: THREE.Vector3[], color: number, glow = 0) {
    const start = this.positions.length/3
    for (const p of points) {
      this.positions.push(p.x,p.y,p.z)
      rgb(this.colors,color,glow)
    }
    for (let i=2; i<points.length; i++) this.indices.push(start,start+i-1,start+i)
  }

  finish() {
    const material = new THREE.ShaderMaterial({
      uniforms: { ...this.light },
      side: THREE.DoubleSide,
      vertexShader: `
        attribute vec4 finish;
        varying vec4 paint;
        varying vec3 world, face;
        void main() {
          paint = finish;
          #ifdef USE_INSTANCING
            mat3 basis = mat3(instanceMatrix);
            vec3 eye = (cameraPosition-instanceMatrix[3].xyz)*basis;
            vec3 toward = 2.*step(vec3(0.),eye)-1.;
            world = (instanceMatrix*vec4(position*toward,1.)).xyz;
            face = normalize(basis*(normal*toward))*(toward.x*toward.y*toward.z);
          #else
            world = position;
            face = normal;
          #endif
          gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
        }`,
      fragmentShader: `
        ${winter}
        varying vec4 paint;
        varying vec3 world, face;
        void main() {
          vec3 n = gl_FrontFacing ? face : -face;
          float base = .81+.19*smoothstep(.05,2.,world.y);
          vec3 lit = paint.rgb*(base*skylight(n)+paint.a*lamps);
          gl_FragColor = vec4(polarAir(lit,world),1.);
        }`,
    })
    const count = this.matrices.length/16
    const block = new THREE.BoxGeometry()
    // Mirror the three positive faces in the vertex shader instead of
    // submitting the three hidden faces of every single fixture as well.
    const n = block.getAttribute('normal')
    block.setIndex(Array.from(block.index!.array).filter(i => n.getX(i)+n.getY(i)+n.getZ(i) > 0))
    block.clearGroups()
    block.setAttribute('finish', new THREE.InstancedBufferAttribute(new Float32Array(this.finishes), 4))
    const solids = new THREE.InstancedMesh(block, material, count)
    solids.instanceMatrix.array.set(this.matrices)
    this.add('Gutters, chimney pots, port and bridge fittings', solids)
    const sheets = new THREE.BufferGeometry()
    sheets.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    sheets.setAttribute('finish', new THREE.Float32BufferAttribute(this.colors, 4))
    sheets.setIndex(this.indices)
    sheets.computeVertexNormals()
    const folded = material.clone()
    folded.uniforms = { ...this.light }
    this.add('Quays, church shells and steelwork', new THREE.Mesh(sheets, folded))
    this.bulbs.install(this, 'Street, shore and window light')
  }
}
