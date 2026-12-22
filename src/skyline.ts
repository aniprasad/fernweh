import * as THREE from 'three'
import { halos, type Lamp } from './lamps'

const Arch = { Brownstone: 0, Prewar: 1, Postwar: 2, MidCentury: 3, Glass: 4, LowRise: 5 } as const
type ArchId = (typeof Arch)[keyof typeof Arch]
const Top = { Roof: 0, Penthouse: 1, Mech: 2, Cooling: 3, Trim: 4, Accent: 5 } as const
type TopId = (typeof Top)[keyof typeof Top]

const SHARED_GLSL = /* glsl */ `
  uniform sampler2D shadowHeights;
  uniform bool blueHour;
  uniform float time;
  const vec3 SUN = normalize(vec3(-0.86, 0.68, -0.42));
  const vec3 EAST_FILL = normalize(vec3(0.18, 0.34, 0.92));
  const vec3 NORTH_FILL = normalize(vec3(0.94, 0.18, -0.18));
  const vec3 FOG_COL = vec3(0.906, 0.851, 0.776);

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float hash13(vec3 p) {
    p = fract(p * 0.1031); p += dot(p, p.zyx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1., 0.)), f.x), mix(hash12(i + vec2(0., 1.)), hash12(i + vec2(1., 1.)), f.x), f.y);
  }
  float pulseInt(float x, float w) { return floor(x) * w + min(fract(x), w); }
  float filteredPulse(float x, float w, float fw) {
    float f = clamp(fw * 1.25, 1e-4, 6.0), xs = x - (0.5 - 0.5 * w);
    return mix((pulseInt(xs + 0.5 * f, w) - pulseInt(xs - 0.5 * f, w)) / f, w, smoothstep(0.50, 1.02, fw));
  }
  vec3 sampleEnv(vec3 R, float sunAmt, float glintDamp) {
    if (blueHour) {
      float dusk = pow(max(0.,dot(R.xz,vec2(-.22,-.975))),3.);
      vec3 sky = mix(vec3(.20,.34,.61),vec3(.98,.58,.40),dusk*exp(-5.*max(R.y,0.)));
      return mix(vec3(.071,.10,.185),sky,smoothstep(-.035,.19,R.y));
    }
    float ry = R.y, sd = max(1e-4, dot(R, SUN)), anti = max(0.0, dot(R, -SUN));
    vec3 hor = mix(vec3(0.94, 0.85, 0.74), vec3(0.95, 0.82, 0.73), anti * 0.45);
    vec3 sky = mix(hor, vec3(0.28, 0.49, 0.78), smoothstep(0.02, 0.62, ry)) + vec3(1.06, 0.79, 0.46) * pow(sd, 5.0) * 0.46 * sunAmt;
    float az = atan(R.z, R.x), band = 0.02 + 0.05 * (0.5 + 0.5 * sin(az * 7.0 + 0.6)) * (0.45 + 0.55 * sin(az * 17.0 - 1.2));
    float cityM = (1.0 - smoothstep(band - 0.03, band + 0.04, ry)) * (1.0 - smoothstep(0.04, 0.14, ry));
    vec3 lower = mix(mix(vec3(0.30, 0.37, 0.46), vec3(0.74, 0.63, 0.50), pow(sd, 3.0) * 0.62), mix(vec3(0.32, 0.33, 0.38), vec3(0.66, 0.55, 0.44), 0.38 + 0.42 * sd), smoothstep(-0.18, -0.02, ry));
    return mix(sky, lower, cityM) + vec3(1.0, 0.90, 0.70) * (pow(sd, 26.0) * 0.50 + pow(sd, 72.0) * 0.46 * glintDamp) * sunAmt;
  }
  // The map records the height reached by shadows, not a flat stain on the
  // street. Sample outside the facade so the building cannot shade itself.
  float daylight(vec3 p, vec3 normal) {
    vec2 st = (p.xz + normal.xz * 3.1 - vec2(0.,480.)) / 4096. + .5;
    float height = 510. * textureLod(shadowHeights, st, 0.).r;
    float covered = 1. - smoothstep(.45,.50,max(abs(st.x-.5),abs(st.y-.5)));
    return 1. - covered * smoothstep(1.,8.,height - p.y);
  }
  vec3 shadeNYC(vec3 albedo, vec3 N, vec3 V, float ao, float specS, float specP, float met, float direct) {
    if (blueHour) {
      float sky = clamp(.4+.45*N.y-.23*N.z+.08*N.x,0.,1.);
      vec3 fill = mix(vec3(.117,.17,.306),vec3(.251,.376,.621),sky);
      return (albedo*fill + vec3(.015,.026,.048))*ao;
    }
    float ndl = max(0.0, dot(N, SUN)) * direct;
    vec3 amb = mix(vec3(0.43, 0.38, 0.33), vec3(0.44, 0.56, 0.74), 0.5 + 0.5 * N.y) * ao;
    amb += (vec3(0.17, 0.20, 0.26) * max(0.0, dot(N, EAST_FILL)) + vec3(0.08, 0.10, 0.15) * max(0.0, dot(N, NORTH_FILL)) + vec3(0.08, 0.06, 0.04) * max(0.0, dot(N, -SUN)) * (1.0 - abs(N.y))) * ao;
    vec3 lit = albedo * (amb * mix(vec3(.81,.85,.92),vec3(1.),direct) + vec3(1.28, 1.04, 0.77) * ndl);
    if (specS > 0.001 && ndl > 0.0) lit += mix(vec3(1.0, 0.90, 0.72), albedo + 0.16, met) * pow(max(1e-4, dot(N, normalize(SUN + V))), specP) * specS * direct;
    return lit / (1.0 + 0.18 * max(lit - vec3(0.58), vec3(0.0)));
  }
  vec3 applyFog(vec3 rgb, vec3 wPos) {
    float fd = 0.00031 * distance(cameraPosition, wPos);
    if (blueHour) {
      float west = max(0.,dot(normalize(wPos-cameraPosition).xz,vec2(-.22,-.975)));
      vec3 air = mix(vec3(.229,.301,.491),vec3(.632,.424,.532),west*west*west);
      return mix(rgb,air,1.-exp(-fd*(.46+1.15*fd)));
    }
    return mix(rgb, FOG_COL, 1.0 - exp(-fd * fd));
  }
`

