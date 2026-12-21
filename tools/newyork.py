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


def wave_tile():
    # A seamless patch of short wind waves. Differentiate the same height
    # spectrum along both axes, so the slopes curl around continuous crests.
    size = 512
    random = np.random.default_rng(612)
    k = np.fft.fftfreq(size)*size
    u,v = np.meshgrid(k,k)
    radius = np.hypot(u,v)
    swell = np.fft.fft2(random.normal(size=u.shape))
    direction = (.29 + .71*((.8*u+.6*v)/np.maximum(1,radius))**2)
    swell *= direction * np.exp(-.5*((radius-15)/8)**2) / np.maximum(6,radius)**1.6
    fields = []
    for weight in (1j*u, 1j*v, np.minimum(radius,22)):
        field = np.fft.ifft2(swell*weight).real
        fields.append(np.clip(127.5 + field*(37/field.std()),0,255).astype(np.uint8))
    Image.fromarray(np.stack(fields,axis=2)).save(OUT/"ripples.png",optimize=True)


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


first_turn = [
    (-220,235.6),(-22,242.8),(-18,242.3),(-14.5,240.5),(-12.1,237.4),(-11,233),
    (-7.4,174),(-6,168.7),(-4.3,163.5),(-2.2,158.4),(.1,153.4),(2.8,148.6),
    (5.8,144),(11.8,137.6),(16.5,133.6),(21.5,130),(26.8,126.9),(32.4,124.2),
    (40,122.3),(52,121.8),(242,128.6),
]

# Leave intersections and the bridge exit clear of parked vehicles.
east_sixtieth = [
    [(14.58,108),(16.72,44)],
    [(13.46,158),(9.33,232)],
    [(8.45,272),(2.36,449)],
]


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
    paths = []
    def lane(x,z):
        y = terrain(z,x)
        if not np.isfinite(y).all() or y.min() < 0:
            raise ValueError("Street lane left the shore")
        paths.append(np.column_stack((x,y,z)))

    for xs,zs,lanes,direction in runs:
        x = np.linspace(xs[0],xs[-1],121)
        z = np.interp(x,xs,zs)
        for offset in lanes:
            travel = direction if len(lanes)>2 or offset>0 else -direction
            lane(x[::travel],z[::travel]+offset)

    # West Main curves past the tram and continues to Main Street.
    # Let the opposing lane take West Road instead of crossing the park.
    for line in [
        [(-49,875.2),(-26,876.1),(9,877.2),(16,878.2),(20,881),(22.6,885),
         (23,896),(22.9,946),(23.3,956),(25,961.5),(32,965.9),(81,983.8),(144,1005.8)],
        [(143,1001.8),(58,970.8),(35,962.7),(29.2,958.9),(27.3,954),(27.2,945),
         (27,892),(28,884),(31,880),(37,877.6),(73,877.1),(117,882.1),(155,891.5)],
        first_turn, *east_sixtieth,
    ]:
        x,z = np.array(line).T
        length = np.r_[0,np.cumsum(np.hypot(np.diff(x),np.diff(z)))]
        positions = np.linspace(0,length[-1],121)
        lane(np.interp(positions,length,x),np.interp(positions,length,z))
    np.rint(np.array(paths)*10).astype("<i2").tofile(OUT/"lanes.bin")
    return np.array(paths)[:,:,[0,2]]


