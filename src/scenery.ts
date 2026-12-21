import * as THREE from 'three'
import { sceneryFiles } from './assets'
import { soaringBirds } from './birds'
import { forest } from './forest'
import { meadow } from './meadow'
import { village } from './village'

const { binary, photo } = sceneryFiles('wengen')

// Use the same direction for the photographed sun, baked relief and moving cars.
const daylight = `
  const vec3 sunDirection = normalize(vec3(9., 11., 5.));
  uniform float time;
  uniform sampler2D skyMap;
  vec2 skyUV(vec3 dir) {
    float facing = max(0., dot(dir, sunDirection));
    // Let higher clouds cross the view faster, keeping the sun and horizon fixed.
    float drift = .52 * sin(time*.0021) * (1. - smoothstep(.68,.99,facing));
    dir = normalize(dir + vec3(.98,0.,-.21) * drift * max(0., dir.y));
    return vec2(atan(dir.z,dir.x) / 6.283185 + .515, 1. - asin(clamp(dir.y,0.,1.)) * .63662);
  }
  vec3 horizon(vec3 ray) {
    float warm = pow(max(dot(ray, sunDirection), 0.), 2.);
    return mix(vec3(.74,.829,.91), vec3(.978,.931,.864), warm);
  }
`

// The lower air over the valley is denser than the air over the snow line.
// All the landscape imagery and shading below are in display space.
const atmosphere = `${daylight}
  varying vec3 world;
  uniform sampler2D relief;
  vec3 terrainLight(vec3 point) {
    return texture2D(relief, point.xz / 40010. + .5).rgb;
  }
  float sunVisibility(vec3 point) {
    return smoothstep(.1, .93, terrainLight(point).g);
  }
  vec3 aerial(vec3 rgb) {
    vec3 delta = world - cameraPosition;
    float d = length(delta);
    vec3 ray = delta / max(.01, d);
    // Exact exponential air-density integral along the ray: cool luminous mist pools
    // in the valley trough while high sunlit ridges stay crisp and layered.
    float h0 = max(0., cameraPosition.y - 780.);
    float h1 = max(0., world.y - 780.);
    float dh = (h1 - h0) * .0016;
    float low = abs(dh) > .01 ? (exp(-h0 * .0016) - exp(-h1 * .0016)) / dh : exp(-.5 * (h0 + h1) * .0016);
    float sun = max(0., dot(ray, sunDirection));
    float haze = 1. - exp(-d * (.000041 + .000215 * low) * (1. + .38 * sun * sun));
    vec3 sky = horizon(ray);
    vec3 air = mix(vec3(.365, .545, .795), sky, .08 + .64 * smoothstep(3200., 20500., d) + .22 * sun * sun);
    float lum = dot(rgb, vec3(.25, .62, .13));
    float bright = smoothstep(.46, .96, lum);
    vec3 result = mix(rgb, air, haze * (1. - .56 * bright));
    return mix(result, sky, smoothstep(16600., 19200., d));
  }
`

interface LandscapeMaps {
  slope: THREE.Texture
  valley: THREE.Texture
  peaks: THREE.Texture
  limestone: THREE.Texture
  alpine: THREE.Texture
  relief: THREE.Texture
  contact: THREE.Texture
  skyMap: THREE.Texture
}