const WALL_VERT = /* glsl */ `
  attribute vec4 aFace, aGrid, aMeta; varying vec3 vWorld, vNorm; varying vec4 vFace, vGrid, vMeta;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz; vNorm = normalize(mat3(modelMatrix) * normal); vFace = aFace; vGrid = aGrid; vMeta = aMeta;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

const WALL_FRAG = /* glsl */ `
  ${SHARED_GLSL}
  uniform sampler2D scans;
  varying vec3 vWorld, vNorm; varying vec4 vFace, vGrid, vMeta;

  vec3 masonryPal(float arch, float v) {
    if (arch < 0.5) return v < 2.0 ? vec3(0.42, 0.29, 0.24) : v < 4.5 ? vec3(0.51, 0.26, 0.20) : v < 6.5 ? vec3(0.60, 0.48, 0.37) : vec3(0.72, 0.66, 0.57);
    if (arch < 1.5) return v < 1.5 ? vec3(0.52, 0.27, 0.20) : v < 3.5 ? vec3(0.66, 0.52, 0.38) : v < 5.5 ? vec3(0.78, 0.72, 0.62) : vec3(0.64, 0.60, 0.54);
    if (arch < 2.5) return v < 2.5 ? vec3(0.56, 0.36, 0.27) : v < 5.0 ? vec3(0.70, 0.66, 0.60) : vec3(0.80, 0.78, 0.72);
    if (arch < 3.5) return v < 2.5 ? vec3(0.66, 0.68, 0.71) : v < 5.0 ? vec3(0.29, 0.28, 0.27) : v < 5.5 ? vec3(.62,.45,.35) : v < 6.5 ? vec3(.75,.74,.70) : vec3(.66,.58,.49);
    if (arch < 4.5) return v < 3.5 ? vec3(0.34, 0.39, 0.46) : vec3(0.25, 0.28, 0.32);
    return v < 3.5 ? vec3(0.54, 0.33, 0.25) : vec3(0.63, 0.60, 0.56);
  }
  vec3 glassTint(float v) {
    return v < 1.5 ? vec3(0.35, 0.48, 0.59) : v < 3.5 ? vec3(0.24, 0.37, 0.50) : v < 5.5 ? vec3(0.35, 0.47, 0.46) : v < 6.5 ? vec3(0.46, 0.42, 0.37) : vec3(0.29, 0.35, 0.42);
  }
  vec3 eveningRoom(vec2 uv, vec2 interior, float suite, float windowSeed, float floorSeed,
                   float building, float detail, float fade, bool office, bool lobby) {
    // Adjacent office bays switch together; apartments have separate lamps.
    // A fixed threshold per room makes even a late return or a pause repeatable.
    float chance = lobby ? .79 : office ? .41 : .405;
    chance += .22*(building-.5) + (office ? .38 : .12)*(floorSeed-.5);
    float on = smoothstep(.0,.0015,chance-suite+.16*smoothstep(0.,540.,time));
    float occupancy = mix(chance*.48,on,fade);
    float temp = fract(suite*34.3 + floorSeed*2.1);
    vec3 light = mix(vec3(1.,.554,.25),vec3(1.,.865,.644),temp);
    if (office && floorSeed > .44) light = mix(vec3(.48,.735,.97),vec3(1.,.94,.81),temp);
    float intensity = (.54+.87*fract(suite*107.3))*(.60+.4*sqrt(windowSeed));
    if (office) intensity *= mix(.38,.84,smoothstep(.09,.44,windowSeed));
    else intensity *= 1.21;
    float top = smoothstep(.44,.96,interior.y);
    float shade = 1.-smoothstep(.43,.78,abs(interior.x-.5));
    float curtain = .58+.42*smoothstep(.045,.20,abs(uv.x-fract(windowSeed*7.)));
    float lamp = exp(-12.*length(interior-vec2(fract(windowSeed*9.3),.42)));
    float ceiling = 1.-smoothstep(.017,.065,abs(interior.y-.827));
    float depth = (.61+.25*top+.22*shade)*curtain + (office ? .53*ceiling : .69*lamp);
    if (!lobby && windowSeed < .19) {
      depth *= .29+.21*step(.2,uv.y);
    }
    return vec3(.025,.043,.09) + light*occupancy*mix(office ? .67 : .91,intensity*depth,detail);
  }
  void main() {
    vec3 N = normalize(vNorm), V = normalize(cameraPosition - vWorld), T = vec3(N.z, 0.0, -N.x);
    float direct = daylight(vWorld, N);
    float ndlRaw = max(0.0, dot(N, SUN)) * direct, edgeLen = max(vFace.z, 0.2), visH = max(vFace.w, 1.0);
    float u = vFace.x * edgeLen, yRel = vFace.y * visH, yFromRoof = visH - yRel;
    float bSeed = floor(vMeta.x + 0.5), pack = floor(vMeta.y + 0.5), edgeId = floor(vMeta.z + 0.5);
    float arch = mod(pack, 8.0), variant = mod(floor(pack / 8.0 + 0.001), 8.0), flags = floor(pack / 64.0 + 0.001);
    bool isParty = mod(flags, 2.0) >= 0.5, hasStoneBase = mod(floor(flags / 2.0 + 0.001), 2.0) >= 0.5;
    bool hasBalc = mod(floor(flags / 4.0 + 0.001), 2.0) >= 0.5, hasMech = mod(floor(flags / 8.0 + 0.001), 2.0) >= 0.5;
    bool isStreet = mod(floor(flags / 16.0 + 0.001), 2.0) >= 0.5, isGlass = arch > 2.5 && arch < 4.5 && !(arch < 3.5 && variant >= 5.0);

    float nBays = max(0.0, floor(vGrid.x + 0.5)), nFloors = max(1.0, floor(vGrid.y + 0.5));
    float groundH = vGrid.z, parapetH = vGrid.w, floorH = max(0.5, visH - groundH - parapetH) / nFloors;
    float margin = isGlass ? min(0.36, edgeLen * 0.06) : min(1.05, edgeLen * 0.14);
    float bayW = nBays > 0.5 ? max(0.25, edgeLen - 2.0 * margin) / nBays : edgeLen;
    float bayCoord = (u - margin) / max(bayW, 0.25), floorCoord = (yRel - groundH) / floorH;

    // Take derivatives before diverging into individual rooms.
    float fwBay = clamp(fwidth(bayCoord), 1e-4, 6.0), fwFloor = clamp(fwidth(floorCoord), 1e-4, 6.0);
    float fwU = clamp(fwidth(u), 1e-4, 8.0), fwY = clamp(fwidth(yRel), 1e-4, 8.0);
    float winFade = 1.0 - smoothstep(0.16, 0.52, max(fwBay, fwFloor)), microFade = 1.0 - smoothstep(0.03, 0.14, max(fwU, fwY));
    float h1 = hash12(vec2(bSeed, 17.0)), h2 = hash12(vec2(bSeed, 53.0));
    float macroN = vnoise(vec2(u * 0.08 + bSeed * 0.37, yRel * 0.065)), tenantBand = vnoise(vec2(bSeed * 1.3 + edgeId * 0.35, yRel * 0.042));
    float canyonAO = mix(0.67, 1.0, smoothstep(-1.5, min(32.,.48*visH+9.), yRel));

    vec3 wallCol = masonryPal(arch, variant) * (0.93 + 0.14 * macroN);
    if (!isGlass && microFade > 0.01) {
      float cs = (arch < 1.5 && variant < 3.5 || arch > 4.5) ? 4.2 : 1.45, rowY = yRel * cs;
      float blk = (hash12(vec2(floor(u * 0.75 + floor(rowY) * 0.5), floor(rowY) + bSeed)) - 0.5) * 0.065;
      wallCol *= mix(1.0, (1.0 - 0.05 * filteredPulse(rowY, 0.08, fwY * cs)) * (1.0 + blk), microFade);
    }
    float baseTop = groundH + (visH > 24.0 ? floorH * (visH > 55.0 ? 2.0 : 1.0) : 0.0);
    if (hasStoneBase && yRel < baseTop + 0.45) {
      wallCol = mix(wallCol, mix(vec3(0.80, 0.75, 0.66), vec3(0.71, 0.67, 0.60), h1) * (0.95 + 0.10 * macroN), 1.0 - smoothstep(-max(0.16, fwY), max(0.16, fwY), yRel - baseTop));
      wallCol *= mix(1.0, 1.08 + 0.08 * ndlRaw, (1.0 - smoothstep(0.06, max(0.24, fwY * 1.4), abs(yRel - baseTop))) * 0.75);
      canyonAO *= mix(1.0, 0.80, 1.0 - smoothstep(0.0, max(0.32, fwY * 1.5), abs(yRel - baseTop + 0.20)));
    }
    if (yRel < 0.60) {
      wallCol = mix(wallCol, mix(vec3(0.26, 0.25, 0.24), wallCol * 0.55, 0.35) * (0.90 + 0.12 * macroN), 1.0 - smoothstep(-0.15, max(0.55, fwY), yRel));
      canyonAO *= mix(0.66, 1.0, smoothstep(-3.8, 0.4, yRel));
    }
    float corniceAO = 1.0;
    if (yFromRoof < parapetH + 1.2) {
      corniceAO = mix(1.0, 0.62, (1.0 - smoothstep(0.0, max(0.55, fwY * 1.4), abs(yFromRoof - parapetH - 0.16))) * (isGlass ? 0.38 : 0.92));
      wallCol = mix(wallCol, arch < 0.5 ? vec3(0.27, 0.24, 0.22) : isGlass ? wallCol * 0.80 : vec3(0.79, 0.75, 0.68), (1.0 - smoothstep(0.14, max(0.40, fwY * 1.3), yFromRoof)) * 0.86);
    }

    float ao = canyonAO * corniceAO, glassMask = 0.0; vec3 glassCol = vec3(0.0);
    // Grime follows the reveals and runs down from the coping. Filter the
    // fine aggregate before a brick is smaller than the passenger's pixel.
    if (!isGlass && winFade > 0.) {
      vec2 face = vec2(u, yFromRoof) + vec2(h1,h2)*18.9;
      float grain = textureLod(scans,face/5.21,log2(1.+196.*max(fwU,fwY))).b-.5;
      float drip = textureLod(scans,face/vec2(9.,48.),log2(1.+114.*fwU)).r-.5;
      float edge = 1.-smoothstep(.0,1.6,min(u,edgeLen-u));
      float age = smoothstep(.52,4.,yFromRoof)*(1.-smoothstep(5.,19.,yFromRoof));
      wallCol *= 1. + winFade*(.52*grain+.22*drip-.114*edge-.41*age*max(0.,drip+.05));
    }
    bool inMain = yRel >= groundH && yRel < visH - parapetH && nBays >= 0.5 && u >= margin && u <= edgeLen - margin;
    bool inGround = yRel >= 0.55 && yRel < groundH && groundH >= 2.6 && nBays >= 0.5 && u >= margin && u <= edgeLen - margin && !isParty;
    float mechY = groundH + floor(nFloors * (0.48 + 0.18 * h2)) * floorH, mechBand = 0.0;
    if (hasMech && inMain && nFloors >= 16.0) {
      float mw = max(0.15, fwY * 1.2);
      mechBand = smoothstep(mechY - mw, mechY + mw, yRel) * (1.0 - smoothstep(mechY + floorH * 1.4 - mw, mechY + floorH * 1.4 + mw, yRel));
      if (isGlass) mechBand = max(mechBand, smoothstep(visH - parapetH - floorH * 1.15 - mw, visH - parapetH - floorH * 1.15 + mw, yRel));
    }

    if (mechBand > 0.5) {
      float pier = filteredPulse(bayCoord, 0.86, fwBay);
      wallCol = mix(wallCol * 0.9, mix(vec3(0.13, 0.14, 0.17), vec3(0.31, 0.34, 0.38), filteredPulse(floorCoord * 6.5, 0.50, fwFloor * 6.5) * 0.65), pier * mechBand);
      ao *= mix(1.0, 0.72, pier * mechBand);
    } else if (inMain || inGround) {
      float fIdx = inGround ? -1.0 : floor(floorCoord), bIdx = floor(bayCoord);
      float fy = inGround ? clamp((yRel - 0.55) / max(groundH - 0.95, 1.0), 0.0, 1.0) : fract(floorCoord), fx = fract(bayCoord);
      float winW = arch < 0.5 ? 0.46 : arch < 1.5 ? 0.49 : arch < 2.5 ? 0.64 : arch < 3.5 ? (variant < 4.0 ? 0.82 : 0.70) : arch < 4.5 ? 0.89 : 0.56;
      float winH = arch < 0.5 ? 0.60 : arch < 1.5 ? 0.60 : arch < 2.5 ? 0.52 : arch < 3.5 ? (variant < 4.0 ? 0.58 : 0.50) : arch < 4.5 ? (variant < 4.0 ? 0.78 : 0.68) : 0.52;
      float winShift = arch < 2.5 ? 0.04 : arch < 4.5 ? 0.01 : 0.03;
      if (inGround) { winW = isGlass ? 0.84 : (isStreet ? 0.74 : 0.46); winH = isGlass ? 0.82 : (isStreet ? 0.72 : 0.52); winShift = -0.02; }

      float grp = h1 < 0.5 ? 2.0 : 3.0;
      float pilaster = (!inGround && !isParty && nBays >= 5.0 && (arch > 0.5 && arch < 2.5 || (arch > 2.5 && arch < 3.5 && variant >= 5.0))) ? filteredPulse(bayCoord / grp + 0.5 / grp, 0.14, fwBay / grp) : 0.0;
      wallCol *= mix(1.0, 1.05 + 0.05 * ndlRaw, pilaster * 0.7);
      if (arch > 0.5 && arch < 1.5 && variant >= 3.5 && !inGround) wallCol *= mix(0.85, 1.06, 1.0 - filteredPulse(bayCoord, winW + 0.08, fwBay)) * (1.0 + 0.08 * filteredPulse(floorCoord / 6.0, 0.05, fwFloor / 6.0));
      else if (isGlass && !inGround) wallCol = mix(wallCol, glassTint(variant) * (arch > 3.5 ? 0.58 : 0.50), (1.0 - filteredPulse(floorCoord - winShift, winH + 0.04, fwFloor)) * 0.80);

      float balc = (hasBalc && !inGround && !isParty) ? filteredPulse(bayCoord / 3.0 + h1, 0.31, fwBay / 3.0) : 0.0;
      if (balc > 0.01) {
        float slab = filteredPulse(floorCoord, 0.12, fwFloor);
        ao *= mix(1.0, 0.50, balc * (1.0 - slab));
        wallCol = mix(mix(wallCol, vec3(0.73, 0.71, 0.66), slab * balc * 0.85), vec3(0.25, 0.28, 0.33), filteredPulse(floorCoord - 0.22, 0.28, fwFloor) * balc * 0.62);
      }

      float wx = filteredPulse(bayCoord, winW, fwBay) * (1.0 - pilaster * 0.85);
      float wy = inGround ? (smoothstep(0.08, 0.14, fy) * (1.0 - smoothstep(0.08 + winH, 0.14 + winH, fy))) : filteredPulse(floorCoord - winShift, winH, fwFloor);
      float keep = 1.0;
      if (isParty && !inGround) { keep = mix(0.14, step(0.78, hash13(vec3(bSeed, bIdx * 3.0 + edgeId, fIdx))), winFade); wx = filteredPulse(bayCoord, 0.34, fwBay); wy = filteredPulse(floorCoord, 0.44, fwFloor); }
      float openM = wx * wy * keep * (1.0 - mechBand);

      if (!isGlass && winFade > 0.01 && keep > 0.4 && !inGround) {
        float fW = filteredPulse(bayCoord, min(0.95, winW + 0.10), fwBay), sw = max(0.035, fwFloor * 1.15), sillY = 0.5 + winShift - 0.5 * winH, lintY = 0.5 + winShift + 0.5 * winH;
        wallCol = mix(wallCol, arch < 0.5 ? wallCol * (1.20 + 0.10 * ndlRaw) : vec3(0.81, 0.76, 0.68), max(fW * (1.0 - smoothstep(0.015, sw, abs(fy - sillY + 0.028))), fW * (1.0 - smoothstep(0.018, sw * 1.2, abs(fy - lintY - 0.032))) * 0.85) * winFade * 0.88);
        ao *= mix(1.0, 0.72, fW * (1.0 - smoothstep(0.0, sw * 1.4, abs(fy - sillY + 0.078))) * winFade);
        if (arch > 0.5 && arch < 2.5 && hash13(vec3(bSeed, bIdx, fIdx + 7.0)) < 0.36) wallCol = mix(wallCol, vec3(0.21, 0.22, 0.24), filteredPulse(bayCoord, winW * 0.46, fwBay) * (1.0 - smoothstep(0.01, sw, abs(fy - sillY + 0.108))) * winFade * 0.82);
      }
      if (inGround && isStreet && !isGlass) { float fwG = max(0.04, fwY / max(groundH, 1.0)); wallCol = mix(wallCol, vec3(0.17, 0.17, 0.19), smoothstep(0.76, 0.76 + fwG, fy) * (1.0 - smoothstep(0.92, 0.92 + fwG, fy)) * 0.86); }

      if (openM > 0.005) {
        float suiteLen = isGlass ? 3.5 : 1.0, suiteFade = 1.0 - smoothstep(0.24, 0.68, max(fwBay / suiteLen, fwFloor));
        float rSuite = hash13(vec3(bSeed, floor(bIdx / suiteLen) + edgeId * 13.0, fIdx + 11.0)), rWin = hash13(vec3(bSeed, bIdx + edgeId * 29.0, fIdx + 37.0));
        float gx = clamp((fx - 0.5) / max(winW, 0.1) + 0.5, 0.0, 1.0), gy = clamp((fy - (0.5 + winShift)) / max(winH, 0.1) + 0.5, 0.0, 1.0);
        vec3 inR = vec3(dot(-V, T), -V.y, max(0.30, dot(V, N))); vec2 iuv = vec2(gx, gy) + (inR.xy / inR.z) * (isGlass ? 0.55 : 0.42);
        float reveal = isGlass ? 1.0 : mix(1.0, 0.48 + 0.52 * smoothstep(0.0, 0.16, 1.0 - gy) * smoothstep(0.0, 0.14, dot(T, SUN) > 0.0 ? (1.0 - gx) : gx), winFade);
        vec2 tilt = (vec2(rWin, fract(rWin * 17.3)) - 0.5) * 2.0 * (isGlass ? 0.020 : 0.010) * winFade;
        vec3 Ng = normalize(N + T * tilt.x + vec3(0.0, tilt.y, 0.0)), R = reflect(-V, Ng);
        float fres = mix(arch > 3.5 ? 0.24 : (isGlass ? 0.19 : 0.11), 0.90, pow(max(1e-4, 1.0 - clamp(dot(Ng, V), 0.0, 1.0)), 3.5));
        vec3 env = sampleEnv(R, 0.58 + 0.42 * ndlRaw, winFade) * mix(vec3(1.0), (isGlass ? glassTint(variant) : vec3(0.76, 0.82, 0.86)) * 1.45, isGlass ? 0.52 : 0.20) * mix(0.92 + 0.16 * tenantBand, 1.0, winFade);
        vec3 pane;
        if (blueHour) {
          float floorSeed = hash13(vec3(bSeed,edgeId,fIdx));
          vec3 inside = eveningRoom(vec2(gx,gy),iuv,rSuite,rWin,floorSeed,h1,winFade,suiteFade,isGlass,inGround);
          pane = mix(inside,env,fres*(isGlass ? .85 : .66))*mix(.89,1.,reveal);
        } else {
          float litT = inGround ? 0.34 : isGlass ? 0.17 : 0.12, macroLit = smoothstep(0.64, 0.90, tenantBand) * (isGlass ? 0.20 : 0.10);
          float isLit = mix(macroLit, max(step(1.0 - litT, rSuite) * suiteFade * mix(0.65, step(0.18, rWin), winFade), step(1.0 - litT * 0.65, rWin) * winFade * 0.72), max(suiteFade, winFade));
          vec3 darkRoom = mix(vec3(0.06, 0.075, 0.10), vec3(0.14, 0.17, 0.20), smoothstep(0.45, 0.95, iuv.y) * (0.4 + 0.6 * mix(tenantBand, rWin, winFade)));
          vec3 warmCol = isGlass ? mix(vec3(0.98, 0.85, 0.64), vec3(1.04, 0.75, 0.42), mix(tenantBand, fract(rSuite * 7.3), suiteFade)) : mix(vec3(1.04, 0.73, 0.38), vec3(0.96, 0.62, 0.31), mix(tenantBand, fract(rWin * 5.7), winFade));
          vec3 room = mix(darkRoom, warmCol * mix(0.84, 0.68 + 0.32 * smoothstep(0.15, 0.85, iuv.y) * (1.0 - 0.35 * abs(iuv.x - 0.5)), winFade) * (0.68 + 0.42 * (1.0 - ndlRaw)), isLit);
          float bf = fract(rWin * 11.7);
          if (!inGround && bf < 0.44 && winFade > 0.03) { float bh = 1.0 - (0.22 + bf * 1.15); room = mix(room, mix(vec3(0.56, 0.55, 0.52), vec3(0.79, 0.74, 0.65), ndlRaw) * (0.50 + 0.42 * ndlRaw + 0.35 * isLit), smoothstep(bh - max(0.04, fwFloor), bh + max(0.04, fwFloor), gy) * winFade * 0.76); }
          else if (isGlass) room *= 0.82 + 0.36 * tenantBand;
          // Sunlit glass should still show the neighbouring street rather
          // than reading as the bank of lit rooms we see at blue hour.
          room *= 1.-isLit*(inGround ? .23 : .43);
          pane = mix(room,env,min(.94,fres+.12*winFade))*reveal;
        }

        float mulM = 0.0;
        if (winFade > 0.02) {
          float mwX = max(0.03, fwBay * 1.2), mwY = max(0.03, fwFloor * 1.2);
          mulM = isGlass ? (1.0 - smoothstep(0.008, mwX, abs(gx - 0.5))) * winFade * 0.62
               : inGround ? 0.0 : clamp(max(max(1.0 - smoothstep(0.012, mwY, abs(gy - 0.52)), winW > 0.56 ? (1.0 - smoothstep(0.012, mwX, abs(gx - 0.5))) : 0.0), (1.0 - smoothstep(0.015, max(mwX, mwY) * 1.4, min(min(gx, 1.0 - gx), min(gy, 1.0 - gy)))) * 0.85) * winFade, 0.0, 1.0);
        }
        vec3 mulCol = isGlass ? wallCol * 0.74 : (arch < 0.5 || variant > 5.5) ? vec3(0.18, 0.18, 0.19) : vec3(0.86, 0.83, 0.78);
        glassCol = mix(pane, shadeNYC(mulCol, N, V, ao, 0.08, 22.0, isGlass ? 0.5 : 0.0, direct), mulM);
        glassMask = openM * (1.0 - 0.22 * balc);
      }
    }
    vec3 cladding = shadeNYC(wallCol, N, V, ao, isGlass ? .28 : .06, isGlass ? 46. : 22., isGlass ? .58 : 0., direct);
    if (blueHour) {
      float street = (1.-smoothstep(0.,11.,abs(yRel-2.))) * (.52+.48*macroN);
      cladding += vec3(.144,.061,.017)*street;
      if (visH>72. && h1>.62 && !isGlass) {
        float crown = 1.-smoothstep(.08,5.,abs(yFromRoof-parapetH));
        cladding += vec3(.69,.371,.152)*crown*wallCol*(.52+.48*tenantBand);
      }
    }
    gl_FragColor = vec4(applyFog(mix(cladding, glassCol, glassMask), vWorld), 1.0);
  }
