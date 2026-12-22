import * as THREE from 'three'
import { track } from './lift'

const TAU = Math.PI * 2
const GOLDEN = 2.399963229728653

// Height of the hanging tips, drop from the trunk and radius, as fractions
// of the measured tree height and crown radius.
const TIERS: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>> = [
  [[.11,.082,.84], [.20,.081,.95], [.29,.078,1], [.38,.074,.92], [.47,.065,.87],
   [.56,.061,.78], [.65,.054,.65], [.73,.046,.54], [.80,.038,.41], [.86,.032,.30], [.92,.024,.16]],
  [[.14,.14,1], [.34,.14,.85], [.55,.13,.65], [.74,.15,.42]],
  [[.18,.15,.98], [.45,.15,.76], [.70,.16,.47]],
  [[.24,.18,.95], [.58,.20,.64]],
  [[.40,.26,.86]],
]

const SPECIES_ALBEDO: ReadonlyArray<readonly [number, number, number]> = [
  [.180,.262,.175], // mature Norway spruce
  [.212,.296,.180], // montane spruce
  [.162,.252,.198], // silver fir
  [.252,.312,.178], // alpine larch
]

function hash2(x: number, z: number, salt: number): number {
  const h = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453123
  return h - Math.floor(h)
}

function standPatch(x: number, z: number): number {
  const a = Math.sin(x * 0.011 + z * 0.0085 + 1.3) * Math.cos(x * 0.0065 - z * 0.0125 + 0.4)
  const b = Math.sin(x * 0.023 - z * 0.019 - 0.8) * 0.5
  return Math.max(0, Math.min(1, 0.5 + 0.36 * a + 0.18 * b))
}

function createCardGeometry() {
  const geo = new THREE.InstancedBufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-.5,0,0, .5,0,0, -.33,1,0, .33,1,0],3))
  geo.setIndex([0,1,2, 2,1,3])
  return geo
}

function createWhorlGeometry(close: boolean) {
  const geo = new THREE.InstancedBufferGeometry()
  const pos: number[] = [], normals: number[] = [], uv: number[] = [], index: number[] = []
  if (close) {
    // Five independent, folded sprays per tier. Each has its own reach,
    // twist and droop so we see through the gaps from the side and above.
    for (let i = 0; i < 5; i++) {
      const a = TAU*i/5 + .092*Math.sin(3.7*i)
      const c = Math.cos(a), s = Math.sin(a)
      const length = .96 + .115*Math.sin(2.3*i)
      const twist = .18*Math.cos(8.2*i)
      for (const t of [0, 1]) {
        for (const side of [-1,0,1]) {
          const edge = .36 * side + twist*t*.37
          const y = 1 - t*(1+twist) - Math.abs(side)*.36 + side*twist
          pos.push(c*length*t-s*edge, y, s*length*t+c*edge)
          normals.push(.48*c-.8*s*side, .79-.32*Math.abs(side), .48*s+.8*c*side)
          uv.push(i+.5+.495*side, .992-.985*t)
        }
      }
      for (const j of [6*i,6*i+1]) index.push(j,j+1,j+3, j+1,j+4,j+3)
    }
  } else {
    pos.push(0,1,0)
    normals.push(0,.64,0)
    uv.push(.5,.5)
    for (let i = 0; i < 7; i++) {
      const c = Math.cos(TAU*i/7), s = Math.sin(TAU*i/7)
      pos.push(c,.087*Math.sin(8.9*i),s)
      normals.push(c,.36,s)
      uv.push(.5+.49*c,.5+.49*s)
      index.push(0,(i+1)%7+1,i+1)
    }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals,3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2))
  geo.setIndex(index)
  return geo
}

interface SpruceMaps {
  silhouettes: THREE.Texture
  spruce: THREE.Texture
  valley: THREE.Texture
  relief: THREE.Texture
  canopy: THREE.Texture
  clouds: THREE.Texture
}

