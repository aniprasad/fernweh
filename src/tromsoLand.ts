import * as THREE from 'three'
import { sceneryFiles } from './assets.ts'
import { fjellheisen } from './lift.ts'
import { birchWoods } from './tromsoLandBirch.ts'
import { harborField, tromsoHaze, type TromsoLight } from './tromsoLight.ts'

// Two right triangles, bisected recursively at their hypotenuses. Heights
// occur once per shared vertex; one split bit per node describes the mesh.
export function parseRidge(buffer: ArrayBuffer) {
  const [count, nodes] = new Uint32Array(buffer, 0, 2)
  if (count < 4 || nodes < 2 || nodes % 2 || 8+count*2+Math.ceil(nodes/8) !== buffer.byteLength) {
    throw new Error('Invalid Tromsø elevation grid.')
  }
  const heights = new Uint16Array(buffer, 8, count)
  const bits = new Uint8Array(buffer, 8 + count*2)
  const positions = new Float32Array(count*3)
  const faces = new Uint32Array((nodes/2+1)*3)
  const right = new Int32Array(nodes)
  const midpoints = new Map<number, number>()
  let point = 0, index = 0, node = 0
  function vertex(x: number, z: number) {
    positions[3*point] = x
    positions[3*point+1] = heights[point]/40 - 8
    positions[3*point+2] = z
    return point++
  }
  function split(a: number, b: number, c: number, depth: number) {
    const i = node++
    if (depth > 32 || i >= nodes) throw new Error('Invalid ridge subdivision.')
    if (!(bits[i >> 3] & (1 << (i & 7)))) {
      right[i] = ~index
      faces[index++] = a
      faces[index++] = b
      faces[index++] = c
      return
    }
    const x = (positions[3*a]+positions[3*c])*.5
    const z = (positions[3*a+2]+positions[3*c+2])*.5
    const key = x*65537 + z
    let m = midpoints.get(key)
    if (m === undefined) {
      m = vertex(x, z)
      midpoints.set(key, m)
    }
    split(b, m, a, depth+1)
    right[i] = node
    split(c, m, b, depth+1)
  }
  const lo = -32767.5, hi = 32768.5
  vertex(lo, lo)
  vertex(lo, hi)
  vertex(hi, hi)
  vertex(hi, lo)
  split(0, 1, 2, 0)
  const second = node
  split(2, 3, 0, 0)
  midpoints.clear()
  if (node !== nodes || point !== count || index !== faces.length) throw new Error('Incomplete Tromsø surface.')

  // Transform barycentric weights into the chosen child at each split.
  // Even on a steep bank this evaluates the *rendered* triangle, not an
  // independently filtered height field.
  function height(x: number, z: number) {
    const u = (x-lo)/65536, v = (z-lo)/65536
    if (u < 0 || u > 1 || v < 0 || v > 1) return -5
    let i = u <= v ? 0 : second
    let a = u <= v ? 1-v : v, b = Math.abs(u-v), c = u <= v ? u : 1-u
    while (right[i] >= 0) {
      const diff = a-c
      if (diff >= 0) {
        a = b
        b = 2*c
        c = diff
        i++
      } else {
        c = b
        b = 2*a
        a = -diff
        i = right[i]
      }
    }
    const f = ~right[i]
    return a*positions[3*faces[f]+1] + b*positions[3*faces[f+1]+1] + c*positions[3*faces[f+2]+1]
  }
  return { positions, faces, height }
}

