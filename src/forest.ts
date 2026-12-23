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
  [.191,.261,.176], // mature Norway spruce
  [.224,.298,.168], // montane spruce
  [.176,.251,.202], // silver fir
  [.278,.333,.174], // alpine larch
]

function hash2(x: number, z: number, salt: number): number {
  const h = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453123
  return h - Math.floor(h)
}

function standPatch(x: number, z: number): number {
  const bend = Math.sin(x*.046 - z*.025) + .46*Math.cos(z*.087 + x*.031)
  const grove = Math.sin(x*.021 + z*.016 + bend) * Math.cos(z*.026 - x*.014 + .5*bend)
  return .36*grove + .14*Math.sin(x*.048 - z*.061 + Math.sin(z*.039))
}

function createCardGeometry(close: boolean) {
  const geo = new THREE.InstancedBufferGeometry()
  if (close) {
    // Fold both wings away from the leader, leaving the trunk on its surveyed axis.
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
      -.5,0,.16, 0,0,0, .5,0,.12, -.27,1,.08, 0,1,0, .27,1,.06,
    ],3))
    geo.setIndex([0,1,3, 3,1,4, 1,2,4, 4,2,5])
  } else {
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-.5,0,0, .5,0,0, -.27,1,0, .27,1,0],3))
    geo.setIndex([0,1,2, 2,1,3])
  }
  return geo
}

