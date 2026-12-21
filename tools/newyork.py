"""Prepare the East River scene from NYC Open Data; not run by the browser."""
import json
import struct
import time
from pathlib import Path

import numpy as np
import requests
from PIL import Image, ImageDraw, ImageFilter
from scipy import interpolate, ndimage, spatial

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache" / "nyc"
OUT = ROOT / "public" / "new-york"
BOUNDS = "POLYGON((-73.999 40.725,-73.914 40.725,-73.914 40.794,-73.999 40.794,-73.999 40.725))"
INTERSECT = f"intersects(the_geom,'{BOUNDS}')"
FOOT = .3048
# RIOC tram stops. Rotate local east/south into metres across and along the line.
MANHATTAN = np.array([-73.964212, 40.76122])
ISLAND = np.array([-73.954103793434, 40.757320254183])
SCALE = np.array([84445, -111048])
DX, DZ = (ISLAND-MANHATTAN)*SCALE
ROTATION = np.array([[DZ, DX], [-DX, DZ]]) / np.hypot(DX, DZ)

# A footprint describes the podium, not the much narrower tower above it.
# Width, depth and elevation of simplified setbacks above street level.
SETBACKS = {
    (-2085, -983): [(62,142,37), (58,98,77), (51,76,112), (45,60,277),
                    (38,54,303), (30,42,319), (18,24,339), (12,13,373), (4,4,381), (1.8,1.8,443)],
    (-1376, -356): [(61,61,62), (51,50,128), (37,38,213), (29,30,242),
                    (24,24,251), (20,20,259), (15,15,268), (11,11,277), (5,5,283), (1.4,1.4,319)],
    (-1365, -665): [(62,65,88), (53,60,195), (48,54,310), (39,43,361),
                    (29,34,381), (23,28,396), (1.6,1.6,427)],
    (-127, -1531): [(60,83,47), (36,50,303), (29,45,407), (26,40,472)],
    (-140, -1193): [(59,31,58), (23,24,232), (21,21,351), (14,18,395), (9,13,425), (5,9,435)],
    (-254, -578): [(61,81,35), (28,28,425.5)],
}


def local(coords):
    return (np.asarray(coords)-MANHATTAN)*SCALE @ ROTATION


def records(dataset, fields, where=INTERSECT):
    limit = 5000
    for page in range(50):
        path = CACHE / f"{dataset}-{page}.json"
        if not path.exists():
            time.sleep(.5)
            params = {"$select": fields, "$where": where, "$limit": limit,
                      "$offset": page*limit, "$order": ":id"}
            response = requests.get(f"https://data.cityofnewyork.us/resource/{dataset}.json",
                                    params=params, timeout=100, headers={"User-Agent": "Fernweh/0.3"})
            response.raise_for_status()
            rows = response.json()
            path.write_bytes(response.content)
        else:
            rows = json.loads(path.read_bytes())
        yield from rows
        if len(rows) < limit:
            return
    raise ValueError(f"Unexpected page count for {dataset}")


def polygon(draw, geometry, value, x0, z0, step, hole=0):
    for shape in geometry["coordinates"]:
        for index, ring in enumerate(shape):
            pixels = np.rint((local(ring) - [x0, z0])/step).astype(int)
            draw.polygon(list(map(tuple, pixels)), fill=hole if index else value)


def simplify(points, tolerance):
    # Remove short collinear runs while retaining the real orientation.
    while len(points) > 3:
        a = np.roll(points, 1, axis=0)
        b = np.roll(points, -1, axis=0)
        chord = b-a
        diff = points-a
        error = abs(chord[:, 0]*diff[:, 1] - chord[:, 1]*diff[:, 0]) / np.maximum(.01, np.hypot(*chord.T))
        k = error.argmin()
        if error[k] >= tolerance:
            break
        points = np.delete(points, k, axis=0)
    return points