`

const TOPS_VERT = /* glsl */ `
  attribute vec4 aTUV, aTMeta; varying vec3 vWorld, vNorm; varying vec4 vTUV, vTMeta;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz; vNorm = normalize(mat3(modelMatrix) * normal); vTUV = aTUV; vTMeta = aTMeta;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

const TOPS_FRAG = /* glsl */ `
  ${SHARED_GLSL}
  uniform sampler2D scans;
  varying vec3 vWorld, vNorm; varying vec4 vTUV, vTMeta;
  void main() {
    vec3 N = normalize(vNorm), V = normalize(cameraPosition - vWorld);
    float kind = floor(vTMeta.x + 0.5), seed = floor(vTMeta.y + 0.5), tint = floor(vTMeta.z + 0.5);
    bool isTop = N.y > 0.65;
    vec2 uv = vTUV.xy, wh = max(vTUV.zw, vec2(0.2));
    float fwU = clamp(fwidth(uv.x), 1e-4, 6.0), fwV = clamp(fwidth(uv.y), 1e-4, 6.0), fwM = max(fwU, fwV);
    float micro = 1.0 - smoothstep(0.06, 0.35, fwM), macro = vnoise(uv * (kind < 0.5 ? 0.09 : 0.4) + vec2(seed * 0.31, seed * 0.17));
    vec3 col = vec3(0.55); float ao = 1.0, specS = 0.08, specP = 22.0, met = 0.08;

    if (kind < 0.5) {
      float stain = smoothstep(0.32, 0.78, vnoise(uv * 0.16 + vec2(19.3, seed * 0.43)));
      if (tint < 0.5) { col = mix(vec3(0.24, 0.24, 0.25), vec3(0.34, 0.33, 0.32), macro) * (1.0 - 0.12 * filteredPulse(uv.x / 1.15, 0.07, fwU / 1.15) * micro); specS = 0.15; specP = 32.0; }
      else if (tint < 1.5) { col = mix(mix(vec3(0.46, 0.47, 0.48), vec3(0.62, 0.61, 0.59), macro), vec3(0.30, 0.30, 0.31), stain * 0.42); specS = 0.24; specP = 38.0; met = 0.38; }
      else if (tint < 2.5) col = mix(vec3(0.58, 0.57, 0.54), vec3(0.68, 0.66, 0.62), macro) * mix(1.0, 0.88, stain * 0.55);
      else if (tint < 3.5) { col = mix(vec3(0.43, 0.41, 0.38), vec3(0.54, 0.51, 0.46), macro) * (0.92 + 0.16 * vnoise(uv * 0.75 + vec2(seed)) * micro); specS = 0.04; specP = 14.0; }
      else if (tint < 4.5) col = mix(vec3(0.47, 0.33, 0.27), vec3(0.56, 0.41, 0.33), macro) * (1.0 - 0.10 * max(filteredPulse(uv.x * 1.4, 0.08, fwU * 1.4), filteredPulse(uv.y * 1.4, 0.08, fwV * 1.4)) * micro);
      else { vec2 ed = wh * 0.5 - abs(uv); col = mix(mix(vec3(0.32, 0.37, 0.25), vec3(0.41, 0.44, 0.29), macro), vec3(0.58, 0.56, 0.52), 1.0 - smoothstep(1.2, 2.0, min(ed.x, ed.y))); specS = 0.04; specP = 14.0; }
      vec2 ed = wh * 0.5 - abs(uv); float dE = min(ed.x, ed.y), eW = max(0.50, fwM * 1.4);
      float grit = textureLod(scans,vWorld.xz/11.3,log2(1.+91.*fwM)).r-.5;
      col *= 1.+.61*grit*(1.-smoothstep(.14,.84,fwM));
      col = mix(col, vec3(0.65, 0.63, 0.59), (1.0 - smoothstep(0.24, eW, dE)) * 0.70);
      ao = 0.96 * mix(1.0, 0.76, (1.0 - smoothstep(eW, max(1.45, eW * 2.0), dE)) * smoothstep(0.24, eW, dE));
    } else if (kind < 1.5) {
      if (isTop) col = mix(mix(vec3(0.30, 0.30, 0.31), vec3(0.42, 0.41, 0.39), macro), vec3(0.66, 0.64, 0.60), (1.0 - smoothstep(0.14, 0.28, min(min(uv.x, wh.x - uv.x), min(uv.y, wh.y - uv.y)))) * 0.8);
      else { col = (tint < 1.5 ? vec3(0.50, 0.30, 0.24) : tint < 3.5 ? vec3(0.64, 0.57, 0.48) : vec3(0.67, 0.65, 0.61)) * (0.92 + 0.15 * macro); ao = mix(0.76, 1.0, smoothstep(0.0, 0.7, uv.y)); if (wh.x > 2.2 && wh.y > 2.2 && abs(uv.x - wh.x * 0.5) < 0.52 && uv.y < 2.05) col = mix(col, vec3(0.22, 0.23, 0.25), 0.82); }
    } else if (kind < 2.5) {
      vec3 b = tint < 2.5 ? vec3(0.38, 0.41, 0.45) : tint < 5.5 ? vec3(0.54, 0.53, 0.50) : vec3(0.28, 0.30, 0.33);
      col = isTop ? mix(vec3(0.44, 0.45, 0.46), vec3(0.56, 0.56, 0.55), macro) : mix(mix(b * 0.46, b * 1.12, filteredPulse(uv.y * 3.8, 0.52, fwV * 3.8) * 0.65), b * 1.18, filteredPulse(uv.x * 0.45, 0.12, fwU * 0.45) * 0.75);
      specS = 0.24; specP = 40.0; met = 0.45;
    } else if (kind < 3.5) {
      col = isTop ? mix(vec3(0.62, 0.63, 0.64), vec3(0.14, 0.15, 0.17), 1.0 - smoothstep(0.26, 0.34, length((uv - 0.5 * wh) / max(0.2, min(wh.x, wh.y)))))
                  : mix(vec3(0.60, 0.61, 0.62), vec3(0.24, 0.25, 0.27) * (0.7 + 0.5 * filteredPulse(uv.y * 5.0, 0.50, fwV * 5.0)), smoothstep(0.18, 0.26, uv.x / wh.x) * smoothstep(0.18, 0.26, 1.0 - uv.x / wh.x) * smoothstep(0.18, 0.26, uv.y / wh.y) * smoothstep(0.18, 0.26, 1.0 - uv.y / wh.y) * 0.85);
      specS = 0.26; specP = 42.0; met = 0.52;
    } else if (kind < 4.5) {
      if (tint < 4.0) { col = (tint < 1.5 ? vec3(0.28, 0.25, 0.23) : tint < 2.5 ? vec3(0.55, 0.36, 0.28) : vec3(0.74, 0.70, 0.64)) * (0.94 + 0.12 * macro); if (N.y < -0.5) { col *= 0.58; ao = 0.65; } }
      else { float at = tint - 4.0; vec3 fab = at < 1.0 ? vec3(0.14, 0.26, 0.19) : at < 2.0 ? vec3(0.38, 0.15, 0.16) : at < 3.0 ? vec3(0.18, 0.20, 0.24) : vec3(0.24, 0.21, 0.18); col = mix(fab, fab * 1.30 + vec3(0.05), filteredPulse(uv.x * 1.6, 0.16, fwU * 1.6) * 0.35); if (N.y < -0.5) { col *= 0.55; ao = 0.7; } specS = 0.04; specP = 14.0; met = 0.0; }
    } else {
      if (tint > 5.5) { col = vec3(0.72, 0.73, 0.75); specS = 0.38; specP = 58.0; met = 0.72; }
      else if (isTop && tint > 2.5) { gl_FragColor = vec4(applyFog(sampleEnv(reflect(-V, N), 0.85, 0.8) * 0.68 + vec3(0.12, 0.14, 0.16), vWorld), 1.0); return; }
      else col = mix(vec3(0.45, 0.29, 0.24), vec3(0.28, 0.27, 0.26), isTop ? 0.85 : 0.0) * (0.92 + 0.14 * macro);
    }
    gl_FragColor = vec4(applyFog(shadeNYC(col, N, V, ao, specS, specP, met, daylight(vWorld,N)), vWorld), 1.0);
  }
`