function ground(buffer: ArrayBuffer, maps: LandscapeMaps, time: THREE.IUniform<number>) {
  // Horizontal offsets are signed metres; altitudes are unsigned decimetres.
  const count = new Uint32Array(buffer, 0, 1)[0]
  const start = 4 + count * 6 + count % 2 * 2
  if (count < 3 || buffer.byteLength <= start || (buffer.byteLength - start) % 12 !== 0) {
    throw new Error('Invalid Wengen terrain mesh. Reload the updated scenery.')
  }
  const xy = new Int16Array(buffer, 4, count * 2)
  const heights = new Uint16Array(buffer, 4 + count * 4, count)
  const indices = new Uint32Array(buffer, start)
  if (indices.some(index => index >= count)) throw new Error('Invalid Wengen terrain triangle.')
  const mesh = new THREE.BufferGeometry()
  const points = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  for (let i = 0; i < count; i++) {
    points.setXYZ(i, xy[i * 2], heights[i] * .1, xy[i * 2 + 1])
  }
  mesh.setAttribute('position', points)
  mesh.setIndex(new THREE.BufferAttribute(indices, 1))
  mesh.computeVertexNormals()
  maps.limestone.wrapS = maps.limestone.wrapT = THREE.RepeatWrapping
  maps.alpine.wrapS = maps.alpine.wrapT = THREE.RepeatWrapping
  const locations = {
    wengen: { value: maps.valley },
    ridge: { value: maps.valley },
    summits: { value: maps.valley },
    showStations: { value: false },
  }
  const car = { value: new THREE.Vector3() }
  const passing = { value: new THREE.Vector3() }
  const terrain = new THREE.Mesh(mesh, new THREE.ShaderMaterial({
    uniforms: {
      ...Object.fromEntries(Object.entries(maps).map(([key, value]) => [key, { value }])),
      ...locations,
      time, car, passing,
    },
    vertexShader: `
      varying vec3 world;
      varying vec3 facing;
      void main() {
        world = position;
        facing = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      ${atmosphere}
      uniform sampler2D slope, valley, peaks, limestone, alpine, wengen, ridge, contact, summits;
      uniform bool showStations;
      uniform vec3 car, passing;
      varying vec3 facing;

      // Take derivatives before deciding which survey crops a pixel needs.
      vec3 ortho(float d, out vec3 macroRgb) {
        vec2 dx = dFdx(world.xz), dy = dFdy(world.xz);
        vec2 region = (world.xz - vec2(300.,100.)) / 8000. + .5;
        vec3 rgb = textureGrad(valley, region, dx / 8000., dy / 8000.).rgb;
        macroRgb = textureLod(valley, region, 5.0).rgb;
        if (d < 625.) {
          vec3 closeUp = textureGrad(slope, world.xz / 1280. + .5, dx / 1280., dy / 1280.).rgb;
          rgb = mix(closeUp, rgb, smoothstep(440., 625., d));
        }
        if (d > 3100.) {
          vec2 farUv = world.xz / 35840. + .5;
          vec3 farView = textureGrad(peaks, farUv, dx / 35840., dy / 35840.).rgb;
          float farMix = smoothstep(3100., 3670., d);
          rgb = mix(rgb, farView, farMix);
          macroRgb = mix(macroRgb, textureLod(peaks, farUv, 4.0).rgb, farMix);
        }
        if (showStations && d < 1700.) {
          vec2 lower = world.xz - vec2(-705., 325.);
          vec2 upper = world.xz - vec2(772., -447.);
          vec2 town = lower + vec2(160.,0.);
          if (length(town) < 755.) {
            vec3 village = textureGrad(wengen, town / 1536. + .5, dx / 1536., dy / 1536.).rgb;
            rgb = mix(village, rgb, smoothstep(495., 755., length(town)));
          }
          if (length(upper) < 250.) {
            vec3 meadow = textureGrad(ridge, upper / 512. + .5, dx / 512., dy / 512.).rgb;
            rgb = mix(meadow, rgb, smoothstep(175., 250., length(upper)));
          }
          // Suppress the roofs in the orthoimage directly below each 3D station.
          vec2 site = vec2(dot(lower, vec2(-.461,-.887)), dot(lower, vec2(.887,-.461)));
          float base = 1. - smoothstep(0., 5., max(abs(site.x - 5.) - 11., abs(site.y) - 12.));
          float top = 1. - smoothstep(10., 21., length(upper));
          rgb = mix(rgb, vec3(.35,.36,.32), base);
          rgb = mix(rgb, vec3(.32,.34,.23), top);
        }
        return rgb;
      }

      // Use fixed bearings from the deck, not the camera, to keep the
      // measured texture locked to each face through the entire ride.
      vec3 crest(vec3 rgb, float snow) {
        if (!showStations) return rgb;
        vec3 dx = dFdx(world), dy = dFdy(world);
        if (world.y < 2220.) return rgb;
        vec3 ray = world - vec3(786.,2231.,-413.);
        vec2 angle = degrees(vec2(atan(ray.x, -ray.z), atan(ray.y, length(ray.xz))));
        if (angle.x < 0.) angle.x += 360.;
        vec2 origin, extent, offset;
        vec2 uv;
        float stepSize;
        if (world.x >= 4300.) {
          origin = world.xz - vec2(4300.,1100.);
          extent = vec2(3000.,5000.);
          offset = vec2(0.);
          uv = vec2(angle.x - 106., 18. - angle.y);
          stepSize = .020;
        } else if (world.z >= 6100.) {
          origin = world.xz - vec2(1300.,6100.);
          extent = vec2(3000.);
          offset = vec2(1280.,1024.);
          uv = vec2(angle.x - 154., 15. - angle.y);
          stepSize = .025;
        } else {
          origin = world.xz - vec2(-700.,100.);
          extent = vec2(3000.,2000.);
          offset = vec2(0.,1024.);
          uv = vec2(angle.x - 138., 14. - angle.y);
          stepSize = .025;
        }
        vec2 edge = min(origin, extent - origin);
        float weight = smoothstep(18., 165., min(edge.x,edge.y)) * smoothstep(2220.,2370.,world.y);
        uv /= stepSize;
        vec2 inset = min(uv, vec2(offset.y > 0. ? 1280. : 2560., 1024.) - uv);
        weight *= smoothstep(3.,46.,min(inset.x,inset.y));
        if (weight <= 0.) return rgb;
        vec3 direction = normalize(ray);
        float footprint = max(length(cross(direction, dx)), length(cross(direction, dy)));
        float lod = clamp(log2(max(.01, footprint) / (length(ray) * radians(stepSize))),0.,5.);
        vec3 survey = textureLod(summits, (uv + offset) / vec2(2560.,2048.), lod).rgb;
        // R: aerial tone, G: directional rock relief, B: ledges and snow traces.
        float relief = (survey.g - .5) * .65 + (survey.b - .5) * .69;
        vec2 rock = vec2(world.x*.72 - world.z*.69, -world.y + .23*world.x);
        float beds = textureLod(alpine, rock / vec2(580.,345.), lod+1.1).r - .5;
        float flecks = textureLod(alpine, mat2(.68,-.73,.73,.68)*rock/165., lod+2.0).b - .5;
        relief += (beds * .34 + flecks * .23) * (1. - snow*.84);
        float value = dot(rgb, vec3(.25,.62,.13));
        float tone = mix(value, .155 + .87 * survey.r, .50) + relief * (.70 - .24*snow);
        return rgb * mix(1., clamp(tone / max(value, .07), .40, 1.82), weight);
      }

      // Project inclined limestone beds and angular joints onto vertical
      // faces instead of stretching the aerial photo over the cliff.
      vec3 geology(vec3 n, vec3 macroRgb, float camDist, out float ledge) {
        vec2 an = abs(n.xz);
        float axis = smoothstep(.26, .74, an.x / max(1e-4, an.x + an.y));
        float dipY = -world.y + dot(world.xz, vec2(.135, -.175));
        vec2 u = vec2(world.x, dipY);
        vec2 v = vec2(world.z, dipY);
        // Planar inclined bedding (~12 deg) + angular diagonal cleavage blocks from limestone.
        mat2 bedRot = mat2(.21, .978, -.978, .21);
        mat2 blkRot = mat2(.966, -.259, .259, .966);
        mat2 finRot = mat2(.616, .788, -.788, .616);
        vec2 bu = bedRot * u, bv = bedRot * v;
        float bed = mix(texture2D(limestone, bu / vec2(44., 98.)).r,
                        texture2D(limestone, bv / vec2(49., 109.) + vec2(.31, .47)).r, axis);
        float block = mix(texture2D(limestone, (blkRot * u) / vec2(62., 50.) + vec2(.19, .63)).r,
                          texture2D(limestone, (blkRot * v) / vec2(68., 55.) + vec2(.57, .23)).r, axis);
        float nearRock = 1. - smoothstep(140., 1250., camDist);
        float fineL = mix(texture2D(limestone, (finRot * u) / 18. + vec2(.41, .73)).r,
                          texture2D(limestone, (finRot * v) / 21. + vec2(.79, .17)).r, axis);
        float nearGrit = 1. - smoothstep(90., 620., camDist);
        float grit = mix(texture2D(alpine, u / 9.5 + vec2(.13, .37)).g,
                         texture2D(alpine, v / 11. + vec2(.61, .29)).g, axis);
        float crag = texture2D(alpine, vec2(world.x + .65 * world.z, dipY) / 720.).b;

        float sBed = bed - .66;
        float sBlk = block - .66;
        float sFin = (fineL - .66) * nearRock;
        float seams = sBed * .52 + sBlk * .44 + sFin * .34 + (grit - .5) * nearGrit * .22 + (crag - .5) * .26;
        ledge = sBed * .85 + sBlk * .35;

        vec3 coolSlate = vec3(.335, .354, .380);
        vec3 warmLime  = vec3(.535, .504, .458);
        vec3 darkJoint = vec3(.238, .252, .272);
        vec3 stone = mix(coolSlate, warmLime, smoothstep(.24, .78, crag));
        stone = mix(darkJoint, stone, smoothstep(-.32, .08, sBed * .60 + sBlk * .55));
        float macroLum = clamp(dot(macroRgb, vec3(.25, .62, .13)), .15, .58);
        stone *= mix(.85, 1.18, smoothstep(.15, .45, macroLum));
        return stone * clamp(1. + .78 * seams, .60, 1.28);
      }

      // Project the cabin onto the surveyed slope, feathering the edge with
      // distance to approximate the size of the solar disc.
      float cabinShade(vec3 floorCenter) {
        vec3 delta = floorCenter - world + vec3(0.,1.35,0.);
        vec2 shadow = delta.xz - delta.y * sunDirection.xz / sunDirection.y;
        vec2 box = abs(vec2(dot(shadow,vec2(-.461,-.887)),dot(shadow,vec2(.887,-.461)))) - vec2(2.9,3.65);
        float blur = .12 + max(delta.y, 0.) * .006;
        return smoothstep(0.,6.,delta.y) * (1.-smoothstep(-blur, blur, max(box.x,box.y)));
      }

      void main() {
        float d = length(world.xz);
        float camDist = distance(world, cameraPosition);
        vec3 viewDir = (cameraPosition - world) / max(.01, camDist);
        vec3 macroRgb;
        vec3 rgb = ortho(d, macroRgb);
        vec3 n = normalize(facing);
        vec3 light = terrainLight(world);
        float visibility = smoothstep(.1, .93, light.g);
        float macroInc = mix(dot(n, sunDirection), light.r * 2. - 1., smoothstep(360., 2100., d));
        vec3 contactMap = texture2D(contact, world.xz / 3072. + .5).rgb;
        float local = 1. - smoothstep(1360., 1535., max(abs(world.x), abs(world.z)));
        macroInc = mix(macroInc, contactMap.g * 2. - 1., local * .72);
        float occlusion = mix(1., contactMap.r, local);
        float ao = (.82 + .18 * occlusion) * (.56 + .44 * light.b);

        float ledge;
        vec3 stone = geology(n, macroRgb, camDist, ledge);
        float grey = dot(rgb, vec3(.24, .64, .12));
        float snow = smoothstep(2220., 2890., world.y) * smoothstep(.43, .79, grey);
        float greenExcess = rgb.g - .49 * rgb.r - .51 * rgb.b;
        float meadow = smoothstep(.006, .074, greenExcess);
        // Luminance-normalized vegetation keeps shadowed green forest floors from turning to rock.
        float veg = smoothstep(.032, .165, greenExcess / max(grey, .045));
        float slopeY = mix(n.y, min(n.y, contactMap.b), local * .85);
        float steepness = 1. - slopeY;
        float alpineZone = smoothstep(1860., 2160., world.y);
        float bareSlope = 1. - veg * (1. - .46 * alpineZone);
        float rockStart = mix(.255, .155, bareSlope);
        float rockFull  = mix(.470, .325, bareSlope);
        float rock = smoothstep(rockStart, rockFull, steepness - .05 * ledge) * (1. - .78 * snow);

        float incidence = macroInc + ledge * rock * .17;
        float sun = max(0., incidence) * visibility * occlusion;
        if (d < 1900.) sun *= 1. - .87 * max(cabinShade(car), cabinShade(passing));
        // Filter the same clouds seen in the sky for broad pools of light on
        // the distant slopes. The immediate cableway stays in the clearing.
        if (d > 1650.) {
          vec3 toCloud = world - vec3(0.,1711.,0.) + sunDirection * ((4850.-world.y)/sunDirection.y);
          vec3 cloud = textureLod(skyMap,skyUV(normalize(toCloud)),5.6).rgb;
          float shadow = smoothstep(-.21,-.028,cloud.r-cloud.b) * smoothstep(1650.,3600.,d);
          sun *= 1. - .53*shadow;
          ao *= 1. - .055*shadow;
        }

        float nearTurf = 1. - smoothstep(24., 220., camDist);
        float midTurf  = 1. - smoothstep(380., 2600., camDist);
        vec2 rug = vec2(world.x + world.y * .24, world.z - world.y * .16);
        float fineTuft = (texture2D(alpine, (world.xz * mat2(.8, .6, -.6, .8)) / 2.4).g - .5) * nearTurf;
        float microTuft = (texture2D(alpine, (world.xz * mat2(.6, -.8, .8, .6)) / 6.8).g - .5) * nearTurf;
        float medBlade = (texture2D(alpine, rug / 17.).g - .5) * midTurf;
        float macroPatch = texture2D(alpine, world.xz / 84.).b - .5;
        float high = smoothstep(1650., 2050., world.y) * (1. - snow);
        rgb = mix(rgb, vec3(.239, .258, .183), high * (1. - smoothstep(.036, .185, grey)) * .42);
        rgb *= 1. + (fineTuft * .24 + microTuft * .18 + medBlade * .20 + macroPatch * .18) * (.22 + .78 * veg);

        // Subtle earthy scree collar eases bare turf-to-cliff breaks without grey pebble patches.
        float screeZone = smoothstep(.11, .28, steepness) * (1. - rock) * bareSlope * (1. - snow) * alpineZone;
        float screeGrain = texture2D(alpine, world.xz / 9.).g * .55 + texture2D(alpine, world.xz / 32.).b * .45;
        vec3 screeCol = mix(vec3(.31, .32, .27), vec3(.47, .45, .39), screeGrain);
        rgb = mix(rgb, screeCol, screeZone * .30);

        float farRidge = smoothstep(2800., 7500., d);
        vec3 grassTint = mix(vec3(1.13, 1.15, .98), vec3(1.04, 1.07, .97), farRidge);
        rgb *= mix(vec3(1.04, 1.07, 1.08), grassTint, meadow);
        rgb = mix(rgb, stone, rock * .97);
        float snowDust = smoothstep(2450., 3250., world.y) * rock * smoothstep(.18, .48, grey)
                       * smoothstep(.05, .35, n.y + ledge * .3);
        float snowMask = clamp(snow * .46 + snowDust * .28, 0., .65);
        rgb = mix(rgb, vec3(.91, .94, .99) * (1. + ledge * .14), snowMask);
        rgb = crest(rgb, snow);

        float skyUp = clamp(n.y * .5 + .5, 0., 1.);
        vec3 shade = mix(vec3(.54, .65, .83), vec3(.68, .77, .91), skyUp);
        vec3 snowShade = mix(vec3(.58, .72, .94), vec3(.73, .82, .95), skyUp);
        vec3 amb = mix(shade, snowShade, snow * .65);
        float bounce = max(0., dot(n, normalize(vec3(-sunDirection.x, -.25, -sunDirection.z)))) * (1. - skyUp * .5);
        float grassSheen = pow(max(0., 1. - abs(dot(n, viewDir))), 2.5) * meadow * sun * (1. - rock) * nearTurf * .09;
        vec3 lit = rgb * (amb + vec3(.86, .69, .44) * sun + vec3(.08, .085, .075) * bounce + vec3(.16, .18, .06) * grassSheen) * ao;
        lit += vec3(.019, .031, .045) * (1. - smoothstep(.08, .44, grey));
        lit = mix(lit, vec3(1.) - .16 * exp(-max(vec3(0.), lit - .84) * 6.25), step(vec3(.84), lit));

        // Staubbach Falls at LV95 2635749 / 1159922.
        if (world.x > -1984. && world.x < -1860. && abs(world.z-2178.) < 70.) {
          float fall = clamp((1128. - world.y)/297., 0., 1.);
          float streak = textureLod(alpine, vec2(world.z*.045, sqrt(fall)*3.6-time*.42), 3.).g;
          float stream = abs(world.z - 2178. + fall*fall*13. + 4.*streak) / (5. + 29.*fall*fall);
          float spray = (1. - smoothstep(.05,1.,stream)) * smoothstep(0.,.045,fall) * (1. - smoothstep(.42,1.,fall));
          lit = mix(lit, vec3(.93,.97,1.), spray * (.55+.47*streak));
        }
        gl_FragColor = vec4(aerial(lit), 1.);
      }`,
  }))
  return {
    terrain, car, passing,
    async loadCloseups() {
      const [wengen, ridge, tufts, summits] = await Promise.all([
        photo('village.webp', 2), photo('ridge.webp', 4), binary('meadow.bin'), photo('summits.webp', 2),
      ])
      locations.wengen.value = wengen
      locations.ridge.value = ridge
      locations.summits.value = summits
      return meadow(tufts, time, ridge)
    },
    showStations: locations.showStations,
  }
}