def building_data():
    buildings, levels = [], []
    where = f"{INTERSECT} AND (height_roof>110 OR within_box(the_geom,40.778,-73.986,40.74,-73.932))"
    for row in records("5zhs-2jue", "the_geom,height_roof,ground_elevation,construction_year", where):
        height = float(row["height_roof"])*FOOT
        street = float(row.get("ground_elevation", 0))*FOOT
        if not 2.4 < height < 510:
            continue
        for shape in row["the_geom"]["coordinates"]:
            points = local(shape[0][:-1])
            if len(points) < 3 or abs(points).max() > 3190:
                continue
            x, z = (points.max(axis=0)+points.min(axis=0))*.5
            if 0 < street < 50:
                levels.append([x,z,street])
            if height > 280:
                matched = next((profile for (a,b),profile in SETBACKS.items() if np.hypot(x-a,z-b)<8),None)
                if matched:
                    for w,d,h in matched:
                        ring = np.array([[-w,-d],[w,-d],[w,d],[-w,d]])*.5 + [x,z]
                        buildings.append((x,z,h,int(row.get("construction_year",0)),ring))
                    continue
                if np.hypot(x+244,z+615)<6:
                    continue  # second podium ring of 432 Park
            distance = np.hypot(x, z-np.clip(z,0,957))
            if height < max(2.4, (distance-800)*.019):
                continue
            # Replace the two terminals and keep the narrower bridge piers
            # out of the building data. The walkable floors are modelled.
            if (-42 < x < 17 and -16 < z < 16) or (-48 < x < 20 and 881 < z < 995):
                continue
            if -106 < x < -28 and 880 < z < 1024:
                # The low racquet club is directly below the truss. Keep
                # its roof but leave a passage to the island's promenade.
                points[:,0] = np.minimum(points[:,0], -49)
                x = (points[:,0].min()+points[:,0].max())/2
            if -135 < z < 80 and -111 < x < -34:
                approach = -69.18 + z*.125
                if points[:,0].min() < approach+12 and points[:,0].max() > approach-12:
                    continue
            if 245 < z < 500 and -55 < x < -8 and height < 31:
                continue
            if -190 < x < -170 and 528 < z < 539 and height < 15:
                continue  # small roof over the FDR, not a solid building at grade
            if distance < 780:
                points = simplify(points, .28 if distance < 225 else 1.1)
            else:
                # One oriented footprint rectangle for the distant skyline.
                sides = np.roll(points, -1, axis=0)-points
                lengths = np.hypot(*sides.T)
                if lengths.max() < 1:
                    continue
                u,v = sides[lengths.argmax()]/lengths.max()
                axes = np.array([[u,-v],[v,u]])
                projected = points @ axes
                a,b = projected.min(axis=0)
                c,d = projected.max(axis=0)
                points = np.array([[a,b],[c,b],[c,d],[a,d]]) @ axes.T
            if np.ptp(points,axis=0).min() < 1 or abs(points).max() > 3240:
                continue
            buildings.append((x,z,height,int(row.get("construction_year",0)),points))
    if not buildings or not levels:
        raise ValueError("Missing NYC building survey")
    return buildings, np.asarray(levels)


def riverbanks(rings):
    # Intersect the hydrography with cross sections through the west channel.
    # The terrain and quay meshes must meet along exactly the same line.
    a = np.concatenate([p[:-1] for p in rings])
    b = np.concatenate([p[1:] for p in rings])
    banks = []
    for x in range(-992, 1057, 8):
        crosses = (a[:,0] > x) != (b[:,0] > x)
        start = a[crosses]
        dx,dz = (b[crosses]-start).T
        z = start[:,1] + (x-start[:,0])*dz/dx
        centre = 718 + .153*x
        banks.append([x, z[z < centre].max(), z[z > centre].min()])
    banks = np.rint(banks).astype("<i2")
    if (banks[:,2]-banks[:,1]).min() < 120:
        raise ValueError("Invalid East River cross section")
    banks.tofile(OUT/"quays.bin")
    return banks


