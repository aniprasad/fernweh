"""Build the Wengen fittings in Blender. See docs/scenery.md for the offline export."""

from math import atan2, cos, pi, sin, sqrt, tau
from pathlib import Path
from shutil import which
import subprocess
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public' / 'wengen'
CACHE = ROOT / '.cache' / 'wengen-study'
MATERIALS = {
    'Oak': (.05, .48),
    'Nickel': (.78, .31),
    'Enamel': (.29, .41),
    'Rubber': (.02, .79),
    'Grip': (.09, .56),
    'Kickplate': (.45, .42),
    'Readout': (0, 1),
}
ALLOY, STEEL = 0xd4d4cd, 0x929a9e
GRAPHITE, CHARCOAL, SEAL = 0x444952, 0x242a31, 0x11161c
RED = 0xd63224


def linear(rgb):
    return tuple(((c / 255 + .055) / 1.055) ** 2.4 if c > 10 else c / 3294.6
                 for c in (rgb >> 16, (rgb >> 8) & 255, rgb & 255))


class Stock:
    """One indexed mesh per finish. Author in cabin metres, convert Y-up to Blender Z-up."""

    def __init__(self):
        self.vertices, self.faces, self.colours, self.uv = [], [], [], []

    def add(self, points, faces, colour, uv=None):
        offset = len(self.vertices)
        self.vertices.extend((x, -z, y) for x, y, z in points)
        self.faces.extend(tuple(i + offset for i in face) for face in faces)
        self.colours.extend([linear(colour)] * len(points))
        if uv is not None:
            self.uv.extend(uv)

    def finish(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices, [], self.faces)
        if mesh.validate():
            raise ValueError(f'Invalid {name} geometry')
        if self.uv:
            assert len(self.uv) == len(mesh.vertices)
            uv = mesh.uv_layers.new()
            for i, loop in enumerate(mesh.loops):
                uv.data[i].uv = self.uv[loop.vertex_index]
        if name != 'Readout':
            bm = bmesh.new()
            bm.from_mesh(mesh)
            bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
            bm.to_mesh(mesh)
            bm.free()
            mesh.update()
            mesh.shade_smooth()
            mesh.set_sharp_from_angle(angle=pi * .32)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        mat = bpy.data.materials.new(name)
        mat.use_backface_culling = True
        tree = mat.node_tree
        shader = tree.nodes.get('Principled BSDF')
        metal, roughness = MATERIALS[name]
        shader.inputs['Metallic'].default_value = metal
        shader.inputs['Roughness'].default_value = roughness
        shader.inputs['Base Color'].default_value = (1, 1, 1, 1)
        if name == 'Oak':
            image = bpy.data.images.load(str(OUT / 'timber.webp'))
            image.scale(1024, 512)
            # Keep the resized scan lossless until the final WebP encode.
            image.filepath_raw = '//oak.png'
            image.file_format = 'PNG'
            image.pack()
            texture = tree.nodes.new('ShaderNodeTexImage')
            texture.image = image
            tree.links.new(texture.outputs['Color'], shader.inputs['Base Color'])
        obj.data.materials.append(mat)
        if name != 'Readout':
            weights = obj.modifiers.new('Machined edges', 'WEIGHTED_NORMAL')
            weights.keep_sharp = True
        return obj


stock = {name: Stock() for name in MATERIALS}


def loft(rings, closed=False):
    count = len(rings[0])
    faces = []
    for row in range(len(rings) if closed else len(rings) - 1):
        a, b = row * count, ((row + 1) % len(rings)) * count
        for i in range(count):
            j = (i + 1) % count
            faces.append((a + i, b + i, b + j, a + j))
    if not closed:
        faces.extend([tuple(range(count)), tuple(range(b, b + count))])
    return [point for ring in rings for point in ring], faces


