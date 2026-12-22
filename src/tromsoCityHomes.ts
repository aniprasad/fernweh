import * as THREE from 'three'
import { seedAt, Town, winter } from './tromsoCityParts'

// Local X follows the ridge. Y is -1 at the buried skirt, 0 at the eave
// and 1 at the ridge. The two halves become coplanar on a flat roof.
function house() {
  const positions: number[] = [], normals: number[] = [], indices: number[] = []
  function face(normal: number[], ...corners: number[][]) {
    const i = positions.length/3
    for (const corner of corners) {
      positions.push(...corner)
      normals.push(...normal)
    }
    indices.push(i, i+1, i+2)
    if (corners.length === 4) indices.push(i, i+2, i+3)
  }
  for (const s of [-1, 1]) {
    const r = s*.5
    face([0,1,s], [-r,0,r],[r,0,r],[r,1,0],[-r,1,0])
    if (s < 0) continue
    face([0,0,s], [-r,-1,r],[r,-1,r],[r,0,r],[-r,0,r])
    face([s,0,0], [r,-1,r],[r,-1,-r],[r,0,-r],[r,0,r])
    face([s,0,0], [r,0,r],[r,0,-r],[r,1,0])
  }
  const geo = new THREE.InstancedBufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geo.setIndex(indices)
  return geo
}

const varyings = `
  varying vec3 world;
  varying vec2 st;
  flat varying vec3 face;
  flat varying vec4 size;
  flat varying vec2 style;
`

const vertexShader = `
  ${varyings}
  attribute vec4 site, shape, axis;
  void main() {
    mat2 turn = mat2(axis.xy,-axis.y,axis.x);
    vec3 p = position, n = normal;
    // Submit just the two facing walls, also for the reflected eye. Both
    // roof pitches remain, and coordinates stay fixed in house space.
    vec2 toward = 2.*step(vec2(0.),(cameraPosition.xz-site.xz)*turn)-1.;
    p.xz *= toward;
    n.xz *= toward;
    style = vec2(axis.w,site.w);
    size = shape;
    float h = shape.z + min(0.,p.y)*(shape.z+axis.z) + max(0.,p.y)*shape.w;
    vec2 local = p.xz * shape.xy;
    if (normal.y > .5) {
      float over = shape.w > .01 ? .36 : .09;
      n.z *= 2.*shape.w/shape.y;
      local += 2.*p.xz*over;
      h -= (1.-p.y)*over*2.*shape.w/shape.y;
      st = p.xz*shape.xy;
    } else {
      if (abs(n.x) > .5) size.xy = size.yx;
      st = vec2((abs(n.x) > .5 ? p.z : p.x)+.5,h);
    }
    face = normalize(vec3((turn*n.xz).x,n.y,(turn*n.xz).y));
    world = site.xyz+vec3((turn*local).x,h,(turn*local).y);
    gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
  }
`

const surface = `
  ${winter}
  ${varyings}
  vec3 boards(float s) {
    if (style.x > 1.5) {
      if (style.x > 4.5) return mix(vec3(.12,.215,.284),vec3(.39,.50,.565),s);
      if (s < .21) return vec3(.34,.245,.214);
      return mix(vec3(.266,.315,.365),vec3(.867,.848,.79),s);
    }
    if (s < .14) return mix(vec3(.36,.091,.086),vec3(.72,.235,.174),s*7.);
    if (s < .215) return vec3(.802,.574,.302);
    if (s < .29) return vec3(.286,.367,.351);
    if (s < .455) return mix(vec3(.18,.209,.24),vec3(.474,.55,.618),(s-.29)*6.);
    return mix(vec3(.631,.621,.577),vec3(.974,.953,.893),(s-.455)*1.84);
  }
`

const distant = `
  ${surface}
  void main() {
    float s = style.y;
    vec3 albedo = face.y > .5 ? vec3(.8+.19*s) : boards(s)*(.68+.32*max(0.,st.y/size.z));
    vec3 light = face.y > .5 ? vec3(0.) : vec3(.22,.149,.091)*lamps*fract(s*72.);
    gl_FragColor = vec4(polarAir(albedo*skylight(face)+light,world),1.);
  }
`

