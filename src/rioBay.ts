import * as THREE from 'three'
import { sceneryFiles } from './assets'
import { MAX_WAKES, RIO_SWELL, rioBayFleet } from './rioBayBoats'
import { buildCoastField, type CoastField } from './rioBayCoast'
import { rioHazeGlsl, type RioLight } from './rioLight'
import { waterMirror } from './tidalWater'

const RIO_ATMOSPHERE = `
  ${rioHazeGlsl}
  uniform float time;
  uniform sampler2D skyMap;

  vec2 rioSkyUV(vec3 dir) {
    // Keep clouds on the sky, not attached to the descending sun.
    float sunU = atan(-.26, -.86) / 6.2831853;
    // A moving cloud base above the sea breeze. Keep a separate solar disk
    // and a fixed geographic horizon, including during a long station wait.
    float drift = .125*sin(.021*time)+.046*sin(.032*time);
    vec3 ray = normalize(dir+vec3(.89,0.,-.45)*drift*max(0.,dir.y));
    float u = atan(ray.z, ray.x) / 6.2831853 + (.595 - sunU);
    u += .000142*time;
    float v = 1. - asin(clamp(ray.y, 0., 1.)) * .6366198;
    return vec2(u, v);
  }

  vec3 gradeRioSky(vec3 dir, vec3 photo) {
    float h = max(0., dir.y);
    float facing = max(0., dot(dir, sunDir));

    // Separate photographic cumulus clouds from clear sky and relight for Rio late afternoon.
    float cloudMask = smoothstep(-.16, .06, photo.r - photo.b);
    float cloudBody = smoothstep(.34, .95, photo.g);

    // Rich subtropical cobalt zenith softening toward luminous coastal azure.
    vec3 zenithBlue = mix(vec3(.18, .365, .615), vec3(.45, .64, .815), exp(-h * 2.6));
    vec3 photoBlue = photo * vec3(.90, 1.05, 1.08) + vec3(.01, .03, .035);
    vec3 clearSky = mix(zenithBlue, photoBlue, .62);

    // Warm golden-cream sunlit cloud tops, soft violet-blue shaded undersides, silver lining near sun.
    vec3 cloudShadow = mix(vec3(.53, .60, .70), vec3(.70, .66, .66), pow(facing, 2.5));
    vec3 cloudLit = mix(vec3(.96, .91, .82), vec3(1.0, .90, .73), pow(facing, 3.0));
    vec3 cloudColor = mix(cloudShadow, cloudLit, cloudBody);
    // Softly tamp down the original baked midday sun spot high in sky.webp so only the true Rio sun shines.
    float oldSpot = smoothstep(.88, 1.0, photo.r) * smoothstep(.56, .74, h);
    cloudColor = mix(cloudColor, vec3(.95, .89, .80), oldSpot * .65);
    cloudColor += vec3(.22, .14, .06) * pow(facing, 6.0) * cloudBody;

    vec3 sky = mix(clearSky, cloudColor, cloudMask);

    // Late-afternoon golden Mie forward scatter and crisp solar corona at the true sun direction.
    vec3 warmGold = vec3(1.0, .85, .61);
    sky = mix(sky, warmGold, .28 * pow(facing, 7.5));
    sky += vec3(.34, .22, .10) * pow(facing, 34.);
    sky += vec3(.78, .62, .38) * pow(facing, 640.);

    // Soft shoulder rolloff so solar glow stays natural in display space.
    vec3 roll = .89 + .11 * (1. - exp(-max(vec3(0.), sky - .89) / .11));
    sky = mix(sky, roll, step(vec3(.89), sky));

    float mist = 1. - exp(-h * 7.15);
    vec3 horizon = rioHorizon(dir);
    sky = mix(horizon, sky, mist);
    if (gold > 0.) {
      float west = westward(dir);
      float glow = pow(west,3.4);
      float accent = exp(-h*5.2);
      vec3 high = mix(vec3(.132,.311,.57),vec3(.055,.107,.288),dusk);
      high = mix(high,vec3(.015,.037,.11),night);
      vec3 middle = mix(vec3(.40,.55,.74),vec3(.91,.56,.39),glow);
      middle = mix(middle,mix(vec3(.242,.271,.56),vec3(.674,.29,.429),glow),dusk);
      middle = mix(middle,vec3(.073,.12,.27),night);
      vec3 air = mix(high,middle,exp(-h*2.85));
      air = mix(air,horizon,exp(-h*10.));
      float thickness = smoothstep(.35,.91,photo.r);
      float rim = smoothstep(.74,.985,photo.g);
      vec3 vapor = air*vec3(.55,.52,.62) + vec3(.125,.124,.18)*thickness;
      vapor += vec3(1.,.42,.135)*(.23+.77*glow)*(.28+.72*rim)*(.21+.79*accent);
      vapor = mix(vapor,air*vec3(.46,.51,.74),night);
      air = mix(air,vapor,cloudMask*smoothstep(.018,.143,h)*.86);
      air += solarGlow(dir)-grazingGlow(dir)*exp(-h*10.);
      sky = mix(sky,air,gold);
      float disk = 1.-smoothstep(.0051,.0078,length(dir-sunDir));
      float hot = exp(-length(dir-sunDir)*54.);
      sky += (disk*vec3(1.2,1.,.83) + hot*vec3(.49,.24,.11))*smoothstep(-.009,.001,sunDir.y);
    }
    return min(sky,vec3(1.));
  }
`

