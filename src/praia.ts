import * as THREE from 'three'
import { Architecture, makeCanvas, type Surfaces } from './architecture'
import { boatyard } from './boatyard'
import { halos, type Lamp } from './lamps'
import { rioLower } from './lift'
import { clearOfRoad, paths, ring, road } from './praiaRoads'
import { Garden, type gardenMaterials } from './rioGarden'
import { rioHazeGlsl, type RioLight } from './rioLight'
import { createTrafficFleet, type TrafficLane } from './traffic'
import { trail } from './walkers'

type Point = [x: number, z: number]
const { bottom, heading } = rioLower
const left = -216, top = -20, width = 400, depth = 300
const cream = 0xece1c7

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
  const stucco = s.plaster.clone()
  stucco.color.setHex(paint)
  stucco.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 building;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nbuilding=position;')
    shader.fragmentShader = 'varying vec3 building;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float h = building.y;
      float ledge = mod(h-9.69,3.68);
      float plaster = sin(building.x*3.4+building.z*5.3)*.5+.5;
      diffuseColor.rgb *= (.68+.32*smoothstep(6.,16.,h))*(.87+.047*plaster);
      diffuseColor.rgb *= 1.-.43*smoothstep(2.71,3.68,ledge)*step(h,27.3);
    `)
  }
  k.box(stucco,0,16,0,span,26,depth)
  k.box(s.concrete,0,6,0,span+.6,8,depth+.6)
  k.box(0xe5dac3,0,29.13,0,span+.9,.52,depth+.9)
  k.box(0x887f70,0,29.46,0,span-1,.16,depth-1)
  for (const side of [-1,1]) {
    const z = depth/2*side, x = span/2*side
    k.box(0x9e7048,0,29.92,z,span,.76,.46)
    k.box(0x9e7048,x,29.92,0,.46,.76,depth)
    for (const h of [10.1,28.26]) k.box(0x887962,x,h,0,.58,.36,depth+.47)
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
        const occupied = Math.sin(i*31-j*8.8+side*.23)
        k.box(0x534e43,x,y,v,.07,2.48,1.99)
        k.box(occupied > .32 ? window : 0x25373b,x+.043*side,y,v,.083,2.31,1.81)
        if (occupied < -.19) {
          const h = .47-.92*occupied
          k.box(0x858476,x+.09*side,y+1.15-h*.5,v,.031,h,1.76)
        }
        k.box(0xdcc9ab,x,y+1.29,v,.77,.14,2.36)
        k.box(0xd2c09e,x,y-1.24,v,.46,.17,2.11)
        k.box(0xb7ac95,x+.14*side,y,v,.09,2.42,.081)
        k.box(0xb7ac95,x+.14*side,y+.64,v,.09,.074,1.92)
        if (occupied>.92) {
          k.box(0x9b9689,x+.38*side,y-.92,v-.42,.56,.58,.93)
          k.rod(0x393933,[x+.66*side,y-.92,v-.51],[x+.694*side,y-.92,v-.51],.23,9)
        }
      }
    }
    for (let j=0; j<=span/6; j++) k.box(0xd8c3a5,j*6-span/2,19.27,z,.36,18.91,.6)
    for (let j=0; j<=depth/6; j++) k.box(0xd8c3a5,x,19.27,j*6-depth/2,.51,18.91,.38)
    k.box(cream,0,10,z,span+1,.32,1.17)
    k.box(0x463f39,0,8.27,z+.32*side,span-.56,2.97,.12)
    k.box(0x3b4440,x+.33*side,7.54,0,.14,4.17,depth-.51)
    for (let i=0;i<depth/3;i++) {
      k.box(0xc9b596,x+.36*side,7.54,i*3-depth/2,.43,4.21,.49)
    }
    k.box(s.concrete,x+.58*side,9.68,0,1.24,.24,depth+.51)
    for (const v of [-depth*.46,depth*.46]) k.rod(0x766953,[x+.23*side,3,v],[x+.23*side,29,v],.146)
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

function square(k: Architecture, s: Surfaces, light: RioLight, time: THREE.IUniform<number>, detail: THREE.Texture) {
  k.box(s.stone,-47,3.85,125,51,2.49,18.8)
  for (const side of [-1,1]) {
    k.box(s.concrete,-47,5.17,125+side*9.03,51.7,.42,1)
    k.box(s.concrete,-47+side*25.28,5.17,125,1.14,.42,17.15)
    k.box(0x515648,-47,5.16,125+side*8.53,49.5,.22,.105)
    for (let i=0;i<3;i++) {
      k.box(s.paving,-47,4.99-i*.19,125+side*(9.93+.48*i),52.6+i,.35,.71)
      k.box(s.paving,-47+side*(26.15+.48*i),4.99-i*.19,125,.71,.35,20.5+i*.84)
    }
    for (let j=0;j<25;j++) k.box(0x696453,-71+j*2,5.38,125+side*9.03,.031,.015,1.01)
  }
  for (let i=0;i<7;i++) k.box(s.stone,-27,5.25+i*.33,125,13-i,.35,13-i)
  k.box(0x70685c,-27,9.2,125,6.2,3.6,6.2)
  k.box(s.stone,-27,14.4,125,3.67,8.07,3.67)
  for (const side of [-1,1]) {
    k.box(0x786956,-27,15.3,125+side*1.88,2.27,5.72,.11)
    k.box(0x253f37,-27+side*3.4,10,125,1.2,3.72,2.8)
    k.beam(0x263f37,[-27,19,125],[-27+side*1.82,20.11,125],.85)
  }
  k.box(0x2e4236,-27,19.11,125,1.7,2.96,1.52)
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(49.5,17.2).rotateX(-Math.PI/2),new THREE.ShaderMaterial({
    uniforms: { ...light,time,detail:{value:detail} },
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
      uniform sampler2D detail;
      varying vec3 world;
      varying vec2 p;
      void main() {
        vec2 edge = vec2(24.75,8.6)-abs(p);
        vec2 flow = p + .21*sin(p.yx*.86+time*.68) - .36*cos(p*.44+time*.31);
        vec2 ripples = texture2D(detail,(flow-vec2(.41,.08)*time)/15.).gb-.5;
        ripples += texture2D(detail,(p.yx+time*.13)/6.2).rg-.5;
        float caustic = exp(-19.*abs(ripples.x+.09*sin(p.y+time*1.7)));
        vec3 eye = normalize(cameraPosition-world);
        vec3 n = normalize(vec3(.21*ripples.x,1.,.28*ripples.y));
        vec3 ray = reflect(-eye,n);
        float rim = min(edge.x,edge.y)+.35*ripples.y;
        float silt = texture2D(detail,p/22.).g;
        vec3 tint = mix(vec3(.065,.145,.128),vec3(.249,.308,.202),silt);
        tint *= skyTint()*(.85+.31*caustic+.42*(1.-smoothstep(0.,2.,rim)));
        float spec = pow(max(0.,dot(ray,sunDir)),62.);
        float f = .12 + .62*pow(1.-max(0.,dot(n,eye)),4.);
        vec3 sky = rioHorizon(ray);
        vec2 dir = mat2(-.912,-.41,.41,-.912)*ray.xz;
        float run = (sign(dir.y)*14.-p.y)/max(.01,abs(dir.y))*sign(dir.y);
        float palms = step(abs(p.x+dir.x*run),43.)*(1.-smoothstep(6.,14.,ray.y*run));
        vec3 water = mix(tint,mix(sky,.19*skyTint(),.69*palms),f) + spec*sunTint();
        water *= .44+.56*smoothstep(0.,1.35,rim);
        float reach = 20.-p.x;
        float side = abs(p.y-.13*reach+.16*ripples.y);
        float shadow = (1.-smoothstep(2.1,3.2,side))*(1.-smoothstep(24.,28.,reach));
        water *= 1.-.51*shadow*direct;
        water += vec3(.32,.24,.12)*lampPower*exp(-.55*edge.y)*(.5+.27*caustic);
        gl_FragColor = vec4(rioAerial(water,world),1.);
      }`,
  }))
  pool.position.set(-47,5.135,125)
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
    if (i%2===0) {
      const u = x-.95, v = z-.73, floor = height(u,v)
      k.box(0xbba577,u,floor+.31,v,.64,.056,.65)
      k.box(tint,u+.25,floor+.62,v,.07,.71,.64,0,0,-.23)
      for (const side of [-1,1]) {
        k.rod(cream,[u-.33,floor-.06,v+side*.29],[u+.32,floor+.45,v+side*.29],.033,5)
        k.rod(cream,[u+.33,floor-.06,v+side*.29],[u-.32,floor+.45,v+side*.29],.033,5)
      }
    }
  }
  return new THREE.Mesh(geometry(),new THREE.MeshStandardMaterial({ vertexColors:true, side:THREE.DoubleSide }))
}