def ground_levels(levels):
    # Four-metre grid with a two-metre-high river wall. Street elevations
    # interpolate between neighbouring footprints, not their roof heights.
    hydro = Image.new("L", (1600,1600))
    draw = ImageDraw.Draw(hydro)
    rings = []
    for record in records("pjs3-c3z5", "the_geom"):
        polygon(draw, record["the_geom"], 1, -3200, -3200, 4)
        for shape in record["the_geom"]["coordinates"]:
            rings.extend(local(ring) for ring in shape)
    land = np.asarray(hydro) == 0
    axis = np.arange(-3200, 3200, 4)
    x,z = np.meshgrid(axis,axis)
    tree = spatial.cKDTree(levels[:,:2])
    height = np.empty(x.shape,np.float32)
    for start in range(0,len(axis),64):
        rows = slice(start,start+64)
        d,i = tree.query(np.stack([x[rows],z[rows]],axis=2), k=5)
        w = 1 / (100+d**2)
        height[rows] = (w*levels[i,2]).sum(axis=2) / w.sum(axis=2)
    height = ndimage.gaussian_filter(height, 4)
    shore = ndimage.distance_transform_edt(land)*4
    height = 2.2 + (height-2.2)*np.clip(shore/92,0,1)
    for centre, street in [(0,20.),(957,5.5)]:
        height += np.clip((73-np.maximum(abs(x),abs(z-centre)))/32,0,1)*(street-height)
    height[~land] = -2
    return height, land, riverbanks(rings)


def sample(grid, points):
    return ndimage.map_coordinates(grid, ((points[:,::-1].T+3200)/4), order=1, mode="nearest")


def write_buildings(buildings, ground):
    # Little endian int16: vertex count, street and roof in decimetres,
    # construction year, then alternating x and z in decimetres.
    # Emit blocks nearest the track first. Their depth hides most distant
    # windows before the expensive facade shader runs, on both passes.
    buildings = sorted(buildings, key=lambda b: b[0]**2 + max(0,-b[1],b[1]-957)**2)
    base = sample(ground,np.array([row[:2] for row in buildings]))
    written = 0
    with (OUT/"blocks.bin").open("wb") as file:
        for level, (_, _, height, year, points) in zip(base,buildings):
            level = max(1.8, level)
            coords = np.rint(points*10).astype("<i2")
            if len(np.unique(coords,axis=0)) < 3:
                continue
            np.array([len(points),round(level*10),round((level+height)*10),year],dtype="<i2").tofile(file)
            coords.tofile(file)
            written += 1
    print(f"{written:,} building footprints, {(OUT/'blocks.bin').stat().st_size:,} bytes")


def window_light(buildings, ground):
    # Distant radiance for the brushed metal and glass. The river itself
    # reflects the live geometry, not this small mid-channel panorama.
    sky = np.asarray(Image.open(ROOT/"public"/"wengen"/"sky.webp").resize((1024,256)))
    image = np.empty((512,1024,3),np.uint8)
    image[:256] = np.roll(sky, -499, axis=1)
    image[256:] = [65,85,94]
    row = Image.fromarray(image)
    draw = ImageDraw.Draw(row)
    base = sample(ground,np.array([b[:2] for b in buildings]))
    for i in sorted(range(len(buildings)),key=lambda i: -np.hypot(buildings[i][0],buildings[i][1]-712)):
        x,z,h,_,points = buildings[i]
        d = np.hypot(x,z-712)
        col = round(512 + np.arctan2(z-712,x) * 512/np.pi)
        y = round(256 - np.arctan2(h+base[i]-50, d)*512/np.pi)
        width = round(np.ptp(points,axis=0).max()*80/d)
        shade = 65 + i%37 + int(48*min(1,d/2000))
        for center in [col-1024,col,col+1024]:
            draw.rectangle((center-width,y,center+width,max(y,round(256+8200/d))),
                           (shade+9,shade+6,shade))
    row.save(OUT/"skyline.webp",quality=85)