function createSkyDome(skyMap: THREE.Texture, time: THREE.IUniform<number>, light: RioLight) {
  skyMap.wrapS = THREE.RepeatWrapping
  skyMap.wrapT = THREE.ClampToEdgeWrapping
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1, 40, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { skyMap: { value: skyMap }, time, ...light },
      vertexShader: `
        varying vec3 ray;
        void main() {
          ray = position;
          gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww;
        }`,
      fragmentShader: `
        ${RIO_ATMOSPHERE}
        varying vec3 ray;
        void main() {
          vec3 dir = normalize(ray);
          if (dir.y <= 0.) {
            gl_FragColor = vec4(rioHorizon(dir), 1.);
            return;
          }
          vec2 uv = rioSkyUV(dir);
          // Prevent mipmap seam across the atan2 wrap boundary.
          vec2 dx = dFdx(uv), dy = dFdy(uv);
          dx.x -= round(dx.x);
          dy.x -= round(dy.x);
          vec3 photo = textureGrad(skyMap, uv, dx, dy).rgb;
          gl_FragColor = vec4(gradeRioSky(dir, photo), 1.);
        }`,
    }),
  )
  dome.name = 'Rio sky'
  dome.renderOrder = 10
  dome.frustumCulled = false
  return dome
}

function createBayWater(
  skyMap: THREE.Texture,
  waves: THREE.Texture,
  streaks: THREE.Texture,
  swash: THREE.Texture,
  coast: CoastField,
  time: THREE.IUniform<number>,
  light: RioLight,
  mirror: ReturnType<typeof waterMirror>,
  wakePosDir: THREE.Vector4[],
  wakeParams: THREE.Vector4[],
) {
  waves.wrapS = waves.wrapT = THREE.RepeatWrapping
  streaks.wrapS = streaks.wrapT = THREE.RepeatWrapping

  // Polar exponential ring centered beneath cameraPosition.xz, reaching ~28 km
  // (well past the 19 km horizon blend, safely inside camera.far = 36 km).
  const geometry = new THREE.RingGeometry(0, 1, 144, 128).rotateX(-Math.PI / 2)
  const material = new THREE.ShaderMaterial({
    uniforms: {
      time,
      ...light, ...mirror.uniforms,
      skyMap: { value: skyMap },
      waves: { value: waves },
      streaks: { value: streaks },
      swash: { value: swash },
      coastMap: { value: coast.texture },
      coastBounds: { value: coast.bounds },
      swell: { value: RIO_SWELL },
      wakePosDir: { value: wakePosDir },
      wakeParams: { value: wakeParams },
    },
    defines: {
      SWELLS: RIO_SWELL.length,
      MAX_WAKES,
    },
    vertexShader: `
      uniform vec4 swell[SWELLS];
      uniform sampler2D coastMap;
      uniform vec4 coastBounds;
      uniform float time;
      varying vec3 world;

      void main() {
        float u = length(position.xz);
        float r = 14. * (exp(7.6 * u) - 1.);
        vec2 p = cameraPosition.xz + position.xz * r / max(.0005, u);

        // Gently damp swell near shorelines so beaches never Z-fight and beyond 1.8 km
        // so coarse outer rings never alias against wave crests.
        vec2 cuv = (p - coastBounds.xy) * coastBounds.zw;
        float inside = step(0., cuv.x) * step(cuv.x, 1.) * step(0., cuv.y) * step(cuv.y, 1.);
        float shoreD = mix(1., texture2D(coastMap, clamp(cuv, .002, .998)).r, inside);
        float shoreCalm = smoothstep(.04, .25, shoreD);
        float farCalm = 1. - smoothstep(900., 1850., r);
        float ringStep = .062 * (14. + r);

        float height = 0.;
        for (int i = 0; i < SWELLS; i++) {
          vec4 w = swell[i];
          float phase = dot(w.xy, p) - w.z * time + 1.9 * float(i);
          float nyq = 1. - smoothstep(.65, 2.0, length(w.xy) * ringStep);
          height += w.w * sin(phase) * nyq;
        }
        height *= shoreCalm * farCalm;
        world = vec3(p.x, height, p.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: `
      ${RIO_ATMOSPHERE}
      uniform sampler2D waves, streaks, coastMap, swash;
      uniform vec4 coastBounds;
      uniform vec4 swell[SWELLS];
      uniform vec4 wakePosDir[MAX_WAKES];
      uniform vec4 wakeParams[MAX_WAKES];
      uniform sampler2D reflected, depthMap;
      uniform vec2 depthScale;
      uniform mat4 projected;
      varying vec3 world;

      vec3 reflectSky(vec3 reflDir, float blur) {
        vec3 d = normalize(vec3(reflDir.x, max(.004, reflDir.y), reflDir.z));
        vec2 uv = rioSkyUV(d);
        vec3 photo = textureLod(skyMap, uv, blur).rgb;
        return gradeRioSky(d, photo);
      }

      // At the shoreline the reflected path is very short. Farther out
      // the same wave slope can stretch a single lit window into a ribbon.
      vec3 reflectedCity(vec3 sky, vec3 eye, vec3 n, float blur, vec2 chop) {
        vec4 point = projected * vec4(world.x,0.,world.z,1.);
        vec2 screen = point.xy / max(.001,point.w);
        vec2 uv = screen*.5+.5;
        float z = textureLod(depthMap,uv,0.).x;
        float path = clamp(1.-point.w*(depthScale.x + z*depthScale.y),0.,1.);
        vec4 turn = projected*vec4(reflect(-eye,n)-reflect(-eye,vec3(0.,1.,0.)),0.);
        vec2 shift = turn.xy-screen*turn.w;
        shift *= (.078+.44*path)/(1.+3.*length(shift));
        // Even after individual waves shrink below a pixel, their angular
        // spread breaks up the reflected skyline. The mirror clears to
        // transparent black, so filtered coverage stays attached to land.
        shift = shift*vec2(.53,1.68) + chop*vec2(.014,.078)*(.35+.65*path);
        vec2 bent = clamp(uv+shift,.002,.998);
        vec4 detail = textureLod(reflected,bent,.54*blur+.46);
        vec4 spread = textureLod(reflected,bent,blur+1.69);
        vec4 wall = mix(detail,spread,.58);
        vec3 result = sky*(1.-wall.a)+wall.rgb;
        return mix(sky,result,.68) + lampPower*(detail.rgb*detail.rgb*1.86+spread.rgb*.4);
      }

      // Curved Kelvin V-wake + foaming prop wash for motorboats and sailing sloops.
      void applyWake(
        vec2 p,
        vec4 pd,
        vec4 wp,
        float foamNoise,
        float span,
        inout vec2 slope,
        inout float foam,
        inout float hullAO,
        inout vec2 vessel
      ) {
        float intensity = wp.z;
        if (intensity <= .001) return;
        vec2 rel = p - pd.xy;
        float maxR = 265. * wp.x;
        if (dot(rel, rel) > maxR * maxR) return;

        vec2 fwd = pd.zw;
        vec2 across = vec2(-fwd.y, fwd.x);
        float lScale = wp.x;
        float wScale = wp.y;
        float kappa = wp.w;

        // The geography reflection is cached while the player stands still.
        // Project moving hulls separately, using the same slopes as the wake.
        if (dot(rel,rel) < 13000.*lScale*lScale) {
          vec3 eye = normalize(cameraPosition-world);
          float height = lScale>2. ? 12. : lScale>1. ? 5.8 : lScale<.5 ? 9.5 : 2.42;
          vec2 toEye = eye.xz/max(.063,eye.y);
          float reach = clamp(dot(rel,toEye)/max(.01,dot(toEye,toEye)),0.,height);
          vec2 hit = rel-reach*(toEye+2.7*slope);
          vec2 edge = abs(vec2(dot(hit,across),dot(hit,fwd)))-vec2(3.4*wScale,10.1*lScale);
          float value = 1.-smoothstep(-.25,1.64+span*.35,max(edge.x,edge.y));
          float reflected = value*(.34+.38*foamNoise)*(1.-smoothstep(.6,7.6,span));
          vessel = max(vessel,reflected*vec2(1.,smoothstep(.28,.81,reach/height)));
        }

        float back = 11. * lScale - dot(rel, fwd);
        if (back < -9. * lScale || back > 250. * lScale) return;

        float t = max(0., back);
        // Bend wake centerline gently along curved vessel trajectory.
        // A Taylor approximation of the track is only local. Stop the
        // trail before a tight turn would fold it through the foreshore.
        float turning = 1.-smoothstep(.58,1.27,abs(kappa)*t);
        intensity *= turning;
        float lateral = dot(rel, across) - .5 * kappa * t * t;
        float side = abs(lateral);
        float arm = 2.6 * wScale + .315 * t + .38 * sqrt(t * wScale);
        if (side > arm + 24. * wScale) return;

        float wakeFade = smoothstep(-2. * lScale, 5. * lScale, back)
                       * (1. - smoothstep(68. * lScale, 245. * lScale, t));
        float drift = (foamNoise - .5) * (1.8 * wScale + .055 * t);
        float fringe = side - arm;

        // Primary and secondary Kelvin V-wave foam crests + wave slope.
        float bandW = 1.35 * wScale + .046 * t;
        float vCrest = 1. - smoothstep(.05, bandW, abs(fringe + drift));
        vCrest += .52 * (1. - smoothstep(.05, bandW * .88, abs(fringe + drift + 2.4 * wScale + .035 * t)));
        float vWave = sin((fringe / max(.4, wScale)) * 2.1 + drift) * exp(-abs(fringe) / (6.5 * wScale + .05 * t));
        float waveVis = 1. - smoothstep(1.2, 4.5, span);
        slope += wakeFade * intensity * .115 * vWave * waveVis * (across * sign(lateral) + .32 * fwd);

        // Turbulent white prop wash along the stern centerline.
        float washHalf = (2.65 + .038 * t) * wScale;
        float washCore = 1. - smoothstep(washHalf * .32, washHalf + abs(drift) * .55, side);
        washCore *= smoothstep(1. * lScale, 7. * lScale, t)
                  * (1. - smoothstep(46. * lScale, 195. * lScale, t));

        // Bow splash collar right around hull bow/sides.
        float bowFoam = 1. - smoothstep(.3 * wScale, 2.5 * wScale, abs(side - 2.3 * wScale + drift * .35));
        bowFoam *= smoothstep(-2. * lScale, 4. * lScale, back) * (1. - smoothstep(15. * lScale, 26. * lScale, t));

        float frothy = clamp(.56 + (foamNoise - .5) * 1.05 + .16 * vWave, .18, 1.);
        float distFade = 1. - smoothstep(4.5, 19., span);
        float cover = (vCrest * .82 * wakeFade + washCore * 1.08 + bowFoam * .78) * intensity * frothy * distFade;
        foam = max(foam, clamp(cover, 0., .95));

        // Subtle dark contact shadow under the hull so boats sit anchored in the water.
        float hull = max(side - 3.6 * wScale, abs(back - 10.5 * lScale) - 10.5 * lScale);
        hullAO *= mix(.45, 1., smoothstep(-1.5 * wScale, 4. * wScale, hull));
      }

      void main() {
        vec2 p = world.xz;
        vec3 delta = world - cameraPosition;
        float range = length(delta);
        vec3 eye = -delta / max(.01, range);
        float span = max(length(dFdx(p)), length(dFdy(p)));

        // Sample baked coastline distance, depth, cliff proximity, and soft terrain shadow.
        vec2 cuv = (p - coastBounds.xy) * coastBounds.zw;
        vec2 edgeMask = smoothstep(vec2(0.), vec2(.045), cuv) * smoothstep(vec2(0.), vec2(.045), 1. - cuv);
        float inCoast = edgeMask.x * edgeMask.y;
        vec4 cData = texture2D(coastMap, clamp(cuv, .002, .998));
        float shoreDist = mix(1., cData.r, inCoast);
        vec2 tideline = p/3072.+.5;
        float fineShore = texture2D(swash,tideline).r * (127.5/520.);
        float fineCoverage = 1.-smoothstep(.45,.499,max(abs(tideline.x-.5),abs(tideline.y-.5)));
        shoreDist = mix(shoreDist,fineShore,fineCoverage*(1.-smoothstep(.137,.24,fineShore)));
        float depth = mix(1., cData.g, inCoast);
        float cliff = mix(0., cData.b, inCoast);
        float sunLit = mix(1., cData.a, inCoast);
        sunLit = mix(sunLit,sunlightAt(district(p).r),gold)*cloudSun(world);

        // Large-scale organic gusts and elongated Rio SE->NW sea-breeze wind streaks.
        // Incommensurate scales and rotations completely suppress tiling across 20+ km.
        const mat2 breezeRot = mat2(.848, -.530, .530, .848);
        const mat2 gustRot = mat2(.755, .656, -.656, .755);
        vec2 macroGustUV = (gustRot * p - vec2(4.2, 1.4) * time) / 1680.;
        vec3 macroGust = texture2D(streaks, macroGustUV).rgb;
        vec3 ultraMacro = texture2D(streaks, (p + vec2(.7, -.4) * time) / 4950. + .37).rgb;

        // Domain-warped wind-streak ribbons: calm glassy slicks alternating with ruffled breeze lanes.
        vec2 streakCoord = breezeRot * p;
        vec2 streakWarp = (macroGust.rg - .5) * 145. + (ultraMacro.gr - .5) * 210.;
        vec2 streakUV = (streakCoord + streakWarp - vec2(3.4, .65) * time) / vec2(560., 148.);
        vec3 streakSamp = texture2D(streaks, streakUV).rgb;
        vec3 streakSamp2 = texture2D(streaks, (streakCoord * 1.63 - streakWarp * .7 - vec2(.5, -.1) * time) / vec2(430., 195.)).rgb;

        float slick = smoothstep(.32, .71, .64 * streakSamp.r + .36 * streakSamp2.r);
        float leeCalm = 1. - .38 * cliff * (1. - shoreDist);
        float breeze = clamp((.64 + .52 * macroGust.g + .28 * ultraMacro.g - .44 * slick) * leeCalm, .22, 1.35);

        // Multi-scale foam noise for boat wakes and lacy shoreline surf.
        float foamNoise = .52 * texture2D(streaks, (p - vec2(.35, .18) * time) / 38.).b
                        + .33 * texture2D(streaks, (gustRot * p + vec2(.18, -.26) * time) / 14.5).b
                        + .15 * streakSamp.b;

        // Four incommensurate rotated wave layers with screen-footprint Nyquist attenuation
        // so grazing mid-far bay views stay silky smooth with zero moire or concentric bands.
        const mat2 rotA = mat2(.9455, -.3256, .3256, .9455);
        const mat2 rotB = mat2(.5446, .8387, -.8387, .5446);
        const mat2 rotC = mat2(.2924, -.9563, .9563, .2924);
        const mat2 rotD = mat2(.9205, .3907, -.3907, .9205);

        vec2 adv = vec2(.65, -.38) * time;
        vec2 wp = p + (macroGust.rg - .5) * 4.5;
        vec3 wA = texture2D(waves, (rotA * wp - adv * 1.45) / 62.0).rgb - .5;
        vec3 wB = texture2D(waves, (rotB * wp - adv * 1.05) / 23.7).rgb - .5;
        vec3 wC = texture2D(waves, (rotC * wp + adv * .72) / 9.3).rgb - .5;
        vec3 wD = texture2D(waves, (rotD * wp - adv * .48) / 3.45).rgb - .5;

        float fA = 1. - smoothstep(3.2, 14.5, span);
        float fB = 1. - smoothstep(.85, 4.4, span);
        float fC = 1. - smoothstep(.26, 1.85, span);
        float fD = 1. - smoothstep(.05, .48, span);
        // At grazing angles the along-view pixel footprint can be dozens
        // of metres. Resolve wind lanes across the view even after short
        // waves have filtered away along it.
        float farSoft = 1. - .45 * smoothstep(3200., 14500., range);
        vec2 windSea = (rotA*p - vec2(3.46,1.61)*time)/346.;
        vec2 swellUV = (rotC*p + vec2(4.12,-1.28)*time)/724.;
        vec3 train = texture2D(waves,windSea).rgb-.5;
        vec3 swellBand = texture2D(waves,swellUV).rgb-.5;
        float exposed = smoothstep(.02,.28,shoreDist)*(1.-smoothstep(21.,166.,span));
        float fetch = exposed*(1.-.59*slick)*breeze;

        vec2 slope = vec2(0.);
        float swellCalm = smoothstep(.02, .2, shoreDist) * (1. - smoothstep(1300., 3050., range));
        for (int i = 0; i < SWELLS; i++) {
          vec4 w = swell[i];
          float phase = dot(w.xy, p) - w.z * time + 1.9 * float(i);
          float nyq = 1. - smoothstep(.5, 1.9, span * length(w.xy));
          slope += w.xy * w.w * cos(phase) * swellCalm * nyq;
        }
        // Subtle natural facet slopes tuned for 245-365 m aerial perspective.
        slope += breeze * farSoft * (
          .199 * (wA.xy * rotA) * fA +
          .135 * (wB.xy * rotB) * fB +
          .105 * (wC.xy * rotC) * fC +
          .068 * (wD.xy * rotD) * fD
        );
        slope += fetch*(.112*(train.xy*rotA)+.074*(swellBand.xy*rotC));

        // Apply boat Kelvin V-wakes and prop wash.
        float foam = 0.;
        float hullAO = 1.;
        vec2 vessel = vec2(0.);
        for (int i = 0; i < MAX_WAKES; i++) {
          applyWake(p,wakePosDir[i],wakeParams[i],foamNoise,span,slope,foam,hullAO,vessel);
        }

        vec3 n = normalize(vec3(-slope.x, 1., -slope.y));
        float cosine = clamp(dot(n, eye), .015, 1.);

        // Rich blue-green Guanabara Bay vs deep sapphire-teal Atlantic, grading to turquoise near shore.
        float bayZone = (1. - smoothstep(-850., 750., p.y)) * (1. - smoothstep(200., 2800., p.x));
        vec3 deepOcean = vec3(.029, .169, .243);
        vec3 deepBay = vec3(.034, .219, .247);
        vec3 deepWater = mix(deepOcean, deepBay, bayZone * .78);
        // Subtle macro current & water-clarity variation across kilometres.
        deepWater *= .75 + .31 * ultraMacro.g + .23 * macroGust.g;

        float shallowAmt = 1. - smoothstep(.01, .52, depth);
        float sandyAmt = (1. - cliff * .78);
        vec3 shallowTurquoise = mix(vec3(.063, .279, .278), vec3(.095, .425, .397), sandyAmt);
        vec3 beachEdge = vec3(.229, .511, .431);
        vec3 body = mix(deepWater, shallowTurquoise, shallowAmt * .84);
        body = mix(body, beachEdge, (1. - smoothstep(0., .10, shoreDist)) * sandyAmt * .64);

        // Subsurface emerald scatter on sunlit wave crests when looking sunward.
        float crest = clamp(.5 + wA.z * 1.1 * fA + wB.z * .8 * fB, 0., 1.);
        float forwardSun = pow(max(0., dot(-eye, sunDir)), 2.2);
        body += vec3(.028, .145, .125) * crest * sunLit * (.35 + .65 * forwardSun) * (.45 + .55 * shallowAmt);

        // Clean cool blue-teal in mountain shadows, warm sunlit clarity in open bay.
        body *= mix(vec3(.48, .69, .82), vec3(1.01, .99, .95), sunLit);
        body *= 1. + .18*wA.z*fA+.11*wB.z*fB-.17*slick + fetch*(.29*train.z+.22*swellBand.z);
        body *= hullAO*skyTint()*mix(vec3(1.),vec3(.71,.76,1.12),dusk);

        // Single-pass sky-dome reflection with roughness driven by wind streaks & distance.
        vec3 reflDir = reflect(-eye, n);
        float reflBlur = mix(.30, 2.45, clamp(breeze * .64 - slick * .38 + smoothstep(1.2, 9., span) * .38, 0., 1.));
        vec3 skyRefl = reflectSky(reflDir, reflBlur);
        vec2 corrugation = texture2D(waves,(rotA*p-vec2(1.35,.43)*time)/374.).rg-.5;
        skyRefl = reflectedCity(skyRefl,eye,n,reflBlur,corrugation*breeze);
        // Keep shadowed-water reflection clean cool teal-blue instead of muddy brown.
        float cliffShade = cliff * (1. - smoothstep(0., .28, shoreDist));
        skyRefl = mix(skyRefl, vec3(.10, .24, .29)*skyTint(), cliffShade * .38 + (1. - sunLit) * .13);

        // Calm wind slicks show clearer sky sheen ribbons from 300 m up.
        float fresnel = .024 + .86 * pow(1. - cosine, 4.75);
        fresnel *= 1.-.37*breeze*smoothstep(.23,.82,1.-cosine);
        fresnel = clamp(fresnel + slick*.133*(1.-cosine)+.025*fetch, 0., .95);
        vec3 water = sqrt(mix(body * body, skyRefl * skyRefl, fresnel));
        water = water*(1.-.57*vessel.x)+vec3(.46,.49,.51)*skyTint()*vessel.y;
        water *= 1.-.28*(1.-sunLit)+.13*fetch*(train.z+.76*swellBand.z);

        // Natural late-afternoon golden sun path & sparkling Cox-Munk facet glints.
        vec3 halfRay = normalize(eye + sunDir);
        float align = max(0., dot(n, halfRay));
        float alignFlat = max(0., dot(vec3(0., 1., 0.), halfRay));
        float sin2 = max(0., 1. - align * align);
        float sin2Flat = max(0., 1. - alignFlat * alignFlat);

        // 1) Broad shimmering golden sun track along the bay toward the western afternoon sun,
        //    organically broken by wind streaks and ruffled breeze patches.
        float rBroad = .115 + .065 * breeze - .032 * slick;
        float rb2 = rBroad * rBroad;
        float rippleBreak = .76 + .24 * smoothstep(-.25, .35, wA.z + wB.z * .7);
        float broadTrack = exp(-sin2Flat / max(.004, rb2 * 1.45)) * (.14 + .15 * breeze) * (1. - .38 * slick) * rippleBreak;

        // 2) Medium-sharp sunlit wave-facet glitter dancing along the sun path.
        float rFacet = .036 + .034 * breeze + .028 * smoothstep(.25, 3.8, span) - .010 * slick;
        float rf2 = rFacet * rFacet;
        float facetGGX = rf2 / max(1e-5, sin2 + rf2);
        float glitter = facetGGX * facetGGX * (.011 / max(.0016, rf2));

        // 3) Crisp warm specular sparkle on individual tilted wave crests facing the sun.
        float sparkle = pow(align, 210.) * (.55 + .45 * fB) * (1. - .30 * slick);

        vec3 sunWarm = mix(vec3(1.,.82,.52),vec3(1.44,.54,.115),gold);
        vec3 sunCore = mix(vec3(1.,.92,.72),vec3(1.56,.86,.31),gold);
        float wakeDamp = 1. - foam * .75;
        vec3 rawSun = sunWarm * broadTrack + sunCore * (glitter + sparkle);
        // Gentle filmic shoulder so even the sun-path heart retains warm golden wave texture.
        vec3 sunPath = rawSun / (1. + rawSun * 1.12);
        water += direct * sunLit * wakeDamp * sunPath;
        if (lampPower > .01) {
          for (int i = 0; i < MAX_WAKES; i++) {
            vec2 d = wakePosDir[i].xy-p;
            float scale = wakeParams[i].x;
            if (wakeParams[i].z < .01 || dot(d,d)>36000.) continue;
            vec3 ray = vec3(d.x,3.5*scale,d.y);
            float miss = max(0.,1.-dot(normalize(eye+normalize(ray)),n));
            water += lampPower*vec3(1.,.55,.23)*scale*(exp(-640.*miss)+.25*exp(-115.*miss));
          }
        }

        // Offshore whitecaps break up at the ends of gusts. Near land,
        // separate breaker fronts travel *toward* the surveyed beach.
        float breaking = .83*train.z+.61*wA.z*fA+.35*swellBand.z+.53*(foamNoise-.53);
        float caps = smoothstep(.251,.527,breaking)*fetch;
        foam = max(foam,.71*caps);
        float metres = max(0.,shoreDist*520.+(foamNoise-.5)*7.1);
        float shoal = texture2D(streaks,(p+vec2(.72,-.13)*time)/239.).b;
        float wave = metres/(14.+6.*sandyAmt)+time*.149+.53*macroGust.b+.46*shoal+.26*train.z;
        float surge = 1.-smoothstep(.02,.29,abs(fract(wave)-.5));
        float front = smoothstep(.34,.76,shoal+.42*swellBand.z+.47*train.z);
        float surf = (1.-smoothstep(2.,12.+23.*sandyAmt,metres))*surge*front;
        float shoreLine = 1.-smoothstep(0.,6.7+2.3*sin(time*.92+streakSamp2.g*7.),metres);
        float white = max(.83*surf,.73*shoreLine)*smoothstep(.26,.73,foamNoise+.33*train.z);
        foam = max(foam,white*(1.-.69*bayZone));

        vec3 foamColor = mix(vec3(.58, .66, .74), vec3(.935, .945, .91), sunLit);
        water = mix(water, foamColor*skyTint(), foam);

        gl_FragColor = vec4(rioAerial(water, world), 1.);
      }`,
  })

  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Rio bay water'
  mesh.renderOrder = 3
  mesh.frustumCulled = false
  return mesh
}

export async function rioBay(
  scene: THREE.Scene,
  time: THREE.IUniform<number>,
  light: RioLight,
  elevation: (x: number, z: number) => number,
) {
  const sharedSky = sceneryFiles('wengen')
  const bayAssets = sceneryFiles('rio/bay')

  const [skyMap, waves, streaks, swash, envMap] = await Promise.all([
    sharedSky.photo('sky.webp'),
    bayAssets.photo('waves.png', 4),
    bayAssets.photo('streaks.png', 2),
    bayAssets.photo('swash.png', 2),
    bayAssets.photo('env.webp'),
  ])

  const coast = buildCoastField(elevation, light.sunDir.value)
  light.weather.value = streaks
  const fleet = rioBayFleet(coast, light.lampPower)
  const skyDome = createSkyDome(skyMap, time, light)
  const mirror = waterMirror(scene,768,432)
  const water = createBayWater(skyMap,waves,streaks,swash,coast,time,light,mirror,fleet.wakePosDir,fleet.wakeParams)

  envMap.flipY = true
  envMap.mapping = THREE.EquirectangularReflectionMapping
  envMap.colorSpace = THREE.SRGBColorSpace
  scene.environment = envMap
  scene.add(skyDome, water, fleet.group)
  const last = new THREE.Vector3(), forward = new THREE.Vector3(), current = new THREE.Vector3()
  let lastLight = -1, fov = 0, aspect = 0
  return {
    reflect(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) {
      const position = current.setFromMatrixPosition(camera.matrixWorld)
      const moved = last.distanceToSquared(position) > 1.5
      current.setFromMatrixColumn(camera.matrixWorld,2)
      const brightness = light.gold.value + light.dusk.value + light.night.value
      // The waves and vessel glints remain live. The reflected geography
      // is static and the mirrored camera covers a margin around the frame.
      if (!moved && forward.dot(current) > .9994 && Math.abs(lastLight-brightness) < .002 &&
          fov === camera.getEffectiveFOV() && aspect === camera.aspect) return
      const alpha = renderer.getClearAlpha()
      try {
        renderer.setClearAlpha(0)
        mirror.reflect(renderer,camera)
      } finally {
        renderer.setClearAlpha(alpha)
      }
      last.setFromMatrixPosition(camera.matrixWorld)
      forward.copy(current)
      lastLight = brightness
      fov = camera.getEffectiveFOV()
      aspect = camera.aspect
    },
    dispose() {
      lastLight = -1
      mirror.dispose()
    },
    update() {
      fleet.update(time.value)
    },
  }
}
