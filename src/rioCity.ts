import * as THREE from 'three'
import { Architecture } from './architecture'
import { halos, type Lamp } from './lamps'
import { rioHazeGlsl, type RioLight } from './rioLight'
import { overlapsStation } from './rioWalk'

type Elevation = (x: number, z: number) => number

// Keep individual balcony lines out of the distance, where they would shimmer.
const facades = `
  ${rioHazeGlsl}
  varying vec3 wall, size, at;
  varying vec2 panel;
  varying float seed;

  float hashRoom(vec2 id) {
    vec3 p = fract(id.xyx*vec3(.1031,.103,.0973) + seed*2.7);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x+p.y)*p.z);
  }

  float band(float coord, float width, float footprint) {
    float distance = abs(fract(coord) - .5);
    float halfPixel = max(.01, .5 * footprint);
    float stripe = 1. - smoothstep(.5 * width - halfPixel, .5 * width + halfPixel, distance);
    return mix(stripe, width, smoothstep(.32, .93, footprint));
  }

  void main() {
    vec2 grid = panel * max(vec2(1.), floor(size.xy / vec2(3.,3.12)));
    vec2 footprint = fwidth(grid);
    vec3 street = district(at.xz);
    vec3 view = normalize(cameraPosition-at);
    vec3 normal = wall;
    float color = fract(seed * 13.31);
    float glaze = fract(seed * 112.65);
    float tile = step(size.y, 14.) * step(.33, color);
    vec3 plaster = mix(vec3(.43,.482,.504), vec3(.955,.91,.81), .16+.84*color);
    if (size.y < 18. && glaze > .65) plaster *= vec3(1.18,.83,.66);
    if (glaze < .19) plaster *= vec3(.74,.94,1.03);
    float opening = band(grid.y,.48+.16*glaze,footprint.y);
    float panes = opening * band(grid.x,.5+.25*color,footprint.x);
    float balcony = band(grid.y+.24,.155,footprint.y);
    float ao;
    vec3 albedo;
    vec3 emission = vec3(0.);
    if (wall.y > .5) {
      vec2 edge = min(panel,1.-panel) * size.xz;
      float parapet = 1.-smoothstep(.15,.62,min(edge.x,edge.y));
      vec3 stone = mix(vec3(.43,.46,.475),vec3(.82,.785,.70),seed);
      vec3 terracotta = mix(vec3(.415,.225,.149),vec3(.695,.37,.217),glaze);
      terracotta *= .91 + .09*band(grid.x*6.,.46,footprint.x*6.);
      albedo = mix(mix(stone, plaster, parapet), terracotta, tile);
      float ridge = min(edge.x,edge.y);
      normal = normalize(wall + tile * vec3(.33*sign(panel.x-.5)*step(edge.x,edge.y),
                                             0.,.33*sign(panel.y-.5)*step(edge.y,edge.x)));
      vec2 hut = abs(panel - vec2(.31 + seed*.34, .35 + glaze*.24)) * size.xz;
      float equipment = max(hut.x-1.9,hut.y-2.4);
      float roofDetail = smoothstep(1.6,2.6,ridge) * (1.-tile);
      vec2 slab = panel*size.xz*.36;
      vec2 wear = min(fract(slab), 1.-fract(slab));
      float seam = 1.-smoothstep(.01,.045,min(wear.x,wear.y));
      float close = 1.-smoothstep(520.,1100.,length(cameraPosition-at));
      albedo *= 1.-close*(.15*seam+.11*hashRoom(floor(slab)));
      albedo *= 1. - .51*roofDetail*smoothstep(-.3,.15,equipment)*(1.-smoothstep(.5,1.8,equipment));
      albedo += vec3(.18,.155,.11) * roofDetail * (1.-smoothstep(-.4,.1,equipment));
      ao = .92 + .08*parapet;
    } else {
      vec3 glass = mix(vec3(.08,.143,.169),vec3(.304,.406,.447),glaze);
      float ribbon = step(18., size.y) * step(.54, seed);
      float nearby = 1.-smoothstep(.31,.96,max(footprint.x,footprint.y));
      vec2 room = floor(grid);
      float shutter = hashRoom(room);
      float suite = hashRoom(floor(room*vec2(.5,1.))+13.);
      float edge = band(grid.x,.075,footprint.x);
      float windowMask = mix(panes,opening,ribbon) * (1.-.72*edge);
      float blinds = smoothstep(.61,.84,shutter) * smoothstep(.33,.61,fract(grid.y));
      float slit = band(grid.y*7.,.45,footprint.y*7.);
      glass += nearby*(blinds*(.22+.1*slit)-.033);
      vec3 reflected = reflect(-view,wall);
      float glint = pow(max(0.,dot(reflected,sunDir)),75.)*direct;
      emission += windowMask*vec3(1.,.672,.32)*glint;
      glass += .11*smoothstep(-.2,.16,reflected.y);
      float slab = band(grid.y+.31,.096,footprint.y);
      float awning = step(.66,suite)*step(.31,glaze)*nearby;
      vec3 cement = plaster*(.87+.13*hashRoom(vec2(0.,room.y))*nearby);
      albedo = mix(cement,glass,windowMask);
      albedo *= 1.-.38*balcony*(.32+.68*awning);
      float shade = band(grid.y-.29,.24,footprint.y)*band(grid.x,.77,footprint.x);
      albedo *= 1.-nearby*shade*(.13+.45*awning);
      float sunshade = band(grid.y-.302,.076,footprint.y)*band(grid.x,.78,footprint.x);
      albedo = mix(albedo,mix(vec3(.16,.33,.29),vec3(.565,.301,.174),color),sunshade*awning);
      albedo += vec3(.156,.14,.121)*slab*(.52+.48*awning);
      ao = (.38 + .62*smoothstep(.12,.73,panel.y)) * (.91+.13*seed);

      // Occupied suites switch on gradually. Once the windows become
      // subpixel, preserve average radiance instead of flickering pixels.
      float switchAt = .08+1.54*suite;
      float on = smoothstep(switchAt-.065,switchAt+.065,lampPower);
      float rooms = on*(.27+.8*shutter)*(1.-.72*blinds);
      float filtered = mix((.19+.34*glaze)*lampPower,rooms,nearby);
      vec3 bulb = mix(vec3(1.,.556,.231),vec3(1.,.891,.685),mix(seed,shutter,nearby));
      if (mix(glaze,suite,nearby) < .07) bulb = vec3(.62,.832,1.);
      emission += bulb*windowMask*filtered*(.79+.74*seed);
      emission += vec3(.48,.253,.093)*street.g*lampPower*exp(-.15*panel.y*size.y);
    }
    float sun = max(0.,dot(normal,sunDir))*mix(.27,1.,sunlightAt(street.r))*cloudSun(at);
    float side = .185 * dot(normal, vec3(.36, .25, .71));
    vec3 rgb = albedo*((vec3(.46,.51,.587)+side)*skyTint()+sunTint()*sun*vec3(.91,.74,.55))*ao;
    rgb = rgb*(1.-.33*street.b)+emission;
    gl_FragColor = vec4(rioAerial(rgb,at),1.);
  }
`

