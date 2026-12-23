import * as THREE from 'three'
import { sceneryFiles } from './assets'
import { soaringBirds } from './birds'
import type { createPassengerCar } from './cabin'
import { forest } from './forest'
import type { Journey } from './journey'
import { meadow, trailMap } from './meadow'
import { village } from './village'

const { binary, photo } = sceneryFiles('wengen')

// Read the small weather map once. Three's directional light on the cabin,
// platforms and people follows the same bilinear samples as the landscape.
function localSun(image: HTMLImageElement, sun: THREE.DirectionalLight) {
  const canvas = document.createElement('canvas')
  const w = canvas.width = image.naturalWidth
  const h = canvas.height = image.naturalHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Cannot read the Wengen cloud map.')
  ctx.drawImage(image, 0, 0)
  const { data } = ctx.getImageData(0, 0, w, h)
  const { euclideanModulo, lerp, smoothstep } = THREE.MathUtils
  const pixel = (x: number, z: number) => data[4 * ((z % h) * w + x % w)] / 255
  function sample(u: number, v: number) {
    const x = euclideanModulo(u * w - .5, w), z = euclideanModulo(v * h - .5, h)
    const i = Math.floor(x), j = Math.floor(z)
    return lerp(lerp(pixel(i, j), pixel(i+1, j), x-i), lerp(pixel(i, j+1), pixel(i+1, j+1), x-i), z-j)
  }
  const clear = sun.intensity
  return (time: number) => {
    const point = sun.target.position
    const u = (point.x - (point.y - 1711) * 9/11 + 4.8*time) / 5270 + .13
    const v = (point.z - (point.y - 1711) * 5/11 - 1.03*time) / 5270 + .47
    const cover = .74*sample(u, v) + .26*sample(v*2.096, u*2.096)
    sun.intensity = clear * (1 - .72*smoothstep(cover, .49, .735))
  }
}

// Project along the morning sun onto one drifting layer. Elevation matters:
// a passing shadow reaches the treetops before the pasture underneath.
const cloudLight = `
  uniform sampler2D clouds;
  vec2 cloudUV(vec3 point) {
    vec2 q = point.xz - (point.y - 1711.) * sunDirection.xz / sunDirection.y;
    return (q + vec2(4.8,-1.03)*time) / 5270. + vec2(.13,.47);
  }
  float cloudCover(vec3 point) {
    vec2 uv = cloudUV(point);
    return .74*textureLod(clouds,uv,0.).r + .26*textureLod(clouds,uv.yx*2.096,0.).r;
  }
  float cloudSun(vec3 point) {
    return 1. - .72*smoothstep(.49,.735,cloudCover(point));
  }
`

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
    return mix(vec3(.764,.843,.91), vec3(1.,.930,.814), warm);
  }
`

// The lower air over the valley is denser than the air over the snow line.
// All the landscape imagery and shading below are in display space.
const atmosphere = `${daylight}
  ${cloudLight}
  varying vec3 world;
  uniform sampler2D relief, canopy;
  float canopyGap(vec3 point) {
    float ceiling = textureLod(canopy,point.xz/2560.+.5,0.).r;
    return point.y - (900. + 1200.*ceiling);
  }
  vec3 terrainLight(vec3 point) {
    return texture2D(relief, point.xz / 40010. + .5).rgb;
  }
  float sunVisibility(vec3 point) {
    float clearing = textureLod(relief, point.xz / 40010. + .5, 0.).g;
    return smoothstep(.1, .93, clearing) * cloudSun(point);
  }
  vec3 aerial(vec3 rgb, float shafts) {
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
    float haze = 1. - exp(-d * (.000059 + .00028 * low) * (1. + .46 * sun * sun));
    vec3 sky = horizon(ray);
    vec3 air = mix(vec3(.325, .521, .745), sky, .05 + .57 * smoothstep(2300., 16200., d) + .34 * sun * sun);
    float pool = smoothstep(1700., 5200., d) * (1. - smoothstep(850., 1710., world.y));
    air = mix(air, vec3(.665, .78, .827), .58 * pool);
    air += vec3(.225,.155,.059) * shafts * (.45 + 1.2*low);
    float lum = dot(rgb, vec3(.25, .62, .13));
    float bright = smoothstep(.46, .96, lum);
    vec3 result = mix(rgb, air, haze * (1. - .48 * bright));
    return mix(result, sky, smoothstep(16600., 19200., d));
  }
  vec3 aerial(vec3 rgb) {
    return aerial(rgb, 0.);
  }