function skyDome(sky: THREE.Texture, time: THREE.IUniform<number>) {
  sky.wrapS = THREE.RepeatWrapping
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 18), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { skyMap: { value: sky }, time },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww;
      }`,
    fragmentShader: `
      ${daylight}
      varying vec3 ray;
      void main() {
        vec3 dir = normalize(ray);
        float facing = max(0., dot(dir, sunDirection));
        vec2 uv = skyUV(dir);
        // An atan seam is a full u turn, not a jump to the coarsest mip.
        vec2 dx = dFdx(uv), dy = dFdy(uv);
        dx.x -= round(dx.x);
        dy.x -= round(dy.x);
        vec3 photo = textureGrad(skyMap, uv, dx, dy).rgb;
        float cloud = smoothstep(.05, .28, photo.r - photo.b + .34);
        vec3 blue = photo * vec3(.94,1.08,1.115) + vec3(-.026,.036,.045);
        vec3 white = vec3(.55,.617,.70) + vec3(.465,.39,.305)*smoothstep(.37,1.,photo.g);
        vec3 rgb = mix(blue,white,cloud) + vec3(.13,.094,.043)*pow(facing,64.);
        vec3 rolloff = .84 + .152 * (1. - exp(-max(vec3(0.), rgb-.84)/.152));
        rgb = mix(rgb, rolloff, step(vec3(.84),rgb));
        gl_FragColor = vec4(mix(horizon(dir),rgb,1.-exp(-max(0.,dir.y)*7.6)),1.);
      }`,
  }))
  dome.frustumCulled = false
  dome.renderOrder = 10
  return dome
}

export async function addScenery(scene: THREE.Scene, progress: (percent: number) => void) {
  let complete = 0
  const geometry = [binary('terrain.bin'), binary('village.bin'), binary('trees.bin')]
  const textures = [
    photo('slope.webp', 2), photo('valley.webp', 2), photo('peaks.webp', 2),
    photo('spruce.webp', 2), photo('sky.webp'), photo('limestone.webp', 2),
    photo('reflection.webp'), photo('chalets.webp', 2), photo('alpine.webp'),
    photo('relief.webp'), photo('contact.webp'),
  ]
  const tracked = <T>(asset: T) => {
    progress(++complete / (geometry.length + textures.length))
    return asset
  }
  const [[heights, houses, trees], [slope, valley, peaks, spruce, sky, limestone,
    reflection, chalets, alpine, relief, contact]] = await Promise.all([
    Promise.all(geometry.map(asset => asset.then(tracked))),
    Promise.all(textures.map(asset => asset.then(tracked))),
  ])
  const time = { value: 0 }
  const flock = soaringBirds(time, atmosphere)
  const { terrain, loadCloseups, car, passing, showStations } = ground(
    heights, { slope, valley, peaks, limestone, alpine, relief, contact, skyMap: sky }, time)
  scene.add(skyDome(sky, time), terrain, flock.birds,
    village(houses, chalets, atmosphere, relief),
    forest(trees, spruce, valley, atmosphere, relief, time, contact))
  reflection.flipY = true
  reflection.mapping = THREE.EquirectangularReflectionMapping
  reflection.colorSpace = THREE.SRGBColorSpace
  scene.environment = reflection
  scene.environmentIntensity = .95
  return {
    spruce, loadCloseups,
    update(seconds: number, cabin: THREE.Vector3, other: THREE.Vector3, full: boolean) {
      time.value = seconds
      flock.update(seconds)
      showStations.value = full
      car.value.copy(cabin)
      passing.value.copy(other)
    },
  }
}
