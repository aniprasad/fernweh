import * as THREE from 'three'

// Long waves carry the hulls. Shorter wind waves only affect the normal.
const swell = [
  [34, .20, .080], [19.6, -.62, .061], [12.7, 1.15, .038], [7.8, .48, .027],
].map(([length, heading, amplitude]) => {
  const k = 2 * Math.PI / length
  const x = k * Math.cos(heading), z = k * Math.sin(heading)
  return new THREE.Vector4(x, z, Math.sqrt(9.81 * k) + .38 * x + .06 * z, amplitude)
})

export function waterHeight(x: number, z: number, time: number) {
  let height = 0
  for (let i = 0; i < swell.length; i++) {
    const wave = swell[i]
    height += wave.w * Math.sin(x * wave.x + z * wave.y - time * wave.z + 2.4 * i)
  }
  return height
}

function waterline(buffer: ArrayBuffer) {
  const banks = new Int16Array(buffer)
  const levels = new Float32Array(banks.length / 3 * 2)
  for (let i = 0; i < banks.length; i += 3) {
    levels[2*i/3] = banks[i+1]
    levels[2*i/3+1] = banks[i+2]
  }
  const map = new THREE.DataTexture(levels, levels.length / 2, 1, THREE.RGFormat, THREE.FloatType)
  map.needsUpdate = true
  return { map, grid: new THREE.Vector2(banks[0], banks[3] - banks[0]) }
}

const vertex = `
  uniform vec4 waves[SWELLS];
  uniform sampler2D banks;
  uniform vec2 grid;
  uniform float time;
  varying vec3 world;
  varying vec2 bankDistance;

  void main() {
    // Fine rings below the viewer, broader towards the horizon. Only the
    // tessellation follows the lens: every phase uses fixed world metres.
    float u = length(position.xz);
    float r = 9. * (exp(7. * u) - 1.);
    vec2 p = cameraPosition.xz + position.xz * r / max(.001,u);
    float height = 0.;
    for (int i = 0; i < SWELLS; i++) {
      vec4 wave = waves[i];
      float phase = dot(wave.xy,p) - wave.z*time + 2.4*float(i);
      float attenuation = 1. - smoothstep(1.15, 2.65, length(wave.xy)*.054*(9.+r));
      height += wave.w * sin(phase) * attenuation;
    }
    world = vec3(p.x, height, p.y);
    float column = clamp((p.x-grid.x)/grid.y, 0., float(textureSize(banks,0).x-1));
    int j = min(int(column),textureSize(banks,0).x-2);
    vec2 water = mix(texelFetch(banks,ivec2(j,0),0).rg,
                     texelFetch(banks,ivec2(j+1,0),0).rg, column-float(j));
    bankDistance = vec2(p.y-water.x, water.y-p.y);
    gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
  }`

