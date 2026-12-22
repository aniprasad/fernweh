import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { halos, type Lamp } from './lamps'
import { createTrafficFleet, type TrafficLane, type TrafficSystem } from './traffic'

const Z_MAN_ANCH = 367
const Z_T1 = 510
const Z_T2 = 870
const Z_T3 = 1062
const Z_T4 = 1362
const Z_QNS_ANCH = 1505

const Z_MAN_LOWER_END = 42
const Z_MAN_UPPER_END = -110
const Z_QNS_LOWER_END = 2125
const Z_QNS_UPPER_END = 2280

// Straight axis fit to NYC Centerline measurements:
// (-37.3@468, -41@543, -56.7@873, -64@1042, -77@1308), max residual < 0.38m.
const AXIS_X0 = -15.394
const AXIS_SLOPE = -0.0470074
const TRUSS_HALF = 9.15
const OUTER_HALF = 14.95

interface BridgePose {
  x: number
  z: number
  yaw: number
  nx: number
  nz: number
  tx: number
  tz: number
}

// Integral of smoothstep(s) = 3s^2 - 2s^3 from 0 to t.
function smoothstepIntegral(t: number): number {
  if (t <= 0) return 0
  if (t >= 1) return 0.5 + (t - 1)
  return t * t * t - 0.5 * t * t * t * t
}

/** Centerline X coordinate: straight measured axis for z >= 367; smooth southward curve for z < 367. */
function centerX(z: number): number {
  if (z >= Z_MAN_ANCH) return AXIS_X0 + AXIS_SLOPE * z
  const blendLen = 150
  const s = Z_MAN_ANCH - z
  const xAnch = AXIS_X0 + AXIS_SLOPE * Z_MAN_ANCH
  const targetSlope = 0.125
  const deltaSlope = targetSlope - AXIS_SLOPE
  return xAnch - AXIS_SLOPE * s - deltaSlope * blendLen * smoothstepIntegral(s / blendLen)
}

function centerDxDz(z: number): number {
  if (z >= Z_MAN_ANCH) return AXIS_SLOPE
  const t = THREE.MathUtils.clamp((Z_MAN_ANCH - z) / 150, 0, 1)
  const sm = t * t * (3 - 2 * t)
  return AXIS_SLOPE + (0.125 - AXIS_SLOPE) * sm
}

function bridgePose(z: number): BridgePose {
  const x = centerX(z)
  const slope = centerDxDz(z)
  const invLen = 1 / Math.hypot(slope, 1)
  const tx = slope * invLen
  const tz = invLen
  // Right-handed +X (uptown/north) lateral unit vector perpendicular to tangent
  const nx = tz
  const nz = -tx
  return { x, z, yaw: Math.atan2(slope, 1), nx, nz, tx, tz }
}

function toWorld(z: number, lat: number, y: number): THREE.Vector3 {
  const p = bridgePose(z)
  return new THREE.Vector3(p.x + p.nx * lat, y, p.z + p.nz * lat)
}

/** Approximate city/river/island ground elevation for solid pier & abutment grounding. */
function groundY(z: number): number {
  if (z <= 0) return 20.0
  if (z <= 250) return THREE.MathUtils.lerp(20.0, 16.0, z / 250)
  if (z <= 450) return THREE.MathUtils.lerp(16.0, 8.0, (z - 250) / 200)
  if (z <= 550) return THREE.MathUtils.lerp(8.0, 2.5, (z - 450) / 100)
  if (z <= 560) return THREE.MathUtils.lerp(2.5, 0.0, (z - 550) / 10)
  if (z <= 857) return 0.0
  if (z <= 957) return THREE.MathUtils.lerp(0.0, 5.5, (z - 857) / 100)
  if (z <= 1070) return THREE.MathUtils.lerp(5.5, 0.0, (z - 957) / 113)
  if (z <= 1310) return 0.0
  if (z <= 1350) return THREE.MathUtils.lerp(0.0, 4.0, (z - 1310) / 40)
  return 4.0
}

/** Smooth lower roadway top surface elevation; lowest structural soffit clears >= 40.2m over both channels. */
function lowerDeckY(z: number): number {
  if (z <= Z_MAN_LOWER_END) return THREE.MathUtils.lerp(19.18,19.75,THREE.MathUtils.smoothstep(z,36,42))
  if (z < Z_MAN_ANCH) {
    const t = (z - Z_MAN_LOWER_END) / (Z_MAN_ANCH - Z_MAN_LOWER_END)
    const ease = t < 0.18 ? (t * t) / 0.36 : t - 0.09
    return 19.75 + (38.8 - 19.75) * (ease / 0.91)
  }
  if (z <= Z_T1) {
    const t = (z - Z_MAN_ANCH) / (Z_T1 - Z_MAN_ANCH)
    return 38.8 + (43.8 - 38.8) * (t * (1.16 - 0.16 * t))
  }
  if (z <= Z_T2) {
    const t = (z - Z_T1) / (Z_T2 - Z_T1)
    return 43.8 + 1.8 * t + 1.0 * Math.sin(Math.PI * t)
  }
  if (z <= Z_T3) {
    const t = (z - Z_T2) / (Z_T3 - Z_T2)
    return THREE.MathUtils.lerp(45.6, 44.9, t) + 0.16 * Math.sin(Math.PI * t)
  }
  if (z <= Z_T4) {
    const t = (z - Z_T3) / (Z_T4 - Z_T3)
    // Ensures lowest knee-brace tip clears > 40.4m across entire East Channel (z=1070..1310)
    return THREE.MathUtils.lerp(44.9, 43.3, t) + 0.65 * Math.sin(Math.PI * t)
  }
  if (z <= Z_QNS_ANCH) {
    const t = (z - Z_T4) / (Z_QNS_ANCH - Z_T4)
    return 43.3 - (43.3 - 38.6) * (t * (0.84 + 0.16 * t))
  }
  if (z < Z_QNS_LOWER_END) {
    const t = (z - Z_QNS_ANCH) / (Z_QNS_LOWER_END - Z_QNS_ANCH)
    const inv = 1 - t
    const ease = inv < 0.14 ? (inv * inv) / 0.28 : inv - 0.07
    return 4.0 + (38.6 - 4.0) * (ease / 0.93)
  }
  return 4.0
}

/** Upper roadway top surface: +9.0m above lower deck across main bridge, descending cleanly past lower touchdowns. */
function upperDeckY(z: number): number {
  if (z >= Z_MAN_ANCH && z <= Z_QNS_ANCH) return lowerDeckY(z) + 9.0
  if (z < Z_MAN_ANCH) {
    // Climb early enough to clear buses under the Second Avenue girders.
    if (z <= Z_MAN_UPPER_END) return 17.8
    const t = (z - Z_MAN_UPPER_END) / (Z_MAN_ANCH - Z_MAN_UPPER_END)
    const ease = t < .08 ? t * t / .16 : t - .04
    return 17.8 + (47.8 - 17.8) * (ease / .96)
  }
  if (z >= Z_QNS_UPPER_END) return 4.0
  const t = (z - Z_QNS_ANCH) / (Z_QNS_UPPER_END - Z_QNS_ANCH)
  const inv = 1 - t
  const ease = inv < 0.12 ? (inv * inv) / 0.24 : inv - 0.06
  return 4.0 + (47.6 - 4.0) * (ease / 0.94)
}

/** Iconic 5-span Queensboro cantilever top-chord elevation (peaks ~87-89m at towers, saddles ~61-62m over channels). */
function topChordY(z: number): number {
  const base = lowerDeckY(z)
  const hT1 = 44.8
  const hT2 = 43.8
  const hT3 = 43.6
  const hT4 = 43.4
  if (z <= Z_T1) {
    const u = THREE.MathUtils.clamp((z - Z_MAN_ANCH) / (Z_T1 - Z_MAN_ANCH), 0, 1)
    return base + THREE.MathUtils.lerp(22.5, hT1, Math.pow(u, 1.72))
  }
  if (z <= Z_T2) {
    const mid = 0.5 * (Z_T1 + Z_T2)
    const half = 0.5 * (Z_T2 - Z_T1)
    const t = Math.abs(z - mid) / half
    const hPeak = z < mid ? hT1 : hT2
    const curve = 0.17 * t + 0.83 * Math.pow(t, 2.08)
    return base + 16.4 + (hPeak - 16.4) * curve
  }
  if (z <= Z_T3) {
    const mid = 0.5 * (Z_T2 + Z_T3)
    const half = 0.5 * (Z_T3 - Z_T2)
    const t = Math.abs(z - mid) / half
    const hPeak = z < mid ? hT2 : hT3
    const curve = 0.14 * t + 0.86 * Math.pow(t, 2.0)
    return base + 25.8 + (hPeak - 25.8) * curve
  }
  if (z <= Z_T4) {
    const mid = 0.5 * (Z_T3 + Z_T4)
    const half = 0.5 * (Z_T4 - Z_T3)
    const t = Math.abs(z - mid) / half
    const hPeak = z < mid ? hT3 : hT4
    const curve = 0.17 * t + 0.83 * Math.pow(t, 2.08)
    return base + 16.2 + (hPeak - 16.2) * curve
  }
  const u = THREE.MathUtils.clamp((Z_QNS_ANCH - z) / (Z_QNS_ANCH - Z_T4), 0, 1)
  return base + THREE.MathUtils.lerp(22.3, hT4, Math.pow(u, 1.72))
}