const nearby = `
  ${surface}
  uniform sampler2D rooms;
  float room(vec2 id) {
    vec3 v = fract(id.xyx*vec3(.147,.193,.233)+style.y*9.23);
    v += dot(v,v.yzx+21.22);
    return fract((v.x+v.z)*v.y);
  }
  float slat(float p, float w, float aa) {
    return 1.-smoothstep(w-aa,w+aa,abs(p));
  }
  float pane(vec2 p, vec2 extent, vec2 aa) {
    return slat(p.x,extent.x,aa.x)*slat(p.y,extent.y,aa.y);
  }
  void main() {
    float k = style.x, s = style.y;
    float variant = fract(s*25.91), wash = fract(s*167.1);
    vec3 color;
    vec3 light = vec3(0.);
    vec2 fw = max(fwidth(st),vec2(.0002));
    float d = length(cameraPosition-world);
    float detail = 1.-smoothstep(120.,590.,d);
    if (face.y > .5) {
      vec2 edge = size.xy*.5-abs(st);
      float rim = min(edge.x,edge.y);
      float wind = sin(st.x*1.03+s*16.) + .41*cos(st.y*2.68+st.x*1.78);
      float snow = .844+.15*variant+.024*wind*detail;
      snow *= .78+.22*smoothstep(.0,.29+.08*wind,rim);
      if (size.w > .1) {
        snow += .056*slat(st.y,.28,fw.y);
        float flap = slat(edge.y-.36,.058,fw.y)*smoothstep(1.,1.32,edge.x);
        snow -= detail*.28*flap;
        if (s < .17) {
          vec2 hatch = abs(st-vec2((wash-.5)*size.x*.48,size.y*.229));
          float mask = pane(hatch,vec2(.58,.74),fw*.55);
          snow -= .59*mask*detail;
        }
      } else {
        snow *= mix(.66,1.,smoothstep(.18,.97,rim));
        snow += .18*slat(rim,.22,max(fw.x,fw.y));
      }
      color = skylight(face)*snow;
      light += vec3(.079,.052,.026)*wash*lamps;
    } else {
      bool wood = k < 1.5;
      bool shop = k > 2.5 && k < 3.5;
      bool factory = k > 3.5 && k < 4.5;
      bool hotel = k > 4.5;
      float floors = max(1.,floor(size.z/(wood ? 2.68 : 3.21)+.46));
      float bays = max(1.,floor(size.x/(wood ? 3.36+.39*variant : 2.76)+.08));
      vec2 cell = vec2(size.x/bays,size.z/floors);
      vec2 panel = vec2(st.x*size.x,st.y);
      vec2 grid = panel/cell;
      vec2 footprint = fw*vec2(size.x,1.)/cell;
      vec2 aa = max(vec2(.003),footprint*.53);
      float close = 1.-smoothstep(.28,1.07,max(footprint.x,footprint.y));
      float u = min(st.x,1.-st.x)*size.x;
      float below = size.z-st.y;
      float gable = below < 0. ? 1. : 0.;
      float eave = below + gable*size.w*min(st.x,1.-st.x)*2.;
      vec3 paint = boards(s);
      float side = variant < .23 ? panel.x : panel.y;
      float seam = abs(fract(side*6.4)-.5);
      float plank = .81+.19*smoothstep(.0,.21,seam);
      if (wood) {
        paint *= mix(1.,plank,detail*(1.-smoothstep(.026,.15,max(fw.x*size.x,fw.y))));
        float trim = slat(u,.137,fw.x*size.x);
        paint = mix(paint,vec3(.95,.944,.894),trim*detail);
      }
      float skirt = 1.-smoothstep(.20,.48,st.y);
      paint = mix(paint,vec3(.35,.376,.402),skirt);
      float ao = (.56+.44*smoothstep(-.1,2.38,st.y))*(.52+.48*smoothstep(.0,.71,eave));
      vec2 cellID = floor(grid);
      float suite = room(vec2(floor(cellID.x*.5),cellID.y));
      float tenant = room(cellID+27.);
      float occupant = mix(suite,tenant,.39);
      vec2 p = fract(grid)-vec2(.5,.556);
      vec2 extent = wood ? vec2(.158+.084*variant,.196+.045*wash) : vec2(.266,.232);
      if (shop || hotel) extent = vec2(.347,.294);
      if (factory) extent = vec2(.377,.11);
      if (shop && cellID.y < .5) extent = vec2(.406,.361);
      if (gable > .5) {
        p = (panel-vec2(size.x*.5,size.z+.33*size.w))/cell;
        extent = vec2(.157,.156)*smoothstep(1.63,2.23,size.w);
      }
      float valid = smoothstep(.26,.46,st.y) * smoothstep(.06,.31,eave);
      float opening = pane(p,extent,aa);
      float frame = pane(p,extent+.036,aa)-opening;
      float sash = slat(p.x+(variant < .29 ? .083 : .0),.010,aa.x);
      float transom = slat(p.y-.09,.009,aa.y)*step(.31,variant);
      float bars = min(1.,sash+transom)*opening;
      float panes = mix(4.*extent.x*extent.y,opening-.77*bars*detail,close)*valid;
      if (k < .5) panes = 0.;
      vec3 casing = wood ? vec3(.972,.971,.939) : vec3(.232,.264,.314);
      paint = mix(paint,casing,(frame+bars*.64)*close*valid);
      float sill = slat(p.y+extent.y+.028,.016,aa.y)*slat(p.x,extent.x+.053,aa.x);
      float reveal = pane(p-vec2(.0,-.057),extent+.034,aa)-opening;
      paint *= 1.-.28*max(.0,reveal)*detail;
      paint += .49*sill*detail*valid;
      if (k < .5 && size.x < size.y+.25) {
        float shutter = slat(st.x-.5,.327,fw.x)*slat(st.y-1.,1.15,fw.y);
        paint = mix(paint,vec3(.335,.388,.424)*plank,shutter*detail);
      }
      vec3 glass = mix(vec3(.067,.119,.188),vec3(.225,.312,.394),tenant);
      vec3 reflected = reflect(normalize(world-cameraPosition),face);
      glass += vec3(.21,.216,.24)*smoothstep(-.1,.17,reflected.y);
      float depth = 1.;
      if (detail > .0 && opening > .0 && valid > .0) {
        float tile = floor(tenant*32.);
        vec2 address = vec2(mod(tile,8.),floor(tile/8.));
        vec3 view = normalize(cameraPosition-world);
        vec2 parallax = vec2(dot(view.xz,vec2(-face.z,face.x)),-view.y)*.097;
        vec2 interior = clamp(.5+p*vec2(.4,-.4)/max(extent,vec2(.01))+parallax,.032,.968);
        float lod = max(.0,log2(max(footprint.x,footprint.y)*190.));
        float image = textureLod(rooms,(address+interior)/vec2(8.,4.),min(lod,4.)).r;
        depth = mix(1.,.23+1.84*image,detail);
        glass *= mix(1.,.65+.74*image,detail);
      }
      float on = smoothstep(.49,.56,occupant+.24*(lamps-.72)+.23*(wash-.5));
      float glow = on*(.49+.81*tenant)*depth;
      if (factory) glow *= .56;
      if (shop && cellID.y < .5) glow = max(glow,.56);
      float avg = factory ? .21 : .245+.37*wash;
      glow = mix(avg,glow,close);
      vec3 tungsten = mix(vec3(1.,.473,.169),vec3(1.,.87,.667),mix(variant,tenant,close));
      if ((hotel || !wood) && variant < .19) tungsten = vec3(.699,.863,1.);
      color = mix(paint,glass,panes)*skylight(face)*ao;
      vec2 spill = max(vec2(0.),abs(p)-extent);
      float revealGlow = exp(-87.*dot(spill,spill))*valid*step(.5,k);
      light += tungsten*glow*(panes+.083*detail*revealGlow)*lamps;
      light += vec3(.133,.075,.032)*lamps*variant*exp(-.41*max(st.y,.0));
    }
    gl_FragColor = vec4(polarAir(color+light,world),1.);
  }
`

