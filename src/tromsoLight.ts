import * as THREE from 'three'
import type { Journey } from './journey'
import type { LightRig } from './ride'

export type TromsoLight = {
  night: THREE.IUniform<number>
  time: THREE.IUniform<number>
  lamps: THREE.IUniform<number>
  aurora: THREE.IUniform<number>
  streaks: THREE.IUniform<THREE.Texture>
}

// Kartverket's 2 m harbor grid, packed at 4 m per texel. Fade the edge
// rather than extending the last row of quays across the open sound.
export const harborField = `
  uniform sampler2D harbor;
  vec3 waterfront(vec2 point) {
    vec2 uv = (point+vec2(1330.,928.))/4096.;
    float edge = max(abs(uv.x),abs(uv.y));
    return texture2D(harbor,uv+.5).rgb*(1.-smoothstep(.455,.499,edge));
  }
`

// Display-space scattering for the custom terrain, city and water shaders.
export const tromsoHaze = `
  uniform float night, time, lamps, aurora;
  uniform sampler2D streaks;
  float west(vec3 ray) {
    return max(0.,dot(ray,vec3(-.924,0.,.382)));
  }
  vec3 horizon(vec3 ray) {
    float w = west(ray);
    float city = pow(max(0.,dot(ray,vec3(-.832,0.,-.555))),12.);
    return mix(mix(vec3(.698,.73,.825),vec3(1.,.69,.493),w*w),
               vec3(.149,.197,.287) + vec3(.09,.04,.023)*w + vec3(.212,.108,.042)*city, night);
  }
  vec3 polarAir(vec3 color, vec3 p) {
    vec3 v = p-cameraPosition;
    float d = max(.01,length(v));
    vec3 ray = v/d;
    float ground = 1.-smoothstep(10.,950.,p.y);
    float air = (1.-exp(-d*(.000052+.000039*ground)))*(.93-.29*night);
    vec3 mist = mix(vec3(.477,.574,.75),vec3(.095,.112,.187),night);
    vec3 scatter = mix(mist,horizon(ray),min(1.,.09+smoothstep(5300.,23500.,d)+.23*west(ray)));
    // A broken bank of low cloud threads through the saddles beyond town.
    // Sample in ground coordinates so the cliff enters it as we climb.
    if (d > 2200. && p.y < 820.) {
      vec2 uv = (p.xz - vec2(4.1,-1.33)*time)*vec2(.000106,.00029);
      vec3 shape = textureLod(streaks,uv,2.).rgb-.5;
      float height = p.y-335.-210.*shape.y;
      float bank = smoothstep(-.06,.23,shape.r+.35*shape.z)*exp(-height*height*.000036);
      float veil = bank*smoothstep(2200.,6800.,d);
      air += (1.-air)*veil*.41;
      scatter += mix(vec3(.193,.157,.118),vec3(.162,.083,.036),night)*veil;
    }
    return mix(mix(color,scatter,air),horizon(ray),smoothstep(23500.,29400.,d));
  }
`

// Meridian columns converge towards the magnetic zenith. Shear the folds
// slowly, independently of the finer ripples travelling across each one.
export const northernLights = `
  uniform sampler2D curtains;
  vec3 borealis(vec3 ray, float lod) {
    if (aurora == 0. || ray.y <= .035) return vec3(0.);
    vec2 plane = ray.xz - ray.y*vec2(.076,.283);
    float a = atan(-plane.x,-plane.y);
    float h = ray.y/length(vec3(plane,ray.y));
    float t = time*.044;
    float arc = sin(a*2.13+t*.39+.7*sin(t*.21));
    float fold = sin(5.26*a-.59*t+.41*arc);
    vec2 ripples = textureLod(streaks,vec2(a*.27+t*.023,.27*h+t*.012),3.).rg-.5;
    float drift = .13*arc+.048*fold+.004*sin(a*26.+t*1.47+h*1.2)+.043*ripples.x;
    float rise = .062*fold+.035*sin(t*.44)+.014*sin(a*12.+t+.46*arc)+.032*ripples.y;
    vec2 st = vec2(.5+(a+drift)*.159155,h*(1.+rise*.81)+rise*.54);
    vec3 fine = textureLod(curtains,st,lod+1.09).rgb;
    vec3 diffuse = textureLod(curtains,st,lod+4.13).rgb;
    vec3 layer = .38*fine+.74*diffuse;
    float ripple = .72+.24*sin(a*4.61+.61*t)+.14*fold+.18*ripples.y;
    float pulse = smoothstep(.04,.72,arc+.43*fold);
    vec3 glow = layer.x*vec3(.24,.68,.281) + layer.y*vec3(.047,.431,.295)
              + layer.z*mix(vec3(.268,.099,.181),vec3(.674,.112,.113),pulse);
    glow += .18*textureLod(curtains,st+vec2(.008,.025),lod+5.3).g*vec3(.20,.86,.69);
    return glow*ripple*smoothstep(.04,.156,h)*(1.-smoothstep(.72,.95,h));
  }
`