// Sample gusts at the trunk, not the corners of the cards. All parts of a
// tree, including its leader, follow the same natural lean and wind.
const wind = `
  uniform float time;
  uniform sampler2D valley;
  varying vec3 world, vTint;
  vec2 bend(vec2 root, float height) {
    float phase = dot(root,vec2(.104,-.026));
    float gust = sin(phase+time*.67) + .48*sin(phase*.38+time*.43);
    float shake = sin(time*1.69+dot(root,vec2(.47,.73)));
    vec2 lean = .017*sin(root*.317 + root.yx*.134);
    return height * (lean + vec2(-.98,.21) * (.008*gust+.0028*shake));
  }
  vec3 localTint(vec2 root, vec3 pigment) {
    vec3 g = textureLod(valley,(root-vec2(300.,100.))/8000.+.5,0.).rgb;
    float lum = dot(g,vec3(.25,.62,.13));
    float w = clamp((g.g-g.b)/max(lum,.08),-.2,.35);
    return pigment*mix(.86,1.12,smoothstep(.06,.28,lum))*vec3(1.+w*.09,1.+w*.10,1.-w*.08);
  }
`

const foliage = `
  uniform sampler2D canopy;
  varying vec3 vTint;
  vec3 needles(vec3 albedo, vec3 n, vec3 ray, float height, float reach, float gain) {
    // Compare against the projected neighbour, not the darkness at the
    // roots. A crown can catch the sun while its lower tiers are in shade.
    float above = world.y - (1040. + 1020.*textureLod(canopy,world.xz/2560.+.5,0.).r);
    float sky = mix(.61,1.,smoothstep(-16.,1.,above));
    float sun = sunVisibility(world)*mix(.12,1.,smoothstep(-5.5,2.,above+reach));
    float ao = mix(.53,1.,smoothstep(.04,.87,height))*mix(.67,1.,smoothstep(0.,.71,reach));
    float wrap = clamp((dot(n,sunDirection)+.21)/1.21,0.,1.);
    float scatter = pow(max(0.,dot(ray,sunDirection)),3.5)*(.14+.37*reach);
    float wax = pow(max(0.,dot(reflect(ray,n),sunDirection)),9.)*wrap*reach;
    vec3 ambient = mix(vec3(.35,.42,.51),vec3(.55,.68,.85),.5+.5*n.y)*(.46+.54*ao)*sky;
    vec3 direct = vec3(1.16,1.06,.81)*wrap*(.67+.59*ao);
    vec3 rgb = albedo*(ambient+sun*(direct+vec3(.84,.69,.25)*scatter))*gain;
    rgb += vec3(.030,.037,.021)*wax*sun + vec3(.008,.015,.025)*(1.-sun*wrap);
    return aerial(rgb);
  }
`

