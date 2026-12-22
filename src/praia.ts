import * as THREE from 'three'
import { Architecture, makeCanvas, sign, type Surfaces } from './architecture'
import { boatyard } from './boatyard'
import { halos, type Lamp } from './lamps'
import { rioLower } from './lift'
import { rioHazeGlsl, type RioLight } from './rioLight'
import { createTrafficFleet, type TrafficLane } from './traffic'
import { trail } from './walkers'

type Point = [x: number, z: number]
const { bottom, heading } = rioLower
const left = -216, top = -20, width = 400, depth = 300
const cream = 0xece1c7

// IPP Logradouros, in the boarding frame of Estação I. The distant city
// layer omits square perimeters (Prç); here they pass directly under the car.
const perimeter: Point[] = [
  [38,141],[17,157],[-51,187],[-90,207],[-103,196],[-106,192],[-112,128],[-123,104],
  [-126,95],[-125,85],[-120,76],[-114,72],[-99,69],[4,89],[17,96],[28,105],[39,105],[50,115],[53,129],
]
function road(points: Point[], loop = false) {
  return new THREE.CatmullRomCurve3(points.map(([x,z]) => new THREE.Vector3(x,0,z)),loop)
}

// Drape markings on the actual rendered triangles. Raycast just this small
// patch at build time so the wheels don't float on a second height grid.
function ground(terrain: THREE.BufferGeometry, map: THREE.Texture) {
  const input = terrain.getAttribute('position')
  const index = terrain.getIndex()
  if (!index) throw new Error('Missing Praia Vermelha terrain faces.')
  const positions: number[] = [], uv: number[] = []
  const c = Math.cos(heading), s = Math.sin(heading)
  for (let i=0; i<index.count; i+=3) {
    for (let j=0; j<3; j++) {
      const v = index.getX(i+j)
      const dx = input.getX(v)-bottom.x, dz = input.getZ(v)-bottom.z
      const x = c*dx-s*dz, z = s*dx+c*dz
      if (!j && (x < left-36 || x > left+width+36 || z < top-36 || z > top+depth+36)) break
      positions.push(x,input.getY(v),z)
      uv.push((x-left)/width,(z-top)/depth)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo,new THREE.MeshLambertMaterial({
    map, alphaTest: .48, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }))
  const ray = new THREE.Raycaster()
  ray.ray.direction.set(0,-1,0)
  function height(x: number, z: number) {
    ray.ray.origin.set(x,100,z)
    const hit = ray.intersectObject(mesh,false)[0]
    if (!hit) throw new Error(`Missing ground beneath Praia Vermelha at ${x}, ${z}.`)
    return hit.point.y
  }
  return { mesh, height }
}

function campus(s: Surfaces, span: number, depth: number, paint: number, window: THREE.Material) {
  const k = new Architecture()
  k.box(paint,0,16,0,span,26,depth)
  k.box(s.concrete,0,6,0,span+.6,8,depth+.6)
  k.box(0xe5dac3,0,29.13,0,span+.9,.52,depth+.9)
  k.box(0x887f70,0,29.46,0,span-1,.16,depth-1)
  for (const side of [-1,1]) {
    const z = depth/2*side, x = span/2*side
    k.box(0x9e7048,0,29.92,z,span,.76,.46)
    k.box(0x9e7048,x,29.92,0,.46,.76,depth)
    for (let i=0; i<5; i++) {
      const y = 11.83+i*3.68
      k.box(0x705943,0,y-1.33,z,span,.3,.51)
      k.box(0xb3a48b,x,y-1.33,0,.51,.32,depth)
      for (let j=1; j<span/3; j++) {
        const u = j*3-span/2
        const lit = Math.sin(i*21.83+j*7.2+side*1.27) > .12
        k.box(lit ? window : 0x314244,u,y,z,1.77,2.38,.07)
        k.box(0xd2c4ab,u,y,z+.05*side,.075,2.42,.09)
        k.box(0xf0e2cc,u,y+1.21,z,2.19,.16,.69)
        k.box(0xdfd1b6,u,y-1.13,z,1.97,.13,.41)
      }
      for (let j=1; j<depth/3; j++) {
        const v = j*3-depth/2
        k.box(Math.sin(i*31-j*8.8+side*.23) > .32 ? window : 0x263c40,x,y,v,.08,2.33,1.8)
        k.box(0xdcc9ab,x,y+1.21,v,.77,.14,2.36)
        k.box(0xdcc9ab,x,y,v,.22,2.42,.085)
      }
    }
    for (let j=0; j<=span/6; j++) k.box(0xd8c3a5,j*6-span/2,19.27,z,.36,18.91,.6)
    for (let j=0; j<=depth/6; j++) k.box(0xd8c3a5,x,19.27,j*6-depth/2,.51,18.91,.38)
    k.box(cream,0,10,z,span+1,.32,1.17)
    k.box(0x463f39,0,8.27,z+.32*side,span-.56,2.97,.12)
    for (let j=0; j<=span/3; j++) k.box(0xab9b83,j*3-span/2,8.13,z+.31*side,.66,3.92,.49)
    k.box(s.concrete,side*span*.32,30.81,0,6.9,2.7,7.33)
    k.box(0x635a51,side*span*.32,32.3,0,7.2,.37,7.68)
  }
  for (let j=0;j<4;j++) {
    k.box(0x595b5b,0,30.1,j*3.5-5.4,8.8,1.3,2.7)
    for (let u=-3;u<=3;u+=3) k.rod(0x303638,[u,30.75,j*3.5-5.4],[u,30.84,j*3.5-5.4],1.15,12)
  }
  return k.finish()
}

function square(k: Architecture, light: RioLight, time: THREE.IUniform<number>) {
  k.box(0x857861,-47,4.18,125,51,2.26,18.8)
  for (const side of [-1,1]) {
    k.box(cream,-47,5.32,125+side*9.03,51.7,.39,1)
    k.box(cream,-47+side*25.28,5.32,125,1.14,.39,17.15)
  }
  for (let i=0;i<7;i++) k.box(0xaea697,-27,5.53+i*.29,125,13-i,.31,13-i)
  k.box(0x70685c,-27,9.2,125,6.2,3.6,6.2)
  k.box(0xb6a588,-27,14.4,125,3.67,8.07,3.67)
  for (const side of [-1,1]) {
    k.box(0x786956,-27,15.3,125+side*1.88,2.27,5.72,.11)
    k.box(0x253f37,-27+side*3.4,10,125,1.2,3.72,2.8)
    k.beam(0x263f37,[-27,19,125],[-27+side*1.82,20.11,125],.85)
  }
  k.box(0x2e4236,-27,19.11,125,1.7,2.96,1.52)
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(49.5,17.2).rotateX(-Math.PI/2),new THREE.ShaderMaterial({
    uniforms: { ...light,time },
    vertexShader: `
      varying vec3 world;
      varying vec2 p;
      void main() {
        p = position.xz;
        world = (modelMatrix*vec4(position,1.)).xyz;
        gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      ${rioHazeGlsl}
      uniform float time;
      varying vec3 world;
      varying vec2 p;
      void main() {
        vec2 edge = vec2(24.75,8.6)-abs(p);
        vec2 flow = p + .23*sin(p.yx*.86+time*.68) - .36*cos(p*.44+time*.31);
        float caustic = sin(2.1*flow.x+flow.y+time)*sin(flow.x+5.1*flow.y-1.34*time);
        vec2 ripples = sin(vec2(3.8,7.2)*flow+vec2(.65,-1.2)*time+caustic);
        vec3 eye = normalize(cameraPosition-world);
        vec3 n = normalize(vec3(.046*ripples.x,1.,.056*ripples.y));
        vec3 ray = reflect(-eye,n);
        vec3 tint = vec3(.112,.279,.274)*skyTint()*(.95+.055*caustic);
        float spec = pow(max(0.,dot(ray,sunDir)),62.);
        float f = .12 + .62*pow(1.-max(0.,dot(n,eye)),4.);
        vec3 water = mix(tint,rioHorizon(ray),f) + spec*sunTint();
        water *= .44+.56*smoothstep(0.,1.35,min(edge.x,edge.y));
        float reach = 20.-p.x;
        float side = abs(p.y-.13*reach+.16*ripples.y);
        float shadow = (1.-smoothstep(2.1,3.2,side))*(1.-smoothstep(24.,28.,reach));
        water *= 1.-.36*shadow*direct;
        water += vec3(.32,.24,.12)*lampPower*exp(-.55*edge.y)*(.5+.27*caustic);
        gl_FragColor = vec4(rioAerial(water,world),1.);
      }`,
  }))
  pool.position.set(-47,5.39,125)
  return pool
}