function seeded(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

function makeCanvasTexture(
  width: number,
  height: number,
  srgb: boolean,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Cannot draw Queensboro Bridge materials.')
  draw(ctx, width, height)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 4
  return tex
}

interface BridgeMaterials {
  steel: THREE.MeshStandardMaterial
  bronze: THREE.MeshStandardMaterial
  granite: THREE.MeshStandardMaterial
  road: THREE.MeshStandardMaterial
  concrete: THREE.MeshStandardMaterial
  lamp: THREE.MeshBasicMaterial
}

type BridgeSurfaceKind = Exclude<keyof BridgeMaterials, 'lamp'>

// Sample the same curves as the traffic and steelwork, instead of evaluating
// a second set of bridge equations per fragment in both the view and mirror.
function deckProfile() {
  const width = 1280
  const samples = new Uint16Array(width * 4)
  for (let i = 0; i < width; i++) {
    const z = 2*i - 128
    samples.set([centerX(z),lowerDeckY(z),upperDeckY(z),topChordY(z)].map(THREE.DataUtils.toHalfFloat),i*4)
  }
  const map = new THREE.DataTexture(samples,width,1,THREE.RGBAFormat,THREE.HalfFloatType)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}

const BRIDGE_NIGHT_COMMON = `
  uniform bool blueHour;
  uniform sampler2D deck;
  varying vec3 vBridgeWorld;
  varying vec3 vBridgeNormal;

  const vec3 QB_AMBER = vec3( 1.0, 0.56, 0.19 );
  const vec3 QB_ARCH = vec3( 1.0, 0.56, 0.20 );
  const vec3 QB_NECKLACE = vec3( 1.0, 0.58, 0.205 );

  float qbSq( float x ) { return x * x; }

  vec2 qbNearestTower( float z ) {
    float tz = 510.0;
    float pk = 93.5;
    float best = abs( z - 510.0 );
    float d2 = abs( z - 870.0 );
    if ( d2 < best ) { best = d2; tz = 870.0; pk = 94.5; }
    float d3 = abs( z - 1062.0 );
    if ( d3 < best ) { best = d3; tz = 1062.0; pk = 93.5; }
    float d4 = abs( z - 1362.0 );
    if ( d4 < best ) { tz = 1362.0; pk = 91.5; }
    return vec2( tz, pk );
  }

  float qbSpanLampDz( float z, bool odd ) {
    float z0 = 367.0;
    float stepP = 17.875;
    if ( z > 1362.0 ) { z0 = 1362.0; stepP = 17.875; }
    else if ( z > 1062.0 ) { z0 = 1062.0; stepP = 18.75; }
    else if ( z > 870.0 ) { z0 = 870.0; stepP = 19.2; }
    else if ( z > 510.0 ) { z0 = 510.0; stepP = 20.0; }
    float period = 2.0 * stepP;
    float phase = odd ? stepP : 0.0;
    return mod( z - z0 - phase + stepP, period ) - stepP;
  }

  float qbLampPool( float z, float lat, bool isUpper ) {
    if ( z < 367.0 ) {
      float dz = mod( z + 64.0 + 18.0, 36.0 ) - 18.0;
      float along = exp( -( dz * dz ) / 130.0 );
      float across = 0.66 + 0.34 * exp( -qbSq( ( abs( lat ) - 5.2 ) / 4.2 ) );
      return ( 0.08 + 0.92 * along ) * across;
    }
    if ( z <= 1505.0 ) {
      if ( isUpper ) {
        float dz = qbSpanLampDz( z, false );
        float along = exp( -( dz * dz ) / 145.0 );
        float across = 0.62 + 0.38 * exp( -qbSq( ( abs( lat ) - 6.4 ) / 4.6 ) );
        return ( 0.08 + 0.92 * along ) * across;
      }
      if ( abs( lat ) > 9.1 ) {
        float dz = qbSpanLampDz( z, true );
        float along = exp( -( dz * dz ) / 125.0 );
        float across = 0.68 + 0.32 * exp( -qbSq( ( abs( lat ) - 13.5 ) / 3.4 ) );
        return ( 0.07 + 0.93 * along ) * across;
      }
      float dz = qbSpanLampDz( z, true );
      float along = exp( -( dz * dz ) / 155.0 );
      float across = 0.72 + 0.28 * exp( -qbSq( ( abs( lat ) - 4.4 ) / 4.2 ) );
      return ( 0.18 + 0.82 * along ) * across;
    }
    float dz = mod( z - 1545.0 + 24.0, 48.0 ) - 24.0;
    float along = exp( -( dz * dz ) / 210.0 );
    float across = 0.65 + 0.35 * exp( -qbSq( ( abs( lat ) - 5.6 ) / 4.8 ) );
    return ( 0.07 + 0.93 * along ) * across;
  }
`

function bridgeNightFragment(kind: BridgeSurfaceKind): string {
  if (kind === 'steel') {
    return `
        float mainMask = smoothstep( 364.0, 374.0, z ) * ( 1.0 - smoothstep( 1496.0, 1508.0, z ) );

        vec2 tw = qbNearestTower( z );
        float dzT = z - tw.x;
        float towerZ = exp( -( dzT * dzT ) / 28.0 ) * ( 1.0 - smoothstep( 11.5, 16.5, abs( lat ) ) );
        float hT = p.y - yL;
        float baseWash = smoothstep( -3.0, 1.5, hT ) * exp( -max( 0.0, hT ) * 0.056 );
        float portalWash = exp( -qbSq( ( hT - 17.5 ) / 5.5 ) ) * 0.68;
        float crownWash = exp( -qbSq( ( p.y - ( tw.y - 2.6 ) ) / 7.2 ) ) * 0.95;
        float upN = 0.38 + 0.62 * clamp( 0.55 - 0.52 * N.y + 0.18 * abs( N.x ), 0.0, 1.0 );
        vec3 glow = QB_ARCH * ( 0.64 * towerZ * ( baseWash * 0.95 + portalWash + crownWash ) * upN );

        if ( mainMask > 0.005 ) {
          float dyTop = p.y - levels.w;
          float dLatT = abs( lat ) - 9.15;
          float neckGraze = exp( -( dyTop * dyTop ) / 11.0 ) * exp( -( dLatT * dLatT ) / 15.0 );
          float bulbPulse = 0.72 + 0.28 * cos( z * 0.66 );
          glow += QB_NECKLACE * ( 0.46 * neckGraze * bulbPulse * mainMask );

          float dzLow = qbSpanLampDz( z, true );
          float dzUp = qbSpanLampDz( z, false );
          float lowWave = 0.42 + 0.58 * exp( -( dzLow * dzLow ) / 140.0 );
          float upWave = 0.38 + 0.62 * exp( -( dzUp * dzUp ) / 140.0 );
          float lowBand = exp( -qbSq( ( p.y - ( yL + 1.8 ) ) / 4.2 ) ) * ( 1.0 - smoothstep( 13.5, 17.5, abs( lat ) ) );
          float upBand = exp( -qbSq( ( p.y - ( yU + 2.2 ) ) / 3.8 ) ) * ( 1.0 - smoothstep( 8.8, 11.5, abs( lat ) ) );
          float soffitN = 0.46 + 0.54 * clamp( 0.45 - 0.50 * N.y, 0.0, 1.0 );
          glow += QB_AMBER * ( 0.34 * lowBand * lowWave + 0.26 * upBand * upWave ) * soffitN * mainMask;
        }

        if ( mainMask < 0.995 ) {
          float apprMask = 1.0 - mainMask;
          float dzA = z < 367.0
            ? mod( z + 64.0 + 18.0, 36.0 ) - 18.0
            : mod( z - 1545.0 + 24.0, 48.0 ) - 24.0;
          float waveA = 0.26 + 0.74 * exp( -( dzA * dzA ) / ( z < 367.0 ? 150.0 : 220.0 ) );
          float bandA = ( exp( -qbSq( ( p.y - ( yU + 0.8 ) ) / 4.6 ) )
            + 0.65 * exp( -qbSq( ( p.y - ( yL + 1.4 ) ) / 4.6 ) ) ) * ( 1.0 - smoothstep( 9.0, 14.5, abs( lat ) ) );
          float gainA = z < 367.0 ? 0.30 : 0.24;
          glow += QB_AMBER * ( gainA * bandA * waveA * apprMask );
        }

        totalEmissiveRadiance += diffuseColor.rgb * glow;
    `
  }
  if (kind === 'bronze') {
    return `
        vec2 tw = qbNearestTower( p.z );
        float upN = 0.36 + 0.64 * clamp( 0.62 - 0.54 * N.y, 0.0, 1.0 );
        float isTower = exp( -qbSq( ( p.z - tw.x ) / 9.0 ) );
        float yBase = mix( levels.w + 5.0, tw.y - 1.5, isTower );
        float domeFade = smoothstep( -4.0, 1.5, p.y - yBase ) * exp( -max( 0.0, p.y - ( yBase + 3.0 ) ) * 0.14 );
        float tipRed = isTower * smoothstep( tw.y + 6.4, tw.y + 9.4, p.y );
        totalEmissiveRadiance += diffuseColor.rgb * QB_ARCH * ( 0.78 * domeFade * upN )
          + vec3( 0.075, 0.010, 0.005 ) * tipRed;
    `
  }
  if (kind === 'granite') {
    return `
        vec2 tw = qbNearestTower( z );
        float dzP = z - tw.x;
        float pierZ = exp( -( dzP * dzP ) / 38.0 );
        float archBand = smoothstep( 4.5, 16.0, p.y ) * ( 1.0 - smoothstep( yL - 3.5, yL + 1.5, p.y ) );
        float archPeak = 0.52 + 0.48 * exp( -qbSq( ( p.y - ( yL - 7.5 ) ) / 6.5 ) );
        float archSoffit = clamp( -N.y, 0.0, 1.0 ) * ( 1.0 - smoothstep( 2.5, 8.5, abs( lat ) ) );
        float pierLight = pierZ * archBand * archPeak * ( 0.42 + 0.42 * clamp( 0.5 - 0.55 * N.y, 0.0, 1.0 ) + 0.36 * archSoffit );

        float dzA = min( abs( z - 367.0 ), abs( z - 1505.0 ) );
        float anchZ = exp( -( dzA * dzA ) / 80.0 );
        float turretWash = smoothstep( yL - 2.0, yL + 4.0, p.y ) * exp( -max( 0.0, p.y - ( yU + 10.0 ) ) * 0.045 );
        float portalSoffit = clamp( -N.y, 0.0, 1.0 ) * ( 1.0 - smoothstep( 3.0, 10.0, abs( lat ) ) ) * smoothstep( yU, yU + 8.0, p.y );
        float baseBlock = smoothstep( 10.0, 22.0, p.y ) * ( 1.0 - smoothstep( yL - 4.0, yL + 2.0, p.y ) ) * 0.30;
        float anchLight = anchZ * ( turretWash * 0.72 + portalSoffit * 0.40 + baseBlock );

        float manMask = smoothstep( 38.0, 75.0, z ) * ( 1.0 - smoothstep( 345.0, 365.0, z ) );
        float dzM = mod( z + 64.0 + 18.0, 36.0 ) - 18.0;
        float manWave = 0.28 + 0.72 * exp( -( dzM * dzM ) / 150.0 );
        float manArch = manMask * manWave * smoothstep( 7.0, 18.0, p.y ) * ( 0.18 + 0.22 * clamp( -N.y, 0.0, 1.0 ) );

        totalEmissiveRadiance += diffuseColor.rgb * QB_ARCH * ( 0.54 * ( pierLight + anchLight ) + 0.42 * manArch );
    `
  }
  const roadway = `
    bool isUpper = abs(p.y-yU) < abs(p.y-yL);
    float pool = qbLampPool(z,lat,isUpper);
    float topMask = smoothstep(.30,.85,N.y);
  `
  return roadway + (kind === 'road' ? `
    vec3 V = normalize(cameraPosition-p);
    float graze = pow(max(0.,1.-dot(N,V)),3.);
    vec3 roadBase = diffuseColor.rgb*1.9 + vec3(.028,.024,.018)*(1.+1.15*graze);
    totalEmissiveRadiance += roadBase*QB_AMBER*pool*mix(.14,.53,topMask);
  ` : `
    totalEmissiveRadiance += diffuseColor.rgb*QB_AMBER*pool*.28*(.45+.55*topMask);
  `)
}

function applyBridgeNight(
  mat: THREE.MeshStandardMaterial,
  kind: BridgeSurfaceKind,
  blueHour: THREE.IUniform<boolean>,
  deck: THREE.DataTexture,
  scans: THREE.Texture,
) {
  mat.customProgramCacheKey = () => `queensboro-night-${kind}`
  mat.onBeforeCompile = shader => {
    shader.uniforms.blueHour = blueHour
    shader.uniforms.deck = { value: deck }
    shader.uniforms.scans = { value: scans }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBridgeWorld;
        varying vec3 vBridgeNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vBridgeWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
        vBridgeNormal = normalize( mat3( modelMatrix ) * objectNormal );`,
      )
    if (kind !== 'bronze') {
      const surface = kind === 'road' ? `
        vec2 p = vBridgeWorld.xz;
        float grit = texture2D(scans,p/4.13).r-.5;
        float wear = texture2D(scans,p/vec2(11.,23.)).r-.5;
        float paint = smoothstep(.14,.24,diffuseColor.r);
        float tone = 1.+.92*grit+1.35*wear-.15*smoothstep(.12,.3,-wear);
        diffuseColor.rgb *= mix(tone,.81+.65*grit,paint);
      ` : `
        vec2 p = vec2(vBridgeWorld.x+vBridgeWorld.z*.523,vBridgeWorld.y+vBridgeWorld.z*.13);
        float fleck = texture2D(scans,p/5.8).b-.5;
        float stain = texture2D(scans,p/vec2(5.3,34.)).r-.5;
        float grime = smoothstep(.02,.29,-stain-.35*fleck);
        diffuseColor.rgb *= (1.+fleck*.43)*mix(vec3(1.),vec3(.86,.786,.713),grime);
      `
      shader.fragmentShader = 'uniform sampler2D scans;\n' + shader.fragmentShader.replace(
        '#include <color_fragment>',`#include <color_fragment>\n{${surface}}`)
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${BRIDGE_NIGHT_COMMON}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (blueHour) {
          vec3 p = vBridgeWorld;
          vec3 N = normalize(vBridgeNormal);
          float z = p.z;
          vec4 levels = textureLod(deck,vec2((z+129.)/2560.,.5),0.);
          float lat = p.x-levels.x;
          float yL = levels.y, yU = levels.z;
          ${bridgeNightFragment(kind)}
        }`)
  }
}

function createMaterials(): BridgeMaterials {
  const steelMap = makeCanvasTexture(256, 256, true, (ctx, w, h) => {
    const rand = seeded(1909)
    ctx.fillStyle = '#d4dadf'
    ctx.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y += 64) {
      const shade = 202 + Math.floor(rand() * 20)
      ctx.fillStyle = `rgb(${shade},${shade + 3},${shade + 6})`
      ctx.fillRect(0, y, w, 62)
      ctx.fillStyle = 'rgba(46,52,60,0.26)'
      ctx.fillRect(0, y + 62, w, 2)
      ctx.fillStyle = 'rgba(248,252,255,0.26)'
      for (let x = 8; x < w; x += 16) ctx.fillRect(x, y + 5, 3, 3)
      ctx.fillStyle = 'rgba(38,44,52,0.24)'
      for (let x = 8; x < w; x += 16) ctx.fillRect(x, y + 54, 3, 3)
    }
    for (let i = 0; i < 160; i++) {
      const x = rand() * w
      const y = rand() * h
      const warm = rand() > 0.6
      ctx.fillStyle = warm ? 'rgba(148,116,88,0.11)' : 'rgba(72,82,94,0.09)'
      ctx.fillRect(x, y, 2 + rand() * 5, 14 + rand() * 44)
    }
  })

  const graniteMap = makeCanvasTexture(256, 256, true, (ctx, w, h) => {
    const rand = seeded(5959)
    ctx.fillStyle = '#827c72'
    ctx.fillRect(0, 0, w, h)
    const rows = 8
    const rh = h / rows
    for (let r = 0; r < rows; r++) {
      const y = r * rh
      const cols = r % 2 === 0 ? 4 : 5
      let x = -((r * 29) % Math.floor(w / cols))
      while (x < w) {
        const bw = (w / cols) * (0.8 + rand() * 0.38)
        const v = 186 + Math.floor(rand() * 32)
        const warm = Math.floor((rand() - 0.32) * 14)
        const drawBlock = (ox: number) => {
          ctx.fillStyle = `rgb(${v + warm},${v + Math.floor(warm * 0.5)},${v - Math.floor(warm * 0.5)})`
          ctx.fillRect(x + ox + 1.5, y + 1.5, Math.max(6, bw - 3), rh - 3)
          ctx.fillStyle = 'rgba(255,252,244,0.13)'
          ctx.fillRect(x + ox + 1.5, y + 1.5, Math.max(6, bw - 3), 2)
          ctx.fillStyle = 'rgba(34,30,26,0.17)'
          ctx.fillRect(x + ox + 1.5, y + rh - 3.5, Math.max(6, bw - 3), 2)
        }
        drawBlock(0)
        if (x < 0) drawBlock(w)
        if (x + bw > w) drawBlock(-w)
        x += bw
      }
    }
    for (let i = 0; i < 180; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,248,236,0.07)' : 'rgba(40,36,32,0.08)'
      ctx.fillRect(rand() * w, rand() * h, 3 + rand() * 10, 2 + rand() * 6)
    }
  })

  const roadMap = makeCanvasTexture(256, 256, true, (ctx, w, h) => {
    const rand = seeded(5900)
    ctx.fillStyle = '#5a5f66'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 900; i++) {
      const v = 74 + Math.floor(rand() * 34)
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`
      ctx.fillRect(rand() * w, rand() * h, 2 + rand() * 4, 2 + rand() * 5)
    }
    for (const u of [0.12, 0.37, 0.63, 0.88]) {
      for (const offset of [-12,12]) {
        const x = u * w + offset
        const track = ctx.createLinearGradient(x-7,0,x+7,0)
        track.addColorStop(0,'rgba(24,23,19,0)')
        track.addColorStop(.5,'rgba(24,23,19,.28)')
        track.addColorStop(1,'rgba(24,23,19,0)')
        ctx.fillStyle = track
        ctx.fillRect(x-7,0,14,h)
      }
    }
    ctx.fillStyle = '#d4a942'
    ctx.fillRect(w * 0.5 - 3.8, 0, 2.4, h)
    ctx.fillRect(w * 0.5 + 1.4, 0, 2.4, h)
    ctx.fillStyle = 'rgba(234,236,232,0.82)'
    for (const u of [0.25, 0.75]) {
      for (let y = 12; y < h; y += 64) ctx.fillRect(u * w - 1.6, y, 3.2, 28)
    }
    ctx.fillStyle = 'rgba(226,228,224,0.72)'
    ctx.fillRect(5, 0, 3, h)
    ctx.fillRect(w - 8, 0, 3, h)
    for (let i = 0; i < 4600; i++) {
      ctx.fillStyle = rand() < .5 ? 'rgba(14,16,18,.30)' : 'rgba(162,153,145,.23)'
      ctx.fillRect(rand()*w,rand()*h,1+rand(),1+rand()*3)
    }
  })

  return {
    steel: new THREE.MeshStandardMaterial({
      map: steelMap,
      bumpMap: steelMap,
      bumpScale: 0.015,
      vertexColors: true,
      roughness: 0.60,
      metalness: 0.34,
      envMapIntensity: 0.9,
    }),
    bronze: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.46,
      metalness: 0.32,
      envMapIntensity: 0.95,
    }),
    granite: new THREE.MeshStandardMaterial({
      map: graniteMap,
      bumpMap: graniteMap,
      bumpScale: 0.025,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.03,
      envMapIntensity: 0.65,
    }),
    road: new THREE.MeshStandardMaterial({
      map: roadMap,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.03,
      envMapIntensity: 0.5,
    }),
    concrete: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.58,
    }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xfff2d2 }),
  }
}

