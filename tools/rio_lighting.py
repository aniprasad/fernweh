"""Bake western skyline angles, street spill and contact shade from the shipped Rio data."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

RIO = Path(__file__).resolve().parents[1] / "public" / "rio"
# Match the 3 m road raster in rio_city.py, including its south-positive Z axis.
SIDE = 2048
ORIGIN = np.array([-4544, -3772])


def terrain():
    source = (RIO / "land" / "elev.bin").read_bytes()
    grids = np.frombuffer(source, "<3f4,2u4", count=3, offset=8)
    offset = 68
    rows, cols = np.indices((SIDE, SIDE), dtype=np.float32)
    x = cols * 3 + ORIGIN[0] + 1.5
    z = rows * 3 + ORIGIN[1] + 1.5
    heights = np.full(rows.shape, np.nan, dtype=np.float32)
    for (x0, z0, step), (nx, nz) in grids.tolist():
        samples = np.frombuffer(source, "<i2", nx*nz, offset).reshape(nz, nx)
        offset += nx*nz*2
        select = np.isnan(heights)
        heights[select] = ndimage.map_coordinates(samples.astype(np.float32) * .1,
            [(z[select]-z0)/step, (x[select]-x0)/step], order=1, cval=np.nan)
    if not np.isfinite(heights).all():
        raise ValueError("Missing Rio elevation coverage")
    return heights


def skyline(ground):
    roofs = Image.new("F", ground.shape)
    draw = ImageDraw.Draw(roofs)
    blocks = np.fromfile(RIO / "blocks.bin", dtype="<i2,<i2,u1,u1,u1,u1")
    for x, z, w, d, bearing, height in sorted(blocks.tolist(), key=lambda row: row[-1]):
        col, row = np.rint(([x, z] - ORIGIN)/3).astype(int)
        if not (0 <= col < SIDE and 0 <= row < SIDE and .5 < ground[row, col] < 210):
            continue
        if -810 < x < 660 and -120 < z < 725:
            if ground[row, col] > 145 or np.hypot(x+712, z-642) < 47:
                continue
        angle = bearing*np.pi/256
        c, s = np.cos(angle), np.sin(angle)
        corners = np.array([[-1,-1],[1,-1],[1,1],[-1,1]]) * [w/12,d/12]
        points = corners @ [[c,s],[-s,c]] + [col,row]
        draw.polygon(list(map(tuple,points)),float(height))
    return np.array(roofs)


def horizon(surface):
    # A low sun traverses a narrow range of azimuths here. Store the maximum
    # slope towards the WNW so a single lookup works at every sun height.
    skyline = np.zeros_like(surface)
    for step in np.unique(np.rint(np.geomspace(2, 1400, 65)).astype(int)):
        north = round(.30*step)
        here = np.s_[north:,step:]
        there = np.s_[:SIDE-north,:SIDE-step]
        slope = (surface[there]-surface[here]-1.6) / (3*np.hypot(north,step))
        np.maximum(skyline[here],slope,out=skyline[here])
    return ndimage.gaussian_filter(np.clip(skyline/.64,0,1),.66)


def bake():
    ground = terrain()
    roofs = skyline(ground)
    roads = np.asarray(Image.open(RIO / "streets.webp"))[:,:,1]/255.
    land = ground > .35
    town = (ground < 135) & land
    frontage = ndimage.distance_transform_edt(roofs < 3)
    coast = ndimage.distance_transform_edt(land)
    promenade = (coast >= 2) & (coast <= 5) & (frontage < 43) & (ground < 9)
    streets = (roads > .34) & (frontage < 26) & town & (roofs == 0)
    locations = np.argwhere((streets | promenade) & (roofs == 0))
    rng = np.random.default_rng(1912)
    rng.shuffle(locations)
    # One post per 30 m patch, favouring points on the actual waterfront.
    locations = locations[np.argsort(~promenade[tuple(locations.T)],kind="stable")]
    indices = np.unique(locations//10,axis=0,return_index=True)[1]
    posts = locations[indices]
    (posts[:,::-1]*3+ORIGIN+1).astype("<i2").tofile(RIO / "lamps.bin")
    points = np.zeros_like(ground)
    points[tuple(posts.T)] = rng.uniform(.44,1,len(posts))
    spill = ndimage.gaussian_filter(points,2.3)*33 + ndimage.gaussian_filter(points,10)*16
    spill += .29*roads*town + .12*np.exp(-frontage/4)
    shade = np.exp(-frontage/2.3) * (roofs == 0)
    for width in (2,7,21):
        shade += .42*np.clip((ndimage.gaussian_filter(roofs,width)-roofs)/(width*1.6),0,1)
    data = np.stack((horizon(ground+roofs),spill*land,shade*.63),axis=-1)
    # Six bits for angle, five for each diffuse field, without chroma bleed.
    levels = np.array([63,31,31])
    pixels = ((np.clip(data,0,1)*levels).round()*(255/levels)).round().astype(np.uint8)
    Image.fromarray(pixels).save(RIO / "horizon.webp",lossless=True,method=6)
    print(f"Rio lighting: {len(posts)} lamps; {(RIO / 'horizon.webp').stat().st_size:,} bytes")


if __name__ == "__main__":
    bake()