// Feather the contact into the actual sloping snow rather than putting
// a flat shadow plane under a hillside house.
class Foundations {
  private positions: number[] = []
  private shade: number[] = []
  private index: number[] = []

  add(town: Town, x: number, z: number, c: number, s: number, w: number, d: number) {
    const start = this.shade.length
    const steps = Math.hypot(x+196,z+273) < 131 ? 6 : 2
    for (const [x0,z0] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
      for (let j=0; j<steps; j++) {
        const u = THREE.MathUtils.lerp(x0,-z0,j/steps)
        const v = THREE.MathUtils.lerp(z0,x0,j/steps)
        for (const margin of [-.42,2.37]) {
          const a = u*(w*.5+margin), b = v*(d*.5+margin)
          const px = x+a*c-b*s, pz = z+b*c+a*s
          this.positions.push(px,town.height(px,pz)+.093,pz)
          this.shade.push(margin < 0 ? .47 : 0)
        }
      }
    }
    for (let j=0; j<steps*8; j+=2) {
      const a = start+j, b = start+(j+2)%(steps*8)
      this.index.push(a,b,b+1,a,b+1,a+1)
    }
  }

  install(town: Town) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.positions,3))
    geo.setAttribute('shade',new THREE.Float32BufferAttribute(this.shade,1))
    geo.setIndex(this.index)
    const mesh = new THREE.Mesh(geo,new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      uniforms: { ...town.light },
      vertexShader: `
        attribute float shade;
        varying float amount;
        void main() {
          amount = shade;
          gl_Position = projectionMatrix*viewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        uniform float night;
        varying float amount;
        void main() {
          gl_FragColor = vec4(mix(vec3(.087,.119,.182),vec3(.015,.021,.062),night),amount);
        }`,
    }))
    mesh.name = 'Shaded foundations'
    town.group.add(mesh)
  }
}

