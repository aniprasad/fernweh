import * as THREE from 'three'

// Bake one small spray of bent blades for patches of surveyed grass.
function grassTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Cannot draw meadow grasses.')
  let seed = 947
  const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296
  for (let i = 0; i < 210; i++) {
    const x = 128 + (random() - .5) * 163
    const s = (x - 128) / 91
    const height = (1 - s * s * .6) * (30 + 94 * random())
    const top = x + 20 * s + 28 * (random() - .5)
    ctx.fillStyle = `hsl(${69 + random() * 20} 31% ${29 + 24 * random()}%)`
    ctx.beginPath()
    ctx.moveTo(x - 3, 128)
    ctx.quadraticCurveTo(x - 5, 128 - height * .72, top, 128 - height)
    ctx.quadraticCurveTo(x + 1, 128 - height * .66, x + 4, 128)
    ctx.fill()
  }
  return new THREE.CanvasTexture(canvas)
}

export function meadow(buffer: ArrayBuffer, time: THREE.IUniform<number>) {
  const samples = new Int16Array(buffer)
  if (!samples.length || samples.length % 4) throw new Error('Invalid Männlichen meadow data.')
  const blades = new THREE.InstancedBufferGeometry()
  const patch = new THREE.PlaneGeometry(1, 1)
  blades.index = patch.index
  blades.attributes = patch.attributes
  blades.setAttribute('tuft', new THREE.InstancedBufferAttribute(samples, 4))
  blades.instanceCount = samples.length / 4
  blades.boundingSphere = new THREE.Sphere(new THREE.Vector3(824, 2200, -368), 190)
  const material = new THREE.ShaderMaterial({
    uniforms: { grass: { value: grassTexture() }, time },
    side: THREE.DoubleSide,
    alphaToCoverage: true,
    vertexShader: `
      attribute vec4 tuft;
      uniform float time;
      varying vec2 st;
      varying float tint;
      void main() {
        vec3 base = vec3(772.,2229.5,-447.) + tuft.xyz * .01;
        float seed = fract(dot(tuft.xz,vec2(.0137,.0837)));
        float height = .32 + .27*seed;
        float angle = 6.28*seed;
        float t = uv.y;
        vec3 p = base + vec3(cos(angle),0.,sin(angle)) * position.x * height * 1.75;
        p.y += (t-.34)*height;
        float gust = sin(dot(base.xz,vec2(.104,-.026)) + time*.67);
        p.xz += vec2(-.98,.21)*t*t*(.041*gust+.035*sin(base.x*.65-base.z*.16+time*1.86));
        gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
        st = uv;
        tint = (tuft.w / 113.) * (.84 + seed*.24) * (.68 + .56*t);
      }`,
    fragmentShader: `
      uniform sampler2D grass;
      varying vec2 st;
      varying float tint;
      void main() {
        vec4 tuft = texture2D(grass, st);
        if (tuft.a < .33) discard;
        gl_FragColor = vec4(tuft.rgb * tint, smoothstep(.32,.93,tuft.a));
      }`,
  })
  return new THREE.Mesh(blades, material)
}