def street_trees(terrain, land, buildings, parks, roads, banks, lanes):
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
    plaza = np.array([[-29,-10.5,8], [-13,8.3,6.5], [-37,-2.3,8.5], [16,-6,7],
                      [-12,933,7.8], [-42,960,11], [-31,937,10], [-41,944,8.4],
                      [-35.5,916,9.3], [-43.7,910,7.3], [-35,893,9.5], [-37,886,8],
                      [-14,912,7], [-16,897,9.6], [-8,886,9], [-32,868,8.5],
                      [-24,43,6.7],[-25,51,5.5],[30,42,10],[37,53,6.4],[25,69,7.4],
                      [-32,7.8,6.7],[-44,-6,8.9],[-45,5.1,6.3],
                      [-31,924,6.2],[-43,930,11.5],[-31.6,907.8,8.3],[-16,926,6],
                      [-42.3,935.6,7.2],[-14.7,941,8.2],[2,912,7.3],[8,934,8.4]])
    plaza = np.insert(plaza,1,terrain(plaza[:,1],plaza[:,0])-1.05,axis=1)
    trees = np.vstack((trees,plaza))
    col,row = (trees[:,[0,2]]+1350).astype(int).T
    # Some real trees stand over covered road sections. Keep the simulated
    # travel lanes clear where the simplified street is at ground level.
    traffic = np.linspace(lanes[:,:-1],lanes[:,1:],12).reshape(-1,2)
    gap = spatial.cKDTree(traffic).query(trees[:,[0,2]])[0]
    # The ramp bends south of the straight cantilever axis. A street tree
    # below the viaduct must not grow up through either level of traffic.
    x,_,z,h = trees.T
    u = np.maximum(0,(367-z)/150)
    easing = np.where(u<1,u**3*(1-.5*u),u-.5)
    axis = -15.394-.0470074*z-.1720074*150*easing
    ramp = (z>-124)&(z<367)&(abs(x-axis)<10.3+.48*h)
    trees = trees[(gap>2.4) & ~ramp & ~np.asarray(footprints)[row,col]]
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
lawns = island_lawns + [
    np.array([[-34,36],[-20,36],[-19,44],[-23,72],[-32,45]]),
    np.array([[21,38],[36,38],[40,49],[35,75],[21,75]]),
]

park_paths = [
    [(-42,881),(-42,899),(-35,926),(-34,948)],
    [(18.6,915.4),(7,917),(-6,922),(-13,945)],
    [(-40.4,905.3),(-9,890),(18,890)],
    [(-52,1),(-32,1),(-20,-7),(-17,-10)],
    [(-49,9),(-39,5),(-33,1)],
    [(21,44),(32,56),(34,74)],
]

# Two 192 m squares plus the 64 x 384 m strip directly under the tram.
# All are 12.5 cm per pixel, packed together in stops.webp.
stops = (48,912)
approach = 294


def markings(draw, project, centre):
    def stripe(a,b,color,width):
        draw.line(list(map(tuple,project(np.asarray([a,b])))),color,width=width)

    white = (196,192,175)
    yellow = (205,153,65)
    def crossing(x,z,across,count):
        for s in np.arange(count)-(count-1)*.5:
            offset = s*.94
            if across:
                stripe((x-1.7,z+offset),(x+1.7,z+offset),white,4)
            else:
                stripe((x+offset,z-1.7),(x+offset,z+1.7),white,4)

    if centre == stops[0]:
        crossing(6,23.5,True,20)
        crossing(22.5,24,True,20)
        crossing(14.5,10.5,False,10)
        crossing(14.5,37,False,10)
        crossing(-12,23,True,20)
        crossing(-62,23,True,17)
        stripe((26,14),(26,34),white,4)
        stripe((-8,14),(-8,33),white,4)
        for x0,x1 in [(-56,-16),(29,96)]:
            for x in np.arange(x0,x1-3,8):
                z = np.interp(x,[-60,-10,14,96],[23,23.4,23.6,26.9])
                for offset in [-6,-2,2,6]:
                    stripe((x,z+offset),(x+3,z+offset+.1),white,1)
        for side in [-.15,.15]:
            stripe((13+side,39),(10.5+side,113),yellow,1)
        for x in [-8.5,1.3]:
            stripe((x,38),(x-2,83),white,2)
        stripe((-19,35),(-20,72),yellow,1)
        for z in np.arange(39,74,3.2):
            stripe((-19.2,z),(-16.4,z+1.8),white,1)
        for x,z in [(-3,21),(-7,29),(-41,19),(34,25),(13,76),(-2,46)]:
            for r,col in [(.43,(107,104,99)),(.37,(37,36,35)),(.29,(66,62,60))]:
                draw.ellipse(list(map(tuple, project(np.array([[x-r,z-r],[x+r,z+r]])))),col)
    else:
        for off in [-.16,.16]:
            stripe((25+off,886),(25+off,951),yellow,1)
        for x in np.arange(-65,17,8):
            z = 875.45+x*.032
            if abs(x+39)>5:
                stripe((x,z),(x+3,z+.10),white,1)
        crossing(-40,874,True,8)
        crossing(14,876,True,8)
        crossing(25,885,False,12)
        crossing(25,952,False,12)


