import * as THREE from 'three'
import type { Journey } from './journey'

const { smoothstep, degToRad } = THREE.MathUtils

// Compress the low part of a winter sun arc, not the speed of the lift or
// the station clock. Keep the same sky on both sides of the interchange.
export function rioSun(trip: Pick<Journey, 'sunset' | 'sunsetSeconds'>) {
  const t = trip.sunsetSeconds
  const altitude = trip.sunset ? degToRad(Math.max(-13, 10.1 - t / 50)) : Math.atan2(.50, Math.hypot(.86,.26))
  const north = trip.sunset
    ? (Math.sin(degToRad(14)) + Math.sin(degToRad(22.95)) * Math.sin(altitude)) / Math.cos(degToRad(22.95))
    : .26 / Math.hypot(.86,.50,.26)
  const up = Math.sin(altitude)
  return {
    west: Math.sqrt(1 - north*north - up*up), north, up,
    gold: trip.sunset ? .42 + .58 * smoothstep(t, 0, 442) : 0,
    direct: 1 - smoothstep(t, 296, 521),
    dusk: smoothstep(t, 215, 697),
    night: smoothstep(t, 457, 1140),
    lights: smoothstep(t, 199, 684),
  }
}

export interface RioRig {
  direction: THREE.Vector3
  key: THREE.DirectionalLight
  fill: THREE.HemisphereLight
  bounce: THREE.DirectionalLight
  lamps: THREE.IUniform<number>
}

export function rioLighting(scene: THREE.Scene, { direction, key, fill, bounce, lamps }: RioRig,
  windTime: THREE.IUniform<number>) {
  const horizonMap: THREE.IUniform<THREE.Texture | null> = { value: null }
  const weather: THREE.IUniform<THREE.Texture | null> = { value: null }
  const uniforms = {
    horizonMap, weather, windTime,
    sunDir: { value: direction }, gold: { value: 0 }, direct: { value: 1 },
    dusk: { value: 0 }, night: { value: 0 }, lampPower: lamps,
  }
  const amber = new THREE.Color(0xff9749)
  const violet = new THREE.Color(0x8394eb)
  const blue = new THREE.Color(0x6a8ed5)
  const shadow = new THREE.Color(0x394261)
  const mist = new THREE.Color(0xd29785)
  const deepAir = new THREE.Color(0x283555)
  return {
    uniforms,
    update(trip: Journey) {
      const sun = rioSun(trip)
      direction.set(-sun.west, sun.up, -sun.north)
      uniforms.gold.value = sun.gold
      uniforms.direct.value = sun.direct
      uniforms.dusk.value = sun.dusk
      uniforms.night.value = sun.night
      lamps.value = sun.lights
      key.intensity = (3.43 + sun.gold * .7) * sun.direct
      key.color.setHex(0xffedcf).lerp(amber, sun.gold)
      key.shadow.autoUpdate = sun.direct > .001
      key.shadow.intensity = sun.direct
      fill.color.setHex(0xc6e4ff).lerp(violet, sun.dusk).lerp(blue, sun.night)
      fill.groundColor.setHex(0xad9785).lerp(shadow, sun.dusk)
      fill.intensity = 1.1 - .57 * sun.dusk - .33 * sun.night
      bounce.color.setHex(0xd5e8ff).lerp(amber, sun.gold)
      bounce.intensity = .46 - .33 * sun.dusk - .10 * sun.night
      scene.environmentIntensity = .88 - .68 * sun.dusk - .16 * sun.night
      scene.fog?.color.setHex(0xb2c5d2).lerp(mist,sun.gold).lerp(deepAir, .6*sun.dusk + .4*sun.night)
    },
  }
}

export type RioLight = ReturnType<typeof rioLighting>['uniforms']