// Snow-covered door canopies, flues, fascia and roof plant keep a readable
// silhouette as the car clears the trees. The little gable ends are timber,
// not another band of office windows.
function fittings(town: Town, flues: number[], x: number, y: number, z: number, a: number, w: number, h: number,
  d: number, rise: number, kind: number, seed: number, distance: number) {
  const c = Math.cos(a), s = Math.sin(a)
  const at = (u: number, v: number, up: number) =>
    new THREE.Vector3(x+u*c-v*s, y+up, z+u*s+v*c)
  const box = (u: number, v: number, up: number, width: number, height: number, depth: number, paint: number) => {
    const p = at(u,v,up)
    town.box(p.x,p.y,p.z,width,height,depth,a,paint)
  }
  const side = x*s-z*c < 0 ? -1 : 1
  const r = seedAt(z,x)
  if (rise > .4 && kind === 1 && distance < 730 && seed > .11) {
    const u = (seed-.5)*w*.59, v = (r-.5)*d*.26
    box(u,v,h+rise+.02,.58,1.74,.62,r > .56 ? 0x6b443d : 0x383943)
    if (r > .895 && distance < 475) {
      const outlet = at(u,v,h+rise+(distance < 320 ? 1.1 : .89))
      flues.push(outlet.x,outlet.y,outlet.z,seed)
    }
    if (distance < 320) {
      box(u,v,h+rise+.92,.72,.12,.78,0x272931)
      box(u,v,h+rise+1.05,.68,.15,.74,0xd7e4f3)
    }
  }
  if (rise < .01 && kind >= 2 && distance < 2700 && Math.min(w,d) > 8) {
    const u = (seed-.5)*w*.49, v = (r-.5)*d*.45
    const length = Math.min(w*.38,9), depth = Math.min(d*.37,5)
    box(u,v,h+.59,length,1.54,depth,0x5d6170)
    box(u,v,h+1.46,length+.19,.22,depth+.19,0xdbe1e7)
    if (h > 18 && seed > .43) box(u,v,h+3,.19,5.1,.19,0x35383e)
  }
  if (distance > 380 || kind > 1) return
  for (const sign of [-1,1]) {
    const over = rise ? .36 : .09
    const lip = h-2*rise*over/d-.09
    box(0,sign*(d/2+over),lip,w+2*over,.21,.136,seed < .32 ? 0x373941 : 0xc0c4c9)
    if (distance < 275) {
      for (const end of [-1,1]) {
        const u = end*(w/2+over)
        town.beam(at(u,sign*(d/2+over),lip),at(u,0,h+rise-.09),.22,.13,0xdbdad4)
        if (distance < 154 && kind === 1) {
          box(end*(w/2-.18),sign*(d/2+.067),h*.45,.112,h*1.13,.115,0x777b7c)
        }
      }
    }
  }
  if (kind === 1 && distance < 194 && h > 4.3 && seed > .61) {
    const end = (-196-x)*c+(-273-z)*s < 0 ? -1 : 1
    const reach = end*(w/2+.78), rail = end*(w/2+1.42)
    const length = Math.min(6.7,d*.73), floor = h*.5
    box(reach,0,floor-.1,1.59,.23,length,0x59453f)
    box(reach,0,floor+.05,1.56,.12,length,0xd5dfec)
    box(rail,0,floor+.96,.146,.118,length,0x49413a)
    box(rail,0,floor+1.04,.165,.073,length+.17,0xe4e4de)
    for (let j=0; j<=12; j++) {
      box(rail,(j/12-.5)*length,floor+.47,.07,.96,.089,0x665750)
    }
    for (const s of [-1,1]) {
      box(reach,s*length*.5,floor+.96,1.48,.13,.134,0x484043)
      const foot = at(rail,s*length*.5,0)
      const ground = Math.min(-.11,town.height(foot.x,foot.z)-y-.18)
      box(rail,s*length*.5,(floor+ground)/2,.17,floor-ground,.17,0x523f3a)
    }
  }
  if (kind === 0 || distance < 47 || seed < .21) return
  const u = w*(seed > .63 ? .23 : -.24), v = side*(d/2+.88)
  const canopy = Math.min(2.65,h-.28), width = r > .67 ? 4.24 : 2.41
  box(u,v,canopy,width,.17,1.96,0x433638)
  box(u,v,canopy+.18,width+.11,.22,2.09,0xdde4ef)
  box(u,side*(d/2+.04),1.01,1.04,2.17,.14,0x382f30)
  box(u,v,.06,width-.24,.29,1.87,0x6c6359)
  for (const sign of [-1,1]) box(u+sign*(width/2-.23),v+side*.71,canopy*.5,.122,canopy,.122,0xd7d2c7)
  const p = at(u+.76,side*(d/2+.24),1.97)
  town.box(p.x,p.y,p.z,.17,.25,.18,a,0xffbd72,1.03)
  town.bulbs.add(p.x,p.y,p.z,0xffb771,.13,.67)
}