def wall_shadows(buildings, ground):
    """Highest obstruction toward the afternoon sun, in metres above sea level."""
    roof = Image.new("F",(2048,2048))
    draw = ImageDraw.Draw(roof)
    heights = sample(ground,np.array([b[:2] for b in buildings])) + np.array([b[2] for b in buildings])
    for i in np.argsort(heights):
        points = buildings[i][-1]
        draw.polygon(list(map(tuple,(points-[0,480])/2+1024)),fill=float(heights[i]))
    field = np.asarray(roof).copy()
    # As x increases two metres the shadow falls 1.58 m and travels
    # 0.98 m toward +Z. Retain a soft penumbra on the far side of the block.
    for col in range(1,field.shape[1]):
        last = field[:,col-1]
        projected = (last[1:]*.44 + last[:-1]*.42 - 2*.68) / .86
        np.maximum(field[1:,col],projected,out=field[1:,col])
    Image.fromarray(np.rint(field/2).clip(0,255).astype(np.uint8)).save(OUT/"shade.png",optimize=True)


def write_ground(height, land, banks):
    # Small triangles at the quays and under the tram, broad ones inland.
    z,x = np.mgrid[:1600,:1600]
    coast = ndimage.maximum_filter(land,3) ^ ndimage.minimum_filter(land,3)
    near = (abs(x-800)<195) & (abs(z-920)<215)
    keep = ((x%13==0) & (z%13==0)) | (near & (x%3==0) & (z%3==0))
    keep |= coast & (near | ((x+z)%3==0))
    z,x = np.nonzero(keep)
    points = np.column_stack([x*4-3200, np.rint(height[z,x]*100), z*4-3200])
    edge = []
    shoreline = np.arange(banks[0,0],banks[-1,0]+1)
    for side, water in [(1, 1), (2, -1)]:
        # Fill the seam at metre spacing so Delaunay cannot cut across
        # a corner of the level pedestrian path into the riverbed.
        x,_,z = points.T
        line = np.interp(x,banks[:,0],banks[:,side])
        points = points[(x < banks[0,0]) | (x > banks[-1,0]) | (abs(z-line)>7)]
        border = np.rint(np.interp(shoreline,banks[:,0],banks[:,side]))
        for depth, h in [(-6,224),(-1,224),(1,-260)]:
            edge.append(np.column_stack((shoreline, np.full(len(shoreline),h), border+depth*water)))
    points = np.vstack([points, *edge])
    mesh = spatial.Delaunay(points[:,[2,0]])
    triangles = mesh.simplices
    triangles = triangles[np.max(points[triangles,1],axis=1)>0]
    if len(points) >= 65536:
        raise ValueError("City mesh exceeds 16-bit index budget")
    with (OUT/"ground.bin").open("wb") as file:
        file.write(struct.pack("<I",len(points)))
        points.astype("<i2").tofile(file)
        triangles.astype("<u2").tofile(file)
    print(f"{len(points):,} ground points, {len(triangles):,} triangles")
    return interpolate.LinearNDInterpolator(mesh,points[:,1]*.01)


def avenue_lanes(terrain):
    # Linearized stretches of Second, First, York and the FDR. Keep cars
    # aligned with the changing street grade instead of one flat plane.
    runs = [
        ([-360,-120,-60,0,360], [9.5,19.1,23.1,23.5,35.9], [-4,0,4], -1),
        ([-360,0,360], [238.4,251.6,264.6], [-4,0,4], 1),
        ([-82,0,360], [466.1,469.4,482.4], [-2,2], 1),
        # Bend around the base of the tower above the riverside lanes.
        ([-325,-247,-163,-83,-7,75,88,116,143,163,190,218,248],
         [518,527.2,539.2,541.9,544.3,549.1,557.2,566,574.3,581.5,594,603.4,611.8], [-1.6,1.6], 1),
    ]
    with (OUT/"lanes.bin").open("wb") as file:
        for xs,zs,lanes,direction in runs:
            x = np.linspace(xs[0],xs[-1],121)
            z = np.interp(x,xs,zs)
            for lane in lanes:
                travel = direction if len(lanes)>2 or lane>0 else -direction
                y = terrain(z+lane,x)
                if y.min() < 0:
                    raise ValueError("Street lane left the shore")
                points = np.column_stack((x,y,z+lane))[::travel]
                np.rint(points*10).astype("<i2").tofile(file)