function createWhorlGeometry(close: boolean) {
  const geo = new THREE.InstancedBufferGeometry()
  const pos: number[] = [], normals: number[] = [], uv: number[] = [], index: number[] = []
  if (close) {
    // Fold the heavy middle of each bough below its upturned growing tip.
    for (let i = 0; i < 4; i++) {
      const a = TAU*i/4 + .24*Math.sin(3.7*i)
      const c = Math.cos(a), s = Math.sin(a)
      const length = .94 + .17*Math.sin(2.3*i)
      const twist = .24*Math.cos(8.2*i)
      for (const t of [0, .57, 1]) {
        const joint = t > 0 && t < 1
        for (const side of joint ? [-1,0,1] : [-1,1]) {
          const edge = (joint ? .47 : .32)*side + twist*t*t
          const y = 1 - t*(.84+twist) + side*twist*t - (joint ? .28+.54*Math.abs(side) : 0)
          pos.push(c*length*t-s*edge, y, s*length*t+c*edge)
          normals.push(.48*c-.8*s*side, .79-.39*Math.abs(side), .48*s+.8*c*side)
          uv.push(i+.5+.495*side, .992-.985*t)
        }
      }
      const j = 7*i
      index.push(j,j+1,j+3, j,j+3,j+2, j+1,j+4,j+3, j+2,j+3,j+5, j+3,j+4,j+6, j+3,j+6,j+5)
    }
  } else {
    pos.push(0,1,0)
    normals.push(0,.64,0)
    uv.push(.5,.5)
    for (let i = 0; i < 7; i++) {
      const c = Math.cos(TAU*i/7), s = Math.sin(TAU*i/7)
      const radius = 1 + .18*Math.sin(3.83*i)
      const droop = .39*Math.sin(8.9*i+.7)
      pos.push(radius*c,droop,radius*s)
      normals.push(c,.32+.4*droop,s)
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
    vec2 lean = .026*sin(root*.317 + root.yx*.134);
    return height * (lean + vec2(-.98,.21) * (.008*gust+.0028*shake));
  }
  vec3 localTint(vec2 root, vec3 pigment) {
    vec3 g = textureLod(valley,(root-vec2(300.,100.))/8000.+.5,2.5).rgb;
    float lum = dot(g,vec3(.25,.62,.13));
    float w = clamp((g.r-g.b)/max(lum,.08),-.2,.35);
    return pigment*mix(.88,1.13,smoothstep(.11,.33,lum))*vec3(1.+w*.32,1.+w*.12,1.-w*.31);
  }
`

const foliage = `
  varying vec3 vTint;
  vec3 needles(vec3 albedo, vec3 n, vec3 ray, float height, float reach, float gain) {
    // Compare against the projected neighbour, not the darkness at the
    // roots. A crown can catch the sun while its lower tiers are in shade.
    float above = canopyGap(world);
    float sky = mix(.75,1.,smoothstep(-17.,2.,above));
    float sun = sunVisibility(world)*mix(.12,1.,smoothstep(-7.,3.,above+reach));
    float ao = mix(.53,1.,smoothstep(.04,.87,height))*mix(.67,1.,smoothstep(0.,.71,reach));
    float wrap = clamp((dot(n,sunDirection)+.31)/1.31,0.,1.);
    float scatter = pow(max(0.,dot(ray,sunDirection)),3.5)*(.08+.39*reach);
    float wax = pow(max(0.,dot(reflect(ray,n),sunDirection)),9.)*wrap*reach;
    vec3 ambient = mix(vec3(.40,.49,.58),vec3(.59,.73,.88),.5+.5*n.y)*(.64+.36*ao)*sky;
    vec3 direct = vec3(1.16,1.,.75)*wrap*(.70+.43*ao);
    vec3 rgb = albedo*(ambient+sun*(direct+vec3(.91,.69,.25)*scatter))*gain;
    rgb += vec3(.034,.035,.021)*wax*sun + vec3(.012,.018,.028)*(1.-sun*wrap);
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
        world.xz += mat2(vAxis,vec2(-vAxis.y,vAxis.x))*position.xz*aCard.x + bend(aTree.xz,position.y*aTree.w);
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
        float detail = mix(clamp(lum*5.1,.52,1.15),clamp(lum*4.8,.65,1.06),smoothstep(300.,1050.,dist));
        float bark = smoothstep(.02,.13,tex.r-tex.g)*(1.-smoothstep(.04,.26,h));
        vec3 shoot = mix(vec3(.90,.96,1.05),vec3(1.05,1.03,.94),smoothstep(.25,.92,h));
        vec3 green = mix(vTint,vTint*(tex.rgb/max(lum,.04)),.19)*shoot*detail;
        vec3 albedo = mix(green,vec3(.21,.16,.12)*clamp(lum*4.5,.36,1.),bark);
        vec3 ray = (world-cameraPosition)/max(.01,dist);
        vec2 perp = vec2(-vAxis.y,vAxis.x);
        vec2 rad = vAxis*(vCard.x*2.15) - perp*dot(perp,ray.xz)*max(0.,.79-abs(vCard.x)*1.45);
        vec3 n = normalize(vec3(rad.x,.30+.22*h+(detail-.82)*.46,rad.y));
        vec3 rgb = needles(albedo,n,ray,h,r,1.);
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
          float detail = clamp(tex.r*1.26,.49,1.10);
          vec2 local = tex.gb*2.-1.;
          vec2 rad = mat2(vYaw.x,vYaw.y,-vYaw.y,vYaw.x)*local;
          vec3 n = normalize(vBranch+vec3(rad.x,.30+.68*(detail-.84),rad.y));
          vec3 tint = vTint;
        #endif
        vec3 newGrowth = mix(vec3(.87,.94,1.04),vec3(1.09,1.05,.91),smoothstep(.42,1.,r));
        vec3 ray = (world-cameraPosition)/max(.01,dist);
        float gain = vGain*mix(.83,1.,smoothstep(-.5,.5,-dot(ray,n)));
        vec3 rgb = needles(tint*newGrowth*detail,n,ray,vHeight,r,gain);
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
  cover: number
}

// A tree in a clearing keeps a broad, low skirt. Sweep the survey once, in
// decimetres, so trees across draw-cell boundaries still shade one another.
function canopyCover(raw: Int16Array) {
  const cover = new Float32Array(raw.length/4)
  const rows = Array.from({ length: cover.length }, (_,i) => i*4).sort((a,b) => raw[a+2]-raw[b+2])
  const radius = 160, mature = 220
  for (let i = 0; i < rows.length; i++) {
    const a = rows[i]
    for (let j = i-1; j >= 0; j--) {
      const b = rows[j]
      const dz = raw[a+2]-raw[b+2]
      if (dz >= radius) break
      const dx = raw[a]-raw[b]
      const overlap = 1 - (dx*dx + dz*dz)/(radius*radius)
      if (overlap <= 0) continue
      cover[a/4] += overlap*Math.min(1,raw[b+3]/mature)
      cover[b/4] += overlap*Math.min(1,raw[a+3]/mature)
    }
  }
  return cover
}

function grove(trees: Tree[], materials: ReturnType<typeof treeMaterials>) {
  const close = trees[0].band === 0
  const cardTree: number[] = [], cardShape: number[] = [], tint: number[] = []
  const base: number[] = [], shape: number[] = [], crown: number[] = [], extra: number[] = []
  const box = new THREE.Box3()
  const point = new THREE.Vector3()
  for (const { x, y, z, h, band, cover } of trees) {
    const s0 = hash2(x,z,1), s1 = hash2(x,z,2), s2 = hash2(x,z,3)
    const patch = standPatch(x,z)
    const open = 1 - THREE.MathUtils.smoothstep(cover,.25,3.8)
    const age = THREE.MathUtils.clamp((h-9)/28,0,1)
    const alpine = THREE.MathUtils.clamp((y-1680)/340,0,1)
    const roll = s0 + patch*.72
    const species = roll < .18 ? 2 : roll < .59 ? 0 : roll < 1-.05*open-.11*alpine ? 1 : 3
    const width = species === 1 ? 1.12 : species === 2 ? 1.18 : .96
    const diameter = .78 * h**.78 * width * (.91+.19*open+.13*alpine) * (.79+s1*.45)
    const lift = age*(.22-.19*open) + (species === 3 ? .055 : 0)
    const [br,bg,bb] = SPECIES_ALBEDO[species]
    const shift = patch*.049, ageS = (.5-age)*.029, gain = .84+s2*.30
    const red = (br+shift*1.2+ageS+alpine*.014)*gain
    const green = (bg+shift*.77+ageS+alpine*.008)*gain
    const blue = (bb-shift*.42+alpine*.008)*gain
    const yaw = hash2(x,z,4)*TAU
    box.expandByPoint(point.set(x-diameter,y-1,z-diameter))
    box.expandByPoint(point.set(x+diameter,y+h+1,z+diameter))

    // Keep a narrow central leader beneath the near boughs. At distance
    // the original upright silhouettes take over most of the crown.
    const count = band === 1 && open > .45 ? 3 : 2
    for (let c = 0; c < count; c++) {
      const col = (species + (c === 1 && s1 > .55 ? 1 : 0) + (c === 2 ? 2 : 0)) & 3
      cardTree.push(x,y-.3,z,h+.3)
      cardShape.push(diameter*((close ? .88 : 1.13)-lift*.63+(hash2(x,z,15+c)-.5)*.20),
        yaw+c/count*Math.PI+(hash2(x,z,20+c)-.5)*.24, col+(hash2(x,z,30+c)>.5 ? 4 : 0))
      tint.push(red,green,blue)
    }
    const tiers = TIERS[h < 14 && band > 0 ? Math.min(4,band+1) : band]
    for (let t = 0; t < tiers.length; t++) {
      if (close && t > 0 && t < tiers.length-2 && hash2(x,z,80+t) < .15) continue
      const [rim,drop,radius] = tiers[t]
      const height = lift + (1-lift)*(rim + (hash2(x,z,40+t)-.5)*(close ? .055 : .11))
      const taper = species === 2 ? 1+.19*rim : species === 3 ? 1-.23*rim : 1
      const spread = diameter*radius*taper*(close ? .53 : .63)*(.81+hash2(x,z,50+t)*.38)
      base.push(x,y+h*height,z,spread)
      shape.push(h*drop*(1-lift)*(.77+hash2(x,z,60+t)*.46), yaw+t*GOLDEN+(hash2(x,z,70+t)-.5)*.68,
        (species+t+Math.floor(s1*4)) & 3)
      crown.push(y,h,red,green)
      extra.push(blue,.83+.12*rim+.11*hash2(x,z,90+t))
    }
  }
  const attribute = (data: number[], size: number) => new THREE.InstancedBufferAttribute(new Float32Array(data),size)
  const trunks = createCardGeometry(close)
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
  const cover = canopyCover(raw)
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
    const tree = { x,y,z,h,band,cover: cover[i/4] }
    if (cell) cell.push(tree)
    else cells.set(key,[tree])
  }

  const materials = treeMaterials(maps, atmosphere, time)
  const group = new THREE.Group()
  group.name = 'forest'
  for (const trees of cells.values()) group.add(...grove(trees,materials))
  return group
}