function treeMaterials(maps: SpruceMaps, atmosphere: string, time: THREE.IUniform<number>) {
  const uniforms = { ...Object.fromEntries(Object.entries(maps).map(([key,value]) => [key,{ value }])), time }
  const cards = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, alphaToCoverage: true, uniforms,
    vertexShader: `
      ${wind}
      attribute vec4 aTree;
      attribute vec3 aCard, aTint;
      varying vec2 vCard, vAxis;
      varying float vColFlip;
      void main() {
        vAxis = vec2(cos(aCard.y),sin(aCard.y));
        world = aTree.xyz;
        world.y += position.y*aTree.w;
        world.xz += vAxis*position.x*aCard.x + bend(aTree.xz,position.y*aTree.w);
        vCard = position.xy;
        vColFlip = aCard.z;
        vTint = localTint(aTree.xz,aTint);
        gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      ${atmosphere}
      ${foliage}
      uniform sampler2D silhouettes;
      varying vec2 vCard, vAxis;
      varying float vColFlip;
      void main() {
        float col = mod(floor(vColFlip+.5),4.);
        float u = .5 + mix(vCard.x,-vCard.x,step(3.5,vColFlip));
        vec4 tex = texture2D(silhouettes,vec2((col+clamp(u,.01,.99))*.25,1.-vCard.y));
        float dist = distance(world,cameraPosition);
        float cut = mix(.45,.34,smoothstep(130.,660.,dist));
        if (tex.a < cut-.095) discard;
        float h = clamp(vCard.y,0.,1.);
        float r = clamp(abs(vCard.x)/mix(.44,.09,h),0.,1.);
        float lum = dot(tex.rgb,vec3(.25,.62,.13));
        float detail = mix(clamp(lum*4.9,.46,1.15),clamp(lum*4.4,.62,1.06),smoothstep(300.,1050.,dist));
        float bark = smoothstep(.02,.13,tex.r-tex.g)*(1.-smoothstep(.04,.26,h));
        vec3 shoot = mix(vec3(.90,.96,1.05),vec3(1.05,1.03,.94),smoothstep(.25,.92,h));
        vec3 green = mix(vTint,vTint*(tex.rgb/max(lum,.04)),.38)*shoot*detail;
        vec3 albedo = mix(green,vec3(.21,.16,.12)*clamp(lum*4.5,.36,1.),bark);
        vec2 perp = (gl_FrontFacing ? 1. : -1.) * vec2(-vAxis.y,vAxis.x);
        vec2 rad = vAxis*(vCard.x*2.15) + perp*max(0.,.72-abs(vCard.x)*1.45);
        vec3 n = normalize(vec3(rad.x,.30+.22*h+(detail-.82)*.46,rad.y));
        vec3 rgb = needles(albedo,n,(world-cameraPosition)/max(.01,dist),h,r,1.);
        gl_FragColor = vec4(rgb,smoothstep(cut-.10,cut+.16,tex.a));
      }`,
  })
  const branches = (close: boolean) => new THREE.ShaderMaterial({
    side: THREE.DoubleSide, alphaToCoverage: true, uniforms,
    defines: close ? { SPRAYS: 1 } : {},
    vertexShader: `
      ${wind}
      attribute vec4 aBase, aCrown;
      attribute vec3 aShape;
      attribute vec2 aExtra;
      varying vec3 vBranch;
      varying vec2 vUv, vLocal, vYaw;
      varying float vHeight, vGain;
      void main() {
        float c = cos(aShape.y), s = sin(aShape.y);
        mat2 turn = mat2(c,s,-s,c);
        vec2 spread = turn*position.xz;
        world = aBase.xyz + vec3(spread.x*aBase.w,position.y*aShape.x,spread.y*aBase.w);
        world.xz += bend(aBase.xz,world.y-aCrown.x);
        vHeight = clamp((world.y-aCrown.x)/aCrown.y,0.,1.);
        vLocal = position.xz;
        vYaw = vec2(c,s);
        vBranch = normal;
        vBranch.xz = turn*normal.xz;
        #ifdef SPRAYS
          float tile = mod(floor(uv.x)+aShape.z,4.);
          vUv = vec2((tile+fract(uv.x))*.25,uv.y*.5);
          vLocal = vec2(fract(uv.x)-.5,1.-uv.y);
          float flutter = sin(dot(world.xz,vec2(.71,.36))+time*1.87);
          world.y += aBase.w*.014*flutter*vLocal.y;
        #else
          vUv = vec2(mod(aShape.z,2.),1.)*.5 + uv*.5;
        #endif
        vGain = aExtra.y;
        vTint = localTint(aBase.xz,vec3(aCrown.zw,aExtra.x));
        gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      ${atmosphere}
      ${foliage}
      uniform sampler2D spruce;
      varying vec3 vBranch;
      varying vec2 vUv, vLocal, vYaw;
      varying float vHeight, vGain;
      void main() {
        vec4 tex = texture2D(spruce,vUv);
        float dist = distance(world,cameraPosition);
        float cut = mix(.41,.29,smoothstep(72.,530.,dist));
        if (tex.a < cut-.10) discard;
        float r = clamp(length(vLocal)*1.16,0.,1.);
        #ifdef SPRAYS
          float detail = clamp(dot(tex.rgb,vec3(.25,.62,.13))*3.81,.35,1.34);
          vec3 n = normalize(vBranch+vec3(0.,.58*(detail-.94),0.));
          vec3 tint = mix(vTint,tex.rgb*vec3(.77,.88,1.09),.24);
        #else
          float detail = clamp(tex.r*1.35,.49,1.11);
          vec2 local = tex.gb*2.-1.;
          vec2 rad = mat2(vYaw.x,vYaw.y,-vYaw.y,vYaw.x)*local;
          vec3 n = normalize(vBranch+vec3(rad.x,.46,rad.y));
          vec3 tint = vTint;
        #endif
        vec3 newGrowth = mix(vec3(.87,.94,1.04),vec3(1.09,1.05,.91),smoothstep(.42,1.,r));
        float gain = vGain*(gl_FrontFacing ? 1. : .75);
        vec3 rgb = needles(tint*newGrowth*detail,n,(world-cameraPosition)/max(.01,dist),vHeight,r,gain);
        gl_FragColor = vec4(rgb,smoothstep(cut-.11,cut+.17,tex.a));
      }`,
  })
  return { cards, whorls: branches(false), sprays: branches(true) }
}