def street_trees(terrain, land, buildings, parks, roads, banks):
    # Add clustered park canopies to the curbside census; do not plant on
    # roads, in the water, through the stations or below the bridge.
    rng = np.random.default_rng(1976)
    trees = list(records("uvpi-gqnh", "latitude,longitude,tree_dbh",
                         "status='Alive' and latitude between 40.746 and 40.774 and longitude between -73.976 and -73.939"))
    positions = local([[float(t["longitude"]),float(t["latitude"])] for t in trees])
    h = np.clip([3.4+float(t["tree_dbh"])*.45 for t in trees],4.2,16.5)
    mask = Image.new("L",(1600,1600))
    draw = ImageDraw.Draw(mask)
    for p in parks:
        polygon(draw,p["the_geom"],1,-3200,-3200,4)
    # Island promenade and campus are not part of the street tree census.
    for strip in island_lawns:
        draw.polygon(list(map(tuple,(strip+3200)/4)),1)
    for row in roads:
        for line in row["the_geom"]["coordinates"]:
            width = int(float(row.get("streetwidth",26))*.3048/4)+1
            draw.line(list(map(tuple, (local(line)+3200)/4)),0,width=max(width,2))
    footprints = Image.new("1",(2700,3660))
    solid = ImageDraw.Draw(footprints)
    for _,_,_,_,poly in buildings:
        draw.polygon(list(map(tuple,(poly+3200)/4)),0)
        solid.polygon(list(map(tuple,poly+1350)),1)
    z,x = np.where((np.asarray(mask)>0)&land)
    d = np.hypot(x-800,z-np.clip(z,800,1040))*4
    chosen = rng.random(len(d)) < .21*np.clip((1450-d)/780,0,1)
    extra = np.column_stack([x[chosen],z[chosen]])*4 - 3200 + rng.uniform(-1.5,1.5,(chosen.sum(),2))
    positions = np.concatenate([positions, extra])
    h = np.r_[h, rng.uniform(6,15,len(extra))]
    x,z = positions.T
    y = terrain(z,x)
    waterline = np.minimum(abs(z-np.interp(x,banks[:,0],banks[:,1])),
                           abs(z-np.interp(x,banks[:,0],banks[:,2])))
    d = np.hypot(x,z-np.clip(z,0,957))
    keep = ((y>1.8)&(abs(x)<1350)&(d<1350)&(d>10)&(waterline>5)
            & (rng.random(len(d)) < np.clip(1.65 - d/850, .12, 1))
            & ~((x>-45)&(x<-12)&(z>850)&(z<960))
            & ~((x>-45)&(x<26)&((abs(z)<17)|(abs(z-957)<23)))
            & ~((abs(x+26+.033*z)<19)&(z>60)&(z<1400)))
    trees = np.stack([x,y-1.05,z,h],axis=1)[keep]
    plaza = np.array([[-27,-10,8], [-13,9.5,6.5], [-37,3,8.5], [16,-6,7],
                      [-12,933,7.8], [-42,960,11], [-32,937,10], [-41,944,8.4],
                      [-36,918,9.3], [-40,906,7.3], [-35,893,9.5], [-37,886,8],
                      [-14,912,7], [-17,894,9.6], [-11,887,10], [-32,868,8.5]])
    plaza = np.insert(plaza,1,terrain(plaza[:,1],plaza[:,0])-1.05,axis=1)
    trees = np.vstack((trees,plaza))
    col,row = (trees[:,[0,2]]+1350).astype(int).T
    trees = trees[~np.asarray(footprints)[row,col]]
    np.rint(trees*10).astype("<i2").tofile(OUT/"trees.bin")
    print(f"{len(trees):,} street and park trees")
    return trees