function beach(k: Architecture, height: (x: number, z: number) => number) {
  const { face, geometry } = boatyard()
  const fabric = [0x264f75,0xe3ae43,0x267974,0xcb6049,0xf4ebe0]
  const sites: Point[] = []
  for (let i=0; i<41; i++) {
    const z = 115 + i*3.12 + Math.sin(i*3.3)*2.4
    const x = -184 - Math.max(0,151-z)*.57 + 8*Math.sin(i*21.3)
    const y = height(x,z)
    if (y < .52 || y > 3.25 || sites.some(([a,b]) => Math.hypot(a-x,b-z)<3.6)) continue
    sites.push([x,z])
    const tint = fabric[(i*7+Math.floor(i/3))%fabric.length]
    const top = new THREE.Vector3(x,y+2.27,z)
    k.rod(0x937250,[x,y-.22,z],top.toArray(),.034,5)
    const yaw = Math.sin(i*3.8)
    const rim = (j: number) => {
      const a = yaw+Math.PI*j/5, r = 1.35+.155*Math.sin(i*78.3)
      return new THREE.Vector3(x+r*Math.cos(a),y+1.76+.11*Math.cos(a),z+r*Math.sin(a))
    }
    for (let j=0;j<10;j++) {
      const a = rim(j), b = rim(j+1)
      face(top,b,a,j%2 ? tint : 0xe9ddba)
    }
    k.contactPad(x-.3,y+.086,z,4.1,3.4,yaw)
    k.box(tint,x+1.53,height(x+1.53,z)+.058,z,.78,.036,1.86,0,yaw*.56)
    if (i%3) {
      k.box(cream,x+.85,y+.24,z-1.11,.65,.36,.57)
      k.box(0x528397,x+.85,y+.45,z-1.11,.67,.075,.62)
    }
  }
  return new THREE.Mesh(geometry(),new THREE.MeshStandardMaterial({ vertexColors:true, side:THREE.DoubleSide }))
}