class Bay:
    """The local face looks into the car; positive depth comes towards the passenger."""

    def __init__(self, x=0, y=0, z=0, turn=0, tilt=0):
        self.origin = Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, 'Y') @ Matrix.Rotation(tilt, 4, 'X')

    def point(self, x, y, z):
        return self.origin @ Vector((x, y, z))

    def box(self, finish, colour, centre, size, bevel=0):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.scale(bm, vec=size, verts=list(bm.verts))
        if bevel:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel,
                            segments=2 if bevel >= .009 else 1, affect='EDGES')
        bm.verts.index_update()
        points = [self.origin @ (v.co + Vector(centre)) for v in bm.verts]
        faces = [tuple(v.index for v in f.verts) for f in bm.faces]
        stock[finish].add(points, faces, colour)
        bm.free()

    def turned(self, finish, colour, centre, profile, steps=12, horizontal=False, closed=False):
        x, y, z = centre
        rings, uv = [], []
        for d, radius in profile:
            ring = []
            for i in range(steps):
                u, v = radius * cos(tau * i / steps), radius * sin(tau * i / steps)
                pos = (x + d, y + u, z + v) if horizontal else (x + u, y + v, z + d)
                ring.append(self.point(*pos))
                uv.append((.62 * pos[0] + .31, .18 + u * 1.4 + v * .36))
            rings.append(ring)
        stock[finish].add(*loft(rings, closed), colour, uv if finish == 'Oak' else None)

    def rivet(self, x, y, z, r=.006):
        self.turned('Nickel', ALLOY, (x, y, z), [(-.001, r), (.002, r * .8)], 8)
        self.turned('Rubber', SEAL, (x, y, z), [(.0018, r * .37), (.0026, r * .37)], 6)

    def handle(self, x, gap):
        # A turned hardwood sleeve over the original continuous steel handrail.
        end = gap / 2
        profile = [(-end, .019), (-end + .014, .023), (0, .0235), (end - .014, .023), (end, .019)]
        self.turned('Oak', 0xfff8ea, (x, .85, .13), profile, 12, True)
        for sign in (-1, 1):
            pos = (x + sign * end, .85, .13)
            self.turned('Nickel', ALLOY, pos, [(-.011, .02), (-.009, .024), (.009, .024), (.011, .02)], 12, True)
            self.turned('Rubber', SEAL, pos, [(-.002, .0247), (.002, .0247)], 12, True)

    def heater(self, x, width):
        self.box('Enamel', GRAPHITE, (x, .171, .012), (width, .133, .022), .01)
        self.box('Rubber', SEAL, (x, .171, .023), (width - .072, .094, .008), .003)
        for i in range(-2, 3):
            self.box('Enamel', 0x535861, (x, .171 + i * .018, .028), (width - .079, .006, .012))
        for dx in (-1, 1):
            self.rivet(x + dx * (width / 2 - .019), .171, .024)
            self.box('Enamel', GRAPHITE, (x + dx * width * .167, .171, .032), (.014, .10, .008))

    def jamb(self, x):
        for sign in (-1, 1):
            self.box('Nickel', STEEL, (x + sign * .052, 1.51, .012), (.009, 1.69, .009), .003)
        for y in (.765, 2.24):
            self.rivet(x, y, .012, .009)
        self.box('Enamel', GRAPHITE, (x, .373, .014), (.094, .55, .032), .012)
        self.box('Rubber', SEAL, (x, .343, .03), (.073, .38, .011), .004)

    def panel(self, w, h, depth, bottom, top):
        uv = [(0, bottom), (1, bottom), (1, top), (0, top)]
        corners = [self.point(x * w, y * h, depth) for x, y in ((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5))]
        stock['Readout'].add(corners, [(0, 1, 2, 3)], 0xffffff, uv)

    def indicator(self):
        self.box('Enamel', CHARCOAL, (0, 0, 0), (1.708, .194, .087), .02)
        self.box('Nickel', STEEL, (0, 0, .042), (1.663, .174, .013), .006)
        self.box('Rubber', SEAL, (0, 0, .048), (1.649, .165, .009), .004)
        for x in (-.68, .68):
            self.box('Enamel', GRAPHITE, (x, 0, -.073), (.131, .126, .11), .008)
        for x in (-.84, .84):
            self.rivet(x, 0, .044)
        self.panel(1.62, .156, .053, .5, 1)

    def fascia(self):
        self.box('Enamel', CHARCOAL, (0, 0, .008), (1.924, .142, .028), .01)
        self.box('Nickel', STEEL, (0, 0, .023), (1.902, .125, .006), .002)
        self.panel(1.889, .116, .027, 0, .5)
        for s in (-1, 1):
            self.box('Nickel', STEEL, (1.797 * s, -.058, .002), (1.573, .008, .012))
            for x in (1.16, 2.18, 2.56):
                self.rivet(x * s, 0, .001, .01)
            self.box('Enamel', CHARCOAL, (s * 2.395, -.044, .008), (.141, .072, .025), .009)
            self.box('Nickel', ALLOY, (s * 2.395, -.044, .021), (.102, .04, .017), .007)
            self.box('Enamel', 0xffbe52, (s * 2.395, -.044, .031), (.092, .032, .009), .004)
            self.box('Enamel', GRAPHITE, (s * .91, -.134, .027), (.115, .103, .072), .011)
            self.rivet(s * .91, -.134, .064, .015)