island_lawns = [
    np.array([[-916,784],[-566,795],[-40,875],[-36,906],[-440,849],[-855,850]]),
    np.array([[26,868],[227,892],[484,938],[599,959],[600,1006],[188,967],[26,918]]),
    np.array([[-44,882],[16,884],[17,946],[-43,944]]),
    np.array([[-955,854],[-430,964],[6,1045],[173,1056],[177,1083],[-370,1018],[-904,887]]),
    np.array([[-730,811],[-499,824],[-490,954],[-655,922]]),
]


def street_map(buildings, parks, roads, trees, beds, banks, close):
    step = .5 if close else 2
    width = 3072 if close else 3200
    x0,z0 = (-768,-288) if close else (-3200,-3200)
    rng = np.random.default_rng(59)
    def project(points):
        return (points-[x0,z0])/step

    def visible(pts):
        return (pts.max(axis=0)>=0).all() and (pts.min(axis=0)<width).all()

    street = Image.new("RGB",(width,width),(171,164,149))
    draw = ImageDraw.Draw(street)
    for park in parks:
        polygon(draw,park["the_geom"],(98,118,68),x0,z0,step)
    for lawn in island_lawns:
        draw.polygon(list(map(tuple,project(lawn))),(107,128,70))

    # Curb lines and tarmac follow the roadbed survey. The centre lines
    # supply markings; skip ferry routes and the separately modelled deck.
    paths = []
    for row in roads:
        typ = int(row.get("rw_type",0))
        name = row.get("full_street_name","")
        if typ not in [1,2,6,9] or "QUEENSBORO" in name:
            continue
        w = float(row.get("streetwidth",0))*FOOT
        if not w:
            w = 2.6 if typ==6 else 7.0
        for line in row["the_geom"]["coordinates"]:
            p = project(local(line))
            if not visible(p):
                continue
            paths.append((p,w,row.get("trafdir")=="TW",typ==6))
            draw.line(list(map(tuple,p)),(188,181,169),width=round((w+4)/step))
    for p,w,_,walk in paths:
        draw.line(list(map(tuple,p)),(161,154,137) if walk else (80,80,77),width=max(1,round(w/step)))
    if close:
        for piece in beds:
            polygon(draw,piece["the_geom"],(82,82,79),x0,z0,step,(168,162,144))
        # Divide the long bridge approaches with the same dash spacing as
        # the avenues. Keep their markings off the water and island lawns.
        for x1,z1,x2,z2 in [(-30,180,-35,240),(-20,181,-24,240),(-25,267,-29,343),
                            (-14,267,-18,343),(-42,268,-45,330),(-8,42,-7,81)]:
            for t in np.arange(0,.94,.13):
                line = np.array([x1,z1])+np.array([x2-x1,z2-z1])*np.array([[t],[t+.05]])
                draw.line(list(map(tuple,project(line))),(181,174,156))
        for p,w,two_way,walk in paths:
            if walk or w<4:
                continue
            light = (184,179,163)
            if two_way:
                draw.line(list(map(tuple,p)),(207,169,89),width=1)
            for a,b in zip(p,p[1:]):
                delta = b-a
                length = np.linalg.norm(delta)
                if length<4:
                    continue
                unit = delta/length
                side = np.array([-unit[1],unit[0]])
                lanes = max(1,round((w-3.5)/3.25))
                for i in range(1,lanes):
                    if two_way and i*2==lanes:
                        continue
                    start = a+side*((i-lanes/2)*3.25/step)
                    for along in np.arange(3,length-5,16):
                        draw.line([tuple(start+unit*along),tuple(start+unit*(along+5))],light)
            if np.linalg.norm(p[-1]-p[0])>87:
                for a,b in [(p[0],p[1]),(p[-1],p[-2])]:
                    if np.linalg.norm(a-b)<25:
                        continue
                    unit = (b-a)/np.linalg.norm(b-a)
                    side = np.array([-unit[1],unit[0]])
                    for offset in np.arange(-w+2,w-1,2):
                        loc = a+unit*14+side*offset
                        draw.line([tuple(loc),tuple(loc+unit*6)],(198,192,174))

    for side, inland in [(1,-1),(2,1)]:
        path = project(np.column_stack((banks[:,0],banks[:,side]+inland*2.5)))
        for colour, metres in [((112,112,98),5.4),((178,167,146),4.6)]:
            draw.line(list(map(tuple,path)),colour,width=round(metres/step),joint="curve")
    for path in [[[-42,881],[-42,899],[-35,926],[-34,948]],
                 [[23,915],[7,917],[-6,922],[-13,945]],
                 [[-39,905],[-9,890],[24,890]]]:
        draw.line(list(map(tuple,project(np.array(path)))),(175,167,146),width=round(2.4/step),joint="curve")

    # Bake the shade cast by actual footprints in the same direction as
    # the renderer's warm afternoon sun. The bridge is a separate span.
    shadow = Image.new("L",street.size)
    shade = ImageDraw.Draw(shadow)
    for x,z,height,_,points in buildings:
        p = project(points)
        q = p+[height*.86/(.68*step),height*.42/(.68*step)]
        if not visible(np.vstack([p,q])):
            continue
        shape = spatial.ConvexHull(np.concatenate([p,q]))
        shade.polygon(list(map(tuple,shape.points[shape.vertices])),fill=172)
        draw.polygon(list(map(tuple,p)),fill=(105,100,91))
    for x,_,z,h in trees:
        u,v = project(np.array([x+.8*h,z+.41*h]))
        r = h*.34/step
        shade.ellipse((u-r*1.4,v-r,u+r*1.4,v+r),fill=160)
        if close:
            u,v = project(np.array([x,z]))
            shade.ellipse((u-3,v-3,u+3,v+3),fill=140)
    # Ground projection shrinks as the viaduct touches down. Heights
    # here are above the local street, not above the water.
    deck = np.array([[-79,-110,0],[-65,0,3],[-47,150,14],[-33,367,30],
                     [-39,510,41],[-56,870,44],[-65,1062,43],[-86,1505,35]])
    path = project(deck[:,:2]+deck[:,2:]*[.86/.68,.42/.68])
    shade.line(list(map(tuple,path)),fill=146,width=int(26/step),joint="curve")
    pier = project(np.array([[-21,857],[-21,920],[-22,954]]))
    shade.line(list(map(tuple,pier)),fill=158,width=round(4.2/step))
    for x,z in [(-5.4,0),(-5.4,957)]:
        shade.rectangle([tuple(project(np.array([x-14,z-4]))),
                         tuple(project(np.array([x+22,z+9])))],fill=167)
    soft = np.asarray(shadow.filter(ImageFilter.GaussianBlur(1.2/step)),np.float32)/255
    # Small scale mottling is in the bake rather than on every fragment.
    pixels = np.asarray(street,dtype=np.float32)
    mottling = rng.normal(0,4,soft.shape).astype(np.float32)
    for i,k in enumerate([.69,.63,.47]):
        pixels[:,:,i] = (pixels[:,:,i]+mottling)*(1-soft*k*.85)
    name = "streets" if close else "districts"
    Image.fromarray(pixels.clip(0,255).astype(np.uint8)).save(OUT/f"{name}.webp",quality=89,method=5)


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    buildings, levels = building_data()
    ground, land, banks = ground_levels(levels)
    write_buildings(buildings, ground)
    window_light(buildings, ground)
    wall_shadows(buildings,ground)
    terrain = write_ground(ground,land,banks)
    avenue_lanes(terrain)
    parks = list(records("y6ja-fw4f","the_geom,park_name"))
    roads = list(records("inkn-q76z","the_geom,streetwidth,trafdir,rw_type,full_street_name"))
    near = "intersects(the_geom,'POLYGON((-73.976 40.746,-73.939 40.746,-73.939 40.774,-73.976 40.774,-73.976 40.746))')"
    beds = list(records("i36f-5ih7","the_geom,sub_code",near))
    trees = street_trees(terrain, land, buildings, parks, roads, banks)
    for close in (True,False):
        street_map(buildings,parks,roads,trees,beds,banks,close)


if __name__ == "__main__":
    main()