const snowShader = `
  ${tromsoHaze}
  ${harborField}
  uniform sampler2D closeMap, townMap, rangeMap, gullies, streets, crust, strata, gneiss, apron;
  varying vec3 world;
  varying vec2 yard;

  float border(vec2 uv) {
    return 1.-smoothstep(.425,.495,max(abs(uv.x-.5),abs(uv.y-.5)));
  }

  void main() {
    vec3 dx = dFdx(world), dy = dFdy(world);
    vec3 normal = normalize(cross(dx,dy));
    vec3 view = cameraPosition-world;
    float d = max(.01,length(view));
    view /= d;
    vec2 townUv = (world.xz+vec2(1280.,400.))/12288.+.5;
    vec2 nearUv = world.xz/1536.+.5;
    float town = border(townUv), close = border(nearUv);
    // R: sky visibility and contact; G: southwest irradiance; B: exposure.
    vec3 relief = vec3(0.), street = vec3(0.);
    if (town < 1.) {
      relief = textureGrad(rangeMap,world.xz/61440.+.5,dx.xz/61440.,dy.xz/61440.).rgb;
    }
    if (town > 0.) {
      if (close < 1.) {
        vec3 hills = textureGrad(townMap,townUv,dx.xz/12288.,dy.xz/12288.).rgb;
        relief = mix(relief,hills,town);
      }
      street = textureGrad(streets,townUv,dx.xz/12288.,dy.xz/12288.).rgb*town;
    }
    if (close > 0.) {
      vec3 slope = textureGrad(closeMap,nearUv,dx.xz/1536.,dy.xz/1536.).rgb;
      relief = mix(relief,slope,close);
    }

    // Broad, blown ridges, cross-grain crust and centimetre-scale pits.
    mat2 wind = mat2(.892,.452,-.452,.892);
    vec2 run = wind*world.xz;
    vec3 bank = texture2D(crust,(run+vec2(.31,-.83)*world.y)/vec2(341.,169.)).rgb-.5;
    vec3 drift = texture2D(crust,(run+13.*bank.gb)/vec2(91.,47.)).rgb-.5;
    vec3 ridge = texture2D(crust,(run+1.18*drift.gb)/vec2(17.2,6.7)).rgb-.5;
    vec3 ice = texture2D(crust,(world.xz+.18*ridge.bg)/2.12).rgb-.5;
    if (d > 2650. && world.y > 58.) {
      vec2 uv = (world.xz + vec2(25600.,20480.))/30720.;
      vec3 erosion = textureGrad(gullies,uv,dx.xz/30720.,dy.xz/30720.).rgb;
      float mixIn = border(uv)*erosion.b*smoothstep(2650.,5100.,d);
      relief.r *= 1.+(erosion.r-.55)*1.07*mixIn;
      relief.g = mix(relief.g,max(0.,1.47*erosion.r-.38),.86*mixIn);
      relief.b = mix(relief.b,erosion.g+.32*drift.r+.19*bank.r,.86*mixIn);
    }
    vec2 ripple = .29*drift.gb + .61*ridge.gb + .84*ice.gb;
    vec3 key = normalize(vec3(-.924,.32,.382));
    float road = smoothstep(.025,.81,street.g);
    vec3 paving = vec3(0.);
    vec2 yardDx = dFdx(yard), yardDy = dFdy(yard);
    if (max(abs(yard.x-.5),abs(yard.y-.5)) < .5) {
      paving = textureGrad(apron,yard,yardDx,yardDy).rgb*border(yard);
      float precinct = 1.-smoothstep(.36,.47,length((yard-vec2(.56,.52))*vec2(.78,1.)));
      road *= 1.-precinct;
      relief.b *= 1.-.94*precinct;
      relief.r = mix(relief.r,.88,precinct*.57);
    }
    // The same low sun catches the wind lip of each drift and leaves
    // blue shadow in the lee of the birches and roofs below the car.
    vec3 port = waterfront(world.xz);
    float lee = port.b*(1.-.5*street.b);
    float sky = relief.r*(1.-.28*street.b)*(1.-.23*lee);
    float snowbank = .6*bank.r+.33*drift.r-.31*bank.g;
    float sun = max(0.,relief.g + dot(key.xz,ripple)*(.19+.41*relief.g)+.37*snowbank);
    sun *= 1.-.68*lee;
    float light = .56*sun + .44*sqrt(sun);
    vec3 ambient = mix(vec3(.416,.553,.772),vec3(.069,.103,.18),night);
    vec3 beam = mix(vec3(.79,.427,.186),vec3(.116,.153,.192),night);
    vec3 snow = ambient*sky + beam*light;
    snow *= 1. + .28*snowbank + .165*drift.r + .22*ridge.r + .21*ice.r;
    float crest = smoothstep(225.,720.,world.y)*smoothstep(.12,.66,relief.g);
    snow += crest*mix(vec3(.156,.071,.024),vec3(.038,.051,.062),night);
    vec3 crystals = normalize(normal+vec3(ripple.x,0.,ripple.y));
    float glint = pow(max(0.,dot(crystals,normalize(view+key))),24.);
    snow += beam*glint*sun*.42*(1.-smoothstep(45.,280.,d));

    // Follow the dipping beds across the cliff rather than stamping the
    // rock down from above. Up-facing fractures collect a lip of snow.
    vec2 wall = vec2(.81*world.x-.59*world.z,-world.y+.11*world.x-.069*world.z);
    wall += 1.12*drift.gb + .31*ridge.gb;
    vec2 gx = dFdx(wall), gy = dFdy(wall);
    float shore = 1.-smoothstep(.07,1.85,world.y+.35*ridge.r);
    vec3 color = snow;
    // Never write submerged depths, even on the reflected or zoomed pass.
    if (world.y < 0.0) discard;
    if (relief.b > .16 || shore > 0.) {
      vec2 scale = vec2(1./27.,1./13.);
      vec3 shelf = textureGrad(strata,wall*scale,gx*scale,gy*scale).rgb;
      scale = vec2(1./8.9,1./6.4);
      vec3 slab = textureGrad(gneiss,wall*scale+.13*shelf.gb,gx*scale,gy*scale).rgb;
      vec3 grain = textureGrad(gneiss,wall/2.53,gx/2.53,gy/2.53).rgb;
      float bedding = .64*(shelf.r-.66)+.42*(slab.r-.48)+.25*(grain.r-.48);
      vec2 cleft = .64*(shelf.gb-.5)+.59*(slab.gb-.5)+.38*(grain.gb-.5);
      float erosion = relief.b - .75*bedding - .53*cleft.y - .36*snowbank + .24*drift.r - .27*ridge.r;
      float bare = smoothstep(.435,.615,erosion)*smoothstep(.16,.31,relief.b);
      float lip = .48*max(0.,cleft.y)*smoothstep(.63,1.,relief.b);
      vec3 tint = mix(vec3(.208,.227,.271),vec3(.446,.378,.325),.5+.92*drift.r);
      vec3 face = tint*(ambient*sky+beam*(light+.16*cleft.y-.22*cleft.x));
      face *= clamp(1.+2.9*bedding+.58*cleft.y,.23,1.83);
      color = mix(snow,face,max(.9*shore,bare*(1.-lip)));
    }
    color *= 1.-road*(.66-.18*ridge.r);
    color += vec3(1.,.58,.251)*street.r*lamps*(.32+.73*night)*(1.-.14*road);
    color += vec3(1.,.57,.235)*lamps*port.g*(.23+.47*night)*(1.-.6*lee);
    color *= 1.-paving.r*(.79-.21*ice.r);
    color += vec3(.55,.322,.169)*lamps*paving.b*(.33+.46*night);
    color *= 1.-.69*paving.g;
    gl_FragColor = vec4(polarAir(color,world),1.);
  }
`