interface Tree {
  x: number
  y: number
  z: number
  h: number
  band: number
}

function grove(trees: Tree[], materials: ReturnType<typeof treeMaterials>) {
  const close = trees[0].band === 0
  const cardTree: number[] = [], cardShape: number[] = [], tint: number[] = []
  const base: number[] = [], shape: number[] = [], crown: number[] = [], extra: number[] = []
  const box = new THREE.Box3()
  const point = new THREE.Vector3()
  for (const { x, y, z, h, band } of trees) {
    const s0 = hash2(x,z,1), s1 = hash2(x,z,2), s2 = hash2(x,z,3)
    const patch = standPatch(x,z)
    const larchBias = y > 1540 ? .055 : y < 1380 ? .025 : .015
    const roll = s0*.62 + patch*.38
    const species = roll < .44-larchBias*.5 ? 0 : roll < .72-larchBias*.5 ? 1 : roll < .90-larchBias ? 2 : 3
    const age = THREE.MathUtils.clamp((h-9)/28,0,1)
    const alpine = THREE.MathUtils.clamp((y-1680)/340,0,1)
    const width = species === 1 ? 1.15 : species === 2 ? 1.07 : species === 3 ? .96 : 1
    const diameter = .78 * h**.78 * width * (1+.10*alpine) * (.76+s1*.50)
    const [br,bg,bb] = SPECIES_ALBEDO[species]
    const shift = (patch-.5)*.032, ageS = (.5-age)*.022, gain = .80+s2*.36
    const red = (br+shift*1.1+ageS*.9+alpine*.014)*gain
    const green = (bg+shift+ageS*1.1+alpine*.008)*gain
    const blue = (bb-shift*.4+ageS*.25+alpine*.008)*gain
    const yaw = hash2(x,z,4)*TAU
    box.expandByPoint(point.set(x-diameter,y-1,z-diameter))
    box.expandByPoint(point.set(x+diameter,y+h+1,z+diameter))

    // Keep a narrow central leader beneath the near boughs. At distance
    // the original upright silhouettes take over most of the crown.
    const count = band === 1 ? 3 : 2
    for (let c = 0; c < count; c++) {
      const col = (species + (c === 1 && s1 > .55 ? 1 : 0) + (c === 2 ? 2 : 0)) & 3
      cardTree.push(x,y-.3,z,h+.3)
      cardShape.push(diameter*((close ? .81 : 1.16)+(hash2(x,z,15+c)-.5)*.16),
        yaw+c/count*Math.PI+(hash2(x,z,20+c)-.5)*.24, col+(hash2(x,z,30+c)>.5 ? 4 : 0))
      tint.push(red,green,blue)
    }
    const tiers = TIERS[band]
    for (let t = 0; t < tiers.length; t++) {
      const [rim,drop,radius] = tiers[t]
      const height = rim + (hash2(x,z,40+t)-.5)*(close ? .044 : .08)
      const spread = diameter*radius*(close ? .54 : .66)*(.86+hash2(x,z,50+t)*.28)
      base.push(x,y+h*height,z,spread)
      shape.push(h*drop*(.84+hash2(x,z,60+t)*.32), yaw+t*GOLDEN+(hash2(x,z,70+t)-.5)*.44,
        (species+t+Math.floor(s1*4)) & 3)
      crown.push(y,h,red,green)
      extra.push(blue,.86+.18*t/Math.max(1,tiers.length-1))
    }
  }
  const attribute = (data: number[], size: number) => new THREE.InstancedBufferAttribute(new Float32Array(data),size)
  const trunks = createCardGeometry()
  trunks.setAttribute('aTree', attribute(cardTree,4))
  trunks.setAttribute('aCard', attribute(cardShape,3))
  trunks.setAttribute('aTint', attribute(tint,3))
  trunks.instanceCount = cardTree.length/4
  const tiers = createWhorlGeometry(close)
  tiers.setAttribute('aBase', attribute(base,4))
  tiers.setAttribute('aShape', attribute(shape,3))
  tiers.setAttribute('aCrown', attribute(crown,4))
  tiers.setAttribute('aExtra', attribute(extra,2))
  tiers.instanceCount = base.length/4
  trunks.boundingSphere = tiers.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
  const cards = new THREE.Mesh(trunks,materials.cards)
  const branches = new THREE.Mesh(tiers,close ? materials.sprays : materials.whorls)
  cards.name = 'forest-cards'
  branches.name = close ? 'forest-sprays' : 'forest-whorls'
  return [cards, branches]
}

