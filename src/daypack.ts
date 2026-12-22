import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

type Point = THREE.Vector3Tuple

// Build in the body's centimetre bind frame, before the mixer poses it.
// Attaching to the thorax keeps the bag and straps together during a turn.
export function daypack(rig: THREE.Object3D, id: string, fabric: number) {
  const spine = rig.getObjectByName(`${id}_Bip01_Spine2`)
  if (!spine) throw new Error(`Missing pack anchor for ${rig.name}`)
  const parts: THREE.BufferGeometry[] = []
  const dark = 0x242b2c, piping = 0x454d4a
  const narrow = id==='f'
  const shift = narrow ? -3 : 0
  const top = narrow ? 144 : 149
  function finish(shape: THREE.BufferGeometry, paint: number) {
    const g = shape.index ? shape.toNonIndexed() : shape
    const p = g.getAttribute('position'), count = p.count
    const tint = new THREE.Color(paint)
    const colors = new Float32Array(count*3)
    for (let i=0;i<count;i++) {
      const y = p.getY(i)
      const ao = .71+.29*THREE.MathUtils.smoothstep(y,99,138)
      const pleat = 1-.12*Math.sin(.87*y+.23*p.getX(i))**8
      colors.set([tint.r*ao*pleat,tint.g*ao*pleat,tint.b*ao*pleat],i*3)
    }
    g.setAttribute('color',new THREE.BufferAttribute(colors,3))
    parts.push(g)
  }
  function pocket(paint: number, x: number, y: number, z: number, w: number, h: number, d: number, r: number) {
    finish(new RoundedBoxGeometry(w,h,d,2,r).translate(x,y,z+shift),paint)
  }
  function strap(paint: number, radius: number, points: Point[]) {
    const curve = new THREE.CatmullRomCurve3(points.map(([x,y,z])=>new THREE.Vector3(x,y,z+shift)))
    finish(new THREE.TubeGeometry(curve,16,radius,6,false),paint)
  }
  pocket(dark,0,121,-14,27,43,8,3.8)
  pocket(fabric,0,122,-22,30,46,19,7)
  pocket(piping,0,106,-23,30,16,19,5)
  pocket(fabric,0,119,-30,25,24,9,4.4)
  pocket(dark,0,134,-23,29,1.4,18,.62)
  pocket(fabric,0,140,-23,30,11,18,5)
  pocket(0xb8b7a0,0,127,-34.51,7,1,.16,.08)
  strap(dark,.31,[[-12,115,-33],[-11,128,-33],[-7,131,-32],[7,131,-32],[11,128,-33],[12,115,-33]])
  strap(0xc3c9bd,.21,[[8,129,-33],[8.5,128,-34],[9.4,125,-34.6]])
  strap(dark,.35,[[-9,121,-34],[8,118,-34.62],[-8,114,-34.56],[8,111,-34.34]])
  strap(dark,1.1,[[-5,143,-17],[-4,149,-16],[4,149,-16],[5,143,-17]])
  for (const s of [-1,1]) {
    const x = s*(narrow ? 10.1 : 12.4)
    strap(dark,1.83,[[x,134,-16],[x,top,-6],[x,top-2,7],[x,133,14],[x,121,13],[s*17,111,0],[x,105,-15]])
    strap(piping,.63,[[s*10,111,-16],[s*15,112,-23],[s*12,115,-31],[s*9,115,-34.51]])
    pocket(dark,s*10,115,-34,2.8,2.2,1.4,.55)
    pocket(piping,s*9.1,134.4,-32.18,2.26,11.78,1,.33)
    pocket(dark,s*9.1,132.72,-32.92,3.12,3.41,1.28,.43)
    pocket(0x939487,s*9.1,132.81,-33.56,2.37,.38,.21,.09)
  }
  pocket(0x92a69d,15,119,-21,6.4,18,6.4,3.2)
  pocket(dark,15,128,-21,4.4,2.8,4.4,1)
  pocket(piping,14.4,109,-21,8.5,14,11,3.1)
  const material = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.87})
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 fabricCoord;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nfabricCoord = position;')
    shader.fragmentShader = 'varying vec3 fabricCoord;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 p = vec2(fabricCoord.x+.73*fabricCoord.z, fabricCoord.y);
      vec2 thread = cos(22.*p);
      float weave = thread.x*thread.y*(1.-smoothstep(.045,.29,length(fwidth(p))));
      float creases = sin(p.y*1.14+.31*p.x+.72*cos(.61*p.x+.12*p.y));
      float panel = .91+.12*creases+.11*weave;
      diffuseColor.rgb *= panel;
    `)
  }
  const pack = new THREE.Mesh(mergeGeometries(parts),material)
  pack.name = 'Daypack'
  pack.castShadow = pack.receiveShadow = true
  spine.attach(pack)
}