export function polarSky(scene: THREE.Scene, rig: LightRig, dusk: THREE.Texture, stars: THREE.Texture,
  curtains: THREE.Texture, wind: THREE.Texture) {
  dusk.wrapS = stars.wrapS = THREE.RepeatWrapping
  wind.wrapS = wind.wrapT = THREE.RepeatWrapping
  wind.anisotropy = 4
  const light: TromsoLight = {
    night: { value: 0 }, time: { value: 0 }, lamps: { value: 0 }, aurora: { value: 0 },
    streaks: { value: wind },
  }
  const material = new THREE.ShaderMaterial({
    uniforms: { ...light, duskMap: { value: dusk }, stars: { value: stars }, curtains: { value: curtains } },
    side: THREE.BackSide, depthWrite: false,
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = (projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
      }`,
    fragmentShader: `
      varying vec3 direction;
      uniform sampler2D duskMap, stars;
      ${tromsoHaze}
      ${northernLights}
      void main() {
        vec3 ray = normalize(direction);
        vec2 sky = vec2(.27+atan(-ray.x,-ray.z)*.159155,1.-asin(clamp(ray.y,0.,1.))*.63662);
        vec2 dx = dFdx(sky), dy = dFdy(sky);
        dx.x -= round(dx.x);
        dy.x -= round(dy.x);
        vec2 cloud = sky+vec2(.022*sin(time*.0011)+time*.000019,0.);
        vec3 photo = textureGrad(duskMap,cloud,dx,dy).rgb;
        float star = textureGrad(stars,sky,dx,dy).r;
        float glow = exp(-max(0.,ray.y)*6.);
        vec3 blue = mix(vec3(.024,.06,.136),horizon(ray),glow);
        float bank = smoothstep(.008,.17,textureLod(duskMap,cloud,6.).r-photo.r);
        vec3 scud = textureLod(streaks,vec2(sky.x*3.+time*.00057,sky.y*1.85),2.7).rgb-.5;
        float veil = smoothstep(-.07,.23,scud.r+.38*scud.b)*(1.-smoothstep(.029,.24,ray.y));
        float duskGlow = pow(west(ray),6.)*exp(-max(0.,ray.y)*5.8);
        photo += duskGlow*vec3(.28,.068,-.05) - veil*vec3(.043,.041,.034);
        blue += vec3(.85,.91,1.)*star*smoothstep(.05,.24,ray.y)*.67*smoothstep(.24,.87,night)+borealis(ray,0.);
        blue = mix(blue,vec3(.09,.122,.187)+vec3(.205,.116,.065)*glow,min(.8,bank*.7+.52*veil));
        vec3 color = mix(photo,blue,night);
        color = mix(horizon(ray),color,smoothstep(-.012,.09,ray.y));
        gl_FragColor = vec4(color,1.);
      }`,
  })
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), material)
  dome.frustumCulled = false
  dome.renderOrder = 5
  scene.add(dome)
  scene.fog = new THREE.FogExp2(0x8a9dbf, .000134)
  const { direction, key, fill, bounce, lamps } = rig
  direction.set(-.924, .32, .382).normalize()
  bounce.position.set(1, 2, -4)
  const moon = new THREE.Color(0xb3cfff)
  const ground = new THREE.Color(0x7896cd)
  const air = new THREE.Color(0x27385c)
  return {
    light,
    update(trip: Journey, time: number) {
      const night = trip.aurora ? 1 : .9 * THREE.MathUtils.smoothstep(trip.polarSeconds, 0, 690)
      light.night.value = night
      light.time.value = time
      light.lamps.value = .64 + .36 * night
      light.aurora.value = Number(trip.aurora)
      lamps.value = .42 + night * .48
      key.color.setHex(0xffc5ad).lerp(moon, night)
      key.intensity = .83 - .7 * night
      key.shadow.intensity = .45 - night * .33
      fill.color.setHex(0xb5ccff).lerp(ground, night)
      fill.groundColor.setHex(0x8596b8).lerp(air, night)
      fill.intensity = 1.14 - .77 * night
      bounce.intensity = .19 - .13 * night
      scene.environmentIntensity = .48 - .39 * night
      scene.fog?.color.setHex(0x8a9dbf).lerp(air, night)
    },
  }
}