// At four kilometres most blocks cover only a handful of pixels. Keep
// their surveyed positions, projected widths and heights, not a whole
// grid of sub-pixel balconies. Cards are fixed in the world, not the view.
function skyline(light: RioLight) {
  return new THREE.ShaderMaterial({
    uniforms: { ...light },
    vertexShader: `
      varying vec3 world;
      varying vec2 face;
      varying float seed;
      void main() {
        world = (instanceMatrix*vec4(position,1.)).xyz;
        face = uv;
        seed = fract(dot(instanceMatrix[3].xz,vec2(.17921,.07381)));
        gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      ${rioHazeGlsl}
      varying vec3 world;
      varying vec2 face;
      varying float seed;
      void main() {
        float split = .26+.52*fract(seed*21.13);
        float side = smoothstep(split-.035,split+.035,face.x);
        float band = smoothstep(.84,.97,face.y);
        vec3 tint = mix(vec3(.222,.277,.322),vec3(.71,.697,.612),seed);
        float facade = .55+.44*face.y+.19*band;
        vec3 lit = tint*facade*(.78*skyTint()+(.16+.39*side)*sunTint()*cloudSun(world));
        float occupancy = fract(49.11*seed);
        float floors = .51+.49*sin(face.y*23.+seed*17.);
        lit += vec3(.73,.45,.26)*lampPower*occupancy*occupancy*(.28+.4*floors);
        gl_FragColor = vec4(rioAerial(lit,world),1.);
      }`,
  })
}