export async function tromsoLand(scene: THREE.Scene, light: TromsoLight, harbor: THREE.Texture) {
  const { binary, photo } = sceneryFiles('tromso/land')
  const [ground, trees, branches, near, town, fells, streets, crust, strata, gneiss, yard, gullies] = await Promise.all([
    binary('ridge.bin').then(parseRidge), binary('birches.bin'), photo('twigs.webp', 2),
    photo('near.webp', 4), photo('town.webp', 2), photo('fells.webp', 2), photo('streets.webp', 4),
    photo('crust.webp', 4), sceneryFiles('wengen').photo('strata.webp', 4),
    sceneryFiles('rio/land').photo('gneiss.webp', 4), sceneryFiles('tromso/stops').photo('yard.webp', 4),
    photo('gullies.webp', 2),
  ])
  for (const texture of [crust, strata, gneiss]) texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...light, closeMap: { value: near }, townMap: { value: town }, rangeMap: { value: fells },
      gullies: { value: gullies }, harbor: { value: harbor },
      streets: { value: streets }, crust: { value: crust }, strata: { value: strata }, gneiss: { value: gneiss },
      apron: { value: yard }, origin: { value: fjellheisen.bottom }, across: { value: fjellheisen.right },
    },
    vertexShader: `
      varying vec3 world;
      varying vec2 yard;
      uniform vec3 origin, across;
      void main() {
        world = position;
        vec2 local = mat2(across.x, -across.z, across.z, across.x)*(world.xz-origin.xz);
        yard = (local+vec2(48.,52.))/80.;
        gl_Position = projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: snowShader,
  })

  // Cull the close hillside in small patches, and the surrounding town
  // by bearing. Keep the seabed in height() but omit fully submerged faces.
  const { positions, faces, height } = ground
  const coords = new THREE.BufferAttribute(positions, 3)
  const patches = new Map<number, { bounds: THREE.Box3, indices: number[] }>()
  const point = new THREE.Vector3()
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i]*3, b = faces[i+1]*3, c = faces[i+2]*3
    if (Math.max(positions[a+1],positions[b+1],positions[c+1]) < 0) continue
    const x = (positions[a]+positions[b]+positions[c])/3
    const z = (positions[a+2]+positions[b+2]+positions[c+2])/3
    const radius = Math.max(Math.abs(x),Math.abs(z))
    const key = radius < 600 ? Math.floor(x/300)*10+Math.floor(z/300)
      : radius < 4600 ? 100+Math.floor(Math.atan2(x,z)*4/Math.PI) : 200
    let patch = patches.get(key)
    if (!patch) {
      patch = { bounds: new THREE.Box3(), indices: [] }
      patches.set(key,patch)
    }
    for (let k = i; k < i+3; k++) {
      patch.indices.push(faces[k])
      patch.bounds.expandByPoint(point.fromArray(positions,3*faces[k]))
    }
  }
  for (const { indices, bounds } of patches.values()) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', coords)
    geometry.setIndex(indices)
    geometry.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere())
    const patch = new THREE.Mesh(geometry, material)
    patch.renderOrder = 1
    patch.layers.enable(1)
    scene.add(patch)
  }
  const update = birchWoods(scene, light, trees, branches, streets, height)
  return { height, update }
}