// Feathered fronds draped over curved ribbons. A single foliage batch covers
// the square, including the row of palms that rises past the cabin door.
function palms(k: Architecture, ctx: CanvasRenderingContext2D, height: (x: number,z: number) => number,
  wind: THREE.IUniform<number>) {
  const leaves = sign(256,512, g => {
    g.fillStyle = '#ffffff'
    g.fillRect(126,0,5,512)
    for (let i=0;i<37;i++) {
      const t = i/37
      for (const side of [-1,1]) {
        const y = t*465, x = 128+side*(16+99*Math.sin(Math.PI*t)**.58+9*Math.sin(i*56.3+side))
        const v = 178+Math.round(74*Math.sin(i*73.5+side))
        g.fillStyle = `rgb(${v},${v},${Math.round(.8*v)})`
        g.beginPath()
        g.moveTo(128,y)
        g.quadraticCurveTo(x,y+19,x,y+42+11*Math.sin(13*i))
        g.quadraticCurveTo((x+128)*.5,y+23,128,y+10)
        g.fill()
      }
    }
  }, { emissive: 0, roughness: .89, metalness: 0 })
  leaves.side = THREE.DoubleSide
  leaves.vertexColors = true
  leaves.onBeforeCompile = shader => {
    shader.uniforms.airTime = wind
    shader.vertexShader = 'uniform float airTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float gust = sin(.77*airTime+.086*position.x+.052*position.z);
      transformed.xz += vec2(.21,.09)*(1.-uv.y)*(1.-uv.y)*(gust + .24*sin(2.1*airTime+position.x));
    `)
  }
  const points: number[] = [], colors: number[] = [], uv: number[] = [], idx: number[] = []
  function palm(x: number, z: number) {
    const y = height(x,z), phase = x*5+z*2
    const h = 10.9 + 2.12*Math.sin(phase), u = x+1.42*Math.cos(z), v = z+.95*Math.sin(x)
    k.rod(0x816948,[x,y-.8,z],[u,y+h,v],.185,7)
    k.rod(0x5d7237,[u,y+h-.83,v],[u,y+h+.12,v],.38,8)
    ctx.strokeStyle = '#22261167'
    ctx.lineWidth = .5
    ctx.beginPath(); ctx.moveTo(x,z); ctx.lineTo(u-1.78*h,v+.24*h); ctx.stroke()
    const shade = ctx.createRadialGradient(u-1.78*h,v+.24*h,0,u-1.78*h,v+.24*h,5.75)
    shade.addColorStop(0,'#192217b8')
    shade.addColorStop(1,'#1f251b00')
    ctx.fillStyle = shade
    ctx.fillRect(u-1.78*h-6,v+.24*h-6,12,12)
    for (let i=0;i<19;i++) {
      const a = phase+i*2.4, dx = Math.cos(a), dz = Math.sin(a)
      const color = new THREE.Color([0x809a3f,0x576929,0x7c8030,0x3c5b27][i%4])
      for (let j=0;j<=7;j++) {
        const t = j/7, r = t*(2.94+i*.106)
        const up = y+h+t*(5.38-i*.263)-t*t*(3.71+.68*Math.sin(a))
        const b = points.length/3
        for (const side of [-1,0,1]) {
          const bend = .74*side
          points.push(u+r*dx+bend*dz,up-.37*Math.abs(bend),v+r*dz-bend*dx)
          const light = .69 + t*.65 + .16*Math.sin(j*31+phase) - Math.abs(side)*.28
          colors.push(color.r*light,color.g*light,color.b*light)
          uv.push((1+side)/2,1-t)
        }
        if (j) for (const m of [b,b+1]) idx.push(m-3,m-2,m,m-2,m+1,m)
      }
    }
  }
  for (let i=0; i<13; i++) {
    const x = 7-i*8.4
    palm(x,98-x*.18)
    palm(x,151-x*.414)
  }
  for (let j=0;j<7;j++) {
    palm(-27-j*10,59-j*1.13)
    palm(43+j*12,91-j*1.33)
    palm(-28-j*9,30-j*.37)
  }
  for (const z of [55,66,79,90]) palm(18,z)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return new THREE.Mesh(geo,leaves)
}

function lane(path: THREE.CatmullRomCurve3, height: (x: number,z: number) => number,
  count: number, speed: number): TrafficLane {
  const length = path.getLength()
  const points = path.getSpacedPoints(Math.ceil(length/1.7))
  for (const [i,p] of points.entries()) {
    if (speed) {
      const tangent = path.getTangentAt(i/(points.length-1))
      p.x -= 2*tangent.z
      p.z += 2*tangent.x
    }
    p.y = height(p.x,p.z)+.035
  }
  return {
    length, count, speed, allowBus: false, allowVan: true,
    flowPulse: .21, waveCount: 2, shadowLift: .048, fadeStart: 0, fadeEnd: 0,
    sample(distance, lateral, out) {
      const t = distance/length*(points.length-1), i = Math.min(points.length-2,Math.floor(t))
      const a = points[i], b = points[i+1]
      out.lerpVectors(a,b,t-i)
      const m = lateral/Math.hypot(b.x-a.x,b.z-a.z)
      out.x += (b.z-a.z)*m
      out.z -= (b.x-a.x)*m
    },
  }
}

export function createPraia(terrain: THREE.BufferGeometry, s: Surfaces, light: RioLight, canopy: THREE.Texture) {
  const [canvas,ctx] = makeCanvas(2048,1536)
  ctx.scale(canvas.width/width,canvas.height/depth)
  ctx.translate(-left,-top)
  const map = new THREE.CanvasTexture(canvas)
  map.flipY = false
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  const { mesh, height } = ground(terrain,map)
  mesh.material.onBeforeCompile = shader => {
    shader.uniforms.crowns = { value: canopy }
    shader.uniforms.sunset = light.gold
    shader.uniforms.horizon = light.horizonMap
    shader.vertexShader = 'varying vec3 site;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nsite=(modelMatrix*vec4(position,1.)).xyz;')
    shader.fragmentShader = `
      varying vec3 site;
      uniform sampler2D crowns, horizon;
      uniform float sunset;
    ` + shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float cover = 425.*texture2D(crowns,site.xz/2048.+.5).r - site.y;
      vec3 lightField = texture2D(horizon,(site.xz+vec2(4544.,3772.))/6144.).rgb;
      diffuseColor.rgb *= (1.-.44*lightField.b)*(1.-.68*smoothstep(1.8,7.5,cover));
      diffuseColor.rgb *= 1.-.48*sunset*smoothstep(.06,.32,lightField.r);
    `)
  }
  const ring = road(perimeter,true)
  const paths = [
    ring, road([[27,105],[30,82],[24,41],[1,40],[-19,40],[-32,52],[-45,79]]),
    road([[50,115],[103,109],[172,101]]),road([[53,129],[68,126],[120,119],[174,114]]),
    road([[-90,207],[-106,219],[-123,247]]),road([[-151,51],[-114,72]]),
  ]
  const plaza = new Path2D()
  for (const p of ring.getPoints(256)) plaza.lineTo(p.x,p.z)
  ctx.fillStyle = '#647337'
  ctx.fill(plaza)
  ctx.save()
  ctx.clip(plaza)
  for (let j=0; j<930; j++) {
    const x = 88*Math.sin(j*86.7)-42, z = 134+61*Math.cos(j*473.51)
    const r = 4+3*Math.cos(j*.67)
    const patch = ctx.createRadialGradient(x,z,0,x,z,r)
    patch.addColorStop(0,j%2 ? '#33381552' : '#baac6c59')
    patch.addColorStop(1,'#5a743200')
    ctx.fillStyle = patch
    ctx.fillRect(x-r,z-r,r*2,r*2)
  }
  for (const [x,z] of [[31,105],[-121,90],[-94,203],[31,144],[-121,125]]) {
    ctx.beginPath();ctx.moveTo(x,z);ctx.lineTo(-34,125)
    for (const [size,tint] of [[6.2,'#9a8a5755'],[4.54,'#706542'],[4.19,'#b5a887']] as const) {
      ctx.strokeStyle = tint
      ctx.lineWidth = size
      ctx.stroke()
    }
  }
  ctx.fillStyle = '#b8b099'
  ctx.fillRect(-82,110,67,30)
  ctx.beginPath();ctx.arc(-27,125,19,0,2*Math.PI);ctx.fill()
  ctx.strokeStyle = '#776952'
  ctx.lineWidth = .91
  ctx.stroke()
  ctx.restore()
  ctx.fillStyle = '#66743f'
  ctx.fillRect(-36,30,67,46)
  ctx.fillRect(30,36,22,66)
  ctx.fillStyle = '#a99c89'
  ctx.fillRect(-38,2,80,35)
  ctx.fillRect(-113,30,80,38)
  ctx.fillRect(40,13,63,81)
  ctx.strokeStyle = '#c2b9a7'
  ctx.lineWidth = .09
  for (let j=0; j<=20; j++) {
    ctx.strokeRect(-113+j*4,33,4,34)
    if (j<8) ctx.strokeRect(-113,33+j*4,80,4)
  }
  ctx.fillStyle = '#888478'
  ctx.fillRect(-26,28,47,7)
  ctx.fillStyle = '#ccc6b3'
  for (let x=-21; x<20; x+=6.8) ctx.fillRect(x,28,.21,5.7)
  ctx.fillStyle = '#6e8052'
  for (const x of [-10,5]) ctx.fillRect(x,53,11,22)
  ctx.lineJoin = ctx.lineCap = 'round'
  for (const [color,size] of [['#a69e89',17],['#dbcaab',10.9],['#4c4b46',10.15],['#565653',7.6],['#f7dfa1',.22]] as const) {
    ctx.strokeStyle = color
    ctx.lineWidth = size
    if (size < 1) ctx.setLineDash([3.8,4])
    for (const path of paths) {
      ctx.beginPath()
      for (const p of path.getPoints(192)) ctx.lineTo(p.x,p.z)
      ctx.stroke()
    }
  }
  ctx.setLineDash([])
  ctx.fillStyle = '#e5dfd1'
  for (let j=0;j<11;j++) {
    ctx.fillRect(-7,35.6+j*.82,4,.46)
    ctx.fillRect(12.9+j*.84,118,.41,4.2)
  }
  ctx.globalCompositeOperation = 'source-atop'
  ctx.fillStyle = '#2823196e'
  ctx.fillRect(-61,121,35,7)
  ctx.fillRect(-7,5,22,5)
  ctx.fillRect(5,39,6,2)
  const k = new Architecture()
  const wind = { value: 0 }
  const pool = square(k,light,wind)
  const fronds = palms(k,ctx,height,wind)
  const lamps: Lamp[] = []
  const [glow,g] = makeCanvas(768,576)
  g.scale(glow.width/width,glow.height/depth)
  g.translate(-left,-top)
  g.fillStyle = '#000'
  g.fillRect(left,top,width,depth)
  g.globalCompositeOperation = 'lighter'
  function lamp(x: number,z: number,h: number) {
    const y = height(x,z)
    k.rod(0x434944,[x,y-.32,z],[x,y+h,z],.087,6)
    k.rod(0x77746a,[x,y-.17,z],[x,y+.67,z],.17)
    k.rod(0x1f302d,[x,y+h,z],[x,y+h+.17,z],.4)
    k.rod(s.light,[x,y+h-.26,z],[x,y+h,z],.17)
    lamps.push([x,y+h-.19,z,0xffc27a,.22,1.4])
    const radius = h*2.45
    const pool = g.createRadialGradient(x,z,0,x,z,radius)
    pool.addColorStop(0,'#d79747')
    pool.addColorStop(.48,'#573417')
    pool.addColorStop(1,'#000')
    g.fillStyle = pool
    g.fillRect(x-radius,z-radius,radius*2,radius*2)
    ctx.strokeStyle = '#36271861'
    ctx.lineWidth = .23
    ctx.beginPath();ctx.moveTo(x,z);ctx.lineTo(x-1.76*h,z+.23*h);ctx.stroke()
  }
  for (let i=0;i<20;i++) {
    const p = ring.getPointAt(i/20), d = ring.getTangentAt(i/20)
    lamp(p.x+6.25*d.z,p.z-6.25*d.x,6)
  }
  for (const z of [24,49]) for (let x=-25;x<=27;x+=17) lamp(x,z,5.35)
  for (const x of [-77,-58,-37,-16]) for (const z of [111,139]) {
    lamp(x,z,4.25)
    for (const side of [-1,1]) k.box(0x6c5947,x+1.9+side*.82,height(x,z)+.26,z,.23,.5,.52)
    k.box(0x8b6441,x+1.9,height(x,z)+.53,z,2.42,.084,.55)
  }
  const nightMap = new THREE.CanvasTexture(glow)
  nightMap.flipY = false
  nightMap.colorSpace = THREE.SRGBColorSpace
  mesh.material.emissiveMap = nightMap
  mesh.material.emissive.setHex(0xffedcf)
  const pixels = ctx.getImageData(0,0,canvas.width,canvas.height)
  const data = pixels.data
  let seed = 1912
  for (let i=0; i<data.length; i+=4) {
    if (!data[i+3]) continue
    seed = Math.imul(seed,1664525) + 1013904223
    const grain = ((seed >>> 24) - 128) * (data[i+1]>data[i] ? .139 : .11)
    data[i] += grain
    data[i+1] += grain
    data[i+2] += grain
  }
  ctx.putImageData(pixels,0,0)
  const glazing = new THREE.MeshStandardMaterial({ color: 0x3d5053, emissive: 0xffcc90, roughness: .26, metalness: .24 })
  const campusEast = campus(s,72,48,0xe5c591,glazing)
  campusEast.position.set(-78,0,8)
  campusEast.rotation.y = -.34
  const campusWest = campus(s,54,30,0xe1d3b4,glazing)
  campusWest.position.set(74,0,52)
  campusWest.rotation.y = -1.47
  const headlights = { value: false }
  const fleet = createTrafficFleet([
    lane(ring,height,17,6.6),lane(road([[-22,31],[18,31]]),height,5,0),
  ],1912,new THREE.Sphere(new THREE.Vector3(-40,8,120),185),undefined,undefined,headlights)
  const walks = [[[-34,110],[-17,105],[-4,100],[8,98]], [[-90,194],[-77,181],[-62,163],[-48,145]]]
    .map((path,i) => trail(path.map(([x,z]) => [x,height(x,z),z]),1.26,i*10+2,[0xeaa758,0x94b5cf],[1.78,-.24]))
  const parasols = beach(k,height)
  const group = k.finish()
  group.add(mesh,pool,fronds,campusEast,campusWest,parasols,fleet.group,halos(lamps,light.lampPower),...walks.map(w=>w.group))
  group.name = 'Praça General Tibúrcio'
  group.position.set(bottom.x,0,bottom.z)
  group.rotation.y = heading
  const localEye = new THREE.Vector3()
  return {
    group,
    update(time: number, eye: THREE.Vector3) {
      wind.value = time
      const power = light.lampPower.value
      glazing.emissiveIntensity = .52*power
      mesh.material.emissiveIntensity = .73*power
      headlights.value = power > .32
      group.worldToLocal(localEye.copy(eye))
      fleet.group.visible = localEye.lengthSq() < 540 ** 2
      if (fleet.group.visible) fleet.update(time,localEye)
      for (const walk of walks) {
        walk.group.visible = localEye.lengthSq()<310**2
        if (walk.group.visible) walk.update(time)
      }
    },
  }
}