const _color = new THREE.Color()
const _up = new THREE.Vector3(0, 1, 0)
const _dir = new THREE.Vector3()
const _side = new THREE.Vector3()
const _orthoUp = new THREE.Vector3()
const _mat4 = new THREE.Matrix4()
const _quat = new THREE.Quaternion()

/** Batches all static bridge geometry by material for minimal draw calls. */
class Batcher {
  private readonly buckets = new Map<THREE.Material, THREE.BufferGeometry[]>()

  private push(mat: THREE.Material, geo: THREE.BufferGeometry, tint: number, uvScale = 0) {
    const pos = geo.getAttribute('position')
    if (uvScale > 0) {
      const norm = geo.getAttribute('normal')
      const uv = geo.getAttribute('uv')
      if (norm && uv) {
        for (let i = 0; i < pos.count; i++) {
          const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i)
          const nx = Math.abs(norm.getX(i)), ny = Math.abs(norm.getY(i))
          const u = nx > 0.55 ? pz : px
          const v = ny > 0.55 ? pz : py
          uv.setXY(i, u / uvScale, v / uvScale)
        }
      }
    }
    if ((mat as THREE.MeshStandardMaterial).vertexColors) {
      _color.setHex(tint)
      const colors = new Float32Array(pos.count * 3)
      for (let i = 0; i < pos.count; i++) _color.toArray(colors, i * 3)
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    }
    const list = this.buckets.get(mat)
    if (list) list.push(geo)
    else this.buckets.set(mat, [geo])
  }

  /** Box centered at (x,y,z) with Euler YXZ rotation. */
  box(
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
    tint = 0xffffff,
    uvScale = 0,
    pitch = 0,
  ) {
    const geo = new THREE.BoxGeometry(w, h, d)
    if (yaw !== 0 || pitch !== 0) {
      _quat.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'))
      geo.applyQuaternion(_quat)
    }
    geo.translate(x, y, z)
    this.push(mat, geo, tint, uvScale)
  }

  /** Structural beam spanning cleanly from point a to point b with plumb vertical orientation. */
  beam(
    mat: THREE.Material,
    a: THREE.Vector3,
    b: THREE.Vector3,
    width: number,
    height: number,
    tint: number,
    uvScale = 0,
  ) {
    _dir.subVectors(b, a)
    const len = _dir.length()
    if (len < 0.05) return
    _dir.divideScalar(len)
    if (Math.abs(_dir.y) > 0.985) {
      _side.set(1, 0, 0)
    } else {
      _side.crossVectors(_up, _dir).normalize()
    }
    _orthoUp.crossVectors(_dir, _side).normalize()
    _mat4.makeBasis(_side, _orthoUp, _dir)
    const geo = new THREE.BoxGeometry(width, height, len)
    geo.applyMatrix4(_mat4)
    geo.translate(0.5 * (a.x + b.x), 0.5 * (a.y + b.y), 0.5 * (a.z + b.z))
    this.push(mat, geo, tint, uvScale)
  }

  /** Tapered rectangular frustum prism (12 tris): great for battered piers, flared bases & brackets. */
  frustum(
    mat: THREE.Material,
    x: number,
    yBottom: number,
    z: number,
    bw: number,
    bd: number,
    tw: number,
    td: number,
    height: number,
    yaw: number,
    tint: number,
    uvScale = 0,
    bottomTint = tint,
  ) {
    const geo = new THREE.BoxGeometry(1, 1, 1)
    const pos = geo.getAttribute('position')
    const colors = new Float32Array(pos.count * 3)
    const topCol = new THREE.Color(tint)
    const botCol = new THREE.Color(bottomTint)
    for (let i = 0; i < pos.count; i++) {
      const top = pos.getY(i) > 0
      const sx = top ? tw : bw
      const sz = top ? td : bd
      pos.setXYZ(i, pos.getX(i) * sx, (top ? 1 : 0) * height, pos.getZ(i) * sz)
      ;(top ? topCol : botCol).toArray(colors, i * 3)
    }
    geo.computeVertexNormals()
    if (yaw !== 0) geo.rotateY(yaw)
    geo.translate(x, yBottom, z)
    if ((mat as THREE.MeshStandardMaterial).vertexColors) {
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    }
    if (uvScale > 0) {
      const norm = geo.getAttribute('normal')
      const uv = geo.getAttribute('uv')
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i)
        const u = Math.abs(norm.getX(i)) > 0.55 ? pz : px
        const v = Math.abs(norm.getY(i)) > 0.55 ? pz : py
        uv.setXY(i, u / uvScale, v / uvScale)
      }
    }
    const list = this.buckets.get(mat)
    if (list) list.push(geo)
    else this.buckets.set(mat, [geo])
  }

  /** Pointed river cutwater plinth (octagonal elongated prism with beveled upstream/downstream prows). */
  cutwater(
    mat: THREE.Material,
    x: number,
    yBottom: number,
    z: number,
    halfLenX: number,
    halfWidZ: number,
    prowLen: number,
    height: number,
    yaw: number,
    topTint: number,
    botTint: number,
    uvScale: number,
  ) {
    const shape = new THREE.Shape()
    shape.moveTo(-halfLenX - prowLen, 0)
    shape.lineTo(-halfLenX, -halfWidZ)
    shape.lineTo(halfLenX, -halfWidZ)
    shape.lineTo(halfLenX + prowLen, 0)
    shape.lineTo(halfLenX, halfWidZ)
    shape.lineTo(-halfLenX, halfWidZ)
    shape.closePath()
    const raw = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 1 })
    const geo = raw.index ? raw.toNonIndexed() : raw
    if (geo !== raw) raw.dispose()
    geo.rotateX(-Math.PI / 2)
    if (yaw !== 0) geo.rotateY(yaw)
    geo.translate(x, yBottom, z)
    geo.computeVertexNormals()
    const pos = geo.getAttribute('position')
    const norm = geo.getAttribute('normal')
    const uv = geo.getAttribute('uv')
    const colors = new Float32Array(pos.count * 3)
    const cTop = new THREE.Color(topTint)
    const cBot = new THREE.Color(botTint)
    const cMix = new THREE.Color()
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i)
      const t = THREE.MathUtils.clamp((py - 0.0) / 5.5, 0, 1)
      cMix.copy(cBot).lerp(cTop, t).toArray(colors, i * 3)
      const u = Math.abs(norm.getX(i)) > 0.55 ? pos.getZ(i) : pos.getX(i)
      const v = Math.abs(norm.getY(i)) > 0.55 ? pos.getZ(i) : py
      uv.setXY(i, u / uvScale, v / uvScale)
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    const list = this.buckets.get(mat)
    if (list) list.push(geo)
    else this.buckets.set(mat, [geo])
  }

  /** Semicircular masonry or steel arch + spandrel walls spanning laterally or longitudinally. */
  arch(
    mat: THREE.Material,
    center: THREE.Vector3,
    axisRight: THREE.Vector3,
    axisDepth: THREE.Vector3,
    span: number,
    rise: number,
    depth: number,
    crownTop: number,
    segments: number,
    ringTint: number,
    spandrelTint: number,
    uvScale: number,
    withSpandrels = true,
  ) {
    const r = span * 0.5
    const prev = new THREE.Vector3()
    const curr = new THREE.Vector3()
    const ringThick = Math.max(0.7, span * 0.09)
    for (let i = 0; i <= segments; i++) {
      const ang = Math.PI * (1 - i / segments)
      const lx = Math.cos(ang) * r
      const ly = Math.sin(ang) * rise
      curr.copy(center).addScaledVector(axisRight, lx)
      curr.y += ly
      if (i > 0) {
        // Voussoir arch segment
        const a = prev.clone()
        const b = curr.clone()
        a.y += ringThick * 0.45
        b.y += ringThick * 0.45
        this.beam(mat, a, b, depth * 1.04, ringThick, ringTint, uvScale)
        if (withSpandrels) {
          const midX = 0.5 * (prev.x + curr.x)
          const midZ = 0.5 * (prev.z + curr.z)
          const archTop = Math.max(prev.y, curr.y) + ringThick * 0.35
          const spH = crownTop - archTop
          if (spH > 0.2) {
            const segW = Math.hypot(curr.x - prev.x, curr.z - prev.z) + 0.35
            const yaw = Math.atan2(-axisDepth.x, -axisDepth.z)
            this.box(mat, midX, archTop + spH * 0.5, midZ, segW, spH, depth * 0.96, yaw, spandrelTint, uvScale)
          }
        }
      }
      prev.copy(curr)
    }
  }

  /** Hornbostel Beaux-Arts ornamental tower cap, ogee cupola dome & tapered spire finial. */
  finial(mat: THREE.Material, x: number, yBase: number, z: number, scale: number, yaw: number) {
    // Stepped Beaux-Arts cornice plinth
    this.frustum(mat, x, yBase, z, 3.6 * scale, 3.8 * scale, 4.1 * scale, 4.3 * scale, 1.1 * scale, yaw, 0x5d6a68)
    this.frustum(mat, x, yBase + 1.1 * scale, z, 3.1 * scale, 3.3 * scale, 2.7 * scale, 2.9 * scale, 1.2 * scale, yaw, 0x4b5656)
    // Octagonal ogee cupola dome + slender ringed spire (LatheGeometry, 8 sides)
    const profile = [
      new THREE.Vector2(1.45 * scale, 0.0),
      new THREE.Vector2(1.52 * scale, 0.5 * scale),
      new THREE.Vector2(1.18 * scale, 1.45 * scale),
      new THREE.Vector2(0.62 * scale, 2.35 * scale),
      new THREE.Vector2(0.38 * scale, 2.75 * scale),
      new THREE.Vector2(0.50 * scale, 2.95 * scale),
      new THREE.Vector2(0.24 * scale, 3.25 * scale),
      new THREE.Vector2(0.14 * scale, 5.2 * scale),
      new THREE.Vector2(0.30 * scale, 5.55 * scale),
      new THREE.Vector2(0.16 * scale, 5.95 * scale),
      new THREE.Vector2(0.03 * scale, 7.15 * scale),
    ]
    const raw = new THREE.LatheGeometry(profile, 8)
    const geo = raw.index ? raw.toNonIndexed() : raw
    if (geo !== raw) raw.dispose()
    geo.rotateY(yaw + Math.PI / 8)
    geo.translate(x, yBase + 2.25 * scale, z)
    geo.computeVertexNormals()
    this.push(mat, geo, 0x6c837c)
  }

  /** Smooth sloped masonry ramp embankment flush beneath a descending deck and grounded to yBottom. */
  embankment(
    mat: THREE.Material,
    zValues: number[],
    halfWidth: number,
    yTopFn: (z: number) => number,
    yBottom: number,
    tint: number,
    uvScale: number,
  ) {
    const n = zValues.length
    if (n < 2) return
    const positions: number[] = []
    const uvs: number[] = []
    const colors: number[] = []
    const col = new THREE.Color(tint)
    const colBot = new THREE.Color(tint).multiplyScalar(0.84)

    const quad = (
      a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3,
      ua: number, va: number, ub: number, vb: number,
      ca: THREE.Color, cb: THREE.Color,
    ) => {
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
      positions.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z)
      uvs.push(ua, va, ub, va, ub, vb, ua, va, ub, vb, ua, vb)
      colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cb.r, cb.g, cb.b)
      colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, ca.r, ca.g, ca.b)
    }

    let dist = 0
    for (let i = 0; i < n - 1; i++) {
      const z0 = zValues[i], z1 = zValues[i + 1]
      const yt0 = yTopFn(z0), yt1 = yTopFn(z1)
      const tl0 = toWorld(z0, -halfWidth, yt0)
      const tr0 = toWorld(z0, halfWidth, yt0)
      const tl1 = toWorld(z1, -halfWidth, yt1)
      const tr1 = toWorld(z1, halfWidth, yt1)
      const bl0 = toWorld(z0, -halfWidth - 0.5, yBottom)
      const br0 = toWorld(z0, halfWidth + 0.5, yBottom)
      const bl1 = toWorld(z1, -halfWidth - 0.5, yBottom)
      const br1 = toWorld(z1, halfWidth + 0.5, yBottom)
      const seg = Math.hypot(tl1.x - tl0.x, tl1.z - tl0.z)
      const u0 = dist / uvScale, u1 = (dist + seg) / uvScale
      dist += seg
      const vt0 = yt0 / uvScale, vt1 = yt1 / uvScale, vb = yBottom / uvScale

      // South (-X) outward face: (bl1 - bl0) x (tl0 - bl0) = -X
      quad(bl0, bl1, tl1, tl0, u0, vb, u1, vt1, colBot, col)
      // North (+X) outward face: (tr0 - br0) x (br1 - br0) = +X
      quad(br0, tr0, tr1, br1, u0, vb, u1, vt0, colBot, col)
      // Top cap under deck
      quad(tl0, tl1, tr1, tr0, u0, 0, u1, (2 * halfWidth) / uvScale, col, col)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const list = this.buckets.get(mat)
    if (list) list.push(geo)
    else this.buckets.set(mat, [geo])
  }

  /** Extruded curved & graded roadway deck ribbon with longitudinal lane UVs and solid thickness. */
  ribbon(
    mat: THREE.Material,
    zValues: number[],
    latLeft: number,
    latRight: number,
    yFn: (z: number) => number,
    thickness: number,
    topTint: number,
    sideTint: number,
    vRepeatMeters: number,
    uvMode: 'full' | 'solid' = 'full',
  ) {
    const n = zValues.length
    if (n < 2) return
    const positions: number[] = []
    const uvs: number[] = []
    const colors: number[] = []
    const cTop = new THREE.Color(topTint)
    const cSide = new THREE.Color(sideTint)
    const cBot = new THREE.Color(sideTint).multiplyScalar(0.72)

    const quad = (
      a: THREE.Vector3,
      b: THREE.Vector3,
      c: THREE.Vector3,
      d: THREE.Vector3,
      ua: number,
      va: number,
      ub: number,
      vb: number,
      col: THREE.Color,
      flipUV = false,
    ) => {
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
      positions.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z)
      if (flipUV) {
        uvs.push(ua, va, ua, vb, ub, vb, ua, va, ub, vb, ub, va)
      } else {
        uvs.push(ua, va, ub, va, ub, vb, ua, va, ub, vb, ua, vb)
      }
      for (let k = 0; k < 6; k++) colors.push(col.r, col.g, col.b)
    }

    let dist = 0
    const u0 = uvMode === 'full' ? 0 : 0.08
    const u1 = uvMode === 'full' ? 1 : 0.18
    for (let i = 0; i < n - 1; i++) {
      const z0 = zValues[i]
      const z1 = zValues[i + 1]
      const y0 = yFn(z0)
      const y1 = yFn(z1)
      const tl0 = toWorld(z0, latLeft, y0)
      const tr0 = toWorld(z0, latRight, y0)
      const tl1 = toWorld(z1, latLeft, y1)
      const tr1 = toWorld(z1, latRight, y1)
      const bl0 = tl0.clone(); bl0.y -= thickness
      const br0 = tr0.clone(); br0.y -= thickness
      const bl1 = tl1.clone(); bl1.y -= thickness
      const br1 = tr1.clone(); br1.y -= thickness
      const segLen = Math.hypot(tl1.x - tl0.x, tl1.z - tl0.z)
      const v0 = dist / vRepeatMeters
      const v1 = (dist + segLen) / vRepeatMeters
      dist += segLen

      // Outward-facing CCW faces: top (+Y), soffit (-Y), south (-X), north (+X)
      quad(tl0, tl1, tr1, tr0, u0, v0, u1, v1, cTop, true)
      quad(bl0, br0, br1, bl1, 0.06, v0, 0.14, v1, cBot)
      quad(bl0, bl1, tl1, tl0, 0.06, v0, 0.14, v1, cSide, true)
      quad(br0, tr0, tr1, br1, 0.06, v0, 0.14, v1, cSide)
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const list = this.buckets.get(mat)
    if (list) list.push(geo)
    else this.buckets.set(mat, [geo])
  }

  finish(): THREE.Group {
    const group = new THREE.Group()
    for (const [mat, geos] of this.buckets) {
      if (geos.length === 0) continue
      const normalized = geos.map(g => (g.index ? g.toNonIndexed() : g))
      for (const g of normalized) {
        if (!g.getAttribute('uv')) {
          const count = g.getAttribute('position').count
          g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
        }
      }
      const merged = mergeGeometries(normalized, false)
      for (const g of geos) g.dispose()
      for (const g of normalized) if (!geos.includes(g)) g.dispose()
      if (!merged) throw new Error('Failed to merge Queensboro Bridge geometry.')
      const mesh = new THREE.Mesh(merged, mat)
      const isUnlit = mat instanceof THREE.MeshBasicMaterial
      // The bridge shadow is already in the street, tree and river lighting.
      mesh.castShadow = false
      mesh.receiveShadow = !isUnlit
      group.add(mesh)
    }
    this.buckets.clear()
    return group
  }
}

