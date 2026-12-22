"""Distance-adaptive, crack-free right triangles for the Fjellheisen survey."""
import struct

import numpy as np
from scipy import ndimage

from .tromso_data import GRIDS


RADIUS = 32768
LOW = (-196.4, -272.6)
RUN = np.hypot(384.84, 534.55)


def local(x, z):
    dx, dz = x - LOW[0], z - LOW[1]
    return (534.55*dx - 384.84*dz)/RUN, (384.84*dx + 534.55*dz)/RUN


def ramp(x, low, high):
    t = np.clip((x-low)/(high-low), 0, 1)
    return t*t*(3-2*t)


def grade(h):
    # Leave the surveyed cliff intact at the upper, cantilevered station.
    a = np.arange(-60, 60, dtype=np.float32) + .5
    x, z = local(a + int(LOW[0]), a[:, None] + int(LOW[1]))
    i, j = h.shape[0]//2 + int(LOW[1]), h.shape[1]//2 + int(LOW[0])
    ground = h[i-60:i+60, j-60:j+60]
    edge = np.maximum(np.abs(x+7)-19.9, -13-z)
    apron = 1-ramp(edge, 0, 11)
    # Finish the cut beneath the two lanes with a shallow snow ramp.
    blend = ramp(z, 7, 25)
    target = 49.6 + (ground-49.6)*blend
    ground += (target-ground)*apron


def sample(grids, x, z):
    """All successive triangle levels sample exactly the same continuous DTM."""
    result = np.zeros(np.broadcast_shapes(x.shape, z.shape), np.float32)
    for name in ('fells', 'town', 'harbor', 'near'):
        n, step, cx, cz = GRIDS[name]
        u = (x.ravel()-cx)/step + (n-1)/2
        v = (z.ravel()-cz)/step + (n-1)/2
        a, b = np.searchsorted(u, [0, n-1])
        c, d = np.searchsorted(v, [0, n-1])
        if name == 'fells':
            a, b, c, d = 0, len(u), 0, len(v)
        if a == b or c == d:
            continue
        u, v = u[a:b], v[c:d, None]
        data = ndimage.map_coordinates(grids[name], np.broadcast_arrays(v, u), order=1, mode='nearest')
        dest = result[c:d, a:b]
        if name == 'fells':
            dest[:] = data
        else:
            edge = np.minimum(np.minimum(u, n-1-u), np.minimum(v, n-1-v))
            dest += ramp(edge, 0, 12)*(data-dest)
    return result