// Custom landscape shaders already output display colours. Do not apply
// Three's sRGB transfer a second time, or grade emissive windows as terrain.
export const rioHazeGlsl = `
  uniform vec3 sunDir;
  uniform float gold, direct, dusk, night, lampPower, windTime;
  uniform sampler2D horizonMap, weather;
  // One moving coastal wind field crosses cliffs, foliage, roofs and sea.
  // The layer is high and soft, so it modulates direct light, not the AO.
  float cloudSun(vec3 p) {
    vec2 q = p.xz - sunDir.xz*p.y*1.24 - vec2(-6.3,2.8)*windTime;
    vec2 a = textureLod(weather,q/4130.,3.3).rg;
    float b = textureLod(weather,(q.yx+310.*a)/1634.,2.7).r;
    return 1.-.42*smoothstep(.44,.69,.49*a.x+.27*a.y+.24*b);
  }
  vec3 district(vec2 p) {
    vec2 uv = (p+vec2(4544.,3772.))/6144.;
    float weight = 1.-smoothstep(.475,.50,max(abs(uv.x-.5),abs(uv.y-.5)));
    return texture2D(horizonMap,uv).rgb*weight;
  }
  float sunlightAt(float horizon) {
    float slope = sunDir.y / length(sunDir.xz);
    return smoothstep(-.016,.028,slope-.64*horizon);
  }
  vec3 sunTint() {
    return mix(vec3(1.,.97,.92), vec3(1.26,.655,.34), gold) * direct;
  }
  vec3 skyTint() {
    return mix(mix(vec3(.96,.99,1.04),vec3(.81,.77,.91),gold),vec3(.34,.39,.595),dusk)
      * mix(vec3(1.),vec3(.42,.50,.62),night);
  }
  float westward(vec3 ray) {
    return max(0., dot(normalize(ray.xz + vec2(1.e-5,0.)), normalize(sunDir.xz)));
  }
  vec3 solarGlow(vec3 ray) {
    float alignment = max(0.,dot(ray,sunDir));
    return vec3(.39,.13,.025)*pow(alignment,12.)*(1.-night)*(.58+.42*direct)
      + vec3(.55,.245,.036)*pow(alignment,204.)*(1.-smoothstep(.48,1.,dusk));
  }
  vec3 grazingGlow(vec3 ray) {
    return solarGlow(normalize(vec3(ray.x+.00001,0.,ray.z)));
  }
  vec3 rioHorizon(vec3 ray) {
    float west = westward(ray);
    vec3 day = mix(vec3(.77,.857,.935), vec3(1.,.90,.756), west*west);
    if (gold == 0.) return day;
    float cone = west*west*west;
    vec3 amber = mix(vec3(.80,.697,.735), vec3(1.,.753,.423),cone);
    vec3 rose = mix(vec3(.43,.485,.655), vec3(1.,.421,.20),cone);
    vec3 last = mix(vec3(.137,.196,.341), vec3(.445,.28,.396),cone);
    return mix(mix(day, mix(amber,rose,dusk),gold),last,night) + gold*grazingGlow(ray);
  }
  vec3 rioAerial(vec3 rgb, vec3 worldPos) {
    vec3 delta = worldPos - cameraPosition;
    float d = length(delta);
    vec3 ray = delta / max(.01,d);
    float sunAlign = max(0.,dot(ray,sunDir));
    vec3 horiz = rioHorizon(ray);
    float hAvg = .5*(max(0.,cameraPosition.y)+max(0.,worldPos.y));
    float marine = .53 + .47*exp(-hAvg*.0047);
    float halo = pow(sunAlign,6.);
    float haze = 1. - exp(-d*.000115*marine*(1.+.51*halo+.28*gold));
    vec3 air = mix(vec3(.54,.675,.807),vec3(.394,.345,.522),dusk);
    air = mix(air,vec3(.092,.138,.24),night);
    air = mix(air,horiz, (.21+.35*gold)*halo+.37*smoothstep(1600.,12600.,d));
    air *= 1.-.105*smoothstep(42.,475.,worldPos.y)*(1.-dusk);
    vec3 result = mix(rgb,air,haze);
    result += vec3(1.,.395,.112) * pow(sunAlign,86.) * gold * (1.-night) * haze * .315;
    return mix(result,horiz,smoothstep(16000.,19200.,d));
  }
`