function gardens(plants: Garden, ctx: CanvasRenderingContext2D, height: (x: number,z: number) => number) {
  function shade(x: number,z: number,r: number,opacity: number) {
    const g = ctx.createRadialGradient(x,z,0,x,z,r)
    g.addColorStop(0,`rgba(0,0,0,${opacity})`)
    g.addColorStop(1,'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x-r,z-r,2*r,2*r)
  }
  const roots: Point[] = []
  function palm(x: number, z: number) {
    if (!clearOfRoad(x,z,6.82) || roots.some(([u,v]) => (x-u)**2+(z-v)**2 < 32)) return
    roots.push([x,z])
    const y = height(x,z), phase = x*5+z*2
    const h = 11.8+2.87*Math.sin(phase), u = x+1.42*Math.cos(z), v = z+.95*Math.sin(x)
    plants.palm(x,y,z,h,u,v)
    ctx.fillStyle = '#000066'
    ctx.beginPath();ctx.arc(x,z,.98,0,Math.PI*2);ctx.fill()
    ctx.fillStyle = '#ad005a'
    ctx.beginPath();ctx.arc(x,z,.78,0,Math.PI*2);ctx.fill()
    shade(x,z,2.7,.61)
    const sx = u-1.78*h, sz = v+.24*h
    ctx.strokeStyle = '#00000056'
    ctx.lineWidth = .42
    ctx.beginPath(); ctx.moveTo(x,z); ctx.lineTo(u-1.78*h,v+.24*h); ctx.stroke()
    shade(sx,sz,6.6,.33)
    ctx.strokeStyle = '#0000002a'
    for (let i=0;i<16;i++) {
      const a = phase+i*2.4
      ctx.beginPath();ctx.moveTo(sx+1.5*Math.cos(a),sz+1.3*Math.sin(a))
      ctx.quadraticCurveTo(sx+3.1*Math.cos(a)-1.1,sz+2.7*Math.sin(a),sx+6.2*Math.cos(a),sz+4.5*Math.sin(a))
      ctx.lineWidth = .62+.34*Math.sin(a*17)
      ctx.stroke()
    }
  }
  for (let i=0; i<13; i++) {
    const x = 8-i*8.4
    palm(x,101+x*.08)
    palm(x,146-x*.17)
  }
  for (let j=0;j<6;j++) {
    palm(-27-j*10,59-j*1.13)
    palm(43+j*12,91-j*1.33)
    palm(-164+13*Math.cos(j*.43),83+j*26)
  }
  for (const z of [53,65,78]) palm(16,z)
  for (const [x,z] of [[-68,92],[-45,96],[-77,149],[-55,158],[-5,130],[7,121],[1,67],[-16,60],
    [-85,104],[-36,151],[-97,163],[-142,116],[-22,98],[39,76]]) {
    for (let j=0;j<18;j++) {
      const u = x + Math.cos(j*2.4)*Math.sqrt(j)*1.82, v = z + Math.sin(j*2.4)*Math.sqrt(j)*.68
      if (!clearOfRoad(u,v,8.8)) continue
      const h = height(u,v), size = 1.23+.49*Math.sin(u*3.3)
      shade(u,v,2.4*size,.47)
      plants.thicket(u,h-.12,v,size)
      plants.tuft(u+.58,h-.18,v+.7,size*.49)
    }
  }
  for (const [x,z,h] of [[-84,97,9.1],[-54,158,7.8],[8,119,7.3],[-151,174,9.3],[-26,57,6.6],
    [-158,32,8.81],[-152,17,7.31],[-140,6,9.7],[-164,52,9.1],[-171,61,7.63],[-183,31,6.37],[-168,21,8.76]]) {
    if (!clearOfRoad(x,z,8)) continue
    plants.tree(x,height(x,z),z,h)
    shade(x,z,2.4,.59)
    shade(x-h,z,h*.71,.48)
  }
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

export function createPraia(terrain: THREE.BufferGeometry, s: Surfaces, light: RioLight, canopy: THREE.Texture,
  foliage: Awaited<ReturnType<typeof gardenMaterials>>, detail: THREE.Texture, wind: THREE.IUniform<number>) {
  // The canvas only locates surfaces and wear. Red = grass, green = road,
  // blue = value. Scan detail is in metres, independent of this mask's size.
  const [canvas,ctx] = makeCanvas(2048,1536)
  ctx.scale(canvas.width/width,canvas.height/depth)
  ctx.translate(-left,-top)
  const map = new THREE.CanvasTexture(canvas)
  map.flipY = false
  map.anisotropy = 4
  const { mesh, height } = ground(terrain,map)
  mesh.material.onBeforeCompile = shader => {
    shader.uniforms.crowns = { value: canopy }
    shader.uniforms.sunset = light.gold
    shader.uniforms.horizon = light.horizonMap
    shader.uniforms.groundDetail = { value:detail }
    shader.vertexShader = 'varying vec3 site;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nsite=(modelMatrix*vec4(position,1.)).xyz;')
    shader.fragmentShader = `
      varying vec3 site;
      uniform sampler2D crowns, horizon, groundDetail;
      uniform float sunset;
    ` + shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 p = (vMapUv*vec2(400.,300.)-vec2(216.,20.));
      vec3 grain = texture2D(groundDetail,p/7.6).rgb-.5;
      vec3 coarse = texture2D(groundDetail,mat2(.8,.6,-.6,.8)*p/23.9).rgb-.5;
      vec3 stain = texture2D(groundDetail,(p.yx+vec2(.16,-.43)*p)/53.62).rgb-.5;
      vec3 mask = diffuseColor.rgb;
      float field = smoothstep(.06,.52,mask.r);
      float road = smoothstep(.05,.43,mask.g);
      float wear = smoothstep(-.19,.21,.82*coarse.g+.85*stain.g+.29*grain.b+.63*(.76-mask.r));
      vec3 lawn = mix(vec3(.076,.145,.039), vec3(.24,.198,.085),wear*.84);
      lawn *= clamp(1.+grain.g+.79*coarse.g+.62*stain.r,.24,2.2);
      vec3 asphalt = vec3(.093,.091,.088)*clamp(1.+grain.r*.82+coarse.r*1.71+stain.r*.74,.26,1.92);
      vec2 tile = p*vec2(.72,.56);
      vec2 joint = abs(fract(tile+.5)-.5);
      vec2 edge = 1.-smoothstep(vec2(0.),fwidth(tile)+.013,joint);
      float seams = max(edge.x,edge.y)/(1.+17.*length(fwidth(tile)));
      vec3 stone = vec3(.432,.375,.298)*(1.-.48*seams+grain.b*.73+coarse.b*.48+stain.b*.42);
      diffuseColor.rgb = mix(mix(stone,asphalt,road),lawn,field)*pow(max(.022,mask.b)*2.,1.63);
      float stripe = smoothstep(.76,.94,mask.b);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.85,.787,.61)*(.84+.57*grain.r+.26*coarse.g),stripe);
      float cover = 425.*texture2D(crowns,site.xz/2048.+.5).r - site.y;
      vec3 lightField = texture2D(horizon,(site.xz+vec2(4544.,3772.))/6144.).rgb;
      diffuseColor.rgb *= (1.-.44*lightField.b)*(1.-.68*smoothstep(1.8,7.5,cover));
      diffuseColor.rgb *= 1.-.48*sunset*smoothstep(.06,.32,lightField.r);
    `)
  }
  mesh.receiveShadow = true
  const plaza = new Path2D()
  for (const p of ring.getPoints(256)) plaza.lineTo(p.x,p.z)
  ctx.fillStyle = '#c8007c'
  ctx.fillRect(-153,37,241,145)
  ctx.fillRect(-105,166,85,51)
  ctx.beginPath()
  ctx.moveTo(-208,63);ctx.lineTo(-195,-12);ctx.lineTo(-52,-19)
  ctx.lineTo(-55,57);ctx.lineTo(-153,95);ctx.closePath();ctx.fill()
  ctx.fillStyle = '#000071'
  ctx.beginPath()
  ctx.moveTo(-192,65);ctx.lineTo(-185,7);ctx.lineTo(-113,-7);ctx.lineTo(-91,48)
  ctx.lineTo(-126,64);ctx.closePath();ctx.fill()
  ctx.fillStyle = '#000081'
  ctx.beginPath()
  ctx.moveTo(-148,44);ctx.lineTo(-94,12);ctx.lineTo(108,11);ctx.lineTo(108,95)
  ctx.lineTo(32,94);ctx.lineTo(-97,66);ctx.closePath();ctx.fill()
  ctx.fillRect(-96,211,81,48)
  ctx.fillStyle = '#cc007a'
  ctx.beginPath();ctx.roundRect(-33,37,64,51,8);ctx.fill()
  ctx.fillStyle = '#e3007e'
  ctx.fill(plaza)
  ctx.save()
  ctx.clip(plaza)
  function footpath(x: number,z: number,u: number,v: number,w: number) {
    ctx.beginPath();ctx.moveTo(x,z);ctx.lineTo(u,v)
    for (const [size,tint] of [[w+1.54,'#52006794'],[w+.81,'#00004f'],[w+.5,'#0000a6'],[w,'#00007d']] as const) {
      ctx.strokeStyle = tint
      ctx.lineWidth = size
      ctx.stroke()
    }
  }
  footpath(-121,125,50,125,7.15)
  footpath(-119,77,-55,127,4.14)
  footpath(-94,203,-57,128,4.31)
  footpath(-12,175,-28,137,3.29)
  footpath(-32,74,-28,137,3.21)
  footpath(31,105,-26,124,4.19)
  footpath(31,151,-23,127,3.84)
  ctx.fillStyle = '#000086'
  ctx.fillRect(-80,110,62,30)
  ctx.beginPath();ctx.arc(-27,125,19.4,0,2*Math.PI);ctx.fill()
  ctx.strokeStyle = '#00004e'
  ctx.lineWidth = .82
  ctx.stroke()
  ctx.strokeRect(-78,111.6,43,26.8)
  ctx.beginPath();ctx.arc(-27,125,15.6,0,2*Math.PI);ctx.stroke()
  ctx.fillStyle = '#000065'
  for (let j=0;j<54;j++) {
    const a = 2*Math.PI*j/54
    ctx.beginPath();ctx.arc(-27+17.4*Math.cos(a),125+17.4*Math.sin(a),.52,0,2*Math.PI);ctx.fill()
  }
  ctx.restore()
  footpath(-4,28,-4,99,4.69)
  footpath(-41,47,31,66,3.82)
  footpath(-117,123,-170,124,7.7)
  footpath(-124,206,-170,205,4.85)
  footpath(-166,66,-166,135,8.69)
  footpath(-166,135,-157,254,8.7)
  footpath(-169,71,-178,22,5.36)
  footpath(-175,26,-145,43,3.24)
  ctx.fillStyle = '#00e382'
  ctx.fillRect(-26,28,47,8)
  ctx.fillRect(-42,30,40,4)
  ctx.fillStyle = '#0000bc'
  for (let x=-21;x<20;x+=6.8) ctx.fillRect(x,28,.21,5.7)
  ctx.lineJoin = ctx.lineCap = 'round'
  const lanes = paths.map(path => {
    const line = new Path2D()
    for (const p of path.getSpacedPoints(Math.ceil(path.getLength()))) line.lineTo(p.x,p.z)
    return line
  })
  for (const [color,size] of [['#000059',17.6],['#000080',17],['#00005c',11.56],['#0000a6',10.87],
    ['#00ed53',10.26],['#00f067',9.84],['#00ff79',8.96],['#00ff86',7.51]] as const) {
    ctx.strokeStyle = color
    ctx.lineWidth = size
    for (const road of lanes) ctx.stroke(road)
  }
  for (const [i,path] of paths.entries()) {
    const length = path.getLength()
    for (let d=1;d<length;d+=.81) {
      const t = d/length
      const p = path.getPointAt(t), v = path.getTangentAt(t)
      ctx.save()
      ctx.translate(p.x,p.z)
      ctx.rotate(Math.atan2(v.z,v.x))
      for (const side of [-1,1]) {
        ctx.fillStyle = '#00fe6566'
        for (const off of [1.23,2.79]) ctx.fillRect(-.46,side*off-.26,.93,.52)
        if (d>7 && d<length-7 && i<4) {
          ctx.fillStyle = '#0000d2'
          ctx.fillRect(-.46,side*4.13,.97,.146)
        }
      }
      if (d%29 < .81) {
        ctx.fillStyle = '#009362'
        ctx.fillRect(-.62,-3.51,2.56,1.69)
        ctx.fillStyle = '#001b38'
        ctx.beginPath();ctx.arc(.4,-2.67,.36,0,Math.PI*2);ctx.fill()
        ctx.strokeStyle = '#000068';ctx.lineWidth = .072;ctx.stroke()
      }
      ctx.restore()
    }
    ctx.strokeStyle = '#0000dc'
    ctx.setLineDash([3.66,4.49]);ctx.lineWidth = .207
    ctx.stroke(lanes[i])
    ctx.setLineDash([])
  }
  for (const [x,z,a] of [[-5,40,0],[-5,87.4,.19],[-111.8,123,1.47],[-83,203,-.45],[75,113,-.11]]) {
    ctx.save();ctx.translate(x,z);ctx.rotate(a)
    ctx.fillStyle = '#0000e7'
    for (let j=0;j<11;j++) ctx.fillRect(-2,-4.56+j*.87,4,.46)
    ctx.fillRect(-3.98,.1,.32,4.07);ctx.fillRect(3.66,-4.11,.32,4.07)
    ctx.restore()
  }
  ctx.globalCompositeOperation = 'source-atop'
  ctx.fillStyle = '#0000004f'
  ctx.fillRect(-77.6,115.3,55.6,21.17)
  ctx.fillRect(-58.5,121,31.5,7)
  ctx.fillRect(-11,2,26,9)
  ctx.fillRect(-23,26.7,42,2.11)
  for (const [x,z,w,d,a] of [[-78,8,72,48,.34],[74,52,54,30,1.47]]) {
    ctx.save()
    ctx.translate(x,z)
    ctx.rotate(a)
    for (const spread of [1,2.6,5.7,9.4]) {
      ctx.fillStyle = '#00000027'
      ctx.fillRect(-w/2-spread,-d/2-spread,w+2*spread,d+2*spread)
    }
    ctx.restore()
  }
  const k = new Architecture()
  const pool = square(k,s,light,wind,detail)
  const plants = new Garden(k,foliage)
  gardens(plants,ctx,height)
  const fronds = plants.finish()
  fronds.castShadow = false
  const lamps: Lamp[] = []
  const [glow,g] = makeCanvas(768,576)
  g.scale(glow.width/width,glow.height/depth)
  g.translate(-left,-top)
  g.fillStyle = '#000'
  g.fillRect(left,top,width,depth)
  g.globalCompositeOperation = 'lighter'
  function lamp(x: number,z: number,h: number) {
    if (!clearOfRoad(x,z,5.43)) return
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
    ctx.strokeStyle = '#00000061'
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
  const glazing = new THREE.MeshStandardMaterial({ color: 0x3d5053, emissive: 0xffcc90, roughness: .26, metalness: .24 })
  const campusEast = campus(s,72,48,0xd7b789,glazing)
  campusEast.position.set(-78,0,8)
  campusEast.rotation.y = -.34
  const campusWest = campus(s,54,30,0xe1d3b4,glazing)
  campusWest.position.set(74,0,52)
  campusWest.rotation.y = -1.47
  const headlights = { value: false }
  const fleet = createTrafficFleet([
    lane(ring,height,17,6.6),lane(road([[-22,31],[18,31]]),height,5,0),
  ],1912,new THREE.Sphere(new THREE.Vector3(-40,8,120),185),undefined,undefined,headlights)
  const walks = [[[-71,111],[-50,111],[-37,112],[-20,111]], [[-89,193],[-81,177],[-74,162],[-65,144]]]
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