const TOWER_VERT = /* glsl */ `
  attribute vec3 aPart; attribute vec2 aInst; varying vec3 vWorld, vNorm, vPart; varying vec2 vInst;
  void main() {
    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vWorld = wp.xyz; vNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); vPart = aPart; vInst = aInst;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

const TOWER_FRAG = /* glsl */ `
  ${SHARED_GLSL}
  varying vec3 vWorld, vNorm, vPart; varying vec2 vInst;
  void main() {
    vec3 N = normalize(vNorm), V = normalize(cameraPosition - vWorld);
    float part = floor(vPart.x + 0.5), seed = vInst.x, w = vInst.y;
    vec3 col; float ao = 1.0, specS = 0.06, specP = 20.0, met = 0.0;
    if (part < 0.5) { col = vec3(0.16, 0.16, 0.17); specS = 0.18; specP = 32.0; met = 0.55; ao = 0.86; }
    else if (part < 1.5) {
      float vy = vPart.y, ang = vPart.z, hc = pow(max(0.001, vy), 0.72) * 8.5;
      col = mix(vec3(0.56, 0.39, 0.27), vec3(0.42, 0.37, 0.32), w) * (1.0 + (hash12(vec2(floor(ang * 26.0), seed)) - 0.5) * 0.12) * (1.0 - 0.18 * filteredPulse(ang * 26.0, 0.14, clamp(fwidth(ang * 26.0), 1e-4, 6.0)));
      col = mix(col, vec3(0.15, 0.14, 0.14), filteredPulse(hc, 0.14, clamp(fwidth(hc), 1e-4, 6.0)) * 0.88);
      ao = mix(0.84, 1.0, smoothstep(0.0, 0.15, vy)) * mix(0.76, 1.0, smoothstep(0.0, 0.12, 1.0 - vy));
    } else { col = mix(vec3(0.28, 0.27, 0.26), vec3(0.43, 0.41, 0.38), w * 0.8); specS = 0.18; specP = 34.0; met = 0.35; }
    gl_FragColor = vec4(applyFog(shadeNYC(col, N, V, ao, specS, specP, met, daylight(vWorld,N)), vWorld), 1.0);
  }