def wraparound(side, finish, colour, profile, grain=0):
    # The bent boards follow the constant-radius returns below the windows.
    corner = [(-1.8, z, 1, 0) for z in (.96, 1.07, 1.8, 2.52)]
    for i in range(8):
        t = pi * i / 14
        corner.append((-1.66 - .14 * cos(t), 2.66 + .14 * sin(t), cos(t), -sin(t)))
    path = corner + [(x, 2.8, 0, -1) for x in (-1.52, -.8, 0, .8, 1.52)]
    path += [(-x, z, -nx, nz) for x, z, nx, nz in reversed(corner)]
    rings, uv = [], []
    distance = 0
    for i, (x, z, nx, nz) in enumerate(path):
        if i:
            distance += sqrt((x - path[i - 1][0])**2 + (z - path[i - 1][1])**2)
        rings.append([(x + nx * d, y, side * (z + nz * d)) for d, y in profile])
        uv.extend((distance * .48 + grain, y * .92 + grain * .51 + d * .53) for d, y in profile)
    stock[finish].add(*loft(rings), colour, uv if finish == 'Oak' else None)


def lining(side):
    wraparound(side, 'Enamel', 0x49494b, [(0, .246), (.035, .246), (.035, .605), (0, .605)])
    for i, colour in enumerate((0xd7cdc2, 0xe5dbd6, 0xf8e9d9)):
        y = .253 + .115 * i
        wraparound(side, 'Oak', colour, [(.031, y), (.043, y), (.048, y + .006), (.048, y + .102),
                                         (.042, y + .109), (.031, y + .109)], grain=.22 * i)
    wraparound(side, 'Nickel', STEEL, [(.004, .24), (.041, .24), (.049, .245), (.049, .251), (.004, .251)])
    wraparound(side, 'Oak', 0xfff3e2, [(.025, .59), (.065, .59), (.077, .6), (.082, .616), (.082, .638),
                                       (.078, .65), (.068, .656), (.023, .656)], grain=.84)
    wraparound(side, 'Rubber', SEAL, [(.016, .573), (.055, .573), (.055, .588), (.016, .588)])
    wraparound(side, 'Nickel', ALLOY, [(.073, .603), (.081, .606), (.081, .611), (.071, .612)])
    wraparound(side, 'Nickel', STEEL, [(.014, .029), (.023, .029), (.024, .075), (.022, .079), (.014, .079)])
    wraparound(side, 'Rubber', SEAL, [(.012, -.002), (.033, -.002), (.026, .028), (.013, .03)])
    wraparound(side, 'Enamel', GRAPHITE, [(.002, 2.339), (.054, 2.339), (.106, 2.411),
                                          (.11, 2.469), (.09, 2.478), (.002, 2.43)])
    wraparound(side, 'Nickel', STEEL, [(.042, 2.342), (.058, 2.342), (.067, 2.354), (.04, 2.354)])
    wraparound(side, 'Oak', 0xf1e1ce, [(.075, 2.385), (.088, 2.385), (.118, 2.425), (.115, 2.439), (.074, 2.439)], grain=.25)
    wraparound(side, 'Rubber', SEAL, [(.098, 2.458), (.12, 2.458), (.173, 2.52), (.155, 2.52)])