function buildPanelNodes(): number[] {
  const spans: [number, number, number][] = [
    [Z_MAN_ANCH, Z_T1, 8],
    [Z_T1, Z_T2, 18],
    [Z_T2, Z_T3, 10],
    [Z_T3, Z_T4, 16],
    [Z_T4, Z_QNS_ANCH, 8],
  ]
  const nodes: number[] = []
  for (let s = 0; s < spans.length; s++) {
    const [z0, z1, count] = spans[s]
    for (let i = 0; i < count; i++) nodes.push(THREE.MathUtils.lerp(z0, z1, i / count))
  }
  nodes.push(Z_QNS_ANCH)
  return nodes
}

const TOWER_ZS = [Z_T1, Z_T2, Z_T3, Z_T4]
const TOWER_PEAKS = [93.5, 94.5, 93.5, 91.5]

function isTowerZ(z: number): boolean {
  return TOWER_ZS.some(tz => Math.abs(z - tz) < 0.5)
}

function buildCantileverTrusses(b: Batcher, m: BridgeMaterials, lamps: Lamp[]) {
  const nodes = buildPanelNodes()
  const steelMain = 0x98a1a9
  const steelMid = 0x838c94
  const steelDark = 0x6f7880
  const steelGusset = 0x767f87

  // Main truss panels (north & south vertical truss planes at lat = ±TRUSS_HALF)
  for (let i = 0; i < nodes.length - 1; i++) {
    const z0 = nodes[i]
    const z1 = nodes[i + 1]
    const zm = 0.5 * (z0 + z1)
    const yl0 = lowerDeckY(z0) - 0.85
    const yl1 = lowerDeckY(z1) - 0.85
    const ylm = lowerDeckY(zm) - 0.85
    const yu0 = upperDeckY(z0) - 0.65
    const yu1 = upperDeckY(z1) - 0.65
    const yum = upperDeckY(zm) - 0.65
    const yt0 = topChordY(z0)
    const yt1 = topChordY(z1)
    const ytm = 0.5 * (yt0 + yt1)
    const panelH = Math.max(yt0 - yl0, yt1 - yl1)
    const chordW = panelH > 30 ? 1.44 : 1.22

    for (const side of [-1, 1]) {
      const lat = side * TRUSS_HALF
      const pL0 = toWorld(z0, lat, yl0)
      const pL1 = toWorld(z1, lat, yl1)
      const pLM = toWorld(zm, lat, ylm)
      const pU0 = toWorld(z0, lat, yu0)
      const pU1 = toWorld(z1, lat, yu1)
      const pUM = toWorld(zm, lat, yum)
      const pT0 = toWorld(z0, lat, yt0)
      const pT1 = toWorld(z1, lat, yt1)
      const pTM = toWorld(zm, lat, ytm)

      // Stepped transverse widths prevent coplanar z-fighting at truss intersections
      b.beam(m.steel, pT0, pT1, chordW, chordW * 1.05, steelMain, 6)
      b.beam(m.steel, pL0, pL1, 1.28, 1.3, steelMain, 6)
      b.beam(m.steel, pU0, pU1, 0.78, 0.86, steelMid, 6)

      // Subdivided Queensboro lattice web: primary Warren diagonal + sub-vertical + K-braces
      const rising = yt1 > yt0
      const pMidDiag = rising
        ? pL0.clone().lerp(pT1, 0.5)
        : pT0.clone().lerp(pL1, 0.5)
      if (rising) {
        b.beam(m.steel, pL0, pT1, 0.72, 0.86, steelMain, 6)
        b.beam(m.steel, pU0, pT1, 0.36, 0.44, steelDark, 6)
        b.beam(m.steel, pL1, pMidDiag, 0.46, 0.54, steelMid, 6)
      } else {
        b.beam(m.steel, pT0, pL1, 0.72, 0.86, steelMain, 6)
        b.beam(m.steel, pT0, pU1, 0.36, 0.44, steelDark, 6)
        b.beam(m.steel, pL0, pMidDiag, 0.46, 0.54, steelMid, 6)
      }
      b.beam(m.steel, pLM, pTM, 0.56, 0.50, steelMid, 6)
      if (panelH > 25) {
        b.beam(m.steel, pUM, rising ? pT1 : pT0, 0.32, 0.38, steelDark, 6)
      }

      // Outer cantilever deck edge fascia girder (north & south cantilevered roadways)
      const o0 = toWorld(z0, side * OUTER_HALF, yl0 + 0.35)
      const o1 = toWorld(z1, side * OUTER_HALF, yl1 + 0.35)
      b.beam(m.steel, o0, o1, 0.42, 1.15, steelMid, 6)

      // Outer railing top & mid bars (skipping tower legs cleanly via continuous fascia)
      const rTop0 = toWorld(z0, side * (OUTER_HALF - 0.12), lowerDeckY(z0) + 1.25)
      const rTop1 = toWorld(z1, side * (OUTER_HALF - 0.12), lowerDeckY(z1) + 1.25)
      b.beam(m.steel, rTop0, rTop1, 0.14, 0.16, steelDark, 4)
      const rMid0 = toWorld(z0, side * (OUTER_HALF - 0.12), lowerDeckY(z0) + 0.65)
      const rMid1 = toWorld(z1, side * (OUTER_HALF - 0.12), lowerDeckY(z1) + 0.65)
      b.beam(m.steel, rMid0, rMid1, 0.10, 0.10, steelDark, 4)

      // Railing stanchions (3 per panel)
      for (const f of [0.25, 0.5, 0.75]) {
        const zr = THREE.MathUtils.lerp(z0, z1, f)
        const yr = lowerDeckY(zr)
        const p = toWorld(zr, side * (OUTER_HALF - 0.12), yr + 0.65)
        b.box(m.steel, p.x, p.y, p.z, 0.12, 1.3, 0.12, bridgePose(zr).yaw, steelDark)
      }

      // Mid-panel warm-white necklace bulb perched along the outward top-chord ridge
      if (zm > Z_MAN_ANCH + 6.5 && zm < Z_QNS_ANCH - 6.5) {
        const bulb = toWorld(zm, side * (TRUSS_HALF + 0.78), ytm + 0.84)
        lamps.push([bulb.x, bulb.y, bulb.z, 0xffca78, .086, 1.04])
      }
    }

    // Overhead top-chord lateral X-bracing between North & South trusses
    const tn0 = toWorld(z0, TRUSS_HALF, yt0)
    const ts0 = toWorld(z0, -TRUSS_HALF, yt0)
    const tn1 = toWorld(z1, TRUSS_HALF, yt1)
    const ts1 = toWorld(z1, -TRUSS_HALF, yt1)
    b.beam(m.steel, tn0, ts1, 0.42, 0.42, steelDark, 6)
    b.beam(m.steel, ts0, tn1, 0.42, 0.42, steelDark, 6)

    // Mid-panel floor beams (lower & upper) + cantilever brackets
    buildFloorCrossFrame(b, m, zm, true)
  }

  // Main panel vertical posts, gusset plates, overhead portal frames & floor cross-frames
  for (let i = 0; i < nodes.length; i++) {
    const z = nodes[i]
    const pose = bridgePose(z)
    const yl = lowerDeckY(z) - 0.85
    const yu = upperDeckY(z) - 0.65
    const yt = topChordY(z)
    const tower = isTowerZ(z)
    const anch = Math.abs(z - Z_MAN_ANCH) < 0.5 || Math.abs(z - Z_QNS_ANCH) < 0.5

    if (!tower && !anch) {
      const postW = yt - yl > 30 ? 1.05 : 0.82
      for (const side of [-1, 1]) {
        const lat = side * TRUSS_HALF
        const pBot = toWorld(z, lat, yl)
        const pTop = toWorld(z, lat, yt)
        b.beam(m.steel, pBot, pTop, postW, postW, steelMain, 6)
        // Gusset plate blocks at top, upper-deck, and bottom chord joints
        const gTop = toWorld(z, lat, yt - 0.35)
        b.box(m.steel, gTop.x, gTop.y, gTop.z, postW + 0.3, 1.9, 2.2, pose.yaw, steelGusset)
        const gBot = toWorld(z, lat, yl + 0.35)
        b.box(m.steel, gBot.x, gBot.y, gBot.z, postW + 0.3, 1.8, 2.1, pose.yaw, steelGusset)

        // Panel-node warm-white necklace bulb defining the iconic cantilever profile
        const bulb = toWorld(z, side * (TRUSS_HALF + 0.78), yt + 0.84)
        lamps.push([bulb.x, bulb.y, bulb.z, 0xffcc78, .098, 1.22])
      }

      // Overhead transverse portal bracing connecting north & south trusses
      const pTopN = toWorld(z, TRUSS_HALF, yt - 0.35)
      const pTopS = toWorld(z, -TRUSS_HALF, yt - 0.35)
      b.beam(m.steel, pTopN, pTopS, 0.72, 0.95, steelMid, 6)
      // Knee braces under top transverse strut
      const kneeDrop = Math.min(4.8, (yt - yu - 6.5) * 0.55)
      if (kneeDrop > 1.2) {
        for (const side of [-1, 1]) {
          const pK1 = toWorld(z, side * TRUSS_HALF, yt - 0.35 - kneeDrop)
          const pK2 = toWorld(z, side * (TRUSS_HALF - kneeDrop * 0.95), yt - 0.35)
          b.beam(m.steel, pK1, pK2, 0.44, 0.44, steelDark, 6)
        }
      }
      // Mid-height sway portal above upper roadway on tall bays
      if (yt - yu > 17) {
        const ySway = yu + 8.6
        const sN = toWorld(z, TRUSS_HALF, ySway)
        const sS = toWorld(z, -TRUSS_HALF, ySway)
        b.beam(m.steel, sN, sS, 0.55, 0.85, steelDark, 6)
        // Lattice X-bracing between upper sway beam and top strut
        b.beam(m.steel, sN, pTopS, 0.36, 0.36, steelDark, 6)
        b.beam(m.steel, sS, pTopN, 0.36, 0.36, steelDark, 6)
      }

      // Staggered upper-deck truss-mounted roadway luminaires on even panel posts
      if (i % 2 === 0) {
        for (const side of [-1, 1]) {
          const upLamp = toWorld(z, side * (TRUSS_HALF - 1.15), upperDeckY(z) + 6.4)
          lamps.push([upLamp.x, upLamp.y, upLamp.z, 0xffb560, 0.135, 0.86])
        }
      }
    }

    buildFloorCrossFrame(b, m, z, false)

    // Rhythmic Queensboro streetlamps along both outer walkways every 2 panels
    if (i % 2 === 1) {
      for (const side of [-1, 1]) {
        const yDeck = lowerDeckY(z)
        const baseP = toWorld(z, side * (OUTER_HALF - 0.22), yDeck + 3.2)
        b.box(m.steel, baseP.x, baseP.y, baseP.z, 0.16, 6.2, 0.16, pose.yaw, 0x4b5359)
        const armP = toWorld(z, side * (OUTER_HALF - 0.85), yDeck + 6.1)
        b.box(m.steel, armP.x, armP.y, armP.z, 1.35, 0.14, 0.14, pose.yaw, 0x4b5359)
        const globeP = toWorld(z, side * (OUTER_HALF - 1.4), yDeck + 5.85)
        b.box(m.lamp, globeP.x, globeP.y, globeP.z, 0.34, 0.42, 0.34, pose.yaw)
        lamps.push([globeP.x, globeP.y - .05, globeP.z, 0xffbd70, .22, 1.17])

        // Warm under-deck ceiling sodium lights inside the lower roadway bay
        if (!tower && !anch) {
          const ceilP = toWorld(z, side * 4.4, upperDeckY(z) - 1.78)
          lamps.push([ceilP.x, ceilP.y, ceilP.z, 0xffa84e, 0.105, 0.58])
        }
      }
    }
  }

  // Marine center-of-channel green navigation lights under West & East Channel spans
  for (const zChannel of [690, 1190]) {
    const yNav = lowerDeckY(zChannel) - 1.15
    for (const side of [-1, 1]) {
      const pNav = toWorld(zChannel, side * (OUTER_HALF + 0.38), yNav)
      lamps.push([pNav.x, pNav.y, pNav.z, 0x3ad67a, 0.10, 0.72])
    }
  }
}

