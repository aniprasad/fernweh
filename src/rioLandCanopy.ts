import * as THREE from 'three'
import { rioLower, rioUpper } from './lift.ts'
import { onPraiaRoad } from './praiaRoads.ts'
import { overlapsStation, urcaDeck } from './rioWalk.ts'
import type { RioLight } from './rioLight'

const TAU = Math.PI * 2
const GOLDEN = 2.399963229728653

// Atlantic forest crown palette, in display space.
const SPECIES_COLOR: ReadonlyArray<readonly [number, number, number]> = [
  [.129,.215,.127], [.17,.253,.123], [.092,.178,.127], [.164,.239,.152],
  [.272,.26,.132], [.252,.197,.168], [.139,.231,.094],
]

function makeRng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// A fork of foliage rather than an opaque dome. Two inclined sprays hold
// the silhouette at eye level, the crown spans the view straight down.
function createCanopyPuffGeometry(): THREE.InstancedBufferGeometry {
  const geo = new THREE.InstancedBufferGeometry()
  const pos = [
    -1,.02,-1, 1,-.13,-1, -1,-.17,1, 1,.01,1, 0,.33,0,
    -1,-.64,.26, 1,-.58,.42, -.88,.53,-.42, .78,.48,-.23,
    -.42,-.53,-1, -.29,-.59,1, .33,.49,-.83, .46,.61,.91,
  ]
  const corners = [0,1,1,1,0,0,1,0]
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute([...corners,.5,.5,...corners,...corners],2))
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(pos.map((v,i) => i%3===1 ? .72+v : v),3))
  geo.setIndex([0,1,4,1,3,4,3,2,4,2,0,4,5,6,7,7,6,8,9,10,11,11,10,12])
  return geo
}

function createTrunkGeometry(): THREE.InstancedBufferGeometry {
  const geo = new THREE.InstancedBufferGeometry()
  // Crossed tapered cards so trunks look solid from every azimuth
  const pos = new Float32Array([
    -0.5, 0, 0,  0.5, 0, 0,  -0.22, 1, 0,  0.22, 1, 0,
    0, 0, -0.5,  0, 0, 0.5,  0, 1, -0.22,  0, 1, 0.22,
  ])
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setIndex([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7])
  return geo
}