def posts():
    for sx in (-1, 1):
        for sz in (-1, 1):
            # Vertical rail meets the bend of the existing steel handrail.
            post = Bay(sx * 1.642, .85, sz * 2.642, 0, -pi / 2)
            post.turned('Nickel', ALLOY, (0, 0, 0), [(0, .017), (1.53, .017)], 14)
            for y in (0, .223, .64, 1.495):
                post.turned('Nickel', STEEL, (0, 0, y), [(-.01, .02), (0, .025), (.018, .025), (.025, .019)], 12)
            post.turned('Enamel', RED, (0, 0, 1.455), [(0, .018), (.037, .018)], 12)
            cover = Bay(sx * 1.66, 0, sz * 2.66, atan2(-sx, -sz))
            cover.box('Enamel', GRAPHITE, (0, 1.498, -.118), (.132, 1.667, .021), .008)
            for x in (-.05, .05):
                cover.box('Nickel', STEEL, (x, 1.498, -.104), (.006, 1.635, .008))
            for y in (.75, 1.481, 2.246):
                cover.rivet(0, y, -.106, .008)


def floor_hatch():
    floor = Bay(0, 0, 0, 0, -pi / 2)
    for s in (-1, 1):
        floor.box('Enamel', GRAPHITE, (s * .273, 0, .0024), (.012, .508, .003))
        floor.box('Enamel', GRAPHITE, (0, s * .26, .0024), (.547, .011, .003))
        for t in (-1, 1):
            floor.rivet(s * .256, t * .24, .001, .008)
    floor.box('Nickel', STEEL, (0, .182, .001), (.113, .059, .006), .002)
    floor.box('Rubber', SEAL, (0, .182, .004), (.096, .047, .002))
    floor.box('Nickel', ALLOY, (0, .182, .006), (.078, .015, .004))


def door():
    # A shallow press-formed guard can move with the plug doors without
    # catching the adjacent wall during their 64 mm outward stroke.
    leaf = Bay()
    leaf.box('Kickplate', 0x515860, (0, .349, .003), (.756, .482, .009), .004)
    leaf.box('Kickplate', GRAPHITE, (0, .35, .007), (.704, .413, .004), .0018)
    leaf.box('Kickplate', STEEL, (0, .128, .008), (.739, .073, .006), .002)
    for y in (.244, .325, .406):
        leaf.box('Kickplate', 0x30353b, (0, y, .01), (.588, .023, .005), .002)
        leaf.box('Kickplate', 0x768088, (0, y + .009, .012), (.586, .004, .002))
    for s in (-1, 1):
        for y in (.127, .561):
            leaf.turned('Kickplate', CHARCOAL, (s * .352, y, .006), [(0, .006), (.006, .005)], 8)
    leaf.box('Kickplate', STEEL, (0, .58, .009), (.739, .008, .009), .003)


def intercom():
    # Leave the engraved lettering and call symbol visible on the existing panel.
    bay = Bay(1.775, 1.38, -.9, -pi / 2)
    for s in (-1, 1):
        bay.box('Nickel', STEEL, (s * .046, 0, -.003), (.006, .189, .013), .0025)
        bay.box('Nickel', STEEL, (0, s * .092, -.003), (.094, .006, .013), .0025)
        for y in (-.082, .082):
            bay.rivet(.039 * s, y, 0, .0035)
    for i in range(8):
        bay.box('Enamel', 0x5d6061, (0, .048 - .005625 * i, .0006), (.05, .0014, .002))
    bezel = [(-.001, .02), (.004, .02), (.006, .018), (.006, .016), (.004, .015), (-.001, .015)]
    bay.turned('Nickel', ALLOY, (0, -.0373, 0), bezel, 24, closed=True)


def strap():
    # A loop of red webbing, folded back through a two-piece clamp at the ceiling tube.
    rig = Bay()
    rig.turned('Grip', CHARCOAL, (0, 0, 0), [(-.033, .021), (-.03, .025), (.03, .025), (.033, .021)], 16)
    rig.box('Grip', CHARCOAL, (0, -.028, 0), (.037, .053, .051), .006)
    rig.box('Grip', 0xb91b18, (0, -.061, 0), (.024, .06, .038), .005)
    side = Bay(turn=pi / 2)
    for y in (-.034, -.063):
        side.turned('Grip', ALLOY, (0, y, 0), [(-.021, .0055), (.021, .0055)], 10)
    path = [(-.008, -.067), (-.019, -.092), (-.045, -.126), (-.073, -.169)]
    path.extend((-.05 - .028 * cos(t), -.184 - .028 * sin(t)) for t in [0, .31, .63, .95, 1.26, pi / 2])
    path += [(-x, y) for x, y in reversed(path)]
    rings = []
    for i, (z, y) in enumerate(path):
        dz, dy = (Vector(path[min(i + 1, len(path) - 1)]) - Vector(path[max(0, i - 1)])).normalized()
        rings.append([(x, y - dz * d, z + dy * d) for x, d in [(-.015, -.004), (.015, -.004), (.017, -.002),
                                                               (.017, .002), (.015, .004), (-.015, .004), (-.017, .002), (-.017, -.002)]])
    stock['Grip'].add(*loft(rings), 0xe73522)
    rig.box('Grip', 0x492420, (0, -.213, 0), (.04, .021, .104), .009)
    for s in (-1, 1):
        rig.box('Grip', 0x491a16, (s * .018, -.069, 0), (.002, .006, .036))