export function forest(buffer: ArrayBuffer, maps: SpruceMaps, atmosphere: string, time: THREE.IUniform<number>) {
  const raw = new Int16Array(buffer)
  if (!raw.length || raw.length % 4) throw new Error('Invalid Wengen forest data.')
  // Keep the actual sagging cable profile for clearance. Choose detail once
  // against the whole route, never against a moving camera or telescope.
  const corridor = Array.from({ length: 257 }, (_, i) => {
    const point = new THREE.Vector3()
    track(point, i / 256, 0)
    return point
  })
  const cells = new Map<number, Tree[]>()
  for (let i = 0; i < raw.length; i += 4) {
    const x = raw[i]*.1, y = raw[i+1]*.1, z = raw[i+2]*.1, h = raw[i+3]*.1
    if (h < 3.5) continue
    let minD3Sq = 1e18, minDxzSq = 1e18, trackY = 0
    for (const point of corridor) {
      const dx = x-point.x, dy = y+h*.5-point.y, dz = z-point.z
      const dxzSq = dx*dx + dz*dz
      minD3Sq = Math.min(minD3Sq, dxzSq+dy*dy)
      if (dxzSq < minDxzSq) { minDxzSq = dxzSq; trackY = point.y }
    }
    if (minDxzSq < 90.25 && y+h > trackY-5) continue

    const d = Math.sqrt(minD3Sq) + (hash2(x,z,11)-.5)*56
    const band = d < 112 ? 0 : d < 190 ? 1 : d < 310 ? 2 : d < 490 ? 3 : 4
    const size = band === 0 ? 238 : 590
    const key = Math.floor(x/size)*100 + Math.floor(z/size) + (band === 0 ? 10000 : 0)
    const cell = cells.get(key)
    const tree = { x,y,z,h,band }
    if (cell) cell.push(tree)
    else cells.set(key,[tree])
  }

  const materials = treeMaterials(maps, atmosphere, time)
  const group = new THREE.Group()
  group.name = 'forest'
  for (const trees of cells.values()) group.add(...grove(trees,materials))
  return group
}