const optics = `
  uniform sampler2D reflected, depthMap, ripples, streaks, shadowHeights;
  uniform sampler2D banks;
  uniform vec2 grid;
  uniform mat4 projected;
  uniform vec2 depthScale;
  struct Wake { vec4 course; float scale; };
  uniform vec4 waves[SWELLS];
  uniform Wake wakes[BOATS];
  uniform vec3 car, other;
  varying vec2 bankDistance;

  // A piling and its reflection must touch. Bend the remaining length of
  // the reflected ray, not the part between the viewer and the surface.
  vec3 mirrorColor(vec3 eye, vec3 n, float footprint, float chop, vec2 eddy) {
    vec4 hit = projected * vec4(world.x,0.,world.z,1.);
    vec2 screen = hit.xy/hit.w;
    vec2 uv = .5 + .5*screen;
    float z = textureLod(depthMap,uv,0.).r;
    float travel = clamp(1.-hit.w*(depthScale.x + z*depthScale.y),0.,1.);
    vec3 turn = reflect(-eye,n) - reflect(-eye,vec3(0.,1.,0.));
    vec4 offset = projected * vec4(turn,0.);
    vec2 shift = offset.xy - screen*offset.w;
    // Long ripples keep breaking up the vertical ribbons even when the
    // short waves filter out at grazing angles from the promenade.
    float coarse = smoothstep(.48,6.,footprint);
    shift *= vec2(.21,.49)/(1.+3.8*length(shift));
    shift += eddy*vec2(.008,.056)*chop*(.3+.7*coarse);
    vec2 hitUV = clamp(uv+shift*travel,.002,.998);
    float blur = mix(.16,1.5,travel)*(.25+.82*chop+.43*coarse);
    vec3 core = textureLod(reflected,hitUV,.62*blur).rgb;
    vec3 spread = textureLod(reflected,hitUV,blur+1.18).rgb;
    vec3 color = mix(core,spread,(.11+.30*chop)*travel);
    return blueHour ? color + .74*core*core*core : color;
  }

  // Sub-pixel bulbs lose energy in the mirror texture. Resolve their
  // glints against the actual wave normals, including the boat wakes.
  float glint(vec3 eye, vec3 n, vec3 lamp) {
    vec3 ray = lamp-world;
    float d = length(ray);
    vec3 halfway = normalize(eye+ray/d);
    float loss = max(0.,1.-dot(halfway,n));
    return (.68*exp(-684.*loss)+.21*exp(-142.*loss))/(1.+.0025*d);
  }

  float post(vec3 eye, vec3 n, float x, bool west) {
    if (abs(x)>640. || (west && x>10. && x<75.)) return 0.;
    int column = int(round((x-grid.x)/grid.y));
    vec2 bank = texelFetch(banks,ivec2(column,0),0).rg;
    vec3 source = vec3(x,6.36,west ? bank.x-3.53 : bank.y+3.53);
    return glint(eye,n,source)*(.89+.28*sin(17.*x));
  }

  vec3 quayside(vec3 eye, vec3 n) {
    float across = eye.z-.153*eye.x;
    bool west = across > 0.;
    float distanceToBank = (west ? bankDistance.x : bankDistance.y)+3.53;
    float u = (world.x-eye.x*distanceToBank/max(.06,abs(across)))/32.;
    float x = floor(u)*32.;
    float a = post(eye,n,x,west)*(1.-smoothstep(.39,1.,fract(u)));
    float b = post(eye,n,x+32.,west)*smoothstep(0.,.61,fract(u));
    return vec3(.92,.493,.194)*(a+b);
  }

  // Integrate across each streak, not along the sight line. A long glancing
  // pixel at the pier can still resolve the two propellers on a distant ferry.
  float ribbon(float at, float width, float pixel) {
    float radius = width+.34*pixel;
    return (1.-smoothstep(.06*radius,radius,abs(at)))*width/radius;
  }

  void fromBoat(vec2 at, vec4 boat, float scale, vec2 turbulence, mat2 pixel,
                inout vec2 slope, inout float foam, inout float contact) {
    vec2 delta = (at-boat.xy)/scale;
    vec2 across = vec2(-boat.w,boat.z);
    float lateral = dot(delta,across);
    float back = 11.8 - dot(delta,boat.zw);
    float side = abs(lateral);
    if (back < -4. || back > 204. || side > 17.+.33*back) return;
    float t = max(0.,back);
    vec2 normal = across*sign(lateral)+.29*boat.zw;
    float armPixel = length(normal*pixel)/scale;
    float beamPixel = length(across*pixel)/scale;
    float fade = smoothstep(-.9,3.,back)*(1.-smoothstep(64.,202.,t));
    float arm = 2.73+.276*t+.29*sqrt(t);
    float drift = turbulence.x*(.72+.047*t);
    float fringe = side-arm+drift;
    float crests = ribbon(fringe,1.05+.029*t,armPixel)
                 + .49*ribbon(fringe+2.04+.041*t,.78+.023*t,armPixel);
    float wave = sin(2.85*fringe/(1.+.006*t))*exp(-abs(fringe)*.16);
    slope += normal*(.092*wave*fade)*(1.-smoothstep(.68,2.9,armPixel));

    // Twin catamaran jets broaden and mix downstream. The small launch
    // has one screw. All three trails shear with the moving current.
    float stern = max(0.,t-23.4);
    float twin = smoothstep(.6,.9,scale);
    float offset = 2.87*twin*(1.-smoothstep(7.,61.,stern));
    float track = abs(lateral+.62*drift)-offset;
    float wash = ribbon(track,2.3-.68*twin+.054*stern,beamPixel);
    wash *= smoothstep(21.,24.,back)*(1.-smoothstep(33.,169.,stern));
    float bow = ribbon(side-3.73+.58*drift,1.31,beamPixel);
    bow *= smoothstep(-.7,4.,back)*(1.-smoothstep(21.,26.,t));
    float bubbles = .22+.78*smoothstep(-.31,.26,turbulence.y+.14*wave);
    float cover = (.83*crests*fade+1.24*wash+.92*bow)*bubbles;
    foam = max(foam,min(.96,cover)*(1.-smoothstep(7.,27.,beamPixel)));
    float beam = mix(1.46,3.8,smoothstep(.5,6.,back));
    float hull = max(side-beam,abs(back-11.8)-11.);
    contact *= mix(.42,1.,smoothstep(-.8,2.35,hull));
  }

  float cabin(vec3 c) {
    vec2 edge = abs(c.xz - world.xz - sun.xz*(c.y+1.4)/sun.y) - vec2(2.64,3.15);
    return 1.-smoothstep(-.26,1.45,max(edge.x,edge.y));
  }

  void main() {
    vec2 p = world.xz;
    vec3 sight = cameraPosition-world;
    float range = length(sight);
    vec3 eye = sight/range;
    mat2 pixel = mat2(dFdx(p),dFdy(p));
    float span = max(length(pixel[0]),length(pixel[1]));
    float edge = min(abs(bankDistance.x),abs(bankDistance.y));
    float openWater = smoothstep(.3,31.,edge);
    vec2 current = vec2(.57,.085)*time;

    // Long wind lanes run with the channel, not the tram. Slower patches
    // warp them across the tide; the banks shelter the short wind ripples.
    const mat2 channel = mat2(.9885,-.1512,.1512,.9885);
    vec2 flow = channel*(p-current);
    vec3 wind = texture2D(streaks,(flow-vec2(2.3,.21)*time)/vec2(533.,293.)).rgb-.5;
    vec2 lanes = flow+wind.rg*vec2(31.,8.6)-vec2(1.48,.12)*time;
    vec3 bands = texture2D(streaks,lanes/vec2(187.,91.)).rgb-.5;
    float slick = smoothstep(-.105,.16,.64*bands.r+.31*wind.r+.19*bands.g);
    float gust = clamp(.92+.61*wind.g+.36*bands.g,.5,1.23);
    vec3 eddy = texture2D(ripples,(p-current*3.9+wind.rg*3.1)/234.).rgb-.5;
    vec2 shear = flow+wind.gr*vec2(10.,3.7)+bands.rg*vec2(2.7,1.1)+eddy.xy*.81-vec2(.61,.058)*time;
    vec3 threads = texture2D(streaks,shear/vec2(43.8,17.5)).rgb-.5;
    float chop = gust*(1.-.56*slick)*mix(.69,1.,openWater)*(1.+.54*threads.r);
    vec2 q = p-current+eddy.xy*.71+wind.rg*.93;
    mat2 oblique = mat2(.35,-.93675,.93675,.35);
    mat2 crosswind = mat2(.841,.541,-.541,.841);
    vec3 a = texture2D(ripples,(q-vec2(1.24,.86)*time)/35.4).rgb-.5;
    vec3 b = texture2D(ripples,(crosswind*q-vec2(.62,.51)*time)/12.45).rgb-.5;
    vec3 c = texture2D(ripples,(oblique*q-vec2(.235,.21)*time)/4.07).rgb-.5;
    vec3 d = texture2D(ripples,(q+vec2(.081,-.12)*time)/1.538).rgb-.5;
    float detail = 1.-smoothstep(.028,.21,span);
    vec2 slope = vec2(0.);
    for (int i = 0; i < SWELLS; i++) {
      vec4 wave = waves[i];
      float phase = dot(wave.xy,p) - wave.z*time + 2.4*float(i);
      slope += wave.xy * wave.w * cos(phase) * (1. - smoothstep(.7,2.8,span*length(wave.xy)));
    }
    slope += chop*(.113*eddy.xy + .227*a.xy + .217*(b.xy*crosswind) + .21*(c.xy*oblique) + .14*d.xy*detail);
    vec2 deck = p-vec2(-24.4,853.2);
    float pier = max(abs(deck.x)-6.86,abs(deck.y)-7.79);
    if (pier < 3.) {
      // Water curls downstream of the three rows of promenade piles.
      vec2 spacing = vec2(5.6,6.75);
      vec2 lee = channel*(deck-clamp(round(deck/spacing),-1.,1.)*spacing);
      float tail = smoothstep(-.31,.44,lee.x)*(1.-smoothstep(.65,2.7,lee.x));
      float side = abs(lee.y+.13*b.z)-.4-.16*lee.x;
      slope += vec2(-.15,1.)*tail*(1.-smoothstep(.04,.56,abs(side)))*(.18*a.z+.16*c.x);
    }
    float bridge = abs(p.x + 15.394 + .047*p.y - 59.8);
    float shade = 1.-smoothstep(14.,18.,bridge);
    float highRise = texture2D(shadowHeights,(p-vec2(0.,480.))/4096.+.5).r;
    float light = (1.-.91*shade)*(1.-.82*smoothstep(.001,.024,highRise));
    light *= 1. - .83*max(cabin(car),cabin(other));
    float foam = 0., contact = 1.;
    vec2 turbulence = vec2(.72*bands.b+.82*a.z+.51*eddy.z,
                           1.28*(threads.b-.03)+.89*b.z+.64*c.z+.37*d.z+.51*bands.b);
    for (int i = 0; i < BOATS; i++) {
      fromBoat(p,wakes[i].course,wakes[i].scale,turbulence,pixel,slope,foam,contact);
    }
    vec3 n = normalize(vec3(-slope.x,1.,-slope.y));
    float cosine = clamp(dot(n,eye),.015,1.);
    vec3 reflectedLight = mirrorColor(eye,n,span,chop,eddy.xy);
    float quay = 1.-smoothstep(0.,2.2,edge);
    float occlusion = (1.-.34*quay)*(1.-.44*(1.-smoothstep(-.8,1.6,pier)))*contact;
    float grazing = 1.-cosine;
    float fresnel = (blueHour ? .036+.79*pow(grazing,4.) : .028+.86*pow(grazing,4.65));
    fresnel = min(.94,fresnel*(1.-.23*chop)+.11*slick*grazing+.013*chop);
    if (blueHour) {
      vec3 body = vec3(.033,.102,.175)*(.88+.21*openWater+.38*eddy.y+.29*a.z+.28*wind.g+.29*threads.r-.11*slick);
      vec3 water = sqrt(mix(body*body,reflectedLight*reflectedLight,fresnel));
      vec3 glitter = quayside(eye,n);
      for (int i=0; i<BOATS; i++) {
        vec4 boat = wakes[i].course;
        float size = wakes[i].scale;
        if (distance(boat.xy,p)>364.) continue;
        for (int j=-1; j<=1; j++) {
          vec2 at = boat.xy + boat.zw*(float(j)*5.8*size);
          glitter += vec3(.78,.427,.146)*size*glint(eye,n,vec3(at.x,3.8*size,at.y));
        }
      }
      water = (water+glitter*(.66+.39*chop))*occlusion;
      vec3 bubbles = vec3(.39,.515,.71)+vec3(.21,.105,.03)*glitter;
      water = mix(water,bubbles,foam);
      gl_FragColor = vec4(mix(aerial(water),atmosphere(),smoothstep(1860.,3210.,range)),1.);
      return;
    }
    float silt = clamp(.57-.39*openWater + .32*eddy.z + .26*wind.b + .16*a.z,0.,1.);
    vec3 body = mix(vec3(.127,.205,.237),vec3(.289,.320,.262),silt);
    float crest = clamp(.5+eddy.z+a.z+.58*b.z,0.,1.);
    body += grazing*vec3(.04,.065,.09) + vec3(.04,.071,.064)*light*chop*crest;
    body *= vec3(.68,.76,.84) + vec3(.32,.24,.16)*light;
    body *= 1. + .22*a.z + .13*b.z + .058*c.z + .24*eddy.y + .21*bands.g + .27*threads.r - .12*slick;
    vec3 water = sqrt(mix(body*body,reflectedLight*reflectedLight,fresnel));
    // The broad sun path follows the gusts, the sharp highlights follow
    // individual tilted facets. Only ferries make white water here.
    vec3 halfRay = normalize(eye+sun);
    float alignment = max(0.,dot(n,halfRay));
    float path = exp(-(1.-halfRay.y*halfRay.y)/(.012+.028*chop*chop));
    float rough = .012 + .013*chop + .018*(1.-detail) + .024*smoothstep(.06,1.1,span);
    float r2 = rough*rough;
    float shine = r2 / max(.00001,1. - alignment*alignment + r2);
    vec3 gold = vec3(1.,.854,.636);
    float sunlit = path*(.09+.14*chop)*(.76+.4*crest)+.17*pow(alignment,85.)+shine*shine*.0036/r2;
    water = (water+light*gold*sunlit/(1.+.84*sunlit))*occlusion;
    vec3 bubbles = mix(vec3(.59,.65,.69),vec3(.94,.946,.88),light);
    water = mix(water,bubbles,foam);
    gl_FragColor = vec4(mix(aerial(water),atmosphere(),smoothstep(1860.,3210.,range)),1.);
  }`