function buildFloorCrossFrame(b: Batcher, m: BridgeMaterials, z: number, subPanel: boolean) {
  const yl = lowerDeckY(z) - 1.35
  const yu = upperDeckY(z) - 1.05
  const bh = subPanel ? 0.95 : 1.35
  const bw = subPanel ? 0.52 : 0.76
  const pose = bridgePose(z)
  // Main lower transverse floor beam seated cleanly beneath lower deck soffit
  b.beam(m.steel, toWorld(z, -OUTER_HALF, yl), toWorld(z, OUTER_HALF, yl), bw, bh, 0x6f7880, 6)
  // Upper deck transverse floor beam seated cleanly beneath upper deck soffit
  b.beam(m.steel, toWorld(z, -TRUSS_HALF, yu), toWorld(z, TRUSS_HALF, yu), bw * 0.85, bh * 0.75, 0x767f87, 6)
  // Cantilever knee-brace brackets bolted to vertical truss drop-stubs (zero floating ends; clears >= 40.3m)
  const drop = 1.45
  for (const side of [-1, 1]) {
    const stubP = toWorld(z, side * TRUSS_HALF, yl - drop * 0.5)
    b.box(m.steel, stubP.x, stubP.y, stubP.z, 0.78, drop + 0.5, bw * 1.05, pose.yaw, 0x767f87)
    const inner = toWorld(z, side * TRUSS_HALF, yl - drop)
    const outer = toWorld(z, side * (OUTER_HALF - 0.1), yl)
    b.beam(m.steel, inner, outer, bw * 0.82, 0.52, 0x6a737b, 6)
  }
}