// Beyond the cableway a single silhouette is enough. Face it
// towards the hills rather than the moving camera, so the forest stays put.
function distantLeaves(atlas: THREE.Texture, haze: string, light: RioLight) {
  return new THREE.ShaderMaterial({
    uniforms: { ...light, atlas: { value: atlas } },
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec3 iPos, iColor;
      attribute vec4 iScaleTilt, iMeta;
      varying vec3 world, color;
      varying vec2 tex;
      varying float fade;
      void main() {
        vec2 r = normalize(iPos.zx - vec2(140.,-235.))*vec2(1.,-1.);
        world = iPos + vec3(r.x,0.,r.y)*position.x*iScaleTilt.x;
        world.y += position.y*iScaleTilt.y;
        color = iColor * (.82+.24*position.y+.1*cos(iMeta.x));
        tex = .5*(vec2(uv.x,1.-uv.y)+vec2(mod(iMeta.y,2.),floor(iMeta.y*.5)));
        fade = 1.-smoothstep(2330.,2920.,length(iPos.xz-vec2(-350.,100.)));
        gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      ${haze}
      uniform sampler2D atlas;
      varying vec3 world, color;
      varying vec2 tex;
      varying float fade;
      void main() {
        vec4 leaf = texture2D(atlas,tex);
        if (leaf.a*fade < .41) discard;
        vec3 rgb = color*(leaf.r+.25)*(.68*skyTint()+(.42+.31*leaf.g)*sunTint());
        gl_FragColor = vec4(rioAerial(rgb,world),1.);
      }`,
  })
}

function distanceToLine(x: number, y: number, z: number, { from, to, sample }: typeof rioUpper, car: THREE.Vector3) {
  const dx = to.x-from.x, dz = to.z-from.z
  const t = THREE.MathUtils.clamp(((x-from.x)*dx+(z-from.z)*dz)/(dx*dx+dz*dz),0,1)
  sample(car,t,0)
  return Math.hypot(x-car.x,y-car.y,z-car.z)
}

// The cable crosses exposed granite, not closed forest. Plant in seams
// on the actual triangles; the height grid can miss this face by metres.
export function urcaLedges(terrain: THREE.BufferGeometry) {
  const triangles = terrain.getIndex()
  if (!triangles) throw new Error('Missing Rio terrain faces.')
  const points = terrain.getAttribute('position')
  const position: number[] = [], shape: number[] = [], color: number[] = [], detail: number[] = []
  const rand = makeRng(2201912)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  const root = new THREE.Vector3(), normal = new THREE.Vector3()
  const { smoothstep } = THREE.MathUtils
  const grid = new THREE.Vector3(-688,128,256)
  const size = 512
  const shade = new Uint8Array(size*size)
  function contact(x: number, z: number, radius: number) {
    const u = (x-grid.x)*size/grid.z-.5, v = (z-grid.y)*size/grid.z-.5
    const r = radius*size/grid.z
    for (let j=Math.max(0,Math.ceil(v-r));j<=v+r && j<size;j++) {
      for (let i=Math.max(0,Math.ceil(u-r));i<=u+r && i<size;i++) {
        const falloff = Math.max(0,1-((i-u)**2+(j-v)**2)/(r*r))
        shade[j*size+i] = Math.max(shade[j*size+i],Math.round(255*falloff**2))
      }
    }
  }
  for (let i=0; i<triangles.count; i+=3) {
    a.fromBufferAttribute(points,triangles.getX(i))
    if (a.x < -675 || a.x > -428 || a.z < 134 || a.z > 376 || a.y < 55 || a.y > 220) continue
    b.fromBufferAttribute(points,triangles.getX(i+1)).sub(a)
    c.fromBufferAttribute(points,triangles.getX(i+2)).sub(a)
    normal.crossVectors(b,c)
    const count = Math.floor(normal.y*.133 + rand())
    if (normal.normalize().y < .52) continue
    for (let j=0;j<count;j++) {
      const u = Math.sqrt(rand()), v = u*rand()
      root.copy(a).addScaledVector(b,u-v).addScaledVector(c,v)
      const {x,y,z} = root
      const dx = x-rioLower.to.x, dz = z-rioLower.to.z
      const across = dx*rioLower.right.x + dz*rioLower.right.z
      const down = dx*rioLower.right.z - dz*rioLower.right.x
      const edge = Math.min(166-down,78-Math.abs(across),y-65)
      if (down < 8 || y > 211 || rand() >= smoothstep(edge,0,19)) continue
      // Taper to low ground cover below the concrete abutments and
      // both car lanes instead of cutting a circular hole in the planting.
      const opening = smoothstep(down,8,38)
      const lane = smoothstep(Math.abs(Math.abs(across)-5.4),2.8,8)
      const flank = smoothstep(Math.abs(across),9,36)
      const seam = .54*Math.sin(across*.24+y*.083+Math.sin(z*.15)) +
        .42*Math.cos(down*.21-across*.074) + .33*Math.sin(.091*x+.105*z)
      const growth = smoothstep(seam+.59*flank+.46*(1-smoothstep(down,18,73)), -.23,.74)
      if (rand() > growth) continue
      const spread = .46 + (.34+rand()**2*1.71+.63*flank)*growth
      const radius = spread*(.35+.65*opening + .29*lane*(1-opening))
      const tint = rand()*.44+.33*Math.sin(x*.54+z*.71)+.22
      position.push(x,y+radius*.29,z)
      shape.push(radius,radius*(.77+.75*rand()),normal.x/normal.y,normal.z/normal.y)
      color.push(.093+.091*tint,.174+.084*tint,.124-.054*tint)
      detail.push(rand()*TAU,Math.floor(rand()*3),.61+.44*rand(),rand()*TAU)
      contact(x,z,radius*1.34)
    }
  }
  if (!position.length) throw new Error('No planting sites on the Urca bank.')
  const roots = new THREE.DataTexture(shade,size,size,THREE.RedFormat)
  roots.magFilter = THREE.LinearFilter
  roots.minFilter = THREE.LinearMipmapLinearFilter
  roots.generateMipmaps = true
  roots.needsUpdate = true
  const geo = createCanopyPuffGeometry()
  geo.instanceCount = position.length/3
  geo.setAttribute('iPos',new THREE.InstancedBufferAttribute(new Float32Array(position),3))
  geo.setAttribute('iScaleTilt',new THREE.InstancedBufferAttribute(new Float32Array(shape),4))
  geo.setAttribute('iColor',new THREE.InstancedBufferAttribute(new Float32Array(color),3))
  geo.setAttribute('iMeta',new THREE.InstancedBufferAttribute(new Float32Array(detail),4))
  geo.boundingSphere = new THREE.Box3().setFromArray(position).getBoundingSphere(new THREE.Sphere())
  geo.boundingSphere.radius += 10
  return { crowns: geo, roots, grid }
}

export interface CanopyMaps {
  reliefNear: THREE.Texture
  albedoNear: THREE.Texture
  granite: THREE.Texture
  canopyHeight: THREE.Texture
  crowns: THREE.Texture
}

export function tropicalCanopy(
  buffer: ArrayBuffer,
  ledges: THREE.InstancedBufferGeometry,
  maps: CanopyMaps,
  hazeGlsl: string,
  time: THREE.IUniform<number>,
  light: RioLight,
): THREE.Group {
  const count = new DataView(buffer).getUint32(0, true)
  const expected = 4 + count * 12
  if (!count || buffer.byteLength !== expected) {
    throw new Error('Invalid Rio tropical trees buffer.')
  }
  const raw = new Int16Array(buffer, 4, count * 6)
  const atlas = maps.crowns

  // Spend vertices on the actual sightlines from both lines and the transfer.
  const close = 124, middle = 514, trunks = 340
  const ranges = new Float32Array(count)
  let puffCount = 0
  let trunkCount = 0
  const cells = new Map<number, number[]>()
  const car = new THREE.Vector3()
  for (let i = 0; i < count; i++) {
    const x = raw[i * 6] * 0.5
    const z = raw[i * 6 + 1] * 0.5
    if (overlapsStation(x,z,raw[i*6+4]*.12) || onPraiaRoad(x,z)) continue
    const y = raw[i*6+2]*.1+raw[i*6+3]*.08
    ranges[i] = Math.min(distanceToLine(x,y,z,rioLower,car),distanceToLine(x,y,z,rioUpper,car))
    const d = ranges[i]
    const cellSize = d < middle ? 182 : 770
    const key = Math.floor(x/cellSize)*100+Math.floor(z/cellSize)+(d < middle ? 0 : 10000)
    const cell = cells.get(key)
    if (cell) cell.push(i)
    else cells.set(key, [i])
    const sp = raw[i * 6 + 5] & 7
    if (d >= middle) puffCount++
    else if (sp === 6) {
      puffCount += 2
      trunkCount += 1
    } else {
      puffCount += d < close ? 7 : 4
      if (d < trunks) trunkCount += 1
    }
  }

  const iPos = new Float32Array(puffCount * 3)
  const iScaleTilt = new Float32Array(puffCount * 4) // radius, heightScale, tiltX, tiltZ
  const iColor = new Float32Array(puffCount * 3)
  const iMeta = new Float32Array(puffCount * 4)      // yaw, atlasTile(0..3), shade(0..1), phase

  const tPos = new Float32Array(trunkCount * 3)
  const tSize = new Float32Array(trunkCount * 2)     // width, height

  let pi = 0
  let ti = 0
  function crown(position: THREE.Vector3Tuple, shape: THREE.Vector4Tuple,
    color: THREE.Vector3Tuple, lighting: THREE.Vector4Tuple) {
    iPos.set(position,pi*3)
    iScaleTilt.set(shape,pi*4)
    iColor.set(color,pi*3)
    iMeta.set(lighting,pi*4)
    pi++
  }
  function plant(i: number) {
    const x = raw[i * 6] * 0.5
    const z = raw[i * 6 + 1] * 0.5
    const y = raw[i * 6 + 2] * 0.1
    let h = raw[i * 6 + 3] * 0.1
    const r = raw[i * 6 + 4] * 0.1
    const meta = raw[i * 6 + 5]
    const sp = meta & 7
    const seed = (meta >> 3) & 0x0fff
    const r1 = ((seed * 2654435761) >>> 0) / 4294967296
    const r2 = (((seed + 71) * 2246822519) >>> 0) / 4294967296
    const r3 = (((seed + 193) * 3266489917) >>> 0) / 4294967296

    const baseCol = SPECIES_COLOR[sp]
    if (!baseCol || h <= 0 || r <= 0) throw new Error('Invalid Rio tree dimensions or species.')
    // Natural per-tree chlorophyll/warmth variation
    const warm = 0.93 + r1 * 0.18
    const cr = baseCol[0] * (0.90 + r2 * 0.24) * warm
    const cg = baseCol[1] * (0.88 + r3 * 0.26) * (0.92 + r1 * 0.16)
    const cb = baseCol[2] * (0.86 + r2 * 0.22)
    const phase = r1 * TAU
    const d = ranges[i]
    if (d<90) {
      const dx = x-urcaDeck.start.x, dz = z-urcaDeck.start.z
      const c = Math.cos(urcaDeck.heading), s = Math.sin(urcaDeck.heading)
      const across = dx*c-dz*s, along = dx*s+dz*c
      if (across < -5 && across > -28 && along > -7 && along < urcaDeck.length+8) {
        h = Math.min(h,Math.max(1.8,(urcaDeck.height(along)-y-1.65)*.81))
      }
    }
    if (d >= middle) {
      crown([x,y+h*.436,z], [r*1.49,h*.593,0,0], [cr,cg,cb], [phase,seed%3,1,phase])
      return
    }

    const palm = sp === 6
    if (palm || d < trunks) {
      tPos.set([x, y - (palm ? .6 : 1.6), z],ti*3)
      tSize.set([palm ? .42 : Math.min(1.05, r*.13), h*(palm ? .96 : .68)],ti*2)
      ti++
    }
    if (palm) {
      for (let k = 0; k < 2; k++) {
        crown([x, y+h*(.90+.08*k), z],
          [r*(1.15-.15*k), h*.22, (k ? -.10 : .14)*(r2-.5), (k ? .12 : -.12)*(r3-.5)],
          [cr, cg, cb], [r2*TAU+k*.65, 3, .88+.12*k, phase])
      }
    } else {
      crown([x, y+h*.69, z], [r*1.03, h*.476, (r2-.5)*.32, (r3-.5)*.32],
        [cr, cg, cb], [phase, seed%3, 1, phase])
      for (let k = 0; k < 3; k++) {
        const ang = phase + k * (TAU / 3) + (r2 - .5)*.45
        const ca = Math.cos(ang), sa = Math.sin(ang)
        const off = r * (.47 + .15 * ((k + seed) % 2))
        crown([x+ca*off, y+h*(.57+.103*((r2+k*.63)%1)), z+sa*off],
          [r*(.68+.18*r3), h*.41, ca*.48, sa*.48],
          [cr*(.84+.08*(k%2)), cg*(.86+.08*(k%2)), cb*.88],
          [ang+1.1, (seed+k+1)%3, .72+.10*(k%2), phase+k*.8])
        if (d < close) {
          const tip = phase + k*GOLDEN + r3
          const reach = r*(.15+.49*((r2+.41*k)%1))
          crown([x+Math.cos(tip)*reach, y+h*(.748+.146*((r3+.64*k)%1)), z+Math.sin(tip)*reach],
            [r*(.39+.25*r2), h*.365, ca*.38, sa*.38], [cr*1.09, cg*1.045, cb*.98],
            [tip, (seed+k+2)%3, .93, phase+k*1.1])
        }
      }
    }
  }

  const canopyMat = new THREE.ShaderMaterial({
    uniforms: {
      atlas: { value: atlas },
      reliefNear: { value: maps.reliefNear },
      albedoNear: { value: maps.albedoNear },
      grain: { value: maps.granite },
      canopyHeight: { value: maps.canopyHeight },
      ...light,
      time,
    },
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec3 iPos;
      attribute vec4 iScaleTilt;
      attribute vec3 iColor;
      attribute vec4 iMeta;
      uniform float time;
      varying vec3 world;
      varying vec3 vNorm;
      varying vec3 vCol;
      varying vec2 vUv;
      varying float vShade;
      varying float vTile;

      void main() {
        float rad = iScaleTilt.x;
        float hScale = iScaleTilt.y;
        vec2 tilt = iScaleTilt.zw;
        float yaw = iMeta.x;
        float phase = iMeta.w;

        // Rotate local puff around Y
        float cy = cos(yaw), sy = sin(yaw);
        vec3 p = vec3(position.x * cy - position.z * sy, position.y, position.x * sy + position.z * cy);
        vec3 n = vec3(normal.x * cy - normal.z * sy, normal.y, normal.x * sy + normal.z * cy);

        // Scale to broad tropical crown dome & drape down along tilt direction
        p.xz *= rad;
        p.y *= hScale;
        float bough = sin(phase * 2.7 + position.x*6.23 + position.z*8.37);
        p.xz *= 1. + bough*.106;
        p.y += bough*hScale*.104;
        p.y -= dot(p.xz, tilt) * 0.65;
        n = normalize(n + vec3(tilt.x * 0.85, 0.25, tilt.y * 0.85));

        // Gentle coastal Rio afternoon trade-wind sway
        float gust = sin(time * 0.95 + phase + iPos.x * 0.014 + iPos.z * 0.011)
                   + 0.45 * sin(time * 1.85 + phase * 1.7);
        float flex = clamp(position.y + 0.35, 0.0, 1.0);
        p.xz += vec2(0.18, -0.11) * gust * flex * min(rad * 0.14, 1.1);

        vec3 wp = iPos + p;
        world = wp;
        vNorm = n;
        vCol = iColor;
        vUv = uv;
        vShade = iMeta.z * (.87 + .28*position.y + .08*bough);
        vTile = iMeta.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: `
      ${hazeGlsl}
      uniform sampler2D atlas, reliefNear, albedoNear, grain, canopyHeight;
      varying vec3 world;
      varying vec3 vNorm;
      varying vec3 vCol;
      varying vec2 vUv;
      varying float vShade;
      varying float vTile;

      void main() {
        float tIdx = floor(vTile + 0.5);
        vec2 tileOff = vec2(mod(tIdx, 2.0), floor(tIdx * 0.5)) * 0.5;
        vec2 grove = world.xz + vec2(.43,-.32)*world.y;
        vec2 detail = texture2D(grain, grove/49.).rb - .5;
        vec2 fine = texture2D(grain, (grove.yx + world.y*.24)/21.).rb - .5;
        vec2 spread = vUv*.5 + detail*.023 + fine*.015;
        vec4 tex = textureGrad(atlas, tileOff + clamp(spread,.003,.497), dFdx(vUv)*.5, dFdy(vUv)*.5);
        float d = length(world - cameraPosition);
        // Smooth distance alpha cutoff so mid-range crowns stay lush & never thin out
        float cut = mix(.59,.33,smoothstep(38.,550.,d));
        float clusters = fine.r + .6*detail.g;
        float edge = smoothstep(.17,.25,length(spread-.25));
        if (tex.a < cut + .29*edge - clusters*.48) discard;

        // Perturb dome normal with leaf rosette micro-normal from atlas GB
        vec2 mn = tex.gb * 2.0 - 1.0;
        vec3 n = normalize(vNorm + vec3(mn.x + detail.r + fine.g, .12, mn.y + detail.g + fine.r));

        // Sample baked terrain afternoon cast shadow & sky AO (seamless with ground underneath!)
        vec2 uvNear = world.xz / 4096.0 + 0.5;
        vec3 rel = texture2D(reliefNear,uvNear).rgb;
        float vis = smoothstep(0.10, 0.90, rel.g);
        float skyAo = 0.52 + 0.48 * rel.b;
        float projected = 425. * texture2D(canopyHeight,world.xz/2048.+.5).r;
        float forest = 1.-smoothstep(895.,1020.,max(abs(world.x),abs(world.z)));
        float under = projected - world.y - 2.8*clusters;
        vis = mix(vis, smoothstep(-4.4,2.8,-under), forest);
        skyAo *= 1.-.39*forest*smoothstep(1.,11.,under);

        // Ground-harmonized botanical tint (blends real Sentinel-2 slope variation gently into crowns)
        vec3 col = vCol;
        vec3 sat = textureLod(albedoNear, uvNear, 2.2).rgb;
        float satLum = dot(sat, vec3(.299,.587,.114));
        float isGreen = step(col.r, col.g * 1.15);
        col *= mix(1.0, clamp(.76 + satLum * 1.35, .72, 1.24), .55 * isGreen);

        // Crown self-occlusion + leaf cluster detail
        float leafVal = (.08+tex.r*1.24) * (.44+.85*vShade) * max(.33,1.+.55*detail.r+.66*clusters);
        col *= leafVal;

        // Late-afternoon golden Rio sunlight + tropical leaf translucency + Atlantic sky fill
        vec3 viewDir = normalize(cameraPosition - world);
        float ndl = dot(n, sunDir);
        float wrapSun = clamp((ndl + 0.28) / 1.28, 0.0, 1.0) * vis;
        // Backlit golden leaf translucency when looking toward the afternoon sun across Urca/Botafogo
        float backLit = pow(max(0.0, dot(-viewDir, sunDir)), 2.8) * vis * (0.35 + 0.65 * tex.r);
        float skyUp = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 amb = mix(vec3(.32,.38,.475), vec3(.58,.64,.76), skyUp) * skyAo;
        vec3 sunlight = vec3(1.22,1.02,.71) * wrapSun;
        vec3 trans = vec3(.51, .44, .18) * backLit * .58;
        vec3 city = district(world.xz);
        float hill = mix(1.,.23+.77*sunlightAt(city.r),gold)*cloudSun(world);
        vec3 lit = col * (amb*skyTint() + (sunlight + trans)*sunTint()*hill);
        lit += col*vec3(.54,.28,.064)*lampPower*city.g;
        // Gentle specular sheen on waxy tropical leaves
        vec3 halfV = normalize(viewDir + sunDir);
        float spec = pow(max(0.0, dot(n, halfV)), 18.0) * wrapSun * 0.08;
        lit += vec3(0.95, 0.86, 0.62) * spec * sunTint();
        // Highlight shoulder rolloff
        lit = mix(lit, vec3(1.0) - 0.14 * exp(-max(vec3(0.0), lit - 0.86) * 7.1), step(vec3(0.86), lit));

        gl_FragColor = vec4(rioAerial(lit, world), 1.0);
      }
    `,
  })

  const group = new THREE.Group()
  group.name = 'rioTropicalCanopy'
  group.renderOrder = 2
  group.add(new THREE.Mesh(ledges,canopyMat))
  const distant = distantLeaves(atlas,hazeGlsl,light)
  // The cabin can face either way on two different hills. Reject entire
  // groves behind it before running the wind shader on every leaf cluster.
  for (const cell of cells.values()) {
    const first = pi
    for (const i of cell) plant(i)
    const centres = iPos.subarray(first*3, pi*3)
    const far = ranges[cell[0]] >= middle
    const geo = far ? new THREE.InstancedBufferGeometry() : createCanopyPuffGeometry()
    if (far) {
      const card = new THREE.PlaneGeometry(2,2)
      geo.setAttribute('position',card.getAttribute('position'))
      geo.setAttribute('uv',card.getAttribute('uv'))
      geo.setIndex(card.index)
    }
    geo.instanceCount = pi - first
    geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(centres, 3))
    geo.setAttribute('iScaleTilt', new THREE.InstancedBufferAttribute(iScaleTilt.subarray(first*4,pi*4), 4))
    geo.setAttribute('iColor', new THREE.InstancedBufferAttribute(iColor.subarray(first*3,pi*3), 3))
    geo.setAttribute('iMeta', new THREE.InstancedBufferAttribute(iMeta.subarray(first*4,pi*4), 4))
    geo.boundingSphere = new THREE.Box3().setFromArray(centres).getBoundingSphere(new THREE.Sphere())
    geo.boundingSphere.radius += 25
    group.add(new THREE.Mesh(geo, far ? distant : canopyMat))
  }

  if (ti > 0) {
    const trunkGeo = createTrunkGeometry()
    trunkGeo.instanceCount = ti
    trunkGeo.setAttribute('iPos', new THREE.InstancedBufferAttribute(tPos.subarray(0, ti * 3), 3))
    trunkGeo.setAttribute('iSize', new THREE.InstancedBufferAttribute(tSize.subarray(0, ti * 2), 2))
    trunkGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 150, 0), 1400)

    const trunkMat = new THREE.ShaderMaterial({
      uniforms: {
        ...light,
      },
      side: THREE.DoubleSide,
      vertexShader: `
        attribute vec3 iPos;
        attribute vec2 iSize;
        varying vec3 world;
        varying float vH;
        void main() {
          vec3 p = vec3(position.x * iSize.x, position.y * iSize.y, position.z * iSize.x);
          world = iPos + p;
          vH = position.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
        }
      `,
      fragmentShader: `
        ${hazeGlsl}
        varying vec3 world;
        varying float vH;
        void main() {
          vec3 bark = mix(vec3(0.14, 0.12, 0.10), vec3(0.22, 0.19, 0.15), vH);
          gl_FragColor = vec4(rioAerial(bark*skyTint(), world), 1.0);
        }
      `,
    })
    const trunkMesh = new THREE.Mesh(trunkGeo, trunkMat)
    trunkMesh.frustumCulled = false
    group.add(trunkMesh)
  }

  return group
}