// Only layer 1 contributes to the reflection. The caller decides when the
// mirrored view needs refreshing; all tiles of a print use the same pass.
export function waterMirror(scene: THREE.Scene, width: number, height: number) {
  const mirror = new THREE.PerspectiveCamera()
  mirror.layers.set(1)
  mirror.matrixAutoUpdate = false
  const flip = new THREE.Matrix4().makeScale(1,-1,1)
  const projected = new THREE.Matrix4()
  const depthScale = new THREE.Vector2()
  const target = new THREE.WebGLRenderTarget(width, height, {
    depthTexture: new THREE.DepthTexture(width, height),
    generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  })
  return {
    uniforms: {
      projected: { value: projected }, depthScale: { value: depthScale },
      reflected: { value: target.texture }, depthMap: { value: target.depthTexture },
    },
    reflect(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) {
      mirror.matrix.copy(flip).multiply(camera.matrixWorld).multiply(flip)
      mirror.updateMatrixWorld(true)
      // Leave a margin for ripples at the edges of the view.
      mirror.projectionMatrix.copy(camera.projectionMatrix)
      mirror.projectionMatrix.elements[0] *= .88
      mirror.projectionMatrix.elements[5] *= .88
      projected.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
      depthScale.set(1/camera.near,1/camera.far-1/camera.near)
      const previous = renderer.getRenderTarget()
      const shadows = renderer.shadowMap.enabled
      try {
        // The initial mirror pass precedes the main shadow-map allocation.
        renderer.shadowMap.enabled = false
        renderer.setRenderTarget(target)
        renderer.render(scene, mirror)
      } finally {
        renderer.setRenderTarget(previous)
        renderer.shadowMap.enabled = shadows
      }
    },
    dispose() { target.dispose() },
  }
}

