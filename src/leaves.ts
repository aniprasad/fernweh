import * as THREE from 'three'

export function leafMaterial(map: THREE.Texture, time: THREE.IUniform<number>) {
  map.colorSpace = THREE.SRGBColorSpace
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
  return leaves
}

// Fold each blade along a bent midrib. The two stations use different
// plants, but share the 4 x 2 tile layout, wind and edge treatment.
export class LeafBatch {
  private readonly points: number[] = []
  private readonly colors: number[] = []
  private readonly uvs: number[] = []
  private readonly indices: number[] = []
  private readonly flex: number[] = []

  constructor(private readonly material: THREE.MeshStandardMaterial) {}

  blade(tile: number, [x,y,z]: THREE.Vector3Tuple, a: number, r: number, rise: number, arch: number,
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

  finish() {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.points,3))
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3))
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(this.uvs,2))
    geo.setAttribute('flex',new THREE.Float32BufferAttribute(this.flex,1))
    geo.setIndex(this.indices)
    geo.computeVertexNormals()
    const leaves = new THREE.Mesh(geo,this.material)
    leaves.castShadow = leaves.receiveShadow = true
    return leaves
  }
}