// Thin plumes unravel sideways in the offshore breeze. Sample along
// their lengths rather than stepping particles, so photos stop the air.
function vapor(town: Town, flues: number[]) {
  const strip = new THREE.PlaneGeometry(2,1,1,14).translate(0,.5,0)
  const g = new THREE.InstancedBufferGeometry()
  g.setIndex(strip.index)
  g.setAttribute('position',strip.getAttribute('position'))
  g.setAttribute('outlet',new THREE.InstancedBufferAttribute(new Float32Array(flues),4))
  g.instanceCount = flues.length/4
  const material = new THREE.ShaderMaterial({
    uniforms: { ...town.light }, transparent:true, depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true,
    vertexShader: `
      uniform float time;
      attribute vec4 outlet;
      varying vec3 local;
      void main() {
        float u = position.y;
        float phase = time*.59-outlet.w*48.-u*7.;
        float wind = .97+.18*sin(time*.33-2.*u);
        vec3 p = outlet.xyz;
        p.xz += vec2(.96,-.31)*u*u*(8.+9.*outlet.w)*wind+u*vec2(.52,.81)*sin(phase);
        p.y += (1.-exp(-2.84*u))*(3.2+3.6*outlet.w)+u*.47*sin(phase*1.37);
        vec4 view = viewMatrix*vec4(p,1.);
        vec2 normal = (mat3(viewMatrix)*vec3(18.*u,10.*exp(-2.84*u),-5.8*u)).yx;
        view.xy += normalize(normal+vec2(.0001))*vec2(-1.,1.)*position.x*(.29+3.61*u);
        local = vec3(position.xy,outlet.w);
        gl_Position = projectionMatrix*view;
      }`,
    fragmentShader: `
      uniform float time, night;
      uniform sampler2D streaks;
      varying vec3 local;
      void main() {
        vec2 q = vec2(.13*local.x,.78*local.y-time*.065)+local.z;
        vec2 cloud = texture2D(streaks,q).rg-.5;
        float x = local.x+.94*cloud.y;
        float strength = smoothstep(-.31,.24,cloud.x)*exp(-4.85*x*x);
        float fade = (1.-smoothstep(.1,.98,local.y))*(1.-smoothstep(.5,1.,abs(local.x)));
        gl_FragColor = vec4(mix(vec3(.836,.815,.852),vec3(.243,.259,.336),night),strength*fade*.41);
      }`,
  })
  const mesh = new THREE.Mesh(g, material)
  mesh.name = 'Tromsdalen · chimney vapour'
  mesh.frustumCulled = false
  town.group.add(mesh)
}