`

interface LandscapeMaps {
  slope: THREE.Texture
  valley: THREE.Texture
  peaks: THREE.Texture
  west: THREE.Texture
  limestone: THREE.Texture
  sward: THREE.Texture
  alpine: THREE.Texture
  clouds: THREE.Texture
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
  maps.sward.wrapS = maps.sward.wrapT = THREE.RepeatWrapping
  maps.clouds.wrapS = maps.clouds.wrapT = THREE.RepeatWrapping
  const locations = {
    wengen: { value: maps.valley },
    ridge: { value: maps.valley },
    summits: { value: maps.valley },
    trails: { value: maps.valley },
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
      ${daylight}
      ${cloudLight}
      varying vec3 world, facing;
      varying float shafts;
      void main() {
        world = position;
        facing = normal;
        // Two broad, filtered samples along the sightline catch light
        // in the low valley air, even when the far wall is in shade.
        vec2 a = cloudUV(cameraPosition), b = cloudUV(world);
        float shade = textureLod(clouds,mix(a,b,.33),4.).r + textureLod(clouds,mix(a,b,.73),4.).r;
        shafts = (.57-smoothstep(.83,1.25,shade)) * smoothstep(1400.,4100.,distance(world,cameraPosition));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      ${atmosphere}
      ${trailMap}
      uniform sampler2D slope, valley, peaks, west, limestone, alpine, sward, wengen, ridge, contact, summits;
      uniform bool showStations;
      uniform vec3 car, passing;
      varying vec3 facing;
      varying float shafts;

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
        // Keep the west wall on the surveyed slopes as the viewing angle
        // changes by nearly a kilometre in elevation between the two stops.
        vec2 span = vec2(6000.,8000.);
        vec2 pos = world.xz - vec2(-7700.,-2900.);
        vec2 edge = min(pos,span-pos);
        float wall = smoothstep(0.,360.,min(edge.x,edge.y)) * smoothstep(2420.,3250.,d);
        if (wall > 0.) {
          vec3 ribs = textureGrad(west,pos/span,dx/span,dy/span).rgb;
          rgb = mix(rgb,ribs,wall);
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
      vec3 geology(vec3 n, vec3 macroRgb, float camDist, out float ledge, out vec3 face) {
        vec2 an = abs(n.xz);
        float axis = smoothstep(.26, .74, an.x / max(1e-4, an.x + an.y));
        vec2 rockUv = vec2(world.x + .65 * world.z, -world.y + dot(world.xz, vec2(.135, -.175)));
        float fold = textureLod(alpine,rockUv / 960.,4.6).r - .5;
        float dipY = rockUv.y + 21.*fold;
        vec3 crag = texture2D(alpine,vec2(rockUv.x,dipY) / vec2(272.,198.)).rgb - .5;
        vec2 u = vec2(world.x, dipY);
        vec2 v = vec2(world.z, dipY);
        // Planar inclined bedding (~12 deg) + angular diagonal cleavage blocks from limestone.
        mat2 bedRot = mat2(.21, .978, -.978, .21);
        mat2 blkRot = mat2(.966, -.259, .259, .966);
        vec2 bu = bedRot * u, bv = bedRot * v;
        float bed = mix(texture2D(limestone, bu / vec2(44., 98.)).r,
                        texture2D(limestone, bv / vec2(49., 109.) + vec2(.31, .47)).r, axis);
        vec3 block = mix(texture2D(limestone, (blkRot * u) / vec2(62., 50.) + vec2(.19, .63)).rgb,
                         texture2D(limestone, (blkRot * v) / vec2(68., 55.) + vec2(.57, .23)).rgb, axis);
        float nearRock = 1. - smoothstep(140., 1250., camDist);
        // The scan spans 12.66 m. Its GL normal points up as texture v decreases.
        vec3 joint = mix(texture2D(limestone, u / 12.66 + vec2(.41, .73)).rgb,
                         texture2D(limestone, v / 12.66 + vec2(.79, .17)).rgb, axis);
        vec2 flip = vec2(1.,-1.);
        vec2 relief = ((block.gb-.5)*flip)*blkRot*.70 + (joint.gb-.5)*flip*nearRock*1.36;
        vec3 tangent = vec3((1.-axis)*relief.x+.135*relief.y,-relief.y,axis*relief.x-.175*relief.y);
        face = normalize(n + tangent - n*dot(tangent,n));
        float sBed = bed - .66;
        float sBlk = block.r - .66;
        float sFin = (joint.r - .66) * nearRock;
        float jointAO = (1.-smoothstep(.12,.48,joint.r)) * nearRock;
        float seams = sBed * .51 + sBlk * .52 + sFin * .93 - .39*jointAO + crag.r * .49 + crag.b * .28;
        ledge = sBed * .85 + sBlk * .35 + crag.r * .62 + sFin * .44;

        vec3 coolSlate = vec3(.335, .354, .380);
        vec3 warmLime  = vec3(.535, .504, .458);
        vec3 darkJoint = vec3(.238, .252, .272);
        vec3 stone = mix(coolSlate, warmLime, smoothstep(-.21, .24, crag.b));
        stone = mix(darkJoint, stone, smoothstep(-.32, .08, sBed * .60 + sBlk * .55));
        float macroLum = clamp(dot(macroRgb, vec3(.25, .62, .13)), .15, .58);
        stone *= mix(.85, 1.18, smoothstep(.15, .45, macroLum));
        return stone * clamp(1. + (.82+.46*nearRock)*seams, .34, 1.44);
      }

      vec3 pasture(vec3 rgb, float veg, float steepness, float camDist, float mottle, float edge) {
        vec2 dx = dFdx(world.xz), dy = dFdy(world.xz);
        if (camDist > 215.) return rgb;
        float nearby = 1. - smoothstep(58.,215.,camDist);
        // Real 2 m leaf and scree scans and a 1 m trampled verge. Mip them
        // against the ground footprint, including grazing views from the car.
        vec2 field = textureGrad(sward,world.xz*.5,dx*.5,dy*.5).rg - .5;
        float earth = textureGrad(sward,world.xz,dx,dy).b - .5;
        mat2 swath = mat2(.068,.046,-.046,.068);
        vec3 coarse = textureGrad(sward,swath*world.xz,swath*dx,swath*dy).rgb-.5;
        float leaves = field.r*.90 + earth*.36 + coarse.r*.59 + coarse.b*.39;
        float stone = field.g*.83 + earth*.23 + coarse.g*.74;
        float grass = veg * (1.-smoothstep(.25,.50,steepness));
        float relief = mix(.52*stone,leaves,grass);
        float straw = nearby * grass * smoothstep(-.14,.38,mottle+.33*earth+.72*coarse.g);
        float greyGrass = dot(rgb,vec3(.28,.61,.11));
        rgb = mix(rgb,vec3(greyGrass)*vec3(.98,.977,.853),nearby*grass*.21);
        rgb *= mix(vec3(1.),vec3(1.075,.926,.918),straw);
        if (showStations) {
          float width = clamp(.64*max(length(dx),length(dy)),.072,.37);
          edge += .38*earth + .43*field.r + .24*field.g + .60*mottle;
          float path = 1.-smoothstep(-width,width,edge);
          float scuff = (1.-smoothstep(.015,.46,abs(edge)))*clamp(.69-1.42*mottle,.24,1.);
          float grey = dot(rgb,vec3(.25,.62,.13));
          vec3 dust = vec3(1.05,1.,.89) * mix(grey,.49,.74);
          rgb = mix(rgb,dust,.92*path*nearby);
          rgb = mix(rgb,vec3(.43,.37,.26)*(1.+earth),.27*scuff*nearby);
          relief = mix(relief,stone,path) + scuff*(field.g*.46-.074);
        }
        return rgb * (1.+nearby*relief);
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
        vec3 site = vec3(2.,0.,0.);
        if (showStations) {
          site = trailField(world.xz,world.y > 2000.);
          vec3 turf = world.y > 2000. ? vec3(.371,.406,.252) : vec3(.303,.375,.224);
          rgb = mix(rgb,turf,site.g);
          // The station imagery already has sun on the gravel. Recover a
          // diffuse colour before adding our morning sun to the same paths.
          float level = dot(rgb,vec3(.25,.62,.13));
          float bright = max(0.,level-.42);
          float nearby = 1.-smoothstep(128.,275.,camDist);
          rgb *= 1.-nearby*.74*bright/max(.42,level);
        }
        vec3 n = normalize(facing);
        vec3 light = terrainLight(world);
        float visibility = smoothstep(.1, .93, light.g) * cloudSun(world);
        float macroInc = mix(dot(n, sunDirection), light.r * 2. - 1., smoothstep(360., 2100., d));
        vec3 contactMap = texture2D(contact, world.xz / 3072. + .5).rgb;
        float local = 1. - smoothstep(1360., 1535., max(abs(world.x), abs(world.z)));
        macroInc = mix(macroInc, contactMap.g * 2. - 1., local * .72);
        float occlusion = mix(1., contactMap.r, local)*(1.-site.b);
        float ao = (.82 + .18 * occlusion) * (.56 + .44 * light.b);

        float ledge;
        vec3 face;
        vec3 stone = geology(n, macroRgb, camDist, ledge, face);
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
        float rock = smoothstep(rockStart, rockFull, steepness - .18 * ledge) * (1. - .78 * snow);

        float incidence = macroInc + rock * (ledge * .17 + dot(face-n,sunDirection)*.81);
        float sun = max(0., incidence) * visibility * occlusion;
        if (d < 1900.) sun *= 1. - .87 * max(cabinShade(car), cabinShade(passing));
        // Retain the large cloud banks in the photographed sky over the far ridges.
        if (d > 1650.) {
          vec3 toCloud = world - vec3(0.,1711.,0.) + sunDirection * ((4850.-world.y)/sunDirection.y);
          vec3 cloud = textureLod(skyMap,skyUV(normalize(toCloud)),5.6).rgb;
          float shadow = smoothstep(-.21,-.028,cloud.r-cloud.b) * smoothstep(1650.,3600.,d);
          sun *= 1. - .28*shadow;
        }

        float nearTurf = 1. - smoothstep(24., 220., camDist);
        float midTurf  = 1. - smoothstep(380., 2600., camDist);
        vec2 rug = vec2(world.x + world.y * .24, world.z - world.y * .16);
        float medBlade = (texture2D(alpine, rug / 15.).g - .5) * midTurf;
        vec2 turfPatch = texture2D(alpine, rug / 84.).gb - .5;
        float high = smoothstep(1650., 2050., world.y) * (1. - snow);
        rgb = mix(rgb, vec3(.239, .258, .183), high * (1. - smoothstep(.036, .185, grey)) * .42);
        rgb = pasture(rgb,veg,steepness,camDist,medBlade,site.r);
        rgb *= 1. + (medBlade * .39 + turfPatch.y * .28 + turfPatch.x * .33 * midTurf) * (.22 + .78 * veg);

        // Subtle earthy scree collar eases bare turf-to-cliff breaks without grey pebble patches.
        float screeZone = smoothstep(.11, .28, steepness) * (1. - rock) * bareSlope * (1. - snow) * alpineZone;
        float screeGrain = texture2D(alpine, world.xz / 9.).g * .55 + texture2D(alpine, world.xz / 32.).b * .45;
        vec3 screeCol = mix(vec3(.31, .32, .27), vec3(.47, .45, .39), screeGrain);
        rgb = mix(rgb, screeCol, screeZone * .30);

        float farRidge = smoothstep(2800., 7500., d);
        vec3 grassTint = mix(vec3(1.10, 1.09, .92), vec3(1.01, 1.02, .95), farRidge);
        rgb *= mix(vec3(1.02, 1.04, 1.06), grassTint, meadow);
        // Retain the actual bands of dark outcrop and pale scree at a
        // distance; rely on the vertical scan where the aerial view smears.
        float outcrop = smoothstep(470.,2400.,camDist) * smoothstep(.08,.42,slopeY);
        stone *= 1. + outcrop * clamp((grey-.32)*1.18,-.28,.37);
        rgb = mix(rgb, stone, rock * (.97-.32*outcrop));
        float snowDust = smoothstep(2450., 3250., world.y) * rock * smoothstep(.18, .48, grey)
                       * smoothstep(.05, .35, n.y + ledge * .3);
        float snowMask = clamp(snow * .46 + snowDust * .28, 0., .65);
        rgb = mix(rgb, vec3(.91, .94, .99) * (1. + ledge * .14), snowMask);
        rgb = crest(rgb, snow);

        float skyUp = clamp(mix(n.y,face.y,rock) * .5 + .5, 0., 1.);
        vec3 shade = mix(vec3(.48, .595, .77), vec3(.64, .74, .91), skyUp);
        vec3 snowShade = mix(vec3(.58, .72, .94), vec3(.73, .82, .95), skyUp);
        vec3 amb = mix(shade, snowShade, snow * .65);
        float bounce = max(0., dot(n, normalize(vec3(-sunDirection.x, -.25, -sunDirection.z)))) * (1. - skyUp * .5);
        float grassSheen = pow(max(0., 1. - abs(dot(n, viewDir))), 2.5) * meadow * sun * (1. - rock) * nearTurf * .09;
        vec3 lit = rgb * (amb + vec3(1.01, .82, .49) * sun + vec3(.08, .085, .075) * bounce + vec3(.16, .18, .06) * grassSheen) * ao;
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
        gl_FragColor = vec4(aerial(lit, shafts), 1.);
      }`,
  }))
  return {
    terrain, car, passing,
    async loadCloseups() {
      const [wengen, ridge, tufts, summits, herbs, trails, verge, { alpineTerrace }] = await Promise.all([
        photo('village.webp', 2), photo('ridge.webp', 4), binary('meadow.bin'), photo('summits.webp', 2),
        photo('herbs.webp', 2), photo('trails.png'), binary('verge.bin'), import('./maennlichen'),
      ])
      locations.wengen.value = wengen
      locations.ridge.value = ridge
      locations.summits.value = summits
      locations.trails.value = trails
      const plants = meadow(tufts, verge, time, { ridge, wengen, herbs, trails, clouds: maps.clouds, contact: maps.contact }, cloudLight)
      plants.add(alpineTerrace(herbs, maps.sward, maps.limestone, time))
      return plants
    },
    showStations: locations.showStations,
  }
}

