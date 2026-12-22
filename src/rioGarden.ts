import * as THREE from 'three'
import { Architecture } from './architecture'
import { sceneryFiles } from './assets'

type Point = THREE.Vector3Tuple
const green = [0xbada9a,0xa3d2a7,0xffefbc,0xbadc8e,0xd7eab5]

export async function gardenMaterials(time: THREE.IUniform<number>) {
  const { photo } = sceneryFiles('rio')
  const [map, bark] = await Promise.all([photo('leaves.webp',4),photo('palm.webp',3)])
  map.colorSpace = bark.colorSpace = THREE.SRGBColorSpace
  bark.wrapT = THREE.RepeatWrapping
  bark.repeat.y = 5
  const trunk = new THREE.MeshStandardMaterial({ map:bark, roughness:.94, color:0x958d76 })
  const leaves = new THREE.MeshStandardMaterial({
    map, vertexColors:true, roughness:.74, side:THREE.DoubleSide, shadowSide:THREE.DoubleSide,
    alphaTest:.33, alphaToCoverage:true, envMapIntensity:.68,
  })
  leaves.onBeforeCompile = shader => {
    shader.uniforms.breeze = time
    shader.vertexShader = 'attribute float flex; uniform float breeze;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float gust = sin(.92*breeze+.283*position.x+.154*position.z);
        float ripple = sin(2.2*breeze+position.y*1.9+.79*position.z);
        transformed += vec3(.74*gust,.24*ripple,.54*gust+.31*ripple)*flex;
      `)
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight += diffuseColor.rgb*irradiance*.098;
      #include <opaque_fragment>`)
  }
  return { leaves, trunk }
}

type Plants = Awaited<ReturnType<typeof gardenMaterials>>

// A folded blade follows a bent midrib. The atlas has individual leaves,
// fern and palm fronds, grass and whole terminal shoots for larger branches.
export class Garden {
  private readonly points: number[] = []
  private readonly colors: number[] = []
  private readonly uvs: number[] = []
  private readonly indices: number[] = []
  private readonly flex: number[] = []

  constructor(private readonly k: Architecture, private readonly materials: Plants) {}

  private blade(tile: number, [x,y,z]: Point, a: number, r: number, rise: number, arch: number,
    width: number, tint: number, steps = 3) {
    const dx = Math.cos(a), dz = Math.sin(a), c = new THREE.Color(tint)
    const turn = Math.sin(a*31.412)*.46
    for (let i=0;i<=steps;i++) {
      const t = i/steps, curve = t*t*r*.14*turn
      const h = y+rise*t+4*t*(1-t)*arch
      const j = this.points.length/3
      for (const s of [-1,0,1]) {
        const edge = width*s
        this.points.push(x+dx*r*t+dz*(edge+curve), h-width*(Math.abs(s)*.28+turn*t*s), z+dz*r*t-dx*(edge+curve))
        this.uvs.push(((tile%4)+.5+.49*s)/4, (Math.floor(tile/4)+.985-.97*t)/2)
        const shade = (.46+t*.92)*(s ? .92+.13*turn*s : 1.17)
        this.colors.push(c.r*shade,c.g*shade,c.b*shade)
        this.flex.push(t*t*(.016+.059*r))
      }
      if (i) for (const b of [j,j+1]) this.indices.push(b-3,b-2,b,b-2,b+1,b)
    }
  }

  palm(x: number, y: number, z: number, h: number, u: number, v: number) {
    const mid: Point = [x+(u-x)*.28,y+h*.52,z+(v-z)*.32]
    const tip: Point = [u,y+h,v]
    this.k.rod(this.materials.trunk,[x,y-.54,z],mid,.238,8)
    this.k.rod(this.materials.trunk,mid,tip,.188,8)
    this.k.rod(0x616937,[u,y+h-1.04,v],tip,.284)
    this.k.rod(0x51452c,[u,y+h-.14,v],[u,y+h+.26,v],.36)
    const phase = x*12.63+z
    for (let i=0;i<23;i++) {
      const a = phase+i*2.4, layer = i/22
      const r = 1.27+3.46*Math.sin(.12+layer*2.58)+.53*Math.cos(a*31)
      const tint = i>19 ? 0xb58d63 : green[i%green.length]
      this.blade(3,tip,a,r,2.9-6.47*layer+.49*Math.sin(a*43),.63+layer*.76,.43+.26*Math.sin(a*4.8)**2,tint,4)
    }
  }