function buildMainTowers(b: Batcher, m: BridgeMaterials, lamps: Lamp[]) {
  const steelTower = 0x949da5
  const steelTrim = 0xa4adb5
  const steelShadow = 0x6c757d

  for (let t = 0; t < TOWER_ZS.length; t++) {
    const z = TOWER_ZS[t]
    const pose = bridgePose(z)
    const yLower = lowerDeckY(z)
    const yUpper = upperDeckY(z)
    const yPeak = TOWER_PEAKS[t]
    const yPierTop = yLower - 1.8
    const axisLat = new THREE.Vector3(pose.nx, 0, pose.nz)
    const axisLon = new THREE.Vector3(pose.tx, 0, pose.tz)

    // Twin built-up steel tower legs at north & south truss lines
    for (const side of [-1, 1]) {
      const lat = side * TRUSS_HALF
      const baseC = toWorld(z, lat, yPierTop)

      // Flared riveted steel bearing shoe pedestal sitting on granite pier
      b.frustum(m.steel, baseC.x, yPierTop, baseC.z, 4.8, 5.6, 3.6, 4.2, 3.2, pose.yaw, steelShadow, 5)

      // 4 massive corner shafts forming a framed open-lattice Beaux-Arts steel pylon
      const hShaft = yPeak - (yPierTop + 2.8)
      for (const dx of [-1.25, 1.25]) {
        for (const dz of [-1.45, 1.45]) {
          const p0 = toWorld(z + dz, lat + dx, yPierTop + 2.8)
          const p1 = toWorld(z + dz * 0.84, lat + dx * 0.84, yPeak)
          b.beam(m.steel, p0, p1, 0.82, 0.82, steelTower, 6)
        }
      }

      // Horizontal collar bands + diagonal lattice bracing along tower shaft height
      const bands = 7
      for (let k = 0; k <= bands; k++) {
        const f = k / bands
        const yB = yPierTop + 3.2 + f * (hShaft - 1.2)
        const taper = 1 - 0.16 * f
        const pc = toWorld(z, lat, yB)
        b.box(m.steel, pc.x, pc.y, pc.z, 3.4 * taper, 0.72, 3.7 * taper, pose.yaw, steelTrim, 5)
        if (k < bands) {
          const yNext = yPierTop + 3.2 + ((k + 1) / bands) * (hShaft - 1.2)
          // Diagonal lacing on the outer north/south faces (prominent from tram!)
          const latFace = lat + side * 1.25 * taper
          const a0 = toWorld(z - 1.45 * taper, latFace, yB)
          const a1 = toWorld(z + 1.45 * taper, latFace, yNext)
          const b0 = toWorld(z + 1.45 * taper, latFace, yB)
          const b1 = toWorld(z - 1.45 * taper, latFace, yNext)
          b.beam(m.steel, a0, a1, 0.34, 0.34, steelShadow, 5)
          b.beam(m.steel, b0, b1, 0.34, 0.34, steelShadow, 5)
        }
      }

      // Bracketed Beaux-Arts steel crown gallery + ornamental cupola cap & finial reaching ~104-106m
      const topC = toWorld(z, lat, yPeak)
      b.box(m.steel, topC.x, topC.y - 0.4, topC.z, 3.8, 1.3, 4.1, pose.yaw, steelTrim, 4)
      b.finial(m.bronze, topC.x, yPeak + 0.2, topC.z, 1.0, pose.yaw)

      // Aviation obstruction red beacon crowning each main tower spire
      lamps.push([topC.x, yPeak + 9.80, topC.z, 0xff281e, 0.145, 1.25])
      // Subtle architectural uplight sources at pier shoe, upper portal ledge, and crown cornice
      const footLamp = toWorld(z, side * (TRUSS_HALF + 2.55), yLower - 1.55)
      lamps.push([footLamp.x, footLamp.y, footLamp.z, 0xffb866, 0.11, 0.64])
      const portalLamp = toWorld(z, side * (TRUSS_HALF + 1.75), yUpper + 11.6)
      lamps.push([portalLamp.x, portalLamp.y, portalLamp.z, 0xffbf70, 0.095, 0.54])
      const crownLamp = toWorld(z, side * (TRUSS_HALF + 2.0), yPeak + 0.35)
      lamps.push([crownLamp.x, crownLamp.y, crownLamp.z, 0xffca80, 0.105, 0.62])
    }

    // Transverse ornate portals linking the north & south tower legs
    // 1. Lower roadway arch soffit under upper deck
    const lowPortalC = toWorld(z, 0, yLower + 5.6)
    b.arch(m.steel, lowPortalC, axisLat, axisLon, TRUSS_HALF * 2 - 2.6, 2.5, 2.1, yUpper - 0.5, 8, steelTrim, steelShadow, 5, false)

    // 2. Grand upper-roadway Beaux-Arts elliptical steel arch portal
    const upPortalC = toWorld(z, 0, yUpper + 6.4)
    b.arch(m.steel, upPortalC, axisLat, axisLon, TRUSS_HALF * 2 - 2.6, 4.2, 2.2, yUpper + 12.2, 10, steelTrim, steelTower, 5, false)
    b.beam(m.steel, toWorld(z, -TRUSS_HALF, yUpper + 11.4), toWorld(z, TRUSS_HALF, yUpper + 11.4), 1.6, 1.5, steelTower, 5)

    // 3. Upper lattice portal cross-bracing between upper portal & monumental crown gallery
    const yMid1 = yUpper + 12.2
    const yMid2 = yPeak - 11.5
    const yCrown = yPeak - 3.0
    b.beam(m.steel, toWorld(z, -TRUSS_HALF, yMid2), toWorld(z, TRUSS_HALF, yMid2), 1.2, 1.1, steelTower, 5)
    b.beam(m.steel, toWorld(z, -TRUSS_HALF, yMid1), toWorld(z, TRUSS_HALF, yMid2), 0.65, 0.65, steelShadow, 5)
    b.beam(m.steel, toWorld(z, TRUSS_HALF, yMid1), toWorld(z, -TRUSS_HALF, yMid2), 0.65, 0.65, steelShadow, 5)

    // 4. Monumental crown gallery truss beam with arched upper chord & filigree panels
    b.beam(m.steel, toWorld(z, -TRUSS_HALF, yCrown), toWorld(z, TRUSS_HALF, yCrown), 1.85, 1.9, steelTrim, 5)
    b.beam(m.steel, toWorld(z, -TRUSS_HALF, yCrown - 4.2), toWorld(z, TRUSS_HALF, yCrown - 4.2), 1.2, 1.1, steelTower, 5)
    b.beam(m.steel, toWorld(z, -TRUSS_HALF, yMid2), toWorld(z, TRUSS_HALF, yCrown - 4.2), 0.55, 0.55, steelShadow, 5)
    b.beam(m.steel, toWorld(z, TRUSS_HALF, yMid2), toWorld(z, -TRUSS_HALF, yCrown - 4.2), 0.55, 0.55, steelShadow, 5)
    // Crown gallery vertical filigree posts
    for (let p = -3; p <= 3; p++) {
      const pc = toWorld(z, p * 2.2, yCrown - 2.1)
      b.box(m.steel, pc.x, pc.y, pc.z, 0.45, 4.0, 0.9, pose.yaw, steelShadow)
    }
    // Ornamental bronze crest medallion at center of tower crown
    const med = toWorld(z, 0, yCrown + 1.45)
    b.box(m.bronze, med.x, med.y, med.z, 2.8, 1.7, 1.4, pose.yaw, 0x62736f)
    for (const side of [-1, 1]) {
      const filigree = toWorld(z, side * 3.8, yCrown - 2.1)
      lamps.push([filigree.x, filigree.y, filigree.z, 0xffc474, 0.095, 0.52])
    }
  }
}

function buildGranitePiers(b: Batcher, m: BridgeMaterials, lamps: Lamp[]) {
  const stoneMain = 0xa8a196
  const stoneLight = 0xbdb7ac
  const stoneDark = 0x888177
  const stoneWet = 0x575b56

  for (const z of TOWER_ZS) {
    const pose = bridgePose(z)
    const yTop = lowerDeckY(z) - 1.85
    const yGround = groundY(z)
    const inWater = yGround < 3.5
    const yBot = inWater ? -12.0 : yGround - 8.0
    const axisLat = new THREE.Vector3(pose.nx, 0, pose.nz)
    const axisLon = new THREE.Vector3(pose.tx, 0, pose.tz)

    // Stepped pointed-cutwater river plinth base extending well below water/ground
    const yPlinthTop = inWater ? 6.2 : yGround + 4.8
    const centerBase = toWorld(z, 0, 0)
    b.cutwater(
      m.granite,
      centerBase.x,
      yBot,
      centerBase.z,
      TRUSS_HALF + 3.8,
      5.4,
      3.8,
      yPlinthTop - yBot,
      pose.yaw,
      stoneMain,
      inWater ? stoneWet : stoneDark,
      4.5,
    )
    // Stepped plinth coping cap
    b.cutwater(
      m.granite,
      centerBase.x,
      yPlinthTop,
      centerBase.z,
      TRUSS_HALF + 3.1,
      4.8,
      3.1,
      1.6,
      pose.yaw,
      stoneLight,
      stoneMain,
      4.0,
    )

    // Red marine pier-fender navigation beacons at both cutwater prows
    for (const side of [-1, 1]) {
      const prow = toWorld(z, side * (TRUSS_HALF + 6.35), yPlinthTop + 1.95)
      lamps.push([prow.x, prow.y, prow.z, 0xff2c1e, 0.105, 0.92])
    }

    // Twin battered granite shafts rising under the North & South steel tower legs
    const shaftY0 = yPlinthTop + 1.5
    const shaftH = yTop - 2.6 - shaftY0
    for (const side of [-1, 1]) {
      const p = toWorld(z, side * TRUSS_HALF, 0)
      b.frustum(m.granite, p.x, shaftY0, p.z, 7.6, 8.6, 6.2, 7.2, shaftH, pose.yaw, stoneMain, 4.2, stoneDark)
      // Projecting granite bearing pedestal beneath steel tower shoe
      b.box(m.granite, p.x, yTop - 0.85, p.z, 6.8, 1.7, 7.8, pose.yaw, stoneLight, 3.8)
    }

    // Grand semicircular granite arch linking the twin shafts beneath the lower deck
    const archSpringY = yTop - 11.4
    const archSpan = TRUSS_HALF * 2 - 6.2 // ~12.1m clear arch span
    const archCenter = toWorld(z, 0, archSpringY)
    b.arch(m.granite, archCenter, axisLat, axisLon, archSpan, archSpan * 0.48, 6.8, yTop - 2.4, 12, stoneLight, stoneMain, 4.0, true)

    // Monumental overhanging granite cornice belt spanning the full pier top
    const cTop = toWorld(z, 0, yTop - 2.15)
    b.box(m.granite, cTop.x, cTop.y, cTop.z, TRUSS_HALF * 2 + 7.8, 1.55, 8.2, pose.yaw, stoneLight, 4.0)
    b.box(m.granite, cTop.x, cTop.y - 1.1, cTop.z, TRUSS_HALF * 2 + 6.9, 0.9, 7.5, pose.yaw, stoneDark, 4.0)
  }
}