def refinements(grids):
    # A midpoint belongs to a pair of triangles. Enabling both of its
    # parents, bottom up, means the two faces always share the same edge.
    points = {}
    required = None
    extents = {
        1: (-416, 416, -416, 416),
        2: (-896, 896, -896, 896),
        4: (-4224, 1536, -3840, 2048),
        8: (-7680, 5120, -6656, 5888),
        16: (-8192, 6144, -7168, 6656),
    }
    for level in range(16):
        step = 1 << level
        x0, x1, z0, z1 = extents.get(step, (-RADIUS, RADIUS, -RADIUS, RADIUS))
        x = np.arange(x0, x1+1, step, dtype=np.float32) + .5
        z = np.arange(z0, z1+1, step, dtype=np.float32)[:, None] + .5
        h = sample(grids, x, z)
        across, along = local(x, z)
        distance = np.hypot(across, np.maximum(np.maximum(-along, along-RUN), 0))
        tol = .069 + (.00285 + .0018*ramp(distance, 9500, 23000))*distance
        # Roads and quays need tighter vertical bounds than distant hills.
        coast = (h > -5) & (h < 5)
        urban = .61 + .00034*distance + np.maximum(h-90, 0)*.08
        tol = np.minimum(tol, urban + .012*np.maximum(distance-4600, 0))
        tol[coast] *= .56
        if step >= 32:
            # Spend far vertices on visible profiles rather than the backs
            # of ranges occluded even from the upper lookout.
            r = np.hypot(x-188, z-262)
            az = ((np.arctan2(z-262, x-188)+np.pi)*512/np.pi).astype(int) % 1024
            ring = (r/400).astype(int)
            if step == 32:
                skyline = np.full((120, 1024), -1, np.float32)
                np.maximum.at(skyline, (ring, az), (h-430)/r)
                skyline = np.maximum.accumulate(skyline, axis=0)
                skyline = ndimage.minimum_filter1d(skyline, 9, axis=1, mode='wrap')
            hidden = 430 + r*skyline[np.maximum(0, ring-2), az] - h
            tol *= 1-.56*ramp(r, 4600, 7200)*(1-ramp(hidden, 22, 48))
            tol += .37*np.maximum(hidden-48, 0)*ramp(r, 3700, 7000)
            tol += np.maximum(r-28700, 0)*.8
        refine = np.zeros(h.shape, bool)
        if required is not None:
            px, pz = required
            refine[(pz-z0)//step, (px-x0)//step] = True
        corners = h[::2, ::2]
        refine[::2, 1::2] |= np.abs(h[::2, 1::2] - (corners[:, 1:] + corners[:, :-1])*.5) > tol[::2, 1::2]
        refine[1::2, ::2] |= np.abs(h[1::2, ::2] - (corners[1:] + corners[:-1])*.5) > tol[1::2, ::2]
        if step < 32:
            # An edge of a refinement window lacks its second neighbour.
            refine[[0, -1], :] = refine[:, [0, -1]] = False
        diagonal = ((x[::2][:-1]//(2*step) + z[::2][:-1]//(2*step)) % 2 == 0)
        mid = np.where(diagonal, corners[:-1, :-1]+corners[1:, 1:], corners[1:, :-1]+corners[:-1, 1:])*.5
        centre = refine[1::2, 1::2]
        centre |= np.abs(h[1::2, 1::2]-mid) > tol[1::2, 1::2]
        centre |= (refine[:-1:2, 1::2] | refine[2::2, 1::2] |
                   refine[1::2, :-1:2] | refine[1::2, 2::2])
        i, j = np.nonzero(centre)
        sign = np.where(diagonal[i, j], -1, 1)
        px, pz = x0+(2*j+1)*step, z0+(2*i+1)*step
        required = np.r_[px-step, px+step], np.r_[pz-sign*step, pz+sign*step]
        i, j = np.nonzero(refine)
        points.update(zip(zip((x0+j*step).tolist(), (z0+i*step).tolist()), h[i, j].tolist()))
    return points, corners


def mesh(grids, out):
    points, corners = refinements(grids)
    # The client recovers XZ and connectivity directly from the split bits.
    # The half-metre origin puts the finest vertices at the LiDAR samples.
    heights = [corners[0, 0], corners[1, 0], corners[1, 1], corners[0, 1]]
    bits = bytearray()
    seen = set()

    def triangle(a, b, c):
        x, z = a[0]+c[0], a[1]+c[1]
        m = (x//2, z//2)
        split = not ((x | z) & 1) and m in points
        bits.append(split)
        if split:
            if m not in seen:
                heights.append(points[m])
                seen.add(m)
            triangle(b, m, a)
            triangle(c, m, b)

    a, b = (-RADIUS, -RADIUS), (-RADIUS, RADIUS)
    c, d = (RADIUS, RADIUS), (RADIUS, -RADIUS)
    triangle(a, b, c)
    triangle(c, d, a)
    faces = len(bits)//2+1
    boundary = sum(max(abs(x), abs(z)) == RADIUS for x, z in points)
    if len(seen) != len(points) or faces != 2*len(points)-boundary+2:
        raise ValueError('Unpaired terrain edges')
    y = np.rint((np.asarray(heights)+8)*40)
    if y.min() < 0 or y.max() > 65535:
        raise ValueError('Terrain outside quantized range')
    with (out/'ridge.bin').open('wb') as fp:
        fp.write(struct.pack('<II', len(y), len(bits)))
        fp.write(y.astype('<u2').tobytes())
        fp.write(np.packbits(bits, bitorder='little').tobytes())
    print(f'Land: {len(y):,} vertices, {faces:,} triangles, {y.max()/40-8:.1f} m highest')