def ramp_markings(draw, project, step):
    def stripe(path, color, width):
        draw.line(list(map(tuple,project(np.asarray(path)))),color,max(1,round(width/step)),joint="curve")

    white, yellow = (174,171,162),(192,148,70)
    for path in east_sixtieth:
        stripe(np.asarray(path)-[1.35,0],white,.14)

    # The northbound left lane peels off First around the tram tower.
    turn = np.array(first_turn)
    tangent = np.gradient(turn,axis=0)
    edge = tangent[:,[1,0]]*[-1,1]/np.linalg.norm(tangent,axis=1)[:,None]
    stripe((turn-edge*1.8)[1:17],yellow,.15)
    stripe((turn+edge*1.8)[4:14],white,.14)
    for path in [[(-3,38),(-5,77),(-13,101),(-16,152),(-19,204),(-21,234)],
                 [(-13,38),(-14,85),(-18,108),(-20,150),(-24,202),(-26,234)],
                 [(-46,36),(-34,56),(-26,85),(-22,116),(-24,155),(-28,234)]]:
        path = np.array(path)
        s = np.r_[0,np.cumsum(np.linalg.norm(np.diff(path,axis=0),axis=1))]
        for start in np.arange(1,s[-1]-3,8.5):
            section = np.array([np.interp([start,start+3],s,col) for col in path.T]).T
            stripe(section,white,.18)
    for x,z,dx in [(-5,55,.07),(-13.5,76,.08),(-13,196,.057),(-19,175,.045)]:
        stripe([(x,z),(x-dx*4,z+4)],white,.26)
        stripe([(x-.9,z+1.7),(x,z),(x+.9,z+1.7)],white,.25)
    for z in np.arange(149,177,3):
        x = np.interp(z,[149,177],[-2.2,-8.7])
        stripe([(x-2.8,z),(x-1.5,z+1.9)],white,.15)


def foreground(image, centre, project, trees, terrain):
    """A sharp verge, worn asphalt at street level and planted grass at the same sampled grade."""
    rng = np.random.default_rng(centre)
    width = image.width
    px = np.array(image,dtype=np.float32)
    vegetation = (px[:,:,1] > px[:,:,0]+10) & (px[:,:,1]>px[:,:,2]+20)
    asphalt = (px[:,:,0] == 82) & (px[:,:,1] == 82)
    y,x = np.mgrid[:width,:width].astype(np.float32)
    x = ((x+.5)/width-.5)*192
    z = ((y+.5)/width-.5)*192+centre
    def field(scale):
        n = rng.standard_normal((scale,scale)).astype(np.float32)
        return np.asarray(Image.fromarray(n).resize(image.size,Image.Resampling.BICUBIC))

    blocks = field(26)
    dirt = field(180)
    weather = field(510)
    edge = ndimage.distance_transform_edt(vegetation).astype(np.float32)/8
    surround = ndimage.distance_transform_edt(asphalt).astype(np.float32)/8
    # Keep the asphalt edge dark and pick out a raised curb beside the tarmac.
    curb = ndimage.maximum_filter(asphalt,5) & ~asphalt & (px[:,:,0]>127)
    px[curb] = [196,189,170]
    dark = (1-np.clip(surround/.44,0,1))*asphalt
    if centre == stops[0]:
        lanes = np.interp(x,[-60,-10,14,96],[23,23.4,23.6,26.9])
        d = abs(z-lanes)
        ruts = np.exp(-((abs((d+2)%4-2)-.81)/.34)**2)*np.clip(10-d,0,1)
    else:
        d = abs(z-875.45-x*.032)
        ruts = np.exp(-((abs(d-2)-.8)/.34)**2)*np.clip(4.4-d,0,1)
    wear = 1-.31*dark + asphalt*(.038*blocks+.035*dirt-.088*ruts)
    px *= wear[:,:,None]
    # Cut grass varies in large damp and dry patches with thinner, slightly
    # longer blades against the pavement. Shade is applied after albedo.
    f = np.clip(.38+.23*blocks+.125*dirt+.08*weather,0,1)
    fringe = 1-np.clip(edge/.65,0,1)
    for channel,(cool,warm,earth) in enumerate([(73,139,114),(102,142,98),(53,75,62)]):
        value = cool+(warm-cool)*f + weather*3.2
        px[:,:,channel][vegetation] = (value*(1-.49*fringe)+earth*.49*fringe)[vegetation]
    for tx,_,tz,h in trees:
        u,v = np.rint(project(np.array([tx,tz]))).astype(int)
        if not (0<=u<width and 0<=v<width):
            continue
        region = np.s_[max(0,v-17):v+18,max(0,u-17):u+18]
        r = np.hypot(x[region]-tx,z[region]-tz)
        earth = np.clip(2.7*(h*.112+.12*dirt[region]+.13*weather[region]-r),0,1)*vegetation[region]
        px[region] += earth[:,:,None]*(np.array([80,63,42])-px[region])
        vegetation[region] &= r>h*.095
    # Pack only grass visible near the passenger routes, leaving paths,
    # plant beds and buildings clear. Positions are in 2 cm / 1 cm units.
    if centre == stops[0]:
        nearby = ((abs(x+20)<37)&(abs(z)<16)) | ((abs(x)<40)&(z>34)&(z<75))
        weight = np.where(z<16,.09,.023)
    else:
        nearby = (x>-46)&(x<19)&(z>858)&(z<963)&(abs(x+24.4)>2.22)
        weight = np.where(abs(x+24.4)<9,.22,.048)
    chance = weight * (1+.23*dirt+.20*blocks) + .12*fringe
    spots = vegetation & nearby & (edge>.14) & (rng.random(x.shape)<chance)
    if centre == stops[1]:
        for bx,bz in [(-38.64,920.3),(-36.43,931.5),(-8.08,934.3),(4.7,920.25),(-15.1,946.85)]:
            w,d = (1.1,1.72) if bx<0 else (1.75,1.15)
            spots &= (abs(x-bx)>w) | (abs(z-bz)>d)
        spots &= ~((x<-43)&(z>923))
    else:
        spots &= ~((x>-16)&(x<13)&(z>=7.68)&(z<9.62))
    sx,sz = x[spots],z[spots]
    sy = terrain(sz,sx)
    h = (.11+.09*rng.random(len(sx))+.22*fringe[spots]+.042*blocks[spots]).clip(.08,.42)
    samples = np.column_stack([sx*50,sy*100,(sz-480)*50,h*100])
    if not np.isfinite(samples).all() or sy.min()<2 or abs(samples).max()>32767:
        raise ValueError("Invalid tramway lawn elevations")
    return px, np.rint(samples).astype("<i2")