// The waves and vessel glints remain live. For a distant, stationary
// shoreline the mirror's extra margin lets us reuse the previous view.
export function shorelineReflection(mirror: ReturnType<typeof waterMirror>, brightness: () => number) {
  const last = new THREE.Vector3(), forward = new THREE.Vector3(), current = new THREE.Vector3()
  let lastLight = -1, fov = 0, aspect = 0
  return {
    reflect(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) {
      const position = current.setFromMatrixPosition(camera.matrixWorld)
      const moved = last.distanceToSquared(position) > 1.5
      current.setFromMatrixColumn(camera.matrixWorld,2)
      const level = brightness()
      if (!moved && forward.dot(current) > .9994 && Math.abs(lastLight-level) < .002 &&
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
      lastLight = level
      fov = camera.getEffectiveFOV()
      aspect = camera.aspect
    },
    dispose() {
      lastLight = -1
      mirror.dispose()
    },
  }
}

export function tidalWater(scene: THREE.Scene, sky: string, time: THREE.IUniform<number>, wakes: {course: THREE.Vector4, scale: number}[],
  ripples: THREE.Texture, streaks: THREE.Texture, banks: ArrayBuffer, shadowHeights: THREE.Texture, car: THREE.Vector3, other: THREE.Vector3,
  blueHour: THREE.IUniform<boolean>) {
  const mirror = waterMirror(scene,768,432)
  const { map, grid } = waterline(banks)
  ripples.wrapS = ripples.wrapT = THREE.RepeatWrapping
  streaks.wrapS = streaks.wrapT = THREE.RepeatWrapping
  const surface = new THREE.Mesh(new THREE.RingGeometry(0,1,136,132).rotateX(-Math.PI/2), new THREE.ShaderMaterial({
    uniforms: {
      ...mirror.uniforms, time, blueHour, waves: { value: swell }, ripples: { value: ripples }, streaks: { value: streaks },
      banks: { value: map }, grid: { value: grid }, shadowHeights: { value: shadowHeights },
      wakes: { value: wakes }, car: { value: car }, other: { value: other },
    },
    defines: { BOATS: wakes.length, SWELLS: swell.length },
    vertexShader: vertex, fragmentShader: sky + optics,
  }))
  surface.name = 'East River tide'
  surface.renderOrder = 2
  surface.frustumCulled = false
  scene.add(surface)
  return mirror
}
