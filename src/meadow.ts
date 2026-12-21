import * as THREE from 'three'
import { streetSpill, type StreetLighting } from './lamps'

// Bake two crisp alpine grass-and-wildflower clump sprays with outward RGB
// bleed so mipmaps never darken into black specks under distance or motion.
function grassTexture() {
  const width = 512, height = 256, half = 256
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Cannot draw meadow grasses.')
  let seed = 947
  const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296

  for (let v = 0; v < 2; v++) {
    const ox = v * half
    const cx = ox + half * 0.5
    // Dense slender alpine pasture blades shaded smoothly from cool root to sunlit tip
    for (let i = 0; i < 310; i++) {
      const x = cx + (random() - .5) * 196
      const s = (x - cx) / 108
      const h = (1 - s * s * .50) * (54 + 190 * random())
      const lean = 24 * s + 34 * (random() - .5)
      const top = Math.max(ox + 5, Math.min(ox + half - 5, x + lean))
      // Keep base blade modulation subtly around neutral warm-green so ridge ortho drives exact meadow hue.
      const hue = 72 + random() * 24
      const sat = 24 + random() * 14
      const litBase = 48 + random() * 14
      const litTip = Math.min(82, litBase + 16 + random() * 12)
      const grad = ctx.createLinearGradient(x, height, top, height - h)
      grad.addColorStop(0, `hsl(${hue - 4} ${sat * 0.8}% ${litBase * 0.78}%)`)
      grad.addColorStop(0.55, `hsl(${hue} ${sat}% ${litBase + 6}%)`)
      grad.addColorStop(1, `hsl(${hue + 6} ${sat + 4}% ${litTip}%)`)
      ctx.fillStyle = grad
      const w = 2.1 + random() * 2.3
      ctx.beginPath()
      ctx.moveTo(x - w, height)
      ctx.quadraticCurveTo(x - w * 1.05 + lean * .22, height - h * .68, top, height - h)
      ctx.quadraticCurveTo(x + w * .35 + lean * .25, height - h * .62, x + w, height)
      ctx.fill()

      // Delicate pale-cream / soft buttercup alpine wildflower hints on sparse tall stems
      if (i > 296 && h > 142) {
        ctx.fillStyle = random() > .45 ? 'hsl(50 58% 82%)' : 'hsl(46 28% 90%)'
        ctx.beginPath()
        ctx.arc(top, height - h + 4, 1.8 + random() * 1.3, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  // Preserve RGB under transparent edges when generating smaller mipmaps.
  // Writing these pixels back to a premultiplied canvas would lose the tint.
  const data = new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer)
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 28) continue
    data[i] = 151
    data[i + 1] = 169
    data[i + 2] = 114
  }
  const tex = new THREE.DataTexture(data, width, height)
  tex.flipY = true
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

// Two crossed, slightly splayed quads keep volume from overhead deck views and under motion.
function clumpGeometry(samples: Int16Array) {
  const geo = new THREE.InstancedBufferGeometry()
  const pos: number[] = []
  const uvs: number[] = []
  const idx: number[] = []
  const angles = [0, 1.32]
  for (let p = 0; p < angles.length; p++) {
    const c = Math.cos(angles[p]), s = Math.sin(angles[p])
    const tilt = (p === 0 ? 0.14 : -0.14)
    const base = p * 4
    const u0 = p * 0.5 + 0.004, u1 = p * 0.5 + 0.496
    pos.push(
      -0.5 * c, 0, -0.5 * s,
       0.5 * c, 0,  0.5 * s,
      -0.58 * c - tilt * s, 1, -0.58 * s + tilt * c,
       0.58 * c - tilt * s, 1,  0.58 * s + tilt * c,
    )
    uvs.push(u0, 0, u1, 0, u0, 1, u1, 1)
    idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3)
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(idx)
  geo.setAttribute('tuft', new THREE.InstancedBufferAttribute(samples, 4))
  geo.instanceCount = samples.length / 4
  return geo
}

const bladesFragment = `
  uniform sampler2D grass;
  varying vec2 st;
  varying vec3 vColor;
  varying float vFade;
  void main() {
    if (vFade < .02) discard;
    vec4 tuft = texture2D(grass, st);
    float alpha = smoothstep(.24, .88, tuft.a) * vFade;
    if (alpha < .14) discard;
    gl_FragColor = vec4(tuft.rgb * vColor, alpha);
  }`

export function meadow(buffer: ArrayBuffer, time: THREE.IUniform<number>, ridge: THREE.Texture) {
  const samples = new Int16Array(buffer)
  if (!samples.length || samples.length % 4) throw new Error('Invalid Männlichen meadow data.')
  const blades = clumpGeometry(samples)
  blades.boundingSphere = new THREE.Sphere(new THREE.Vector3(824, 2200, -368), 190)
  const material = new THREE.ShaderMaterial({
    uniforms: {
      grass: { value: grassTexture() },
      ridge: { value: ridge },
      time,
    },
    side: THREE.DoubleSide,
    alphaToCoverage: true,
    vertexShader: `
      const vec3 sunDirection = normalize(vec3(9., 11., 5.));
      attribute vec4 tuft;
      uniform sampler2D ridge;
      uniform float time;
      varying vec2 st;
      varying vec3 vColor;
      varying float vFade;
      void main() {
        vec3 base = vec3(772., 2229.5, -447.) + tuft.xyz * .01;
        float seed = fract(dot(tuft.xz, vec2(.0137, .0837)));
        float seed2 = fract(dot(tuft.xz, vec2(.0513, .0291)));
        float camDist = distance(base, cameraPosition);
        // Smoothly fade distant tufts into the textured meadow ground so thin blades never shimmer.
        vFade = 1. - smoothstep(42., 98., camDist);
        float height = (.23 + .22 * seed) * (.86 + .14 * vFade);
        float width = height * (1.85 + .35 * smoothstep(14., 65., camDist));
        float angle = 6.283185 * seed;
        float ca = cos(angle), sa = sin(angle);
        float t = position.y;
        vec2 localXZ = vec2(position.x * ca - position.z * sa, position.x * sa + position.z * ca) * width;
        vec3 p = base + vec3(localXZ.x, (t - .28) * height, localXZ.y);
        // Travelling alpine breeze waves (static when time == 0 for reduced motion).
        float waveA = sin(dot(base.xz, vec2(.095, -.042)) + time * .78);
        float waveB = sin(dot(base.xz, vec2(.24, .16)) - time * 1.32 + seed2 * 6.28);
        float bend = t * t * (.048 * waveA + .020 * waveB);
        p.xz += vec2(-.94, .34) * bend;
        p.y -= abs(bend) * .16;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        st = uv;

        // Match scenery.ts terrain color exactly at grass roots, lifting sunlit tips cleanly.
        vec2 ridgeUv = (base.xz - vec2(772., -447.)) / 512. + .5;
        vec3 ridgeRgb = texture2D(ridge, ridgeUv).rgb;
        vec3 terrainCol = ridgeRgb * vec3(1.13, 1.15, .98);
        float survey = mix(.82, 1.16, clamp((tuft.w - 60.) / 145., 0., 1.));
        vec3 viewDir = normalize(p - cameraPosition);
        float backlit = pow(max(0., dot(viewDir, sunDirection)), 3.0) * t * .18;
        float waveSheen = (.5 + .5 * waveA) * t * .08;
        vec3 sunLight = vec3(.68, .77, .91) + vec3(.86, .69, .44) * .72 + vec3(.26, .30, .12) * (backlit + waveSheen);
        float tipLift = mix(.84, 1.20, t) * (.92 + .16 * seed2);
        // Divide by ~0.62 average canvas luminance so blade texture modulates around 1.0 seamlessly.
        vColor = terrainCol * sunLight * survey * tipLift * 1.48;
      }`,
    fragmentShader: bladesFragment,
  })
  return new THREE.Mesh(blades, material)
}

export function parkGrass(buffer: ArrayBuffer, time: THREE.IUniform<number>, stops: THREE.Texture, lighting: StreetLighting) {
  const samples = new Int16Array(buffer)
  let split = 0
  while (split < samples.length && samples[split+2] < 0) split += 4
  if (samples.length%4 || !split || split >= samples.length) throw new Error('Invalid tramway lawns.')
  const material = new THREE.ShaderMaterial({
    uniforms: { time, stops: { value: stops }, grass: { value: grassTexture() }, ...lighting },
    alphaToCoverage: true, side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 tuft;
      uniform sampler2D stops;
      uniform bool blueHour;
      ${streetSpill}
      uniform float time;
      varying vec2 st;
      varying vec3 vColor;
      varying float vFade;
      void main() {
        vec3 base = tuft.xyz * vec3(.02,.01,.02) + vec3(0.,0.,480.);
        float seed = fract(dot(tuft.xz,vec2(.2783,.7631)));
        float h = tuft.w*.01, t = position.y;
        float viewDist = distance(base,cameraPosition);
        vFade = 1.-smoothstep(21.,54.,viewDist);
        float a = seed*6.283185;
        vec2 offset = mat2(cos(a),sin(a),-sin(a),cos(a))*position.xz*(.09+1.78*h);
        float wind = .48*sin(dot(base.xz,vec2(.42,.15))-.9*time)
                   + .27*sin(dot(base.xz,vec2(.91,-.41))-1.69*time);
        float lean = (.12+.27*wind+.055*sin(3.61*time+7.*a))*t*t*h;
        vec3 p = base + vec3(offset.x+lean, (t-.22)*h - .064*abs(lean), offset.y+lean*.35);
        gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
        st = uv;
        float island = step(480.,base.z);
        vec2 ground = (base.xz-vec2(0.,48.+864.*island))/192.+.5;
        ground = (ground+vec2(0.,island))*vec2(.75,.5);
        vec3 tint = textureLod(stops,ground,0.).rgb;
        if (blueHour) tint = atDusk(tint, base.xz);
        float lit = max(0., dot(normalize(p-cameraPosition),normalize(vec3(-.86,.68,-.42))));
        float sheen = .79 + (.43+.07*wind+.27*lit*lit)*t;
        vColor = tint*vec3(1.63,1.51,1.7)*sheen*(.90+.2*fract(seed*23.93));
      }`,
    fragmentShader: bladesFragment,
  })
  const group = new THREE.Group()
  for (const [i,data] of [samples.subarray(0,split),samples.subarray(split)].entries()) {
    const geo = clumpGeometry(data)
    const centre = i ? new THREE.Vector3(-14,5,913) : new THREE.Vector3(-8,20,30)
    geo.boundingSphere = new THREE.Sphere(centre,78)
    group.add(new THREE.Mesh(geo,material))
  }
  return group
}