  shrub(x: number, y: number, z: number, size: number, fern = false) {
    const seed = 5*x+31.2*z
    for (let i=0;i<14;i++) {
      const a = seed+i*2.4, layer = i/14
      const r = size*(.2+layer*.71+.11*Math.cos(23*a))
      const h = size*(1.14-1.31*layer+.22*Math.cos(a*6.41))
      const tile = fern ? 2 : i%7===0 ? 4 : i%2
      this.blade(tile,[x,y,z],a,r,h,size*(.039+.31*layer),size*(fern ? .12 : .17),green[(i+3)%5],3)
    }
  }

  thicket(x: number, y: number, z: number, size: number, shaded = false) {
    for (let i=0;i<5;i++) {
      const a = x+z+2.4*i
      const tint = shaded ? (i%2 ? 0x70987b : 0x82a67b) : green[i]
      this.blade(6+i%2,[x,y,z],a,size*.61,size*(.67+.24*Math.cos(4*a)),.24*size,.45*size,tint,2)
    }
  }

  tuft(x: number, y: number, z: number, size: number) {
    for (let i=0;i<3;i++) this.blade(5,[x,y,z],x+z+2.1*i,size*.41,size,.054,size*.53,0xddddae,1)
  }

  // An asymmetric fork and three tiers of laterals, not a ball on a stick.
  tree(x: number, y: number, z: number, height: number) {
    const fork: Point = [x+.14,y+height*.38,z-.18]
    this.k.rod(this.materials.trunk,[x,y-.16,z],fork,height*.024)
    this.k.rod(this.materials.trunk,fork,[x+.15,y+height*.76,z-.21],height*.016)
    for (let i=0;i<8;i++) {
      const a = i*2.4+z, r = height*(.22+.12*Math.cos(a*31))
      const tip: Point = [x+Math.cos(a)*r,y+height*(.51+.046*i),z+Math.sin(a)*r]
      this.k.rod(0x625543,fork,tip,height*.013,5)
      for (let j=0;j<5;j++) {
        const b = a+j*1.47, d = height*(.085+.078*Math.sin(b*56)**2)
        const twig: Point = [tip[0]+Math.cos(b)*d,tip[1]+d*.67,tip[2]+Math.sin(b)*d]
        this.k.rod(0x584b37,tip,twig,height*.006,4)
        for (let w=0;w<8;w++) {
          const t = b+w*2.4
          this.blade(6+(i+j)%2,twig,t,.17*height,.124*height*Math.cos(3*t),.06*height,.07*height,
            green[(i+j+w)%5],2)
        }
      }
    }
  }

  pots(sites: Point[]) {
    for (const [x,y,z] of sites) {
      const side = Math.sin(z*14.11)
      const mat = side > .1 ? 0x92573a : 0x9b8669
      this.k.rod(mat,[x,y,z],[x,y+.54,z],.414,18)
      this.k.rod(mat,[x,y+.5,z],[x,y+.61,z],.467,18)
      this.k.rod(0x382e22,[x,y+.61,z],[x,y+.615,z],.43,18)
      this.k.contactPad(x,y+.01,z,1.61,1.61)
      this.shrub(x,y+.585,z,.84+side*.24,side<-.35)
      this.shrub(x+.14,y+.6,z-.12,.59,side>=-.35)
    }
  }

  finish() {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.points,3))
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3))
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(this.uvs,2))
    geo.setAttribute('flex',new THREE.Float32BufferAttribute(this.flex,1))
    geo.setIndex(this.indices)
    geo.computeVertexNormals()
    const leaves = new THREE.Mesh(geo,this.materials.leaves)
    leaves.castShadow = leaves.receiveShadow = true
    return leaves
  }
}