`

function hashNum(x: number, y: number, z: number): number {
  let px = (x * 0.1031) % 1; if (px < 0) px += 1
  let py = (y * 0.1031) % 1; if (py < 0) py += 1
  let pz = (z * 0.1031) % 1; if (pz < 0) pz += 1
  const d = px * (py + 33.33) + py * (pz + 33.33) + pz * (px + 33.33)
  const v = (px + py + 2 * d) * (pz + d)
  return v - Math.floor(v)
}

function buildWaterTowerProto(): THREE.BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], part: number[] = [], idx: number[] = []
  const segs = 12, r = 1.62, yLeg = 2.05, yTop = 5.45, yCap = 6.75
  const addV = (x: number, y: number, z: number, nx: number, ny: number, nz: number, p0: number, p1: number, p2: number) => {
    const k = pos.length / 3; pos.push(x, y, z); nrm.push(nx, ny, nz); part.push(p0, p1, p2); return k
  }
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1)
    const v0 = addV(c0 * r, yLeg, s0 * r, c0, 0, s0, 1, 0, i / segs), v1 = addV(c0 * r, yTop, s0 * r, c0, 0, s0, 1, 1, i / segs)
    const v2 = addV(c1 * r, yTop, s1 * r, c1, 0, s1, 1, 1, (i + 1) / segs), v3 = addV(c1 * r, yLeg, s1 * r, c1, 0, s1, 1, 0, (i + 1) / segs)
    idx.push(v0, v1, v2, v0, v2, v3)
    const rC = r * 1.13, am = 0.5 * (a0 + a1), sl = Math.hypot(yCap - yTop, rC), nr = (yCap - yTop) / sl, ny = rC / sl
    idx.push(addV(c0 * rC, yTop - 0.06, s0 * rC, c0 * nr, ny, s0 * nr, 2, 0, 0), addV(0, yCap, 0, Math.cos(am) * nr, ny, Math.sin(am) * nr, 2, 1, 0), addV(c1 * rC, yTop - 0.06, s1 * rC, c1 * nr, ny, s1 * nr, 2, 0, 0))
    idx.push(addV(0, yLeg, 0, 0, -1, 0, 0, 0, 0), addV(c0 * r * 1.05, yLeg, s0 * r * 1.05, 0, -1, 0, 0, 0, 0), addV(c1 * r * 1.05, yLeg, s1 * r * 1.05, 0, -1, 0, 0, 0, 0))
  }
  for (let l = 0; l < 4; l++) {
    const a = (l * 0.5 + 0.25) * Math.PI, bx = Math.cos(a) * 1.38, bz = Math.sin(a) * 1.38, tx = Math.cos(a) * 1.12, tz = Math.sin(a) * 1.12
    for (let s = 0; s < 3; s++) {
      const k0 = (s / 3) * Math.PI * 2, k1 = ((s + 1) / 3) * Math.PI * 2, nx = Math.cos(0.5 * (k0 + k1)), nz = Math.sin(0.5 * (k0 + k1))
      const v0 = addV(bx + Math.cos(k0) * 0.13, -0.2, bz + Math.sin(k0) * 0.13, nx, 0, nz, 0, 0, 0), v1 = addV(tx + Math.cos(k0) * 0.13, yLeg + 0.05, tz + Math.sin(k0) * 0.13, nx, 0, nz, 0, 1, 0)
      const v2 = addV(tx + Math.cos(k1) * 0.13, yLeg + 0.05, tz + Math.sin(k1) * 0.13, nx, 0, nz, 0, 1, 0), v3 = addV(bx + Math.cos(k1) * 0.13, -0.2, bz + Math.sin(k1) * 0.13, nx, 0, nz, 0, 0, 0)
      idx.push(v0, v1, v2, v0, v2, v3)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 3)); geo.setIndex(idx)
  return geo
}

function minEdgeDist(pts: Float32Array, n: number, px: number, pz: number): number {
  let minD2 = Infinity
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = pts[i * 2], az = pts[i * 2 + 1], dx = pts[j * 2] - ax, dz = pts[j * 2 + 1] - az
    const l2 = dx * dx + dz * dz, t = l2 > 1e-8 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0
    const d2 = (px - ax - dx * t) ** 2 + (pz - az - dz * t) ** 2
    if (d2 < minD2) minD2 = d2
  }
  return Math.sqrt(minD2)
}

function triangulateRoof(pts: Float32Array, n: number): { tris: number[]; convex: boolean } {
  if (n === 3) return { tris: [0, 2, 1], convex: true }
  let reflex = -1, rCount = 0
  for (let i = 0; i < n; i++) {
    const p = ((i - 1 + n) % n) * 2, c = i * 2, q = ((i + 1) % n) * 2
    if ((pts[c] - pts[p]) * (pts[q + 1] - pts[c + 1]) - (pts[c + 1] - pts[p + 1]) * (pts[q] - pts[c]) < -1e-4) { reflex = i; rCount++ }
  }
  if (n === 4) {
    if (rCount === 1) { const a = reflex; return { tris: [a, (a + 2) & 3, (a + 1) & 3, a, (a + 3) & 3, (a + 2) & 3], convex: false } }
    const d02 = Math.hypot(pts[4] - pts[0], pts[5] - pts[1]), d13 = Math.hypot(pts[6] - pts[2], pts[7] - pts[3])
    return { tris: d02 <= d13 ? [0, 2, 1, 0, 3, 2] : [1, 3, 2, 1, 0, 3], convex: rCount === 0 }
  }
  if (rCount === 0) { const tris: number[] = []; for (let i = 1; i < n - 1; i++) tris.push(0, i + 1, i); return { tris, convex: true } }
  const contour: THREE.Vector2[] = []
  for (let i = 0; i < n; i++) contour.push(new THREE.Vector2(pts[i * 2], -pts[i * 2 + 1]))
  const tris: number[] = []
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, [])) {
    const ax = pts[a * 2], az = pts[a * 2 + 1], upY = (pts[b * 2 + 1] - az) * (pts[c * 2] - ax) - (pts[b * 2] - ax) * (pts[c * 2 + 1] - az)
    tris.push(a, upY >= 0 ? b : c, upY >= 0 ? c : b)
  }
  return { tris, convex: false }
}

function classify(year: number, visH: number, area: number, lenShort: number, cz: number, seed: number) {
  const h1 = hashNum(seed, 3, 11), h2 = hashNum(seed, 7, 29), h3 = hashNum(seed, 13, 47)
  const onRI = cz >= 810 && cz <= 1110, inQueens = cz > 1220
  let arch: ArchId
  if (year > 0) {
    if (year <= 1938 && visH < 23 && area < 540) arch = Arch.Brownstone
    else if (year <= 1945) arch = Arch.Prewar
    else if (area >= 1650 && visH >= 15 && visH <= 112 && h2 < 0.62) arch = Arch.MidCentury
    else if (year >= 1988 && (visH >= 34 || (area >= 580 && visH >= 22))) arch = Arch.Glass
    else if (year >= 1950 && year <= 1987 && (visH >= 56 || (area >= 950 && !onRI && h1 < 0.58))) arch = Arch.MidCentury
    else if (visH < 17 && (inQueens || area > 420 || h1 < 0.42)) arch = Arch.LowRise
    else arch = Arch.Postwar
  } else {
    if (visH < 15 && (inQueens || h1 < 0.45)) arch = Arch.LowRise
    else if (visH < 22 && lenShort < 14 && area < 360) arch = Arch.Brownstone
    else if (visH >= 85) arch = h1 < 0.50 ? Arch.Glass : h1 < 0.80 ? Arch.MidCentury : Arch.Prewar
    else if (visH >= 44) arch = onRI ? Arch.Postwar : h1 < 0.32 ? Arch.Glass : h1 < 0.60 ? Arch.MidCentury : Arch.Postwar
    else arch = onRI ? Arch.Postwar : (h1 < 0.52 ? Arch.Prewar : Arch.Postwar)
  }
  let variant = Math.floor(hashNum(seed, 19, 61) * 8) & 7
  if (arch === Arch.Prewar && visH >= 24 && area >= 420 && h1 > 0.45) variant = 4 + (variant & 3)
  else if (arch === Arch.MidCentury && area >= 1650 && visH <= 112 && h3 < .62) variant = 5 + (variant % 3)
  else if (onRI && arch === Arch.Postwar) variant = h2 < 0.55 ? 3 : 1
  const flags = ((arch === Arch.Prewar && visH >= 18 && h2 < 0.78) ? 2 : 0) | ((arch === Arch.Postwar && visH >= 24 && (onRI || h3 < 0.56)) ? 4 : 0) | ((visH >= 64 && (arch === Arch.MidCentury || arch === Arch.Glass || arch === Arch.Prewar)) ? 8 : 0)
  return { arch, variant, flags }
}

export function skyline(buffer: ArrayBuffer, shadowHeights: THREE.Texture, time: THREE.IUniform<number>,
  blueHour: THREE.IUniform<boolean>, scans: THREE.Texture): THREE.Object3D {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength === 0 || (buffer.byteLength & 1) !== 0) {
    throw new Error('Invalid NYC skyline buffer: empty or odd byte length.')
  }
  const count16 = buffer.byteLength >> 1
  const littleEndian = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1
  let raw: Int16Array
  if (littleEndian) raw = new Int16Array(buffer)
  else {
    raw = new Int16Array(count16)
    const dv = new DataView(buffer)
    for (let i = 0; i < count16; i++) raw[i] = dv.getInt16(i * 2, true)
  }

  const wPos: number[] = [], wNrm: number[] = [], wFace: number[] = [], wGrid: number[] = [], wMeta: number[] = [], wIdx: number[] = []
  const tPos: number[] = [], tNrm: number[] = [], tUV: number[] = [], tMeta: number[] = [], tIdx: number[] = []
  const towerMats: THREE.Matrix4[] = [], towerSeeds: number[] = []
  const beacons: Lamp[] = []
  let midDetailBudget = 24000, crownBudget = 16000, off = 0, bCount = 0

  const pushTopQuad = (
    ax: number, ay: number, az: number, ua: number, va: number, bx: number, by: number, bz: number, ub: number, vb: number,
    cx0: number, cy0: number, cz0: number, uc: number, vc: number, dx: number, dy: number, dz: number, ud: number, vd: number,
    nx: number, ny: number, nz: number, w: number, h: number, kind: TopId, seed: number, tint: number,
  ) => {
    const k = tPos.length / 3
    tPos.push(ax, ay, az, bx, by, bz, cx0, cy0, cz0, dx, dy, dz); tNrm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz)
    tUV.push(ua, va, w, h, ub, vb, w, h, uc, vc, w, h, ud, vd, w, h); tMeta.push(kind, seed, tint, 0, kind, seed, tint, 0, kind, seed, tint, 0, kind, seed, tint, 0)
    tIdx.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }

  const pushTopBox = (bx: number, bz: number, axX: number, axZ: number, hx: number, hz: number, y0: number, y1: number, kind: TopId, seed: number, tint: number, skipBack = false, withBot = false) => {
    const azX = -axZ, azZ = axX, wx = hx * 2, wz = hz * 2, h = y1 - y0
    const c0x = bx - axX * hx - azX * hz, c0z = bz - axZ * hx - azZ * hz, c1x = bx + axX * hx - azX * hz, c1z = bz + axZ * hx - azZ * hz
    const c2x = bx + axX * hx + azX * hz, c2z = bz + axZ * hx + azZ * hz, c3x = bx - axX * hx + azX * hz, c3z = bz - axZ * hx + azZ * hz
    pushTopQuad(c0x, y0, c0z, 0, 0, c0x, y1, c0z, 0, h, c1x, y1, c1z, wx, h, c1x, y0, c1z, wx, 0, -azX, 0, -azZ, wx, h, kind, seed, tint)
    pushTopQuad(c1x, y0, c1z, 0, 0, c1x, y1, c1z, 0, h, c2x, y1, c2z, wz, h, c2x, y0, c2z, wz, 0, axX, 0, axZ, wz, h, kind, seed, tint)
    if (!skipBack) pushTopQuad(c2x, y0, c2z, 0, 0, c2x, y1, c2z, 0, h, c3x, y1, c3z, wx, h, c3x, y0, c3z, wx, 0, azX, 0, azZ, wx, h, kind, seed, tint)
    pushTopQuad(c3x, y0, c3z, 0, 0, c3x, y1, c3z, 0, h, c0x, y1, c0z, wz, h, c0x, y0, c0z, wz, 0, -axX, 0, -axZ, wz, h, kind, seed, tint)
    pushTopQuad(c0x, y1, c0z, 0, 0, c3x, y1, c3z, 0, wz, c2x, y1, c2z, wx, wz, c1x, y1, c1z, wx, 0, 0, 1, 0, wx, wz, kind, seed, tint)
    if (withBot) pushTopQuad(c0x, y0, c0z, 0, 0, c1x, y0, c1z, wx, 0, c2x, y0, c2z, wx, wz, c3x, y0, c3z, 0, wz, 0, -1, 0, wx, wz, kind, seed, tint)
  }

  while (off < raw.length) {
    if (off + 4 > raw.length) throw new Error('Truncated NYC skyline record header.')
    const n = raw[off], bottom = raw[off + 1] * 0.1, roof = raw[off + 2] * 0.1, year = raw[off + 3]
    if (n < 3) throw new Error(`Invalid NYC skyline polygon vertex count: ${n}.`)
    if (off + 4 + n * 2 > raw.length) throw new Error('Truncated NYC skyline polygon vertices.')
    if (roof <= bottom) throw new Error('Invalid NYC skyline building height.')
    const visH = roof - bottom

    let area2 = 0
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; area2 += raw[off + 4 + i * 2] * raw[off + 4 + j * 2 + 1] - raw[off + 4 + j * 2] * raw[off + 4 + i * 2 + 1] }
    const pts = new Float32Array(n * 2)
    if (area2 >= 0) for (let i = 0; i < n * 2; i++) pts[i] = raw[off + 4 + i] * 0.1
    else { for (let i = 0; i < n; i++) { pts[i * 2] = raw[off + 4 + (n - 1 - i) * 2] * 0.1; pts[i * 2 + 1] = raw[off + 4 + (n - 1 - i) * 2 + 1] * 0.1 } area2 = -area2 }
    off += 4 + n * 2
    const area = area2 * 0.005
    if (area <= 0) throw new Error('Degenerate zero-area NYC skyline polygon.')

    let cx = 0, cz = 0, bestLen = 0, axX = 1, axZ = 0
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, x0 = pts[i * 2], z0 = pts[i * 2 + 1], x1 = pts[j * 2], z1 = pts[j * 2 + 1], cr = x0 * z1 - x1 * z0, l = Math.hypot(x1 - x0, z1 - z0)
      cx += (x0 + x1) * cr; cz += (z0 + z1) * cr
      if (l > bestLen) { bestLen = l; axX = (x1 - x0) / l; axZ = (z1 - z0) / l }
    }
    cx /= 6 * area; cz /= 6 * area

    let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity
    for (let i = 0; i < n; i++) {
      const dx = pts[i * 2] - cx, dz = pts[i * 2 + 1] - cz, pu = dx * axX + dz * axZ, pv = -dx * axZ + dz * axX
      if (pu < uMin) uMin = pu; if (pu > uMax) uMax = pu; if (pv < vMin) vMin = pv; if (pv > vMax) vMax = pv
    }
    let spanU = uMax - uMin, spanV = vMax - vMin, uMid = 0.5 * (uMin + uMax), vMid = 0.5 * (vMin + vMax)
    if (spanV > spanU) { const tx = axX; axX = -axZ; axZ = tx; const ts = spanU; spanU = spanV; spanV = ts; const tm = uMid; uMid = vMid; vMid = -tm }
    const lenLong = spanU, lenShort = spanV

    const { tris: roofTris, convex } = triangulateRoof(pts, n)
    if (roofTris.length < 3) throw new Error('Failed to triangulate NYC skyline footprint.')
    bCount++

    const distRoute = Math.hypot(cx + 5.4, cz < 0 ? -cz : cz > 957 ? cz - 957 : 0)
    const seed = Math.floor(hashNum(Math.round(cx * 2), Math.round(cz * 2), Math.round(roof * 2)) * 4095)
    if (roof > 122 && seed % 4 === 0 && distRoute < 1600) {
      beacons.push([pts[0], roof+1.4, pts[1], 0xff3924, .22, 1.28])
    }
    const { arch, variant, flags } = classify(year, visH, area, lenShort, cz, seed)
    const isGlass = arch === Arch.Glass || (arch === Arch.MidCentury && variant < 5)
    const skirt = Math.min(5.8, Math.max(3.8, 3.8 + Math.min(lenLong, 48) * 0.04)), ySkirt = bottom - skirt
    const baseFH = arch === Arch.Brownstone ? 3.35 : arch === Arch.Prewar ? 3.28 : arch === Arch.Postwar ? 3.00 : arch === Arch.MidCentury ? 3.90 : arch === Arch.Glass ? 3.70 : 3.55
    const parapetH = visH < 7 ? 0.45 : isGlass ? 0.95 : 1.02
    const groundH = visH < 6.5 ? 0 : isGlass ? Math.min(visH * 0.35, 6.2) : arch === Arch.Prewar && visH > 26 ? Math.min(visH * 0.32, 5.2) : Math.min(visH * 0.36, 4.0)
    const nFloors = Math.max(1, Math.round(Math.max(0.5, visH - groundH - parapetH) / (baseFH * (0.96 + hashNum(seed, 31, 5) * 0.08))))
    const targetBayW = arch === Arch.Brownstone ? 2.45 : arch === Arch.Prewar ? 2.90 : arch === Arch.Postwar ? 3.30 : arch === Arch.MidCentury ? 2.45 : arch === Arch.Glass ? 2.05 : 3.20
    const isNarrowRow = arch === Arch.Brownstone && lenShort < 10.2 && lenLong > lenShort * 1.5
    const toRX = -5.4 - cx, toRZ = Math.max(0, Math.min(957, cz)) - cz, toRL = Math.hypot(toRX, toRZ) || 1
    let frontEdge = -1, bestFront = -1e9

    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, x0 = pts[i * 2], z0 = pts[i * 2 + 1], x1 = pts[j * 2], z1 = pts[j * 2 + 1], dx = x1 - x0, dz = z1 - z0, edgeLen = Math.hypot(dx, dz)
      if (edgeLen < 0.05) continue
      const nx = dz / edgeLen, nz = -dx / edgeLen, party = isNarrowRow && edgeLen > lenShort * 1.32, street = !party && edgeLen >= Math.min(6.5, lenShort * 0.85)
      if (street) { const sc = edgeLen * 0.08 + ((nx * toRX + nz * toRZ) / toRL) * 4.0; if (sc > bestFront) { bestFront = sc; frontEdge = i } }
      const margin = isGlass ? Math.min(0.36, edgeLen * 0.06) : Math.min(1.05, edgeLen * 0.14)
      const nBays = edgeLen - 2 * margin < 1.35 ? 0 : Math.max(1, Math.round((edgeLen - 2 * margin) / targetBayW))
      const packed = arch + variant * 8 + (flags | (party ? 1 : 0) | (street ? 16 : 0)) * 64, vBot = -skirt / visH, k = wPos.length / 3
      wPos.push(x0, ySkirt, z0, x0, roof, z0, x1, roof, z1, x1, ySkirt, z1); wNrm.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz)
      wFace.push(0, vBot, edgeLen, visH, 0, 1, edgeLen, visH, 1, 1, edgeLen, visH, 1, vBot, edgeLen, visH)
      wGrid.push(nBays, nFloors, groundH, parapetH, nBays, nFloors, groundH, parapetH, nBays, nFloors, groundH, parapetH, nBays, nFloors, groundH, parapetH)
      wMeta.push(seed, packed, i & 65535, 0, seed, packed, i & 65535, 0, seed, packed, i & 65535, 0, seed, packed, i & 65535, 0)
      wIdx.push(k, k + 1, k + 2, k, k + 2, k + 3)
    }

    const hRoof = hashNum(seed, 41, 73)
    const roofStyle = arch === Arch.Glass ? (hRoof < 0.14 ? 5 : hRoof < 0.72 ? 2 : 3) : arch === Arch.MidCentury ? (hRoof < 0.56 ? 2 : 3)
      : arch === Arch.Postwar ? (hRoof < 0.36 ? 3 : hRoof < 0.66 ? 1 : hRoof < 0.80 ? 4 : 0) : (hRoof < 0.44 ? 0 : hRoof < 0.78 ? 1 : hRoof < 0.90 ? 3 : 4)
    const rBase = tPos.length / 3
    for (let i = 0; i < n; i++) {
      const rx = pts[i * 2], rz = pts[i * 2 + 1]
      tPos.push(rx, roof, rz); tNrm.push(0, 1, 0)
      tUV.push((rx - cx) * axX + (rz - cz) * axZ - uMid, -(rx - cx) * axZ + (rz - cz) * axX - vMid, lenLong, lenShort)
      tMeta.push(Top.Roof, seed, roofStyle, 0)
    }
    for (let t = 0; t < roofTris.length; t++) tIdx.push(rBase + roofTris[t])

    if (distRoute < 420 || (visH >= 60 && distRoute < 2200)) {
      const spots: { x: number; z: number; clr: number }[] = []
      for (let t = 0; t < roofTris.length; t += 3) {
        const a = roofTris[t] * 2, b2 = roofTris[t + 1] * 2, c = roofTris[t + 2] * 2
        const sx = (pts[a] + pts[b2] + pts[c]) / 3, sz = (pts[a + 1] + pts[b2 + 1] + pts[c + 1]) / 3, clr = minEdgeDist(pts, n, sx, sz)
        if (clr > 1.2) spots.push({ x: sx, z: sz, clr })
      }
      if (convex && n === 4 && lenLong > 8) {
        for (const [w0, w1, w2, w3] of [[0.42, 0.42, 0.08, 0.08], [0.08, 0.08, 0.42, 0.42], [0.42, 0.08, 0.08, 0.42], [0.08, 0.42, 0.42, 0.08]]) {
          const sx = pts[0] * w0 + pts[2] * w1 + pts[4] * w2 + pts[6] * w3, sz = pts[1] * w0 + pts[3] * w1 + pts[5] * w2 + pts[7] * w3, clr = minEdgeDist(pts, n, sx, sz)
          if (clr > 1.2) spots.push({ x: sx, z: sz, clr })
        }
      }
      spots.sort((a, c) => c.clr - a.clr)
      const primary = spots[0], secondary = spots.find(s => primary && Math.hypot(s.x - primary.x, s.z - primary.z) > Math.max(3.6, primary.clr * 0.65))
      const h1 = hashNum(seed, 59, 97), h2 = hashNum(seed, 71, 113)

      if (primary) {
        if (visH >= 60 && distRoute < 2200 && primary.clr >= 3.0 && crownBudget >= 10) {
          const sc = 0.42 + h1 * 0.24, ch = Math.min(14.0, Math.max(4.2, visH * (0.045 + h2 * 0.045)))
          pushTopBox(primary.x, primary.z, axX, axZ, Math.min(primary.clr * 0.64, lenLong * 0.34 * sc), Math.min(primary.clr * 0.56, lenShort * 0.34 * sc), roof, roof + ch, isGlass ? Top.Mech : Top.Penthouse, seed, variant)
          crownBudget -= 10
          if (visH >= 140 && crownBudget >= 10 && (h1 < 0.26 || (year > 0 && year <= 1940 && visH > 180))) { pushTopBox(primary.x, primary.z, axX, axZ, 0.65, 0.65, roof + ch, roof + ch + 16 + h2 * 18, Top.Accent, seed, 6); crownBudget -= 10 }
        } else if (distRoute < 420 && visH >= 9 && (distRoute < 220 || midDetailBudget >= 10)) {
          if (arch === Arch.Brownstone && distRoute < 280) {
            if (h1 < 0.72 && primary.clr >= 1.55) {
              const ox = axX * (h2 - 0.5) * Math.min(primary.clr * 0.6, 2.2), oz = axZ * (h2 - 0.5) * Math.min(primary.clr * 0.6, 2.2), clr = minEdgeDist(pts, n, primary.x + ox, primary.z + oz)
              if (clr >= 1.35) { pushTopBox(primary.x + ox, primary.z + oz, axX, axZ, Math.min(clr * 0.55, 1.55), Math.min(clr * 0.48, 1.25), roof, roof + 2.1 + h2 * 0.65, Top.Penthouse, seed, 1); if (distRoute >= 220) midDetailBudget -= 10 }
            }
            if (secondary && secondary.clr >= 1.25 && h2 < 0.62) {
              if (h1 < 0.50) pushTopBox(secondary.x, secondary.z, axX, axZ, 0.68, 0.92, roof, roof + 0.38, Top.Accent, seed, 4)
              else pushTopBox(secondary.x, secondary.z, axX, axZ, 0.38, 0.52, roof, roof + 1.5 + h1 * 0.8, Top.Accent, seed, 1)
            }
          } else if (h1 < 0.76 && primary.clr >= 2.2) {
            pushTopBox(primary.x, primary.z, axX, axZ, Math.min(primary.clr * 0.56, 2.1 + h1 * 4.2), Math.min(primary.clr * 0.48, 1.7 + h2 * 3.2), roof, roof + 2.6 + (visH > 30 ? 2.4 : 0.9) * h2, isGlass || h2 > 0.60 ? Top.Mech : Top.Penthouse, seed, variant)
            if (distRoute >= 220) midDetailBudget -= 10
          }
          if (secondary && secondary.clr >= 1.7 && distRoute < 320 && h2 < 0.58 && arch !== Arch.Brownstone && (distRoute < 220 || midDetailBudget >= 10)) {
            pushTopBox(secondary.x, secondary.z, axX, axZ, Math.min(secondary.clr * 0.48, 1.1 + h1 * 1.3), Math.min(secondary.clr * 0.45, 0.9 + h2 * 1.0), roof, roof + 1.35 + h1 * 1.25, Top.Cooling, seed, variant)
            if (distRoute >= 220) midDetailBudget -= 10
          }
        }
        const wt = secondary && secondary.clr >= 2.35 ? secondary : (primary.clr >= 2.6 ? primary : null)
        if (wt && towerMats.length < 185 && distRoute < 420 && visH >= 16 && visH <= 105 && arch !== Arch.Glass && arch !== Arch.LowRise && (arch !== Arch.Brownstone || (visH >= 19 && area >= 220)) && hashNum(seed, 89, 131) < (distRoute < 210 ? 0.46 : 0.25)) {
          const sc = 0.84 + hashNum(seed, 97, 151) * 0.32, ox = wt === primary ? axX * Math.min(primary.clr * 0.32, 2.2) : 0, oz = wt === primary ? axZ * Math.min(primary.clr * 0.32, 2.2) : 0
          if (minEdgeDist(pts, n, wt.x + ox, wt.z + oz) > 1.85 * sc) {
            towerMats.push(new THREE.Matrix4().compose(new THREE.Vector3(wt.x + ox, roof, wt.z + oz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), hashNum(seed, 103, 173) * Math.PI * 2), new THREE.Vector3(sc, sc, sc)))
            towerSeeds.push(seed, hashNum(seed, 107, 191))
          }
        }
      }

      if (distRoute < 210 && frontEdge >= 0) {
        const j = (frontEdge + 1) % n, x0 = pts[frontEdge * 2], z0 = pts[frontEdge * 2 + 1], x1 = pts[j * 2], z1 = pts[j * 2 + 1]
        const dx = x1 - x0, dz = z1 - z0, fl = Math.hypot(dx, dz), ux = dx / fl, uz = dz / fl, nx = uz, nz = -ux, mx = 0.5 * (x0 + x1), mz = 0.5 * (z0 + z1)
        if ((arch === Arch.Brownstone || arch === Arch.Prewar) && fl >= 4.2 && visH >= 9) {
          const over = arch === Arch.Brownstone ? 0.44 : 0.38
          pushTopBox(mx + nx * (0.01 + over * 0.5), mz + nz * (0.01 + over * 0.5), ux, uz, fl * 0.502, over * 0.5, roof - 0.44, roof + 0.08, Top.Trim, seed, arch === Arch.Brownstone ? 1 : 3, true, true)
        }
        if (distRoute < 165 && groundH >= 3.4 && fl >= 7.2 && Math.abs(mx + 5.4) > 14 && hashNum(seed, 113, 211) < 0.34) {
          pushTopBox(mx + nx * 0.74, mz + nz * 0.74, ux, uz, Math.min(fl * 0.54, 4.0 + hashNum(seed, 127, 223) * 4.4) * 0.5, 0.72, bottom + 3.05, bottom + 3.40, Top.Trim, seed, 4 + (variant & 3), true, true)
        }
      }
    }
  }
  if (bCount === 0 || !wIdx.length) throw new Error('NYC skyline buffer contained no valid buildings.')

  const group = new THREE.Group(); group.name = 'skyline'
  const uniforms = { shadowHeights: { value: shadowHeights }, time, blueHour, scans: { value: scans } }
  const wGeo = new THREE.BufferGeometry()
  wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3)); wGeo.setAttribute('normal', new THREE.Float32BufferAttribute(wNrm, 3))
  wGeo.setAttribute('aFace', new THREE.Float32BufferAttribute(wFace, 4)); wGeo.setAttribute('aGrid', new THREE.Float32BufferAttribute(wGrid, 4))
  wGeo.setAttribute('aMeta', new THREE.Uint16BufferAttribute(wMeta, 4)); wGeo.setIndex(wIdx); wGeo.computeBoundingSphere()
  const walls = new THREE.Mesh(wGeo, new THREE.ShaderMaterial({ uniforms, vertexShader: WALL_VERT, fragmentShader: WALL_FRAG }))
  walls.name = 'skyline-walls'; group.add(walls)

  const tGeo = new THREE.BufferGeometry()
  tGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3)); tGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tNrm, 3))
  tGeo.setAttribute('aTUV', new THREE.Float32BufferAttribute(tUV, 4)); tGeo.setAttribute('aTMeta', new THREE.Uint16BufferAttribute(tMeta, 4))
  tGeo.setIndex(tIdx); tGeo.computeBoundingSphere()
  const tops = new THREE.Mesh(tGeo, new THREE.ShaderMaterial({ uniforms, vertexShader: TOPS_VERT, fragmentShader: TOPS_FRAG }))
  tops.name = 'skyline-tops'; group.add(tops)

  if (towerMats.length) {
    const pGeo = buildWaterTowerProto()
    pGeo.setAttribute('aInst', new THREE.InstancedBufferAttribute(new Float32Array(towerSeeds), 2))
    const inst = new THREE.InstancedMesh(pGeo, new THREE.ShaderMaterial({ uniforms, vertexShader: TOWER_VERT, fragmentShader: TOWER_FRAG }), towerMats.length)
    for (let i = 0; i < towerMats.length; i++) inst.setMatrixAt(i, towerMats[i])
    inst.instanceMatrix.needsUpdate = true; inst.computeBoundingSphere(); inst.name = 'skyline-water-towers'; group.add(inst)
  }
  group.add(halos(beacons, blueHour))
  return group
}
