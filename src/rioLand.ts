import * as THREE from 'three'
import { sceneryFiles } from './assets.ts'
import { tropicalCanopy, urcaLedges } from './rioLandCanopy.ts'
import { rioHazeGlsl, type RioLight } from './rioLight.ts'
import { urcaDeck } from './rioWalk.ts'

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

export function parseElevation(buffer: ArrayBuffer): (x: number, z: number) => number {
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
  cover: THREE.Texture
  ground: THREE.Texture
  streets: THREE.Texture
  canopyHeight: THREE.Texture
}

export function parseTerrain(buffer: ArrayBuffer) {
  if (buffer.byteLength < 4) throw new Error('Missing Rio terrain mesh header.')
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
  return geo
}

function buildTerrainMesh(buffer: ArrayBuffer, maps: TerrainMaps, light: RioLight) {
  const geo = parseTerrain(buffer)
  const ledges = urcaLedges(geo)

  maps.granite.wrapS = maps.granite.wrapT = THREE.RepeatWrapping
  maps.joints.wrapS = maps.joints.wrapT = THREE.RepeatWrapping
  maps.cover.wrapS = maps.cover.wrapT = THREE.RepeatWrapping
  maps.ground.wrapS = maps.ground.wrapT = THREE.RepeatWrapping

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
      cover: { value: maps.cover },
      ground: { value: maps.ground },
      streets: { value: maps.streets },
      canopyHeight: { value: maps.canopyHeight },
      roots: { value: ledges.roots },
      bankGrid: { value: ledges.grid },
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
      uniform sampler2D albedoNear, albedoFar, landclassNear, landclassFar, reliefNear, reliefFar, granite, joints, streets, canopyHeight, cover, ground;
      uniform sampler2D roots;
      uniform vec3 bankGrid;
      varying vec3 world;
      varying vec3 facing;

      // Project the runoff vertically, keeping the rock joints on an oblique dip.
      vec3 rioGranite(vec3 n, float camDist, out float rockRelief, out float ledge, out vec3 face) {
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
        // Rock Face 04: luminance and two tangent normal channels. Keep a
        // broad scale on the opposite shore after the small fractures mip out.
        vec3 xWall = texture2D(joints,vec2(world.x+.28*world.z,dipY)/48.).rgb;
        vec3 zWall = texture2D(joints,vec2(world.z-.25*world.x,dipY)/56.).rgb;
        vec3 rock = mix(xWall,zWall,axis);
        vec3 slab = texture2D(joints,vec2(world.x-.66*world.z,.73*dipY+.19*world.z)/171.).rgb;
        float fault = mix(slab.r,rock.r,.34+.38*nearW);
        float fissure = 1.-smoothstep(.12,.383,fault);
        crack += (fault-.48)*.96-.39*fissure;
        vec2 relief = (rock.gb-.5)*(.65+.93*nearW)+(slab.gb-.5)*.96;
        vec3 tangent = vec3((1.-axis)*relief.x,relief.y,axis*relief.x);
        face = normalize(n+tangent-n*dot(tangent,n));
        float mineral = mix(gLarge.b, gMed.b, .35) + .38*warp.y;

        // Warm Rio rose-beige gneiss <-> silvery-grey granite <-> dark charcoal runoff streaks
        vec3 warmGneiss = vec3(.492,.424,.368);
        vec3 greyGranite = vec3(.302,.32,.329);
        vec3 darkStreak = vec3(.106,.119,.121);
        vec3 lichenOlive = vec3(0.285, 0.315, 0.225);

        vec3 stone = mix(greyGranite, warmGneiss, smoothstep(0.26, 0.78, mineral));
        stone = mix(darkStreak, stone, .25 + .75 * streak);
        // Subtle olive-grey tropical cliff lichen on gentler rock shoulders & upper ledges
        float lichen = smoothstep(0.42, 0.72, n.y) * smoothstep(0.35, 0.78, gMed.b) * smoothstep(35.0, 140.0, world.y);
        stone = mix(stone, lichenOlive, lichen*.43);
        stone = mix(stone,lichenOlive*.55,lichen*nearW*fissure*.74);

        // Fine granite crystal sparkle & fracture contrast up close
        float seam = smoothstep(.708,.84,rock.r)*smoothstep(.51,.78,gMed.b);
        stone = mix(stone,vec3(.72,.651,.54),.49*seam*nearW);
        stone *= clamp(1.0 + crack * .76 + (sheet - 0.5) * .35, .32, 1.56);
        rockRelief = crack * 0.65 + (sheet - 0.5) * 0.45 + (streak - 0.5) * 0.18;
        ledge = (sheet - 0.5) * 0.8 + (gLarge.r - 0.5) * 0.4;
        return stone;
      }

      void main() {
        // Don't shade a second landscape below the lowest wave trough or
        // let distant seabed fragments win a depth tie with the horizon.
        if (world.y < -.36) discard;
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
        vec3 face;
        vec3 stone = rioGranite(n, camDist, rockRelief, ledge, face);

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

        vec2 hillside = world.xz+world.y*vec2(.13,-.39);
        vec2 medium = texture2D(cover,hillside/354.).rg-.5;
        vec2 grove = texture2D(cover,(mat2(.93,-.36,.36,.93)*hillside)/965.).rg-.5;
        float canopyBump = dot(medium,vec2(.61,.71)) + dot(grove,vec2(.54,.32));
        float green = smoothstep(.008,.052,rgb.g-rgb.r);
        float forestW = max(forestMask,green*.79)*(1.-rockBlend*.96)*(1.-beachMask);
        vec3 tropicalTint = mix(vec3(.084,.167,.114),vec3(.194,.284,.115),clamp(.5+.84*grove.g+medium.g,0.,1.));
        rgb = mix(rgb,mix(rgb,tropicalTint,.49)*clamp(1.+canopyBump,.48,1.63),forestW);
        n = normalize(mix(n,face,rockBlend));

        // Golden Rio beaches (Praia Vermelha, Copacabana, Botafogo, Flamengo, Icarai, Praia de Fora)
        float sandGrain = (texture2D(cover, world.xz / 16.0).b - 0.5) * .37 * nearDetail
                        + (texture2D(cover, world.zx / 61.0).b - 0.5) * .26;
        vec3 drySand = vec3(0.855, 0.778, 0.635) * (1.0 + sandGrain);
        vec3 wetSand = vec3(0.465, 0.405, 0.315);
        float wetShore = 1.0 - smoothstep(0.10, 1.55, world.y);
        vec3 beachCol = mix(drySand, wetSand, wetShore * 0.82);
        rgb = mix(rgb, beachCol, smoothstep(0.12, 0.66, beachMask) * 0.96);

        // Blend striated Rio granite onto cliffs & domes (Sugarloaf, Urca, Corcovado, Dois Irmaos, Niteroi)
        rgb = mix(rgb, stone, rockBlend * 0.94);

        // The departure-facing bank below the first berth has no satellite
        // detail at arm's length. Keep small outcrops and soil on the bench
        // as well as the vertical face; never stretch the cliff down its top.
        vec2 foundation = world.xz-vec2(-516.,196.);
        float bank = 1.-smoothstep(22.,66.,length(foundation));
        vec3 outcrop = texture2D(joints,(world.xz+world.y*vec2(.19,-.54))/8.4).rgb;
        vec2 floorUV = world.xz+world.y*vec2(.19,-.54);
        vec3 coverDetail = texture2D(ground,floorUV/4.4).rgb-.5;
        vec2 bankUV = (world.xz-bankGrid.xy)/bankGrid.z;
        vec2 seamUV = (world.xz+world.y*vec2(.32,-.16))/38.;
        vec2 seamDx = dFdx(seamUV), seamDy = dFdy(seamUV);
        float shade = 0.;
        if (max(abs(bankUV.x-.5),abs(bankUV.y-.5)) < .5) {
          shade = textureGrad(roots,bankUV,dx/bankGrid.z,dy/bankGrid.z).r;
          float growth = textureGrad(granite,seamUV,seamDx,seamDy).b;
          float soil = smoothstep(.47,.85,.76*growth+.25*n.y+.19*outcrop.r+.52*coverDetail.g+.44*shade);
          vec3 bed = mix(vec3(.324,.256,.182),vec3(.127,.212,.107),soil);
          bed *= .43+1.18*outcrop.r+.58*coverDetail.b+1.24*coverDetail.g;
          float ledges = smoothstep(.12,.41,steepness-.24*ledge-.14*soil);
          rgb = mix(rgb,mix(bed,stone*(.30+1.43*outcrop.r),ledges),bank);
          rgb = mix(rgb,bed,.53*shade);
        }

        // Clip the projected wall shadows and street paving to the surveyed flats.
        vec2 blockUv = (world.xz + vec2(4544.,3772.)) / 6144.;
        vec3 city = texture2D(streets, blockUv).rgb;
        float urban = 1. - smoothstep(.47,.5,max(abs(blockUv.x-.5),abs(blockUv.y-.5)));
        urban *= (1. - smoothstep(.11,.48,rockBlend + beachMask)) * smoothstep(.56,.93,n.y);
        vec3 pavement = mix(vec3(.536,.517,.454), vec3(.283,.275,.26), smoothstep(.18,.59,city.g));
        pavement *= 1.+mix(coverDetail.b,coverDetail.r,city.g)*nearDetail*.68;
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
        sunVis *= 1.-.91*shade;
        skyAo *= 1.-.46*blocks.b;
        skyAo = max(skyAo,bank*.76) * (1.-.54*shade);
        float macroInc = mix(dot(n,sunDir),rel.r*2.-1.,(1.-gold)*smoothstep(550.,3200.,maxNear)*.75);
        float incidence = macroInc + rockRelief*rockBlend*.19 + canopyBump*forestW*.36;
        float directSun = max(0.,incidence)*sunVis*cloudSun(world);

        // Warm golden late-afternoon Rio sunlight + luminous Atlantic sky fill + bay bounce light
        float skyUp = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 amb = mix(vec3(0.36, 0.48, 0.64), vec3(0.57, 0.68, 0.82), skyUp);
        // Subtle warm sand/ocean horizon bounce on shadowed cliff overhangs
        float bounce = max(0.0, dot(n, normalize(vec3(-sunDir.x, -0.22, -sunDir.z)))) * (1.0 - skyUp * 0.55);
        vec3 sunCol = vec3(1.12, 0.90, 0.62);
        vec3 lit = rgb * ((amb + vec3(.13,.14,.13)*bounce)*skyTint() + sunCol*sunTint()*directSun) * skyAo;
        lit *= 1.+.36*forestW*min(0.,grove.g+medium.g);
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
  // Let cabin walls and the close station floor reject expensive landscape
  // fragments first, then draw the trees, city and open water against it.
  mesh.renderOrder = 1
  return { mesh, ledges: ledges.crowns }
}

export async function rioLand(
  scene: THREE.Scene,
  time: THREE.IUniform<number>,
  light: RioLight,
) {
  const { binary, photo } = sceneryFiles('rio/land')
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
    cover,
    crowns,
    ground,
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
    photo('gneiss.webp',4),
    photo('cover.webp',3),
    photo('crowns.webp',3),
    sceneryFiles('rio').photo('ground.webp',4),
    sceneryFiles('rio').photo('streets.webp', 4),
    photo('canopy.png', 2),
    sceneryFiles('rio').photo('horizon.webp', 2),
  ])

  light.horizonMap.value = horizon
  const elevation = parseElevation(elevBuf)
  const { mesh: terrain, ledges } = buildTerrainMesh(
    terrainBuf,
    { albedoNear, albedoFar, landclassNear, landclassFar, reliefNear, reliefFar, granite, joints, cover, ground, streets, canopyHeight },
    light,
  )
  const canopy = tropicalCanopy(
    treesBuf,
    ledges,
    { reliefNear, albedoNear, granite, canopyHeight, crowns },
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
  return { elevation, terrain: terrain.geometry, canopyHeight, ground }
}