function buildAnchorages(b: Batcher, m: BridgeMaterials, lamps: Lamp[]) {
  const stoneMain = 0xa8a196
  const stoneLight = 0xbeb8ad
  const stoneDark = 0x868076

  for (const z of [Z_MAN_ANCH, Z_QNS_ANCH]) {
    const pose = bridgePose(z)
    const yLower = lowerDeckY(z)
    const yUpper = upperDeckY(z)
    const yChord = topChordY(z)
    const yBot = groundY(z) - 9.0
    const axisLat = new THREE.Vector3(pose.nx, 0, pose.nz)
    const axisLon = new THREE.Vector3(pose.tx, 0, pose.tz)

    // Massive granite anchorage substructure rising from below ground to lower deck
    const pSub = toWorld(z, 0, 0)
    b.frustum(m.granite, pSub.x, yBot, pSub.z, 32.5, 17.5, 30.8, 15.2, yLower - 1.8 - yBot, pose.yaw, stoneMain, 4.5, stoneDark)
    // Heavy belt cornice at lower deck level
    b.box(m.granite, pSub.x, yLower - 1.4, pSub.z, 32.2, 1.6, 16.4, pose.yaw, stoneLight, 4.0)

    // Paired monumental stone-and-steel anchorage pavilion towers flanking the roadways
    const turretTop = yChord + 4.8
    for (const side of [-1, 1]) {
      const pTur = toWorld(z, side * (TRUSS_HALF + 2.8), 0)
      const hTur = turretTop - (yLower - 1.2)
      b.frustum(m.granite, pTur.x, yLower - 1.2, pTur.z, 6.4, 13.8, 5.4, 11.4, hTur, pose.yaw, stoneMain, 4.2, stoneDark)
      for (const y of [yUpper + 1.28, turretTop - 2.2]) {
        b.box(m.granite, pTur.x, y, pTur.z, 6.62, .42, 13.84, pose.yaw, stoneDark, 4.2)
        b.box(m.granite, pTur.x, y+.41, pTur.z, 6.78, .39, 14, pose.yaw, stoneLight, 4.2)
      }
      b.box(m.granite, pTur.x, turretTop + 0.55, pTur.z, 6.2, 1.3, 12.2, pose.yaw, stoneLight, 4.0)
      // Matching Beaux-Arts ornamental cap & finial on each anchorage pavilion (~73-74m)
      b.finial(m.bronze, pTur.x, turretTop + 1.2, pTur.z, 0.92, pose.yaw)

      // Subtle architectural warm accent at pavilion cornice
      const pavLamp = toWorld(z, side * (TRUSS_HALF + 6.1), turretTop + 1.35)
      lamps.push([pavLamp.x, pavLamp.y, pavLamp.z, 0xffc272, 0.11, 0.58])
    }

    // Arched stone portal bridge spanning over the upper deck between the twin anchorage towers
    const archC = toWorld(z, 0, yUpper + 6.5)
    b.arch(m.granite, archC, axisLat, axisLon, TRUSS_HALF * 2 - 0.8, 4.6, 9.2, yChord + 2.2, 10, stoneLight, stoneMain, 4.0, true)
    const capC = toWorld(z, 0, yChord + 2.65)
    b.box(m.granite, capC.x, capC.y, capC.z, TRUSS_HALF * 2 + 11.2, 1.35, 10.6, pose.yaw, stoneLight, 4.0)
  }
}

function streetlamp(b: Batcher, m: BridgeMaterials, lamps: Lamp[], x: number, y: number, z: number, side: number) {
  const post = 0x525d61
  const point = (reach: number, height: number) => new THREE.Vector3(x + side*reach, y + height, z)
  b.beam(m.steel, point(0,-.14), point(0,7.32), .128, .128, post)
  b.beam(m.steel, point(0,7.25), point(.46,7.88), .125, .125, post)
  b.beam(m.steel, point(.41,7.86), point(2.47,8.08), .12, .12, post)
  b.box(m.steel, x+side*2.57, y+8.04, z, .99, .175, .39, 0, post)
  b.box(m.lamp, x+side*2.64, y+7.937, z, .67, .045, .32)
  lamps.push([x + side * 2.64, y + 7.89, z, 0xffbd70, 0.155, 1.02])
}

function buildApproaches(b: Batcher, m: BridgeMaterials, lamps: Lamp[], curbLamps: Lamp[]) {
  const stoneMain = 0xa69f94
  const stoneLight = 0xbab4a9
  const stoneDark = 0x857f76
  const steelGirder = 0x858e96
  const steelDark = 0x6b747c

  // Leave First Avenue (z=250) under an arch rather than a stone pier.
  const manArchZs = [82, 110, 138, 166, 194, 222, 236, 264, 292, 320, 348, Z_MAN_ANCH - 7]

  for (let i = 0; i < manArchZs.length; i++) {
    const z = manArchZs[i]
    const pose = bridgePose(z)
    const yl = lowerDeckY(z) - 1.5
    const yBot = groundY(z) - 8.0
    const pierH = yl - yBot
    const pC = toWorld(z, 0, 0)
    b.frustum(m.granite, pC.x, yBot, pC.z, 23.0, 4.8, 21.8, 3.8, pierH, pose.yaw, stoneMain, 4.0, stoneDark)
    b.box(m.granite, pC.x, yl - 0.55, pC.z, 22.8, 1.1, 4.6, pose.yaw, stoneLight, 4.0)

    if (i < manArchZs.length - 1) {
      const zNext = manArchZs[i + 1]
      const zm = 0.5 * (z + zNext)
      const pm = bridgePose(zm)
      const ylm = lowerDeckY(zm) - 1.5
      const clearH = ylm - groundY(zm)
      if (clearH > 5.0) {
        const span = Math.hypot(centerX(zNext) - centerX(z), zNext - z) - 3.6
        const rise = Math.min(span * 0.36, clearH * 0.45)
        const springY = ylm - rise - 1.6
        const axisLon = new THREE.Vector3(pm.tx, 0, pm.tz)
        const axisLat = new THREE.Vector3(pm.nx, 0, pm.nz)
        b.arch(m.granite, toWorld(zm, 0, springY), axisLon, axisLat, span, rise, 21.2, ylm, 8, stoneLight, stoneMain, 4.2, true)
      }
    }
  }

  // The lower ramp starts beyond Second Avenue, beneath the upper deck.
  b.embankment(m.granite, sampleZs(Z_MAN_LOWER_END - 6, 84, 12), 10.6, z => lowerDeckY(z) - 0.85, 12.0, stoneMain, 4.2)

  // Manhattan Upper-Deck Steel Viaduct Bents (z=367 -> -40) + smooth grounded embankment (-40 -> -115)
  for (let at = -38; at < Z_MAN_ANCH - 10; at += 26) {
    const z = at === 14 ? 10 : at
    const pose = bridgePose(z)
    const yu = upperDeckY(z) - 1.2
    const yl = lowerDeckY(z)
    const yBase = z > Z_MAN_LOWER_END ? yl - 1.6 : 12.0
    const hCol = yu - yBase
    if (hCol > 1.0) {
      for (const side of [-1, 1]) {
        const p = toWorld(z, side * 9.3, yBase + hCol * 0.5)
        b.box(m.steel, p.x, p.y, p.z, 1.05, hCol, 1.15, pose.yaw, steelGirder, 5)
        b.box(m.steel, p.x, yu-.24, p.z, 1.31, .72, 1.58, pose.yaw, steelDark, 4)
        // Cap the exposed river-facing column and carry its load into the
        // lower parapet instead of leaving a bare post under the girder.
        const foot = z > Z_MAN_LOWER_END ? yl+1.04 : 18.54
        if (yu > foot+.7) {
          b.box(m.steel,p.x,foot+.27,p.z,1.34,.55,1.58,pose.yaw,steelDark,4)
          for (const dz of [-.6,.6]) {
            b.beam(m.steel,toWorld(z+dz,side*9.3,foot+.5),toWorld(z+dz,side*9.3,yu-.26),
              1.15,.077,steelGirder,3)
          }
        }
        if (z > Z_MAN_LOWER_END) {
          b.box(m.steel, p.x, yl+1.16, p.z, 1.29, .52, 1.46, pose.yaw, steelDark, 4)
          b.beam(m.steel, toWorld(z,side*9.3,yu-2.3), toWorld(z,side*7.1,yu), .42, .39, steelGirder, 4)
        }
      }
      b.beam(m.steel, toWorld(z, -9.4, yu), toWorld(z, 9.4, yu), 0.95, 1.35, steelDark, 5)
    }
  }
  for (let z = -42; z < Z_MAN_ANCH; z += 20) {
    const z1 = Math.min(Z_MAN_ANCH, z + 20)
    for (const side of [-1, 1]) {
      b.beam(m.steel, toWorld(z, side * 8.8, upperDeckY(z) - 0.8), toWorld(z1, side * 8.8, upperDeckY(z1) - 0.8), 0.55, 1.55, steelGirder, 6)
    }
  }
  b.embankment(m.granite, sampleZs(Z_MAN_UPPER_END - 8, -36, 12), 9.0, z => upperDeckY(z) - 0.75, 12.0, stoneMain, 4.2)

  for (const side of [-1,1]) {
    const lat = side*8.61
    for (let z = -64; z < Z_MAN_ANCH; z += 6) {
      const end = Math.min(z+6,Z_MAN_ANCH)
      const at = toWorld(z,lat,upperDeckY(z)+1.34)
      b.beam(m.steel, at, toWorld(end,lat,upperDeckY(end)+1.34), .12, .14, steelDark)
      b.box(m.steel, at.x, at.y-.19, at.z, .135, .5, .16, 0, steelDark)
      if ((z+64)%36 === 0) streetlamp(b,m,lamps,at.x,at.y-.39,at.z,-side)
    }
  }

  // Under-deck roadway fixtures beneath the Manhattan upper-deck viaduct
  for (let z = 80; z < Z_MAN_ANCH - 16; z += 36) {
    if (upperDeckY(z) - lowerDeckY(z) > 6.5) {
      const yUnder = Math.min(upperDeckY(z) - 2.0, lowerDeckY(z) + 7.2)
      for (const side of [-1, 1]) {
        const p = toWorld(z, side * 4.5, yUnder)
        lamps.push([p.x, p.y, p.z, 0xffad52, 0.11, 0.56])
      }
    }
  }

  // Curb elevations sampled beside the parking lanes and traffic islands.
  for (const [x,y,z] of [
    [19.2,19.94,44], [18.3,19.34,69], [17.2,18.79,100], [15.7,16.83,163], [14.1,16.41,192],
    [12.5,15.73,221], [10.9,14.32,275], [9.6,13.09,312], [8.4,11.42,349], [6.8,8.2,393],
    [5.7,7.02,425], [4.9,6.66,453], [4.83,20,40], [3.23,19.11,76], [.6,18.79,99],
    [-17.25,19.96,42], [-17.8,19.11,72], [-21.9,18.81,84], [-28,17.61,139],
  ]) {
    streetlamp(b,m,curbLamps,x,y,z,x < 0 ? 1 : -1)
    b.box(m.steel,x,y+.37,z,.35,.95,.35,0,steelDark)
  }

  // 2. QUEENS APPROACH VIADUCT (z=1505 -> 2125 lower, 2280 upper, straight along measured axis)
  for (let z = Z_QNS_ANCH + 32; z <= 2020; z += 32) {
    const pose = bridgePose(z)
    const yl = lowerDeckY(z) - 1.35
    const yu = upperDeckY(z) - 1.15
    const yBot = -4.0
    const pedTop = Math.min(yl - 1.0, 9.0)
    for (const side of [-1, 1]) {
      const pPed = toWorld(z, side * 9.8, 0)
      b.frustum(m.granite, pPed.x, yBot, pPed.z, 3.6, 4.2, 2.8, 3.2, pedTop - yBot, pose.yaw, stoneMain, 4.0, stoneDark)
      if (yl > pedTop + 0.5) {
        const pCol = toWorld(z, side * 9.6, 0.5 * (pedTop + yl))
        b.box(m.steel, pCol.x, pCol.y, pCol.z, 1.15, yl - pedTop, 1.25, pose.yaw, steelGirder, 5)
      }
      const hUp = yu - yl
      if (hUp > 0.8) {
        const pUp = toWorld(z, side * 8.9, yl + hUp * 0.5)
        b.box(m.steel, pUp.x, pUp.y, pUp.z, 0.95, hUp, 1.05, pose.yaw, steelGirder, 5)
      }
    }
    if (yl - yBot > 2.0) {
      b.beam(m.steel, toWorld(z, -11.4, yl), toWorld(z, 11.4, yl), 1.05, 1.45, steelDark, 5)
      // Transverse steel knee-braces stabilizing tall Queens viaduct portal bents
      const kDrop = Math.min(4.2, (yl - pedTop) * 0.45)
      if (kDrop > 1.2) {
        for (const side of [-1, 1]) {
          b.beam(m.steel, toWorld(z, side * 9.6, yl - kDrop), toWorld(z, side * (9.6 - kDrop), yl), 0.42, 0.46, steelDark, 5)
        }
      }
    }
    b.beam(m.steel, toWorld(z, -9.0, yu), toWorld(z, 9.0, yu), 0.85, 1.25, steelDark, 5)
  }
  for (let z = Z_QNS_ANCH; z < 2025; z += 32) {
    const z1 = Math.min(2025, z + 32)
    for (const side of [-1, 1]) {
      b.beam(m.steel, toWorld(z, side * 10.6, lowerDeckY(z) - 0.85), toWorld(z1, side * 10.6, lowerDeckY(z1) - 0.85), 0.55, 1.65, steelGirder, 6)
      b.beam(m.steel, toWorld(z, side * 8.7, upperDeckY(z) - 0.75), toWorld(z1, side * 8.7, upperDeckY(z1) - 0.75), 0.5, 1.45, steelGirder, 6)
    }
  }
  b.embankment(m.granite, sampleZs(2016, Z_QNS_LOWER_END + 10, 18), 10.8, z => lowerDeckY(z) - 0.75, -2.5, stoneMain, 4.2)

  // Queens upper-deck extension bents (z=2025 -> 2205) + smooth grounded embankment (z=2205 -> 2285)
  for (let z = 2052; z <= 2195; z += 32) {
    const pose = bridgePose(z)
    const yu = upperDeckY(z) - 1.1
    const yBot = -3.0
    for (const side of [-1, 1]) {
      const p = toWorld(z, side * 8.8, 0.5 * (yBot + yu))
      b.box(m.steel, p.x, p.y, p.z, 1.0, yu - yBot, 1.1, pose.yaw, steelGirder, 5)
    }
    b.beam(m.steel, toWorld(z, -9.0, yu), toWorld(z, 9.0, yu), 0.85, 1.25, steelDark, 5)
  }
  for (let z = 2025; z < 2205; z += 30) {
    const z1 = Math.min(2205, z + 30)
    for (const side of [-1, 1]) {
      b.beam(m.steel, toWorld(z, side * 8.7, upperDeckY(z) - 0.75), toWorld(z1, side * 8.7, upperDeckY(z1) - 0.75), 0.5, 1.45, steelGirder, 6)
    }
  }
  b.embankment(m.granite, sampleZs(2198, Z_QNS_UPPER_END + 10, 16), 9.0, z => upperDeckY(z) - 0.7, -2.5, stoneMain, 4.2)

  // Queens elevated approach roadway luminaires continuing the bridge ribbon into Queens
  for (let z = 1545; z <= 2225; z += 48) {
    for (const side of [-1, 1]) {
      const upP = toWorld(z, side * 7.6, upperDeckY(z) + 7.2)
      lamps.push([upP.x, upP.y, upP.z, 0xffb864, 0.145, 0.88])
      if (z <= 2050) {
        const lowP = toWorld(z, side * 8.4, lowerDeckY(z) + 5.8)
        lamps.push([lowP.x, lowP.y, lowP.z, 0xffae56, 0.12, 0.65])
      }
    }
  }
}

