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
  uniform sampler2D reflected, depthMap, ripples, shadowHeights;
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
  vec3 mirrorColor(vec3 eye, vec3 n, float footprint, float chop) {
    vec4 hit = projected * vec4(world.x,0.,world.z,1.);
    vec2 screen = hit.xy/hit.w;
    vec2 uv = .5 + .5*screen;
    float z = textureLod(depthMap,uv,0.).r;
    float travel = clamp(1.-hit.w*(depthScale.x + z*depthScale.y),0.,1.);
    vec3 turn = reflect(-eye,n) - reflect(-eye,vec3(0.,1.,0.));
    vec4 offset = projected * vec4(turn,0.);
    vec2 shift = offset.xy - screen*offset.w;
    shift *= .34 * travel / (1.+4.*length(shift));
    float blur = mix(.18,1.45,travel) * (.36 + .66*chop + .38*smoothstep(.3,2.,footprint));
    if (blueHour) {
      // Keep the hot cores of windows in the sharp sample. Ripples spread
      // the rest vertically rather than smearing adjacent buildings together.
      vec2 hitUV = clamp(uv+shift*vec2(.85,1.74),.002,.998);
      vec3 core = textureLod(reflected,hitUV,.58*blur).rgb;
      vec3 spread = textureLod(reflected,hitUV,blur+1.2).rgb;
      return mix(core,spread,.21) + .74*core*core*core;
    }
    return textureLod(reflected,clamp(uv+shift,.002,.998),blur).rgb;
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

  // Winds and current shear the prop wash away from the straight bow wave.
  void fromBoat(vec2 at, vec4 boat, float scale, float turbulence, float footprint,
                inout vec2 slope, inout float foam, inout float light) {
    vec2 delta = (at-boat.xy)/scale;
    vec2 across = vec2(-boat.w,boat.z);
    float lateral = dot(delta,across);
    float back = 11.8 - dot(delta,boat.zw);
    float side = abs(lateral);
    if (back < -5. || back > 182. || side > 62.) return;
    float t = max(0.,back);
    float activeWake = smoothstep(-1.,3.,back)*(1.-smoothstep(56.,180.,t));
    float bow = 2.72 + .265*t + .33*sqrt(t);
    float drift = turbulence * (.67+.049*t);
    float fringe = side-bow;
    float breaking = 1.-smoothstep(.04,.84+.041*t,abs(fringe+drift));
    breaking += .54*(1.-smoothstep(.04,.7+.029*t,abs(fringe+drift+1.65+.032*t)));
    float swell = sin(2.98*fringe + drift) * exp(-abs(fringe)*.17);
    slope += activeWake * (.064*swell) * (across*sign(lateral) + .28*boat.zw);
    float churn = 1.-smoothstep(.69,2.1+t*.071,abs(side-2.85+.028*t+.87*drift));
    churn *= smoothstep(20.,24.,t) * (1.-smoothstep(31.,132.,t));
    float wash = 1. - smoothstep(.65,1.36,abs(side-3.7+drift));
    wash *= smoothstep(-.7,4.,back) * (1.-smoothstep(21.,26.,t));
    float aerated = clamp(.57 + turbulence*1.08 + .13*swell, .10,1.);
    float cover = (.74*breaking*activeWake + 1.14*churn + .8*wash) * aerated;
    foam = max(foam,clamp(cover,0.,.96)*(1.-smoothstep(3.,10.,footprint)));
    float hull = max(side-3.8,abs(back-11.8)-11.);
    light *= mix(.32,1.,smoothstep(-.8,2.9,hull));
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
    float span = max(length(dFdx(p)),length(dFdy(p)));
    float edge = min(abs(bankDistance.x),abs(bankDistance.y));
    float openWater = smoothstep(.3,31.,edge);
    vec2 current = vec2(.57,.085)*time;
    vec3 eddy = texture2D(ripples,(p-current)/314.).rgb-.5;
    float gust = clamp(.75+.72*eddy.z+.32*eddy.y,.4,1.18);
    vec2 q = p-current + eddy.xy*.62;
    mat2 oblique = mat2(.35,-.93675,.93675,.35);
    mat2 crosswind = mat2(.841,.541,-.541,.841);
    vec3 a = texture2D(ripples,(q-vec2(1.24,.86)*time)/35.4).rgb-.5;
    vec3 b = texture2D(ripples,(crosswind*q-vec2(.62,.51)*time)/12.45).rgb-.5;
    vec3 c = texture2D(ripples,(oblique*q-vec2(.235,.21)*time)/4.07).rgb-.5;
    vec3 d = texture2D(ripples,(q+vec2(.081,-.12)*time)/1.538).rgb-.5;
    float detail = 1.-smoothstep(.028,.21,span);
    float chop = gust * mix(.77,1.,openWater);
    vec2 slope = vec2(0.);
    for (int i = 0; i < SWELLS; i++) {
      vec4 wave = waves[i];
      float phase = dot(wave.xy,p) - wave.z*time + 2.4*float(i);
      slope += wave.xy * wave.w * cos(phase) * (1. - smoothstep(.7,2.8,span*length(wave.xy)));
    }
    slope += chop*(.227*a.xy + .217*(b.xy*crosswind) + .21*(c.xy*oblique) + .14*d.xy*detail);
    float bridge = abs(p.x + 15.394 + .047*p.y - 59.8);
    float shade = 1.-smoothstep(14.,18.,bridge);
    float highRise = texture2D(shadowHeights,(p-vec2(0.,480.))/4096.+.5).r;
    float light = (1.-.91*shade)*(1.-.82*smoothstep(.001,.024,highRise));
    light *= 1. - .83*max(cabin(car),cabin(other));
    float foam = 0.;
    float froth = 1.04*a.z + 1.36*b.z + .79*c.z + .49*d.z;
    for (int i = 0; i < BOATS; i++) {
      fromBoat(p,wakes[i].course,wakes[i].scale,froth,span,slope,foam,light);
    }
    vec3 n = normalize(vec3(-slope.x,1.,-slope.y));
    float cosine = clamp(dot(n,eye),.015,1.);
    vec3 reflectedLight = mirrorColor(eye,n,span,chop);
    float quay = 1.-smoothstep(0.,2.2,edge);
    float pier = max(abs(p.x+24.4)-6.86,abs(p.y-853.25)-7.79);
    if (blueHour) {
      vec3 body = vec3(.033,.102,.175) * (.88+.21*openWater+.38*eddy.y+.29*a.z);
      float fresnel = .036+.79*pow(1.-cosine,4.);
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
      water += glitter*(.72+.28*chop);
      water *= (1.-.35*quay)*(1.-.47*(1.-smoothstep(-.8,1.6,pier)));
      vec3 bubbles = vec3(.39,.515,.71)+vec3(.21,.105,.03)*glitter;
      water = mix(water,bubbles,foam);
      gl_FragColor = vec4(mix(aerial(water),atmosphere(),smoothstep(1860.,3210.,range)),1.);
      return;
    }
    float silt = clamp(.43-.42*openWater + .55*eddy.z + .18*a.z,0.,1.);
    vec3 body = mix(vec3(.112,.252,.269),vec3(.284,.351,.302),silt);
    body += (1.-cosine)*vec3(.04,.065,.09) + .047*eddy.y;
    body *= vec3(.68,.76,.84) + vec3(.32,.24,.16)*light;
    body *= 1. + .24*a.z + .13*b.z + .058*c.z + .06*world.y;
    float fresnel = .028 + .86*pow(1.-cosine,4.65);
    vec3 water = sqrt(mix(body*body,reflectedLight*reflectedLight,fresnel));
    // Conserve broad sun glints as sub-pixel ripples leave the mip chain.
    vec3 halfRay = normalize(eye+sun);
    float alignment = max(0.,dot(n,halfRay));
    float rough = .014 + .022*(1.-detail) + .028*smoothstep(.06,1.1,span);
    float r2 = rough*rough;
    float shine = r2 / max(.00001,1. - alignment*alignment + r2);
    vec3 gold = vec3(1.,.854,.636);
    water += light*gold*(.185*pow(alignment,65.) + shine*shine*.0027/r2);
    water *= (1.-.34*quay)*(1.-.42*(1.-smoothstep(-.8,1.6,pier)));
    foam = max(foam,quay*smoothstep(.10,.84,froth+2.*world.y)*.35);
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

export function tidalWater(scene: THREE.Scene, sky: string, time: THREE.IUniform<number>, wakes: {course: THREE.Vector4, scale: number}[],
  ripples: THREE.Texture, banks: ArrayBuffer, shadowHeights: THREE.Texture, car: THREE.Vector3, other: THREE.Vector3,
  blueHour: THREE.IUniform<boolean>) {
  const mirror = waterMirror(scene,768,432)
  const { map, grid } = waterline(banks)
  ripples.wrapS = ripples.wrapT = THREE.RepeatWrapping
  const surface = new THREE.Mesh(new THREE.RingGeometry(0,1,136,132).rotateX(-Math.PI/2), new THREE.ShaderMaterial({
    uniforms: {
      ...mirror.uniforms, time, blueHour, waves: { value: swell }, ripples: { value: ripples },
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