export function neighborhoods(town: Town, data: ArrayBuffer, rooms: THREE.Texture) {
  if (!data.byteLength || data.byteLength%12) throw new Error('Invalid Tromsø roof survey')
  const view = new DataView(data)
  const foundations = new Foundations()
  const flues: number[] = []
  const zones = Array.from({length: 16}, () => ({ sites: [] as number[], shapes: [] as number[],
    axes: [] as number[], bounds: new THREE.Box3() }))
  const corner = new THREE.Vector3()
  for (let i=0; i<data.byteLength; i+=12) {
    const x = view.getInt16(i,true)*.5, z = view.getInt16(i+2,true)*.5
    const w = view.getUint16(i+4,true)/8, d = view.getUint16(i+6,true)/8
    const a = view.getUint8(i+8)*Math.PI/256
    const h = view.getUint8(i+9)*.25, rise = view.getUint8(i+10)*.1, kind = view.getUint8(i+11)
    const bare = town.height(x,z)
    if (!(bare > .04 && bare < 290)) continue
    const distance = Math.hypot(x+196,z+273)
    const c = Math.cos(a), s = Math.sin(a)
    const seed = seedAt(x,z)
    const far = distance > 3900
    let sink = 1.8+.21*d
    if (!far) {
      let bottom = bare
      for (const u of [-w/2,w/2]) for (const v of [-d/2,d/2]) {
        bottom = Math.min(bottom,town.height(x+c*u-s*v,z+s*u+c*v))
      }
      sink = .94 + bare-bottom
      fittings(town,flues,x,bare,z,a,w,h,d,rise,kind,seed,distance)
      if (distance < 500) foundations.add(town,x,z,c,s,w,d)
    }
    if (kind && distance > 560 && (seed > .59 || kind > 1)) {
      const u = (seed-.5)*w*.72
      const side = x*s-z*c > 0 ? 1 : -1
      const v = side*(d*.5+.19)
      const r = seedAt(z,-x)
      const color = r < .18 ? 0xff9644 : r < .79 ? 0xffbf74 : kind > 1 ? 0xdbecff : 0xffebc2
      town.bulbs.add(x+c*u-s*v,bare+h-1.42,z+s*u+c*v,color,kind === 1 ? .29 : .51,
        (.29+r*.68)*(kind === 4 ? .61 : 1))
    }
    const sector = Math.floor((Math.atan2(z+135,x+100)+Math.PI)*4/Math.PI)%8
    const zone = zones[sector+(far ? 8 : 0)]
    zone.sites.push(x,bare,z,seed)
    zone.shapes.push(w,d,h,rise)
    zone.axes.push(c,s,sink,kind)
    if (kind === 1 && w > 10 && rise > 1.7 && distance > 55 && distance < 530 && seed < .37) {
      const u = w*.18, v = Math.sign(x*s-z*c)*(d*.5-1.1)
      zone.sites.push(x+c*u-s*v,bare,z+s*u+c*v,seed)
      zone.shapes.push(6.1,4.64,h-.38,1.46)
      zone.axes.push(-s,c,sink+.68,1)
    }
    const radius = .5*(w+d)+.72
    zone.bounds.expandByPoint(corner.set(x-radius,bare-sink,z-radius))
    zone.bounds.expandByPoint(corner.set(x+radius,bare+h+rise,z+radius))
  }
  foundations.install(town)
  vapor(town,flues)
  for (const far of [false,true]) {
    const material = new THREE.ShaderMaterial({
      uniforms: { ...town.light, rooms: { value: rooms } }, side: THREE.DoubleSide,
      vertexShader, fragmentShader: far ? distant : nearby,
    })
    for (const zone of zones.slice(far ? 8 : 0, far ? 16 : 8)) {
      if (!zone.sites.length) continue
      const geo = house()
      geo.setAttribute('site', new THREE.InstancedBufferAttribute(new Float32Array(zone.sites), 4))
      geo.setAttribute('shape', new THREE.InstancedBufferAttribute(new Float32Array(zone.shapes), 4))
      geo.setAttribute('axis', new THREE.InstancedBufferAttribute(new Float32Array(zone.axes), 4))
      geo.instanceCount = zone.sites.length/4
      geo.boundingSphere = zone.bounds.getBoundingSphere(new THREE.Sphere())
      town.add(far ? 'Outer settlements' : 'Roofs and windows',new THREE.Mesh(geo,material))
    }
  }
}