function sampleZs(zStart: number, zEnd: number, step: number): number[] {
  const arr: number[] = []
  for (let z = zStart; z < zEnd; z += step) arr.push(z)
  arr.push(zEnd)
  return arr
}

function buildDecks(b: Batcher, m: BridgeMaterials) {
  const lowerAll = sampleZs(Z_MAN_LOWER_END - 6, Z_QNS_LOWER_END + 10, 10)
  const mainSpan = sampleZs(Z_MAN_ANCH, Z_QNS_ANCH, 28)
  const upperAll = sampleZs(Z_MAN_UPPER_END - 10, Z_QNS_UPPER_END + 10, 10)

  // 1. Lower inner 4-lane roadway (continuous from Manhattan ground to Queens ground)
  b.ribbon(m.road, lowerAll, -8.35, 8.35, lowerDeckY, 1.15, 0x9ea3a8, 0x676f76, 18, 'full')
  // Lower central concrete barrier & side curbs
  b.ribbon(m.concrete, lowerAll, -0.32, 0.32, z => lowerDeckY(z) + 0.72, 0.78, 0xb2afa7, 0x8f8c84, 16, 'solid')
  for (const side of [-1, 1]) {
    b.ribbon(
      m.concrete,
      lowerAll,
      side > 0 ? 8.35 : -9.05,
      side > 0 ? 9.05 : -8.35,
      z => lowerDeckY(z) + 0.58,
      1.5,
      0xa9a69e,
      0x7b7d80,
      16,
      'solid',
    )
  }

  // 2. Lower cantilevered outer roadways along the 5 main spans (north = bike/pedestrian path, south = outer traffic lane)
  b.ribbon(m.road, mainSpan, -14.75, -9.55, lowerDeckY, 0.9, 0x8e9398, 0x626a72, 18, 'solid')
  b.ribbon(m.concrete, mainSpan, 9.55, 14.75, lowerDeckY, 0.9, 0x9c9a93, 0x666e76, 18, 'solid')

  // Approach outer concrete parapets (where outer cantilevered lanes taper into approach viaduct)
  const manApproach = sampleZs(Z_MAN_LOWER_END - 6, Z_MAN_ANCH, 20)
  const qnsApproach = sampleZs(Z_QNS_ANCH, Z_QNS_LOWER_END + 5, 28)
  for (const seg of [manApproach, qnsApproach]) {
    for (const side of [-1, 1]) {
      b.ribbon(
        m.concrete,
        seg,
        side > 0 ? 9.05 : -10.2,
        side > 0 ? 10.2 : -9.05,
        z => lowerDeckY(z) + 1.05,
        1.9,
        0xa6a39b,
        0x7f7d77,
        16,
        'solid',
      )
    }
  }

  // 3. Upper 4-lane roadway (continuous from Manhattan upper touchdown to Queens upper touchdown)
  b.ribbon(m.road, upperAll, -8.25, 8.25, upperDeckY, 1.0, 0x9ca1a6, 0x687078, 18, 'full')
  b.ribbon(m.concrete, upperAll, -0.30, 0.30, z => upperDeckY(z) + 0.68, 0.72, 0xb0ada5, 0x8c8982, 16, 'solid')
  for (const side of [-1, 1]) {
    b.ribbon(
      m.concrete,
      upperAll,
      side > 0 ? 8.25 : -8.9,
      side > 0 ? 8.9 : -8.25,
      z => upperDeckY(z) + 0.98,
      1.65,
      0xa3a098,
      0x6e757c,
      16,
      'solid',
    )
  }
}

function buildTraffic(shade: THREE.Texture, blueHour: THREE.IUniform<boolean>): TrafficSystem {
  interface BridgeLaneSpec {
    lat: number
    dir: 1 | -1
    upper: boolean
    zMin: number
    zMax: number
    count: number
    speed: number
    allowBus: boolean
    allowVan: boolean
    fadeStart: number
    fadeEnd: number
  }

  const specs: BridgeLaneSpec[] = [
    // Lower inner Queens-bound (+Z)
    { lat: -5.6, dir: 1, upper: false, zMin: Z_MAN_LOWER_END + 2, zMax: Z_QNS_LOWER_END - 2, count: 16, speed: 13.0, allowBus: true, allowVan: true, fadeStart: 8, fadeEnd: 8 },
    { lat: -2.2, dir: 1, upper: false, zMin: Z_MAN_LOWER_END + 2, zMax: Z_QNS_LOWER_END - 2, count: 15, speed: 14.6, allowBus: false, allowVan: false, fadeStart: 8, fadeEnd: 8 },
    // Lower inner Manhattan-bound (-Z)
    { lat: 2.2, dir: -1, upper: false, zMin: Z_MAN_LOWER_END + 2, zMax: Z_QNS_LOWER_END - 2, count: 15, speed: 14.3, allowBus: false, allowVan: false, fadeStart: 8, fadeEnd: 8 },
    { lat: 5.6, dir: -1, upper: false, zMin: Z_MAN_LOWER_END + 2, zMax: Z_QNS_LOWER_END - 2, count: 16, speed: 12.7, allowBus: true, allowVan: true, fadeStart: 8, fadeEnd: 8 },
    // Lower south outer roadway: endpoints tucked inside solid granite anchorages (zero visible wrap)
    { lat: -12.15, dir: 1, upper: false, zMin: Z_MAN_ANCH + 1, zMax: Z_QNS_ANCH - 1, count: 11, speed: 13.6, allowBus: false, allowVan: true, fadeStart: 0, fadeEnd: 0 },
    // Upper deck Queens-bound (+Z)
    { lat: -5.4, dir: 1, upper: true, zMin: Z_MAN_UPPER_END + 2, zMax: Z_QNS_UPPER_END - 2, count: 16, speed: 14.6, allowBus: false, allowVan: true, fadeStart: 8, fadeEnd: 8 },
    { lat: -2.0, dir: 1, upper: true, zMin: Z_MAN_UPPER_END + 2, zMax: Z_QNS_UPPER_END - 2, count: 15, speed: 16.0, allowBus: false, allowVan: false, fadeStart: 8, fadeEnd: 8 },
    // Upper deck Manhattan-bound (-Z)
    { lat: 2.0, dir: -1, upper: true, zMin: Z_MAN_UPPER_END + 2, zMax: Z_QNS_UPPER_END - 2, count: 15, speed: 15.6, allowBus: false, allowVan: false, fadeStart: 8, fadeEnd: 8 },
    { lat: 5.4, dir: -1, upper: true, zMin: Z_MAN_UPPER_END + 2, zMax: Z_QNS_UPPER_END - 2, count: 16, speed: 14.2, allowBus: false, allowVan: true, fadeStart: 8, fadeEnd: 8 },
  ]

  const lanes: TrafficLane[] = specs.map(spec => {
    const span = spec.zMax - spec.zMin
    const yFn = spec.upper ? upperDeckY : lowerDeckY
    return {
      length: span,
      speed: spec.speed,
      count: spec.count,
      allowBus: spec.allowBus,
      allowVan: spec.allowVan,
      flowPulse: 0.11,
      waveCount: span > 1500 ? 3 : 2,
      fadeStart: spec.fadeStart,
      fadeEnd: spec.fadeEnd,
      shadowLift: 0.04,
      sample(s: number, lateral: number, out: THREE.Vector3) {
        const clamped = THREE.MathUtils.clamp(s, 0, span)
        const z = spec.dir > 0 ? spec.zMin + clamped : spec.zMax - clamped
        const pose = bridgePose(z)
        const lat = spec.lat + spec.dir * lateral
        out.set(pose.x + pose.nx * lat, yFn(z), pose.z + pose.nz * lat)
      },
    }
  })

  const bounds = new THREE.Sphere(new THREE.Vector3(-60, 40, 1100), 1450)
  return createTrafficFleet(lanes, 202659, bounds, new THREE.Vector3(0, 45, 420), shade, blueHour)
}

export function queensboro(shade: THREE.Texture, blueHour: THREE.IUniform<boolean>, scans: THREE.Texture) {
  const materials = createMaterials()
  const profile = deckProfile()
  for (const kind of ['steel','bronze','granite','road','concrete'] as const) {
    applyBridgeNight(materials[kind], kind, blueHour, profile, scans)
  }
  const batcher = new Batcher()
  const lamps: Lamp[] = []
  const curbLamps: Lamp[] = []

  buildCantileverTrusses(batcher, materials, lamps)
  buildMainTowers(batcher, materials, lamps)
  buildGranitePiers(batcher, materials, lamps)
  buildAnchorages(batcher, materials, lamps)
  buildApproaches(batcher, materials, lamps, curbLamps)
  buildDecks(batcher, materials)

  const group = new THREE.Group()
  group.name = 'QueensboroBridge'
  const structure = batcher.finish()
  structure.add(halos([...lamps,...curbLamps], blueHour))
  group.add(structure)

  const traffic = buildTraffic(shade, blueHour)
  group.add(traffic.group)

  return { group, structure, curbLamps, update: traffic.update, dispose() { profile.dispose() } }
}