function rooftops() {
  const roofs: THREE.Matrix4[] = [], services: THREE.Matrix4[] = []
  const tiles: number[] = [], paint: number[] = []
  const part = new THREE.Object3D()
  const tanks: THREE.Matrix4[] = [], tankPaint: number[] = []
  const stone = [0xb0ab96,0x998f7b,0x9a9ba1,0xe1d1b1]
  function add(block: THREE.Object3D, y: number, height: number) {
    const { x, z } = block.position
    if ((x+370)**2 + (z-120)**2 > 1650**2) return
    const w = block.scale.x, d = block.scale.z, top = y+height
    const key = Math.abs(x*113 + z*317)
    const local = (x+670)**2+(z-405)**2 < 565**2
    part.rotation.y = block.rotation.y
    function box(dx: number, dz: number, width: number, h: number, depth: number, color: number, base = top) {
      part.position.set(x,base+h/2,z)
      part.translateX(dx).translateZ(dz)
      part.scale.set(width,h,depth)
      part.updateMatrix()
      services.push(part.matrix.clone())
      paint.push(color)
    }
    if (height <= 12 && key%5 && Math.min(w,d)>4) {
      const rise = Math.min(3.4,Math.min(w,d)*.215)
      part.position.set(x,top+rise*.5-.08,z)
      part.scale.set(w+.38,rise,d+.38)
      part.updateMatrix()
      roofs.push(part.matrix.clone())
      tiles.push([0xb77351,0x985136,0x9a6a4f,0xbe7250,0x804433][key%5])
      if (local && key%3) box(-w*.22,d*.11,.58,rise*.78,.73,0xb79b79)
    } else if (w>6 && d>6) {
      const u = w*((key%21)/46-.22), v = d*((key%11)/24-.2)
      const plant = 1.46+key%4*.32
      box(u,v,Math.min(5.8,w*.35),plant,Math.min(6,d*.41),stone[key%4])
      box(u,v,Math.min(6,w*.35+.2),.17,Math.min(6.2,d*.41+.2),0x696660,top+plant)
      if (key%3) {
        part.position.set(x,top+.78,z)
        part.translateX(u>0 ? -w*.25 : w*.25)
        part.scale.set(2.16,1.56,2.16)
        tanks.push(part.matrix.clone())
        tankPaint.push(key%2 ? 0x365269 : 0x91826a)
      }
      if (height>16) {
        for (const side of [-1,1]) box(side*(w/2-.16),0,.24,.7,d,0xbeb59e)
        if (key%4===0) box(u,v,.11,6,.11,0x535155)
        if (local) {
          for (const side of [-1,1]) box(0,side*(d/2-.16),w,.62,.28,0xc7c0b0)
          const floors = Math.floor(block.scale.y/3.12)
          const side = key%2 ? 1 : -1
          const length = w*(.31+key%5*.12)
          for (let i=1; i<height/3.3; i++) {
            const base = top-(i-.15)*block.scale.y/floors
            box(0,side*(d/2+.49),length,.19,1.21,0xcdc8b8,base)
            box(0,side*(d/2+1.02),length,.68,.12,key%3 ? 0x566c6b : 0xc2af96,base+.19)
          }
        }
      }
    }
  }
  function finish() {
    const group = new THREE.Group()
    const material = new THREE.MeshStandardMaterial({ roughness: .9 })
    function batch(shape: THREE.BufferGeometry, poses: THREE.Matrix4[], colors: number[]) {
      const mesh = new THREE.InstancedMesh(shape,material,poses.length)
      const color = new THREE.Color()
      poses.forEach((m,i) => {
        mesh.setMatrixAt(i,m)
        mesh.setColorAt(i,color.setHex(colors[i]))
      })
      group.add(mesh)
    }
    batch(new THREE.CylinderGeometry(.086,Math.SQRT1_2,1,4,1,false,Math.PI/4),roofs,tiles)
    batch(new THREE.CylinderGeometry(.515,.459,1,8),tanks,tankPaint)
    batch(new THREE.BoxGeometry(),services,paint)
    return group
  }
  return { add, finish }
}