def street_shadows(shade, project, step):
    # Project static structures onto the same survey grid as the buildings.
    sun = np.array([.86,.42])/.68
    def member(start,end,width,amount):
        points = np.array([start,end])
        positions = project(points[:,:2]+points[:,2:]*sun)
        shade.line(list(map(tuple,positions)),amount,max(1,round(width/step)))

    for z,h in [(136,35.5),(488,74.1),(883,35.2)]:
        if z < 500:
            member((0,z-4.95,0),(0,z+4.95,0),7.62,201)
        for side in [-1,1]:
            for dz in [-1,1]:
                member([side*2.32,z+dz*3.45,0],[side*1.4,z+dz*1.62,h],.53,155)
                for level in np.arange(3,h-3,5):
                    w = 2.32-.92*level/h
                    member([side*w,z+dz*2.34,level],[-side*w,z+dz*2.34,level+4.3],.24,114)
            member([-5.4,z+side,h],[5.4,z+side,h],.64,178)
    if step > .25:
        return
    for x,z in [(19.2,44),(18.3,69),(17.2,100),(15.7,163),(14.1,192),(12.5,221),
                (10.9,275),(9.6,312),(8.4,349),(6.8,393),(5.7,425),(4.9,453),
                (4.83,40),(3.23,76),(.6,99),(-17.25,42),(-17.8,72),(-21.9,84),(-28,139)]:
        member((x,z,0),(x,z,7.64),.19,157)
        member((x,z,7.64),(x-np.sign(x)*2.7,z,8.1),.26,153)
    for x,z in [(-39.1,918),(-32.3,943),(-33.1,929),(-13.1,938),(-9.2,927),(5,915),
                (-11,892),(-39.8,890.5),(-18.4,12.2),(20.6,36.6),(-37.4,12),(11.6,12)]:
        h = 4 if z>500 else 7.1
        member((x,z,0),(x,z,h),.24,172)
        member((x-.35,z,h),(x+.35,z,h),.61,172)
    for x,z in [(-38.64,920.3),(-36.43,931.5),(-8.08,934.3),(4.7,920.25),(-15.1,946.85)]:
        dx,dz = (1.22,.26) if x>0 else (.13,1.22)
        member((x-dx,z-dz,.42),(x+dx,z+dz,.42),1.18,180)
    for x in [-18.4,20.6]:
        z,sign = (12.2,1) if x<0 else (36.6,-1)
        member((x,z,7),(x,z+sign*7,7),.2,177)
        member((x,z+sign*6.7,5.8),(x,z+sign*6.7,7),.5,175)
    member((-28.8,10,0),(-28.8,10,2.5),1.33,171)
    member((-29,10,2.5),(-28.6,10,2.5),2.64,171)