def fittings():
    for sign in (-1, 1):
        lining(sign)
        end = Bay(z=sign * 2.8, turn=0 if sign < 0 else pi)
        for x in (-.83, 0, .83):
            end.handle(x, .724)
        for x in (-.79, .79):
            end.heater(x, 1.484)
        side = Bay(x=sign * 1.8, turn=-sign * pi / 2)
        for s in (-1, 1):
            side.handle(s * 1.785, .754)
            side.heater(s * 1.76, 1.41)
            side.jamb(s * .9)
            side.box('Nickel', STEEL, (s * .968, .42, .038), (.024, .36, .072), .009)
            for y in (.305, .532):
                side.rivet(s * .968, y, .074)
        Bay(x=sign * 1.685, y=2.387, turn=-sign * pi / 2, tilt=.17).indicator()
    Bay(x=-1.901, y=2.512, turn=-pi / 2).fascia()
    posts()
    floor_hatch()
    door()
    intercom()
    strap()


def bake(objects):
    # Short-range occlusion is stored in vertex colours, not a runtime pass.
    vertices, faces = [], []
    for obj in objects:
        if obj.name in ('Grip', 'Kickplate', 'Readout'):
            continue
        offset = len(vertices)
        vertices.extend(v.co.copy() for v in obj.data.vertices)
        faces.extend(tuple(offset + i for i in f.vertices) for f in obj.data.polygons)
    tree = BVHTree.FromPolygons(vertices, faces)
    rays = []
    for i in range(24):
        r = sqrt((i + .5) / 24)
        rays.append(Vector((r * cos(i * 2.4), r * sin(i * 2.4), sqrt(1 - r * r))))
    for obj in objects:
        mesh = obj.data
        if obj.name == 'Readout':
            continue
        col = mesh.color_attributes.new(name='Patina', type='BYTE_COLOR', domain='POINT')
        mesh.color_attributes.active_color = col
        for i, v in enumerate(mesh.vertices):
            shade = 1.
            if obj.name not in ('Grip', 'Kickplate'):
                normal = v.normal
                start = v.co + normal * .001
                orient = normal.to_track_quat('Z', 'Y')
                hits = (tree.ray_cast(start, orient @ r, .168)[3] for r in rays)
                shade -= .82 * sum(1 - t / .168 for t in hits if t is not None) / len(rays)
            col.data[i].color = (*[v * shade for v in stock[obj.name].colours[i]], 1.)


if __name__ == '__main__':
    cli = which(sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'gltf-transform')
    if not cli:
        raise FileNotFoundError('Install @gltf-transform/cli or pass its executable path after --.')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    CACHE.mkdir(parents=True, exist_ok=True)
    fittings()
    objects = [part.finish(name) for name, part in stock.items()]
    bake(objects)
    bpy.ops.wm.save_as_mainfile(filepath=str(CACHE / 'Wengen.blend'))
    raw = CACHE / 'cabin.glb'
    packed = CACHE / 'timber.glb'
    bpy.ops.export_scene.gltf(filepath=str(raw), export_format='GLB', export_yup=True,
                              export_apply=True, export_vertex_color='ACTIVE',
                              export_animations=False, export_image_format='AUTO')
    subprocess.run([cli, 'webp', str(raw), str(packed), '--quality', '86'], check=True)
    subprocess.run([cli, 'meshopt', str(packed), str(OUT / 'cabin.glb'),
                    '--quantize-position', '16', '--quantize-normal', '10'], check=True)
