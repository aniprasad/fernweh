import * as THREE from 'three'
import { sceneryFiles } from './assets'
import { tropicalCanopy } from './rioLandCanopy'
import { rioHazeGlsl, type RioLight } from './rioLight'
import { urcaDeck } from './rioWalk'

const { binary, photo } = sceneryFiles('rio/land')

interface ElevTier {
  x0: number
  z0: number
  step: number
  nx: number
  nz: number
  x1: number
  z1: number
  data: Int16Array
}

function parseElevation(buffer: ArrayBuffer): (x: number, z: number) => number {
  const view = new DataView(buffer)
  if (buffer.byteLength < 8 || view.getUint32(0, true) !== 0x52494f45) throw new Error('Invalid Rio elevation header.')
  const tierCount = view.getUint32(4, true)
  if (tierCount !== 3 || buffer.byteLength < 8 + tierCount*20) throw new Error('Missing Rio elevation tiers.')
  const metas: Omit<ElevTier, 'data'>[] = []
  let offset = 8
  for (let i = 0; i < tierCount; i++) {
    const x0 = view.getFloat32(offset, true)
    const z0 = view.getFloat32(offset + 4, true)
    const step = view.getFloat32(offset + 8, true)
    const nx = view.getUint32(offset + 12, true)
    const nz = view.getUint32(offset + 16, true)
    if (nx < 2 || nz < 2 || step <= 0 || !Number.isFinite(x0 + z0 + step)) throw new Error('Invalid Rio elevation grid.')
    offset += 20
    metas.push({ x0, z0, step, nx, nz, x1: x0 + (nx - 1) * step, z1: z0 + (nz - 1) * step })
  }
  const tiers: ElevTier[] = []
  for (const m of metas) {
    const count = m.nx * m.nz
    if (count > (buffer.byteLength - offset) / 2) throw new Error('Incomplete Rio elevation samples.')
    const data = new Int16Array(buffer, offset, count)
    offset += count * 2
    tiers.push({ ...m, data })
  }
  if (offset !== buffer.byteLength) throw new Error('Invalid Rio elevation length.')

  function sampleTier(t: ElevTier, x: number, z: number): number {
    const fx = (x - t.x0) / t.step
    const fz = (z - t.z0) / t.step
    const c0 = Math.max(0, Math.min(t.nx - 2, Math.floor(fx)))
    const r0 = Math.max(0, Math.min(t.nz - 2, Math.floor(fz)))
    const u = Math.max(0, Math.min(1, fx - c0))
    const v = Math.max(0, Math.min(1, fz - r0))
    const row0 = r0 * t.nx + c0
    const row1 = row0 + t.nx
    const h00 = t.data[row0]
    const h10 = t.data[row0 + 1]
    const h01 = t.data[row1]
    const h11 = t.data[row1 + 1]
    return ((h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v) * 0.1
  }

  function edgeMargin(t: ElevTier, x: number, z: number): number {
    return Math.min(x - t.x0, t.x1 - x, z - t.z0, t.z1 - z)
  }

  const outer = tiers[tiers.length - 1]
  return function elevation(x: number, z: number): number {
    const mOuter = edgeMargin(outer, x, z)
    if (mOuter <= 0) return -4.5

    let h = sampleTier(outer, x, z)
    // Smoothly blend outer boundary to offshore seabed (-4.5m) so beyond coverage is strictly <= 0
    if (mOuter < 440) {
      const k = mOuter / 440
      const w = k * k * (3 - 2 * k)
      h = -4.5 + (h + 4.5) * w
    }

    // Refine progressively through nested higher-resolution tiers with C1 cross-fade margins
    for (let i = tiers.length - 2; i >= 0; i--) {
      const t = tiers[i]
      const m = edgeMargin(t, x, z)
      if (m <= 0) continue
      const hi = sampleTier(t, x, z)
      const band = t.step * 4
      if (m >= band) {
        h = hi
      } else {
        const k = m / band
        const w = k * k * (3 - 2 * k)
        h = h + (hi - h) * w
      }
    }
    return h
  }
}

interface TerrainMaps {
  albedoNear: THREE.Texture
  albedoFar: THREE.Texture
  landclassNear: THREE.Texture
  landclassFar: THREE.Texture
  reliefNear: THREE.Texture
  reliefFar: THREE.Texture
  granite: THREE.Texture
  joints: THREE.Texture
  streets: THREE.Texture
  canopyHeight: THREE.Texture
}

function buildTerrainMesh(
  buffer: ArrayBuffer,
  maps: TerrainMaps,
  light: RioLight,
): THREE.Mesh {
  const count = new DataView(buffer).getUint32(0, true)
  const start = 4 + count * 6 + (count % 2) * 2
  if (count < 3 || buffer.byteLength <= start || (buffer.byteLength - start) % 12 !== 0) {
    throw new Error('Invalid Rio terrain mesh binary.')
  }
  const xz = new Int16Array(buffer, 4, count * 2)
  const yDm = new Int16Array(buffer, 4 + count * 4, count)
  const indices = new Uint32Array(buffer, start)
  if (indices.some(i => i >= count)) throw new Error('Invalid Rio terrain triangle index.')

  const geo = new THREE.BufferGeometry()
  const pos = new Float32Array(count * 3)
  const { start: plaza, heading } = urcaDeck
  for (let i = 0; i < count; i++) {
    pos[i * 3] = xz[i * 2]
    pos[i * 3 + 1] = yDm[i] * 0.1
    pos[i * 3 + 2] = xz[i * 2 + 1]
    const dx = xz[i*2]-plaza.x, dz = xz[i*2+1]-plaza.z
    if (Math.abs(dx) > 78 || Math.abs(dz) > 78) continue
    const x = dx*Math.cos(heading)-dz*Math.sin(heading)
    const z = dx*Math.sin(heading)+dz*Math.cos(heading)
    // Remove the old roof hummock in the surface survey under the museum.
    if (x > 0 && x < 16 && z > 13 && z < 61) pos[i*3+1] = Math.min(pos[i*3+1],plaza.y-.34)
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setIndex(new THREE.BufferAttribute(indices, 1))
  geo.computeVertexNormals()

  maps.granite.wrapS = maps.granite.wrapT = THREE.RepeatWrapping
  maps.joints.wrapS = maps.joints.wrapT = THREE.RepeatWrapping

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      albedoNear: { value: maps.albedoNear },
      albedoFar: { value: maps.albedoFar },
      landclassNear: { value: maps.landclassNear },
      landclassFar: { value: maps.landclassFar },
      reliefNear: { value: maps.reliefNear },
      reliefFar: { value: maps.reliefFar },
      granite: { value: maps.granite },
      joints: { value: maps.joints },
      streets: { value: maps.streets },
      canopyHeight: { value: maps.canopyHeight },
      ...light,
    },
    vertexShader: `
      varying vec3 world;
      varying vec3 facing;
      void main() {
        world = position;
        facing = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      ${rioHazeGlsl}
      uniform sampler2D albedoNear, albedoFar, landclassNear, landclassFar, reliefNear, reliefFar, granite, joints, streets, canopyHeight;
      varying vec3 world;
      varying vec3 facing;

      // Project the runoff vertically, keeping the rock joints on an oblique dip.
      vec3 rioGranite(vec3 n, float camDist, out float rockRelief, out float ledge) {
        vec2 an = abs(n.xz);
        float axis = smoothstep(0.24, 0.76, an.x / max(1e-4, an.x + an.y));
        // Vertical world coords along X-wall and Z-wall (slight natural gneiss dip ~9 deg)
        float dipY = -world.y + 0.14 * world.x - 0.09 * world.z;
        vec2 warp = texture2D(granite, vec2(world.x*.42+world.z, -world.y) / 345.).bg - .5;
        vec2 ux = vec2(world.x + .12*world.z, -world.y) + warp * vec2(1.25,3.);
        vec2 uz = vec2(world.z - .08*world.x, -world.y) + warp * vec2(1.7,3.5);

        // Two-scale vertical water-runoff striations (listras negras)
        vec3 gLarge = mix(
          texture2D(granite, ux / vec2(252., 320.)).rgb,
          texture2D(granite, uz / vec2(252., 320.) + vec2(.37,.19)).rgb,
          axis
        );
        vec3 gMed = mix(
          texture2D(granite, ux / vec2(104., 154.) + vec2(.21,.43)).rgb,
          texture2D(granite, uz / vec2(104., 154.) + vec2(.63,.11)).rgb,
          axis
        );
        float nearW = 1.0 - smoothstep(160.0, 1400.0, camDist);
        vec3 gFine = mix(
          texture2D(granite, vec2(ux.x,dipY) / 29. + vec2(.17,.59)).rgb,
          texture2D(granite, vec2(uz.x,dipY) / 29. + vec2(.73,.29)).rgb,
          axis
        );

        // Exfoliation dome sheet fractures (inclined diagonal bands)
        mat2 exRot = mat2(0.93, 0.37, -0.37, 0.93);
        float sheet = mix(
          texture2D(granite, (exRot * vec2(ux.x, dipY)) / vec2(85.0, 48.0)).r,
          texture2D(granite, (exRot * vec2(uz.x, dipY)) / vec2(85.0, 48.0) + vec2(0.41, 0.27)).r,
          axis
        );

        // Combine dark water-runoff striations (g=0 -> dark charcoal cyanobacteria streak, g=1 -> clean granite)
        float streak = smoothstep(.15,.79,mix(gLarge.g,gMed.g,.36) + warp.x*.38);
        float crack = (gLarge.r - .50)*.53 + (gMed.r - .50)*.50 + (gFine.r - .50)*nearW*.68;
        // Resolve fine seams in a second, undistorted rock projection.
        // The broad rain stains keep their near-vertical flow.
        vec2 joint = vec2(world.x+.41*world.z,dipY-.15*world.z);
        float fault = mix(texture2D(joints,joint/38.).r,
                          texture2D(joints,vec2(world.z-.37*world.x,dipY)/51.).r,axis);
        float fissure = 1.-smoothstep(.205,.56,fault);
        crack += nearW*((fault-.69)*.61-.33*fissure);
        float mineral = mix(gLarge.b, gMed.b, .35) + .38*warp.y;

        // Warm Rio rose-beige gneiss <-> silvery-grey granite <-> dark charcoal runoff streaks
        vec3 warmGneiss = vec3(.435,.397,.362);
        vec3 greyGranite = vec3(.285,.304,.323);
        vec3 darkStreak = vec3(.105,.134,.154);
        vec3 lichenOlive = vec3(0.285, 0.315, 0.225);

        vec3 stone = mix(greyGranite, warmGneiss, smoothstep(0.26, 0.78, mineral));
        stone = mix(darkStreak, stone, .35 + .65 * streak);
        // Subtle olive-grey tropical cliff lichen on gentler rock shoulders & upper ledges
        float lichen = smoothstep(0.42, 0.72, n.y) * smoothstep(0.35, 0.78, gMed.b) * smoothstep(35.0, 140.0, world.y);
        stone = mix(stone, lichenOlive, lichen*.43);
        stone = mix(stone,lichenOlive*.55,lichen*nearW*fissure*.74);

        // Fine granite crystal sparkle & fracture contrast up close
        stone *= clamp(1.0 + crack * .76 + (sheet - 0.5) * .35, .38, 1.43);
        rockRelief = crack * 0.65 + (sheet - 0.5) * 0.45 + (streak - 0.5) * 0.18;
        ledge = (sheet - 0.5) * 0.8 + (gLarge.r - 0.5) * 0.4;
        return stone;
      }

      void main() {
        float camDist = distance(world, cameraPosition);
        vec3 viewDir = (cameraPosition - world) / max(0.01, camDist);
        vec3 n = normalize(facing);

        // Derivatives computed uniformly before blending near/far survey maps
        vec2 dx = dFdx(world.xz), dy = dFdy(world.xz);
        float maxNear = max(abs(world.x), abs(world.z));
        float nearAlbedoW = 1.0 - smoothstep(1680.0, 2020.0, maxNear);
        float nearClassW = 1.0 - smoothstep(3600.0, 4060.0, maxNear);

        vec2 uvNear = world.xz / 4096.0 + 0.5;
        vec2 uvFar = world.xz / 45056.0 + 0.5;
        vec2 uvClassNear = world.xz / 8192.0 + 0.5;

        vec3 rgb = textureGrad(albedoFar, uvFar, dx / 45056.0, dy / 45056.0).rgb;
        if (nearAlbedoW > 0.001) {
          vec3 rgbNear = textureGrad(albedoNear, uvNear, dx / 4096.0, dy / 4096.0).rgb;
          rgb = mix(rgb, rgbNear, nearAlbedoW);
        }

        // Land-cover masks: R=bare granite rock, G=tropical forest, B=sandy beach
        vec3 lc = textureGrad(landclassFar, uvFar, dx / 45056.0, dy / 45056.0).rgb;
        if (nearClassW > 0.001) {
          vec3 lcNear = textureGrad(landclassNear, uvClassNear, dx / 8192.0, dy / 8192.0).rgb;
          lc = mix(lc, lcNear, nearClassW);
        }
        float rockMask = lc.r;
        float forestMask = lc.g;
        float beachMask = lc.b;

        // Baked afternoon relief: R=macro diffuse, G=ray-marched sun visibility, B=terrain sky AO
        vec3 relFar = textureGrad(reliefFar, uvFar, dx/45056., dy/45056.).rgb;
        vec3 rel = relFar;
        if (nearAlbedoW > 0.001) {
          vec3 relNear = textureGrad(reliefNear, uvNear, dx/4096., dy/4096.).rgb;
          rel = mix(relFar, relNear, nearAlbedoW);
        }
        float sunVis = smoothstep(0.08, 0.90, rel.g);
        float skyAo = 0.54 + 0.46 * rel.b;
        float crown = 425. * texture2D(canopyHeight, world.xz / 2048. + .5).r;
        float shaded = (1. - smoothstep(895., 1020., maxNear)) * smoothstep(2., 8., crown-world.y);
        skyAo *= 1. - .28 * shaded;
        sunVis *= 1. - .96 * shaded;

        // Steepness & geological granite exposure
        float steepness = 1.0 - clamp(n.y, 0.0, 1.0);
        float rockRelief, ledge;
        vec3 stone = rioGranite(n, camDist, rockRelief, ledge);

        // Allow steeper slopes beneath forest cover.
        float rockStart = mix(0.14, 0.34, forestMask);
        float rockFull = mix(0.32, 0.56, forestMask);
        float steepRock = smoothstep(rockStart, rockFull, steepness - 0.04 * ledge) * smoothstep(3.0, 18.0, world.y);
        float rockBlend = clamp(max(rockMask * smoothstep(0.02, 0.18, steepness + 0.10), steepRock), 0.0, 1.0);
        // Never turn flat sandy beaches into granite
        rockBlend *= (1.0 - smoothstep(0.15, 0.55, beachMask));

        // Add subtle natural stone/ground micro-grain on non-beach non-forest terraces (e.g. station rock pads)
        float nearDetail = 1.0 - smoothstep(140.0, 1800.0, camDist);
        float terraceGrain = (texture2D(granite, world.xz / 18.0).r - 0.5) * 0.24 * nearDetail
                           + (texture2D(granite, world.xz / 52.0).b - 0.5) * 0.14;
        rgb *= 1.0 + terraceGrain * (1.0 - beachMask) * (1.0 - rockBlend * 0.7);

        // Lush multi-scale Mata Atlantica canopy mottling on forested hills (crucial for Corcovado,
        // Babilonia, Tijuca & Niteroi slopes beyond the 3D foreground tree canopy!)
        vec2 fUv1 = world.xz / 24.0;
        vec2 fUv2 = (mat2(0.8, 0.6, -0.6, 0.8) * world.xz) / 68.0;
        vec2 fUv3 = (mat2(0.6, -0.8, 0.8, 0.6) * world.xz) / 185.0;
        float canopyBump = (texture2D(granite, fUv1).r - 0.5) * 0.42 * nearDetail
                         + (texture2D(granite, fUv2).b - 0.5) * 0.34
                         + (texture2D(granite, fUv3).b - 0.5) * 0.24;
        float forestW = forestMask * (1.0 - rockBlend * 0.90) * (1.0 - beachMask);
        // Deepen rich tropical greens and add subtle billowing treetop texture on slopes
        vec3 tropicalTint = mix(vec3(0.095, 0.195, 0.088), vec3(0.225, 0.330, 0.135), clamp(0.5 + canopyBump * 1.4, 0.0, 1.0));
        rgb = mix(rgb, mix(rgb * (1.0 + canopyBump * 0.55), tropicalTint, 0.42), forestW * 0.78);

        // Golden Rio beaches (Praia Vermelha, Copacabana, Botafogo, Flamengo, Icarai, Praia de Fora)
        float sandGrain = (texture2D(granite, world.xz / 14.0).r - 0.5) * 0.14 * nearDetail
                        + (texture2D(granite, world.xz / 55.0).b - 0.5) * 0.08;
        vec3 drySand = vec3(0.855, 0.778, 0.635) * (1.0 + sandGrain);
        vec3 wetSand = vec3(0.465, 0.405, 0.315);
        float wetShore = 1.0 - smoothstep(0.10, 1.55, world.y);
        vec3 beachCol = mix(drySand, wetSand, wetShore * 0.82);
        rgb = mix(rgb, beachCol, smoothstep(0.18, 0.78, beachMask) * 0.86);

        // Blend striated Rio granite onto cliffs & domes (Sugarloaf, Urca, Corcovado, Dois Irmaos, Niteroi)
        rgb = mix(rgb, stone, rockBlend * 0.94);

        // Clip the projected wall shadows and street paving to the surveyed flats.
        vec2 blockUv = (world.xz + vec2(4544.,3772.)) / 6144.;
        vec3 city = texture2D(streets, blockUv).rgb;
        float urban = 1. - smoothstep(.47,.5,max(abs(blockUv.x-.5),abs(blockUv.y-.5)));
        urban *= (1. - smoothstep(.11,.48,rockBlend + beachMask)) * smoothstep(.56,.93,n.y);
        vec3 pavement = mix(vec3(.536,.517,.454), vec3(.283,.275,.26), smoothstep(.18,.59,city.g));
        rgb = mix(rgb,pavement*(1.+terraceGrain),urban*smoothstep(.1,.54,city.r)*(.72+.23*city.g));
        sunVis *= 1. - urban*smoothstep(.03,.81,city.b);
        skyAo *= 1. - .36*urban*city.b;
        float quay = (1.-smoothstep(1.2,4.8,world.y)) * (1.-beachMask) * (1.-rockBlend);
        vec3 coast = mix(vec3(.385,.37,.34), vec3(.568,.54,.485), smoothstep(.28,.82,city.r));
        rgb = mix(rgb,coast*(1.+sandGrain),quay*.78);

        float wetRock = (1.0 - smoothstep(0.15, 2.8, world.y)) * (1.0 - smoothstep(0.15, 0.55, beachMask));
        rgb = mix(rgb, rgb * vec3(0.48, 0.50, 0.52), wetRock * .56);

        // Keep submerged seabed below y=0 dark coastal sand/rock so wave troughs show realistic depth
        if (world.y < 0.0) {
          float depth = clamp(-world.y / 3.5, 0.0, 1.0);
          rgb = mix(rgb * 0.65, vec3(0.06, 0.13, 0.16), depth * 0.85);
        }

        // The western horizon is an angle, not a painted late-afternoon shadow.
        vec3 blocks = district(world.xz);
        sunVis = mix(sunVis,sunlightAt(blocks.r)*(1.-.93*shaded),gold);
        skyAo *= 1.-.46*blocks.b;
        vec2 apron = (world.xz-vec2(-510.,196.))/vec2(35.,24.);
        skyAo *= 1.-.62*exp(-dot(apron,apron));
        float macroInc = mix(dot(n, sunDir), rel.r * 2.0 - 1.0, (1.-gold)*smoothstep(550.0,3200.0,maxNear));
        float incidence = macroInc + rockRelief * rockBlend * 0.24 + canopyBump * forestW * 0.14;
        float directSun = max(0.0, incidence) * sunVis;

        // Warm golden late-afternoon Rio sunlight + luminous Atlantic sky fill + bay bounce light
        float skyUp = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 amb = mix(vec3(0.36, 0.48, 0.64), vec3(0.57, 0.68, 0.82), skyUp);
        // Subtle warm sand/ocean horizon bounce on shadowed cliff overhangs
        float bounce = max(0.0, dot(n, normalize(vec3(-sunDir.x, -0.22, -sunDir.z)))) * (1.0 - skyUp * 0.55);
        vec3 sunCol = vec3(1.12, 0.90, 0.62);
        vec3 lit = rgb * ((amb + vec3(.13,.14,.13)*bounce)*skyTint() + sunCol*sunTint()*directSun) * skyAo;
        lit += lampPower*blocks.g*vec3(.81,.48,.216)*mix(.24,.87,urban)*(1.-rockBlend);

        // Subtle warm grazing sunlight sheen on sunlit striated granite crystals & beaches
        vec3 halfV = normalize(viewDir + sunDir);
        float graniteSpec = pow(max(0.0, dot(n, halfV)), 28.0) * directSun * (rockBlend * .045 + beachMask * .035);
        lit += vec3(1.0, 0.89, 0.70) * graniteSpec * sunTint();

        // Smooth photographic highlight shoulder rolloff (> 0.86)
        lit = mix(lit, vec3(1.0) - 0.14 * exp(-max(vec3(0.0), lit - 0.86) * 7.1), step(vec3(0.86), lit));

        gl_FragColor = vec4(rioAerial(lit, world), 1.0);
      }
    `,
  })

  const mesh = new THREE.Mesh(geo, mat)
  mesh.name = 'rioTerrain'
  return mesh
}