export function neighborhoods(data: ArrayBuffer, posts: ArrayBuffer, elevation: Elevation, light: RioLight) {
  if (!data.byteLength || data.byteLength % 8) throw new Error('Invalid Rio building data.')
  const group = new THREE.Group()
  const box = new THREE.BoxGeometry()
  const far = skyline(light)
  const card = new THREE.PlaneGeometry()
  const surface = new THREE.ShaderMaterial({
    uniforms: { ...light },
    vertexShader: `
      varying vec3 wall, size, at;
      varying vec2 panel;
      varying float seed;
      void main() {
        panel = uv;
        size = vec3(length(instanceMatrix[0].xyz), instanceMatrix[1].y, length(instanceMatrix[2].xyz));
        if (abs(normal.x) > .5) size.x = size.z;
        wall = normalize(mat3(instanceMatrix)*normal);
        at = (instanceMatrix * vec4(position,1.)).xyz;
        at.y = max(.1, at.y);
        seed = fract(dot(instanceMatrix[3].xz, vec2(.17921,.07381)));
        gl_Position = projectionMatrix * viewMatrix * vec4(at,1.);
      }`,
    fragmentShader: facades,
  })
  const view = new DataView(data)
  const sectors = Array.from({ length: 48 }, () => [] as number[])
  const roofs = rooftops()
  const sites = new Map<number,number>()
  for (let i = 0; i < data.byteLength; i += 8) {
    const x = view.getInt16(i, true), z = view.getInt16(i + 2, true)
    // The survey includes different floor outlines at the same rooftop.
    const id = Math.round(x/3)*16384 + Math.round(z/3)
    const previous = sites.get(id)
    if (previous === undefined || view.getUint8(i+7) > view.getUint8(previous+7)) sites.set(id,i)
  }
  for (const i of sites.values()) {
    const x = view.getInt16(i, true), z = view.getInt16(i + 2, true)
    const angle = Math.atan2(z, x) + Math.PI
    const radius = Math.hypot(x,z)
    const ring = radius < 1400 ? 0 : radius < 3600 ? 1 : radius < 6800 ? 2 : 3
    sectors[12*ring + Math.floor(angle * 6 / Math.PI) % 12].push(i)
  }

  const block = new THREE.Object3D()
  for (const [sector,indices] of sectors.entries()) {
    if (!indices.length) continue
    const distant = sector >= 24
    const buildings = new THREE.InstancedMesh(distant ? card : box, distant ? far : surface, indices.length)
    buildings.layers.enable(1)
    buildings.count = 0
    for (const offset of indices) {
      const x = view.getInt16(offset, true), z = view.getInt16(offset + 2, true)
      const y = elevation(x, z)
      if (y <= .5 || y > 225 || (x > -416 && x < 640 && Math.abs(z) < 250 && y > 80)) continue
      const width = view.getUint8(offset + 4) / 2, depth = view.getUint8(offset + 5) / 2
      const height = view.getUint8(offset + 7)
      if (!width || !depth || !height) throw new Error('Invalid Rio building dimensions.')
      if (overlapsStation(x, z, Math.hypot(width, depth) / 2)) continue
      // IPP has several overlapping roof levels here. The plaza builds
      // the two facades once, rather than drawing coincident box faces.
      if (Math.hypot(x+642,z-665) < 30 || Math.hypot(x+762,z-562) < 12) continue
      const sink = Math.min(14, 1 + .095 * depth + .09 * y)
      const angle = -view.getUint8(offset + 6) * Math.PI / 256
      block.position.set(x, y + (height - sink) * .5, z)
      if (distant) {
        block.rotation.y = Math.atan2(-x,-z)
        const relative = angle - block.rotation.y
        block.scale.set(width*Math.abs(Math.cos(relative))+depth*Math.abs(Math.sin(relative)),height+sink,1)
      } else {
        block.rotation.y = angle
        block.scale.set(width, height + sink, depth)
        roofs.add(block,y,height)
      }
      block.updateMatrix()
      buildings.setMatrixAt(buildings.count++, block.matrix)
    }

    if (buildings.count) group.add(buildings)
  }
  if (!posts.byteLength || posts.byteLength%4) throw new Error('Invalid Rio street lamp locations.')
  const locations = new Int16Array(posts)
  const lamps: Lamp[] = []
  for (let i=0; i<locations.length; i+=2) {
    const x = locations[i], z = locations[i+1]
    const h = elevation(x,z)
    if (h <= 0 || overlapsStation(x,z,1)) continue
    lamps.push([x,h+5,z,i%8 ? 0xffb565 : 0xffecce,.52+(i%7)*.047,.88])
  }
  const streets = halos(lamps,light.lampPower)
  // Preserve coverage in the premultiplied coastal reflection. Transparent
  // pixels of the light sprites must not block the reflected sky.
  streets.material.blending = THREE.CustomBlending
  streets.material.blendSrc = streets.material.blendDst = THREE.OneFactor
  streets.material.blendSrcAlpha = THREE.ZeroFactor
  streets.material.blendDstAlpha = THREE.OneFactor
  streets.layers.enable(1)
  group.add(roofs.finish(),streets)
  group.name = 'Guanabara neighborhoods'
  group.renderOrder = 2
  return group
}

// At the standard field of view this far skyline detail spans only a few
// pixels. Anchor the plinth on the crest, not on a fixed sea-level plane.
export function corcovado(elevation: Elevation, light: RioLight) {
  const ridge = new THREE.Vector3(-5240, 0, 238)
  for (let x = -5350; x < -5120; x += 6) {
    for (let z = 134; z < 338; z += 6) {
      const y = elevation(x,z)
      if (y > ridge.y) ridge.set(x,y,z)
    }
  }
  const kit = new Architecture()
  const stone = 0xd2d2c3
  kit.box(0x998e7c, 0,-3,0, 19,10,16)
  kit.box(0x696961, 0,4,0, 10,9,10)
  kit.rod(stone, [0,8,0], [0,30,0], 3.15)
  kit.rod(stone, [0,30,0], [0,38,0], 1.85)
  for (const s of [-1,1]) kit.beam(stone, [0,29,0],[0,30,14*s], 3.1, 3.5)
  const landmark = kit.finish()
  landmark.add(halos([[0,25,0,0xffefdd,5.7,7.8]],light.lampPower))
  landmark.position.copy(ridge)
  landmark.name = 'Corcovado'
  return landmark
}