function skyDome(sky: THREE.Texture, clouds: THREE.Texture, time: THREE.IUniform<number>) {
  sky.wrapS = THREE.RepeatWrapping
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 18), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { skyMap: { value: sky }, clouds: { value: clouds }, time },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww;
      }`,
    fragmentShader: `
      ${daylight}
      ${cloudLight}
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
        float high = smoothstep(1280.,2230.,cameraPosition.y);
        vec3 blue = photo * vec3(.89,1.04,1.103) + vec3(-.023,.044,.056) - vec3(.05,.036,.019)*high;
        vec3 white = vec3(.49,.57,.68) + vec3(.56,.45,.31)*smoothstep(.39,1.,photo.g);
        vec3 rgb = mix(blue,white,cloud);
        // Intersect the lower cloud deck from the passenger's actual eye,
        // then follow the same sunlight down to the moving shadow field.
        vec3 overhead = cameraPosition + dir * (4400.-cameraPosition.y) / max(.09,dir.y);
        float veil = cloudCover(overhead);
        float cover = smoothstep(.48,.76,veil) * smoothstep(.12,.51,dir.y);
        vec3 vapor = mix(vec3(.87,.905,.97),vec3(.60,.69,.815),smoothstep(.63,.83,veil));
        rgb = mix(rgb,vapor,.56*cover);
        rgb += vec3(.23,.128,.053)*pow(facing,17.) + vec3(.54,.39,.198)*pow(facing,128.)*(1.-.64*cover);
        vec3 rolloff = .84 + .152 * (1. - exp(-max(vec3(0.), rgb-.84)/.152));
        rgb = mix(rgb, rolloff, step(vec3(.84),rgb));
        gl_FragColor = vec4(mix(horizon(dir),rgb,1.-exp(-max(0.,dir.y)*(7.5+1.9*high))),1.);
      }`,
  }))
  dome.frustumCulled = false
  dome.renderOrder = 10
  return dome
}

export async function addScenery(
  scene: THREE.Scene, passenger: ReturnType<typeof createPassengerCar>, passingCar: THREE.Group,
  sun: THREE.DirectionalLight, progress: (percent: number) => void,
) {
  let complete = 0
  const geometry = [binary('terrain.bin'), binary('village.bin'), binary('trees.bin')]
  const textures = [
    photo('slope.webp', 2), photo('valley.webp', 2), photo('peaks.webp', 2),
    photo('spruce.webp', 2), photo('sky.webp'), photo('strata.webp', 2),
    photo('reflection.webp'), photo('chalets.webp', 2), photo('alpine.webp'),
    photo('relief.webp'), photo('contact.webp'), photo('sward.webp', 2),
    photo('needles.webp', 2), photo('clouds.webp'), photo('canopy.webp'), photo('west.webp', 2),
  ]
  const tracked = <T>(asset: T) => {
    progress(++complete / (geometry.length + textures.length + 1))
    return asset
  }
  const cabin = Promise.all([import('./wengenCabin'), binary('cabin.glb')])
    .then(([module, data]) => module.fitWengenCabin(passenger, data))
  const [[heights, houses, trees], [slope, valley, peaks, silhouettes, sky, limestone,
    reflection, chalets, alpine, relief, contact, sward, spruce, clouds, canopy, west], { bystanders }, updateCabin] = await Promise.all([
    Promise.all(geometry.map(asset => asset.then(tracked))),
    Promise.all(textures.map(asset => asset.then(tracked))),
    import('./walkers'),
    cabin.then(tracked),
  ])
  const time = { value: 0 }
  const light = localSun(clouds.image, sun)
  const riders = bystanders([
    [-1.04,.01,-1.75,-1.86,12], [-1.16,.01,.74,-1.13,8], [-1.06,.01,2.04,-1.8,9],
    [.37,.01,-1.91,2.22,17], [1.06,.01,-.49,.26,3], [1.04,.01,.64,-2.83,19],
  ],'hiker')
  passingCar.add(riders.group)
  const flock = soaringBirds(time, atmosphere)
  const { terrain, loadCloseups, car, passing, showStations } = ground(
    heights, { slope, valley, peaks, west, limestone, sward, alpine, clouds, relief, contact, skyMap: sky }, time)
  const town = village(houses, chalets, atmosphere, relief, clouds, canopy, time)
  const woods = forest(trees, { silhouettes, spruce, valley, relief, canopy, clouds }, atmosphere, time)
  // Let cabin walls and station floors hide the landscape, then reject
  // branches and buildings behind the hills before shading them.
  terrain.renderOrder = 1
  town.renderOrder = woods.renderOrder = 2
  scene.add(skyDome(sky, clouds, time), terrain, flock.birds, town, woods)
  reflection.flipY = true
  reflection.mapping = THREE.EquirectangularReflectionMapping
  reflection.colorSpace = THREE.SRGBColorSpace
  scene.environment = reflection
  scene.environmentIntensity = .95
  return {
    spruce, loadCloseups,
    update(seconds: number, trip: Journey) {
      time.value = seconds
      light(seconds)
      updateCabin(seconds, trip)
      riders.group.visible = trip.quick && passenger.car.position.distanceToSquared(passingCar.position)<200**2
      if (riders.group.visible) riders.update(seconds)
      flock.update(seconds)
      showStations.value = !trip.quick
      car.value.copy(passenger.car.position)
      passing.value.copy(passingCar.position)
    },
  }
}