export async function rioLand(
  scene: THREE.Scene,
  time: THREE.IUniform<number>,
  light: RioLight,
) {
  const [
    terrainBuf,
    elevBuf,
    treesBuf,
    albedoNear,
    albedoFar,
    landclassNear,
    landclassFar,
    reliefNear,
    reliefFar,
    granite,
    joints,
    streets,
    canopyHeight,
    horizon,
  ] = await Promise.all([
    binary('terrain.bin'),
    binary('elev.bin'),
    binary('trees.bin'),
    photo('albedo_near.webp', 4),
    photo('albedo_far.webp', 2),
    photo('landclass_near.webp', 2),
    photo('landclass_far.webp', 1),
    photo('relief_near.webp', 2),
    photo('relief_far.webp', 2),
    photo('granite.webp', 4),
    sceneryFiles('wengen').photo('limestone.webp',4),
    sceneryFiles('rio').photo('streets.webp', 4),
    photo('canopy.png', 2),
    sceneryFiles('rio').photo('horizon.webp', 2),
  ])

  light.horizonMap.value = horizon
  const elevation = parseElevation(elevBuf)
  const terrain = buildTerrainMesh(
    terrainBuf,
    { albedoNear, albedoFar, landclassNear, landclassFar, reliefNear, reliefFar, granite, joints, streets, canopyHeight },
    light,
  )
  const canopy = tropicalCanopy(
    treesBuf,
    terrain.geometry,
    { reliefNear, albedoNear, granite, canopyHeight },
    rioHazeGlsl,
    time,
    light,
  )

  // A coastal silhouette in the reflection pass, without re-shading all
  // the granite and foliage. Seabed triangles must never hide the city.
  const shoreline = new THREE.Mesh(terrain.geometry, new THREE.ShaderMaterial({
    uniforms: { ...light },
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 world;
      void main() {
        world = position;
        gl_Position = projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      ${rioHazeGlsl}
      varying vec3 world;
      void main() {
        if (world.y < .3) discard;
        vec3 coast = vec3(.125,.18,.168)*skyTint();
        coast += vec3(.86,.45,.19)*lampPower*district(world.xz).g;
        gl_FragColor = vec4(rioAerial(coast, world),1.);
      }`,
  }))
  shoreline.layers.set(1)
  scene.add(terrain, canopy, shoreline)
  return { elevation, terrain: terrain.geometry, canopyHeight }
}