def street_map(buildings, parks, roads, trees, beds, banks, close, centre=None, terrain=None):
    step = .125 if centre else .5 if close else 2
    width = height = 1536 if centre else 3072 if close else 3200
    x0,z0 = (-96,centre-96) if centre else (-768,-288) if close else (-3200,-3200)
    if centre == approach:
        width,height = 512,3072
        x0,z0 = -40,approach-192
    rng = np.random.default_rng(59)
    def project(points):
        return (points-[x0,z0])/step

    def visible(pts):
        return (pts.max(axis=0)>=0).all() and (pts.min(axis=0)<[width,height]).all()

    street = Image.new("RGB",(width,height),(171,164,149))
    draw = ImageDraw.Draw(street)
    for park in parks:
        polygon(draw,park["the_geom"],(98,118,68),x0,z0,step)
    for lawn in lawns:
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
        if centre != stops[1]:
            # The roadbed includes the mouth of an elevated exit at grade.
            # Keep the three through lanes under the ramp continuous.
            draw.line(list(map(tuple,project(np.array([[-106,20.1],[-60,23.1],[-40,23.2]])))),
                      (82,82,79),round(13/step),joint="curve")
    if centre in stops:
        markings(draw,project,centre)
    elif close:
        # Divide the long bridge approaches with the same dash spacing as
        # the avenues. Keep their markings off the water and island lawns.
        for x1,z1,x2,z2 in [(-25,267,-29,343),(-14,267,-18,343),(-42,268,-45,330)]:
            for t in np.arange(0,.94,.13):
                line = np.array([x1,z1])+np.array([x2-x1,z2-z1])*np.array([[t],[t+.05]])
                draw.line(list(map(tuple,project(line))),(181,174,156),max(1,round(.18/step)))
        for p,w,two_way,walk in paths:
            if walk or w<4:
                continue
            light = (184,179,163)
            if two_way:
                draw.line(list(map(tuple,p)),(207,169,89),width=max(1,round(.23/step)))
            for a,b in zip(p,p[1:]):
                delta = b-a
                length = np.linalg.norm(delta)
                if length*step<2:
                    continue
                unit = delta/length
                side = np.array([-unit[1],unit[0]])
                lanes = max(1,round((w-3.5)/3.25))
                for i in range(1,lanes):
                    if two_way and i*2==lanes:
                        continue
                    start = a+side*((i-lanes/2)*3.25/step)
                    for along in np.arange(1.5,length*step-2.5,8):
                        draw.line([tuple(start+unit*along/step),tuple(start+unit*(along+2.5)/step)],
                                  light,max(1,round(.18/step)))
            if np.linalg.norm(p[-1]-p[0])*step>43.5:
                for a,b in [(p[0],p[1]),(p[-1],p[-2])]:
                    if np.linalg.norm(a-b)*step<12.5:
                        continue
                    unit = (b-a)/np.linalg.norm(b-a)
                    side = np.array([-unit[1],unit[0]])
                    for offset in np.arange(-w/2+1,w/2-.5):
                        loc = a+(unit*7+side*offset)/step
                        draw.line([tuple(loc),tuple(loc+unit*3/step)],(198,192,174),round(.5/step))
    if close and centre != stops[1]:
        ramp_markings(draw,project,step)

    for side, inland in [(1,-1),(2,1)]:
        path = project(np.column_stack((banks[:,0],banks[:,side]+inland*2.5)))
        for colour, metres in [((112,112,98),5.4),((178,167,146),4.6)]:
            draw.line(list(map(tuple,path)),colour,width=round(metres/step),joint="curve")
    for path in park_paths:
        for colour,metres in [((105,99,77),2.56),((170,161,140),2.38)]:
            draw.line(list(map(tuple,project(np.array(path)))),colour,width=round(metres/step),joint="curve")

    # Bake the shade cast by actual footprints in the same direction as
    # the renderer's warm afternoon sun. The bridge is a separate span.
    shadow = Image.new("L",street.size)
    shade = ImageDraw.Draw(shadow)
    contact = Image.new("L",street.size)
    bases = ImageDraw.Draw(contact)
    for x,z,rise,_,points in buildings:
        p = project(points)
        q = p+[rise*.86/(.68*step),rise*.42/(.68*step)]
        if not visible(np.vstack([p,q])):
            continue
        shape = spatial.ConvexHull(np.concatenate([p,q]))
        shade.polygon(list(map(tuple,shape.points[shape.vertices])),fill=172)
        draw.polygon(list(map(tuple,p)),fill=(105,100,91))
        bases.polygon(list(map(tuple,p)),fill=255)
    for x,_,z,h in trees:
        u,v = project(np.array([x+.8*h,z+.41*h]))
        r = h*.34/step
        if centre and -2*r<u<width+2*r and -2*r<v<height+2*r:
            for _ in range(44):
                a = rng.random()*np.pi*2
                b = rng.random()**.5
                dx = (1.14*np.cos(a)-.36*np.sin(a))*b
                dy = (.89*np.sin(a)+.50*np.cos(a))*b
                k = r*rng.uniform(.09,.32)
                p,q = u+r*dx,v+r*dy
                shade.ellipse((p-k*1.3,q-k,p+k*1.3,q+k),fill=161)
            shade.line([tuple(project(np.array([x,z]))),(u,v)],fill=156,width=max(1,round(.23/step)))
        else:
            shade.ellipse((u-r*1.4,v-r,u+r*1.4,v+r),fill=160)
        if close:
            u,v = project(np.array([x,z]))
            reach = 1.05/step
            shade.ellipse((u-reach,v-reach,u+reach,v+reach),fill=173)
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
    if close:
        street_shadows(shade,project,step)
    soft = np.asarray(shadow.filter(ImageFilter.GaussianBlur((.21 if centre else 1.2)/step)),np.float32)/255
    if close:
        ambient = np.asarray(contact.filter(ImageFilter.GaussianBlur(1.6/step)),np.float32)/255
        soft += .54*ambient*(1-.7*soft)
    if centre in stops:
        pixels, samples = foreground(street,centre,project,trees,terrain)
    else:
        pixels = np.asarray(street,dtype=np.float32)
    mottling = rng.normal(0,2 if centre else 4,soft.shape).astype(np.float32)
    for i,k in enumerate([.69,.63,.47]):
        pixels[:,:,i] = (pixels[:,:,i]+mottling)*(1-soft*k*.85)
    result = Image.fromarray(pixels.clip(0,255).astype(np.uint8))
    if centre == approach:
        return result
    if centre in stops:
        return result, samples
    result.save(OUT/("streets.webp" if close else "districts.webp"),quality=89,method=5)


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    buildings, levels = building_data()
    ground, land, banks = ground_levels(levels)
    write_buildings(buildings, ground)
    window_light(buildings, ground)
    wall_shadows(buildings,ground)
    wave_tile()
    terrain = write_ground(ground,land,banks)
    lanes = avenue_lanes(terrain)
    parks = list(records("y6ja-fw4f","the_geom,park_name"))
    roads = list(records("inkn-q76z","the_geom,streetwidth,trafdir,rw_type,full_street_name"))
    near = "intersects(the_geom,'POLYGON((-73.976 40.746,-73.939 40.746,-73.939 40.774,-73.976 40.774,-73.976 40.746))')"
    beds = list(records("i36f-5ih7","the_geom,sub_code",near))
    trees = street_trees(terrain, land, buildings, parks, roads, banks, lanes)
    data = buildings,parks,roads,trees,beds,banks
    for close in (True,False):
        street_map(*data,close)
    atlas = Image.new("RGB",(2048,3072))
    atlas.paste(street_map(*data,True,approach),(1536,0))
    with (OUT/"lawns.bin").open("wb") as file:
        for i,centre in enumerate(stops):
            crop, grass = street_map(*data,True,centre,terrain)
            atlas.paste(crop,(0,1536*i))
            grass.tofile(file)
            print(f"{len(grass):,} grass samples near z={centre}")
    atlas.save(OUT/"stops.webp",quality=92,method=5)


if __name__ == "__main__":
    main()
