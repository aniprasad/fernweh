import * as THREE from 'three';
import { cableSpacing as CABLE_HALF_X, hangerHeight as BOGIE_Y } from './lift';
import type { Journey, Route } from './journey';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  getInteriorTextures,
  getLiveryTextures,
  getSharedTextures,
} from './cabinTextures';

// Metres from the floor centre, +Y up and +Z uphill.
const HALF_W = 1.9;
const HALF_L = 2.9;
const WALL_T = 0.1;
const IN_W = HALF_W - WALL_T;
const IN_L = HALF_L - WALL_T;
const OUTER_R = 0.24;
const INNER_R = OUTER_R - WALL_T;

const CEILING_Y = 2.55;
const ROOF_DECK_Y = 2.66;
const SILL_Y = 0.64;
const GLASS_BOT_Y = 0.675;
const GLASS_TOP_Y = 2.33;
const HANDRAIL_Y = 0.85;
const RAIL_W = IN_W - 0.13;
const RAIL_L = IN_L - 0.13;
const RAIL_BEND = 0.095;
const RAIL_RADIUS = 0.016;
const END_MOUNTS = [0.42, 1.25];
const SIDE_MOUNTS = [1.35, 2.22];

const END_WIN_HALF_X = 1.54;
const DOOR_HALF_Z = 0.84;
const JAMB_OUTER_Z = 0.96;
const SIDE_WIN_OUTER_Z = 2.54;

const CABLE_PITCH = Math.atan(0.59);
const TRUNNION_Y = BOGIE_Y - 0.22;

const DOOR_PLUG_X = 0.064;
const DOOR_SLIDE_Z = 0.8;
const LIVERY_SPAN_Z = 5.12;

class GeometryBucket {
  private readonly items: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, matrix?: THREE.Matrix4): void {
    const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();

    if (matrix) {
      nonIndexed.applyMatrix4(matrix);
    }
    if (!nonIndexed.attributes.normal) {
      nonIndexed.computeVertexNormals();
    }
    const posCount = nonIndexed.attributes.position.count;
    if (!nonIndexed.attributes.uv) {
      nonIndexed.setAttribute(
        'uv',
        new THREE.BufferAttribute(new Float32Array(posCount * 2), 2),
      );
    }

    // Keep strictly position, normal, uv so mergeGeometries never sees attribute mismatch
    for (const key of Object.keys(nonIndexed.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        nonIndexed.deleteAttribute(key);
      }
    }

    this.items.push(nonIndexed);
  }

  addBox(
    sx: number,
    sy: number,
    sz: number,
    px: number,
    py: number,
    pz: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ): void {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    const m = composeMatrix(px, py, pz, rx, ry, rz);
    this.add(g, m);
  }

  addCylinder(
    rTop: number,
    rBot: number,
    len: number,
    radialSegs: number,
    px: number,
    py: number,
    pz: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ): void {
    const g = new THREE.CylinderGeometry(rTop, rBot, len, radialSegs);
    const m = composeMatrix(px, py, pz, rx, ry, rz);
    this.add(g, m);
  }

  buildMesh(
    material: THREE.Material,
    name: string,
    castShadow = true,
    receiveShadow = true,
    renderOrder = 0,
  ): THREE.Mesh | null {
    if (this.items.length === 0) return null;
    const merged = mergeGeometries(this.items, false);
    for (const item of this.items) {
      item.dispose();
    }
    this.items.length = 0;
    if (!merged) {
      throw new Error(`Failed to merge geometry bucket: ${name}`);
    }
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.renderOrder = renderOrder;
    return mesh;
  }
}

function composeMatrix(
  px: number,
  py: number,
  pz: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
  m.compose(new THREE.Vector3(px, py, pz), q, new THREE.Vector3(1, 1, 1));
  return m;
}

function createRoundedRectShape(
  halfW: number,
  halfL: number,
  radius: number,
): THREE.Shape {
  const r = Math.min(radius, halfW * 0.9, halfL * 0.9);
  const s = new THREE.Shape();
  s.moveTo(-halfW + r, -halfL);
  s.lineTo(halfW - r, -halfL);
  s.absarc(halfW - r, -halfL + r, r, -Math.PI / 2, 0, false);
  s.lineTo(halfW, halfL - r);
  s.absarc(halfW - r, halfL - r, r, 0, Math.PI / 2, false);
  s.lineTo(-halfW + r, halfL);
  s.absarc(-halfW + r, halfL - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-halfW, -halfL + r);
  s.absarc(-halfW + r, -halfL + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

function createRoundedRectPathCW(
  halfW: number,
  halfL: number,
  radius: number,
): THREE.Path {
  const r = Math.min(radius, halfW * 0.9, halfL * 0.9);
  const p = new THREE.Path();
  p.moveTo(-halfW + r, -halfL);
  p.absarc(-halfW + r, -halfL + r, r, -Math.PI / 2, -Math.PI, true);
  p.lineTo(-halfW, halfL - r);
  p.absarc(-halfW + r, halfL - r, r, Math.PI, Math.PI / 2, true);
  p.lineTo(halfW - r, halfL);
  p.absarc(halfW - r, halfL - r, r, Math.PI / 2, 0, true);
  p.lineTo(halfW, -halfL + r);
  p.absarc(halfW - r, -halfL + r, r, 0, -Math.PI / 2, true);
  p.lineTo(-halfW + r, -halfL);
  return p;
}

/**
 * Extrudes a horizontal ring or solid slab in XZ spanning y = [yBottom, yBottom + height].
 */
function extrudeHorizontalRing(
  outerW: number,
  outerL: number,
  outerR: number,
  innerW: number | null,
  innerL: number | null,
  innerR: number | null,
  yBottom: number,
  height: number,
  bevelSize = 0,
  curveSegments = 6,
): THREE.BufferGeometry {
  const hasBevel = bevelSize > 0.0001;
  const inset = hasBevel ? bevelSize : 0;
  const shape = createRoundedRectShape(
    outerW - inset,
    outerL - inset,
    Math.max(0.02, outerR - inset),
  );
  if (innerW !== null && innerL !== null && innerR !== null) {
    shape.holes.push(
      createRoundedRectPathCW(
        innerW + inset,
        innerL + inset,
        Math.max(0.02, innerR + inset),
      ),
    );
  }
  const effectiveDepth = Math.max(0.002, height - inset * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: effectiveDepth,
    bevelEnabled: hasBevel,
    bevelThickness: inset,
    bevelSize: inset,
    bevelSegments: 1,
    curveSegments: Math.min(curveSegments, 6),
  });
  // Rotate XY -> XZ with extrusion +Z becoming +Y
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, yBottom + inset, 0);
  return geo;
}

/**
 * C-shaped horizontal ring leaving the -X doorway (z in [-gapHalfZ, +gapHalfZ]) open.
 */
function extrudeHorizontalOpenRing(
  outerW: number,
  outerL: number,
  outerR: number,
  innerW: number,
  innerL: number,
  innerR: number,
  yBottom: number,
  height: number,
  gapHalfZ: number,
  bevelSize = 0,
  curveSegments = 6,
): THREE.BufferGeometry {
  const hasBevel = bevelSize > 0.0001;
  const inset = hasBevel ? bevelSize : 0;
  const ow = outerW - inset;
  const ol = outerL - inset;
  const or = Math.max(0.02, outerR - inset);
  const iw = innerW + inset;
  const il = innerL + inset;
  const ir = Math.max(0.02, innerR + inset);
  const gap = gapHalfZ + inset;

  const s = new THREE.Shape();
  s.moveTo(-ow, -gap);
  s.lineTo(-ow, -ol + or);
  s.absarc(-ow + or, -ol + or, or, Math.PI, Math.PI * 1.5, false);
  s.lineTo(ow - or, -ol);
  s.absarc(ow - or, -ol + or, or, -Math.PI / 2, 0, false);
  s.lineTo(ow, ol - or);
  s.absarc(ow - or, ol - or, or, 0, Math.PI / 2, false);
  s.lineTo(-ow + or, ol);
  s.absarc(-ow + or, ol - or, or, Math.PI / 2, Math.PI, false);
  s.lineTo(-ow, gap);

  s.lineTo(-iw, gap);
  s.lineTo(-iw, il - ir);
  s.absarc(-iw + ir, il - ir, ir, Math.PI, Math.PI / 2, true);
  s.lineTo(iw - ir, il);
  s.absarc(iw - ir, il - ir, ir, Math.PI / 2, 0, true);
  s.lineTo(iw, -il + ir);
  s.absarc(iw - ir, -il + ir, ir, 0, -Math.PI / 2, true);
  s.lineTo(-iw + ir, -il);
  s.absarc(-iw + ir, -il + ir, ir, -Math.PI / 2, -Math.PI, true);
  s.lineTo(-iw, -gap);
  s.closePath();

  const effectiveDepth = Math.max(0.002, height - inset * 2);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: effectiveDepth,
    bevelEnabled: hasBevel,
    bevelThickness: inset,
    bevelSize: inset,
    bevelSegments: 1,
    curveSegments: Math.min(curveSegments, 6),
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, yBottom + inset, 0);
  return geo;
}

/**
 * Adds a side livery quad covering z in [zMin, zMax] with exact sub-UVs from the 5.12 m banner.
 */
function addSideLiverySlice(
  bucket: GeometryBucket,
  x: number,
  y: number,
  zMin: number,
  zMax: number,
  faceSign: 1 | -1,
): void {
  const halfSpan = LIVERY_SPAN_Z * 0.5;
  const width = zMax - zMin;
  const zMid = (zMin + zMax) * 0.5;
  const g = new THREE.PlaneGeometry(width, 0.5);
  // On +X (rotY=+PI/2), local +X maps to -Z; on -X (rotY=-PI/2), local +X maps to +Z.
  const u0 = faceSign > 0 ? (halfSpan - zMax) / LIVERY_SPAN_Z : (zMin + halfSpan) / LIVERY_SPAN_Z;
  const u1 = faceSign > 0 ? (halfSpan - zMin) / LIVERY_SPAN_Z : (zMax + halfSpan) / LIVERY_SPAN_Z;
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const rawU = uv.getX(i);
    uv.setX(i, u0 + rawU * (u1 - u0));
  }
  const rotY = faceSign > 0 ? Math.PI / 2 : -Math.PI / 2;
  bucket.add(g, composeMatrix(x, y, zMid, 0, rotY, 0));
}

function normalizePlanarXZUVs(
  geo: THREE.BufferGeometry,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  const invW = 1 / (maxX - minX);
  const invL = 1 / (maxZ - minZ);
  for (let i = 0; i < pos.count; i++) {
    uvs[i * 2] = (pos.getX(i) - minX) * invW;
    uvs[i * 2 + 1] = (pos.getZ(i) - minZ) * invL;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Builds one curved structural corner pillar spanning [yBot, yTop] matching outerR/innerR.
 * quadrantX / quadrantZ in {-1, +1} select the corner.
 */
function createCornerPillarGeometry(
  quadrantX: 1 | -1,
  quadrantZ: 1 | -1,
  yBot: number,
  yTop: number,
  outerW = HALF_W,
  outerL = HALF_L,
  outerR = OUTER_R,
  innerW = IN_W,
  innerL = IN_L,
  innerR = INNER_R,
  endEdgeX = END_WIN_HALF_X,
  sideEdgeZ = SIDE_WIN_OUTER_Z,
): THREE.BufferGeometry {
  const corner = new THREE.Path();
  corner.moveTo(endEdgeX, outerL);
  corner.absarc(outerW - outerR, outerL - outerR, outerR, Math.PI / 2, 0, true);
  corner.lineTo(outerW, sideEdgeZ);
  corner.lineTo(innerW, sideEdgeZ);
  corner.absarc(innerW - innerR, innerL - innerR, innerR, 0, Math.PI / 2, false);
  corner.lineTo(endEdgeX, innerL);
  // Mirror the outline before extrusion so the normals always face out.
  const shape = new THREE.Shape(corner.getPoints(3).map(({ x, y }) =>
    new THREE.Vector2(x * quadrantX, -y * quadrantZ)
  ));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: yTop - yBot,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, yBot, 0);
  return geo;
}

/**
 * Adds a closed rounded-rectangle horizontal tubular rail loop (zero Frenet twist).
 */
function addHorizontalRoundedTubeLoop(
  bucket: GeometryBucket,
  halfW: number,
  halfL: number,
  cornerR: number,
  y: number,
  tubeR: number,
  radialSegs = 10,
  arcSegs = 8,
  skipSideDoors = false,
  doorHalfZ = DOOR_HALF_Z,
): void {
  const straightXLen = (halfW - cornerR) * 2;
  const straightZStart = -halfL + cornerR;
  const straightZEnd = halfL - cornerR;

  // Front (+Z) & Rear (-Z) horizontal runs along X
  for (const sz of [-halfL, halfL]) {
    bucket.addCylinder(tubeR, tubeR, straightXLen, radialSegs, 0, y, sz, 0, 0, Math.PI / 2);
  }

  // Left (-X) & Right (+X) horizontal runs along Z
  for (const sx of [-halfW, halfW]) {
    if (skipSideDoors) {
      const segAStart = straightZStart;
      const segAEnd = -doorHalfZ - 0.04;
      const segBStart = doorHalfZ + 0.04;
      const segBEnd = straightZEnd;
      if (segAEnd > segAStart) {
        const len = segAEnd - segAStart;
        bucket.addCylinder(
          tubeR,
          tubeR,
          len,
          radialSegs,
          sx,
          y,
          (segAStart + segAEnd) * 0.5,
          Math.PI / 2,
          0,
          0,
        );
      }
      if (segBEnd > segBStart) {
        const len = segBEnd - segBStart;
        bucket.addCylinder(
          tubeR,
          tubeR,
          len,
          radialSegs,
          sx,
          y,
          (segBStart + segBEnd) * 0.5,
          Math.PI / 2,
          0,
          0,
        );
      }
    } else {
      const len = straightZEnd - straightZStart;
      bucket.addCylinder(tubeR, tubeR, len, radialSegs, sx, y, 0, Math.PI / 2, 0, 0);
    }
  }

  // Four seamless quarter-torus corner bends
  const cx = halfW - cornerR;
  const cz = halfL - cornerR;
  const corners: Array<[number, number, number]> = [
    [cx, cz, 0], // (+X, +Z)
    [cx, -cz, Math.PI / 2], // (+X, -Z)
    [-cx, -cz, Math.PI], // (-X, -Z)
    [-cx, cz, -Math.PI / 2], // (-X, +Z)
  ];
  for (const [x, z, rotY] of corners) {
    const torus = new THREE.TorusGeometry(cornerR, tubeR, radialSegs, arcSegs, Math.PI / 2);
    torus.rotateX(Math.PI / 2);
    torus.rotateY(rotY);
    torus.translate(x, y, z);
    bucket.add(torus);
  }
}

/**
 * Adds a smooth rounded-corner 3D rubber gasket loop around a vertical rectangular window opening.
 * Axis 'z' places loop on plane z = coord; axis 'x' places loop on plane x = coord.
 */
function addWindowRubberGasket(
  bucket: GeometryBucket,
  axis: 'x' | 'z',
  planeCoord: number,
  uMin: number,
  uMax: number,
  yMin: number,
  yMax: number,
  tubeR = 0.016,
  cornerR = 0.048,
): void {
  const uLen = uMax - uMin - cornerR * 2;
  const yLen = yMax - yMin - cornerR * 2;
  const uMid = (uMin + uMax) * 0.5;
  const yMid = (yMin + yMax) * 0.5;
  const radialSegs = 6;
  const arcSegs = 4;

  // Build canonical gasket loop in local XY plane centered around (uMid, yMid, 0)
  const localLoop = new THREE.Matrix4();
  if (axis === 'z') {
    localLoop.makeTranslation(0, 0, planeCoord);
  } else {
    // Map local X -> world Z, local Z -> world X
    localLoop.makeRotationY(-Math.PI / 2);
    localLoop.setPosition(planeCoord, 0, 0);
  }

  const addLocal = (g: THREE.BufferGeometry, m: THREE.Matrix4) => {
    const combined = new THREE.Matrix4().multiplyMatrices(localLoop, m);
    bucket.add(g, combined);
  };

  // Top & bottom horizontal runs
  for (const y of [yMin, yMax]) {
    addLocal(
      new THREE.CylinderGeometry(tubeR, tubeR, uLen, radialSegs),
      composeMatrix(uMid, y, 0, 0, 0, Math.PI / 2),
    );
  }
  // Left & right vertical runs
  for (const u of [uMin, uMax]) {
    addLocal(
      new THREE.CylinderGeometry(tubeR, tubeR, yLen, radialSegs),
      composeMatrix(u, yMid, 0, 0, 0, 0),
    );
  }
  // Four rounded corner arcs in XY plane
  const cCorners: Array<[number, number, number]> = [
    [uMax - cornerR, yMax - cornerR, 0], // top-right
    [uMin + cornerR, yMax - cornerR, Math.PI / 2], // top-left
    [uMin + cornerR, yMin + cornerR, Math.PI], // bottom-left
    [uMax - cornerR, yMin + cornerR, Math.PI * 1.5], // bottom-right
  ];
  for (const [cu, cy, rotZ] of cCorners) {
    const arc = new THREE.TorusGeometry(cornerR, tubeR, radialSegs, arcSegs, Math.PI / 2);
    addLocal(arc, composeMatrix(cu, cy, 0, 0, 0, rotZ));
  }
}

/**
 * Adds a sculpted warm brushed-aluminum handrail standoff mount connecting sill/wall to rail.
 */
function addRailStandoffMount(
  warmMetal: GeometryBucket,
  stainless: GeometryBucket,
  wallAxis: 'x' | 'z',
  wallSign: 1 | -1,
  alongCoord: number,
  railY: number,
): void {
  // Baseplate mounted to lower dado/sill step, rising gracefully with angled neck & rail collar
  const sillInner = wallAxis === 'x' ? IN_W - 0.04 : IN_L - 0.04;
  const railCoord = wallAxis === 'x' ? RAIL_W : RAIL_L;
  const inward = -wallSign; // Points into cabin

  const toWorld = (across: number, y: number, along: number): [number, number, number] =>
    wallAxis === 'x' ? [across, y, along] : [along, y, across];

  // Machined oval/rounded base flange sitting on top of the contoured sill (y = 0.648)
  const basePos = toWorld(wallSign * (sillInner - 0.015), SILL_Y + 0.014, alongCoord);
  warmMetal.addCylinder(0.024, 0.028, 0.014, 8, basePos[0], basePos[1], basePos[2]);

  // Vertical tapered standoff stem rising from sill toward rail
  const stemMidY = (SILL_Y + 0.02 + (railY - 0.032)) * 0.5;
  const stemLen = railY - 0.032 - (SILL_Y + 0.02);
  const stemAcross = wallSign * ((sillInner - 0.015 + railCoord) * 0.5);
  const stemPos = toWorld(stemAcross, stemMidY, alongCoord);
  const leanAngle = Math.atan2(
    (railCoord - (sillInner - 0.015)) * wallSign,
    stemLen,
  );
  if (wallAxis === 'x') {
    warmMetal.addCylinder(0.011, 0.014, stemLen + 0.015, 8, stemPos[0], stemPos[1], stemPos[2], 0, 0, -leanAngle);
  } else {
    warmMetal.addCylinder(0.011, 0.014, stemLen + 0.015, 8, stemPos[0], stemPos[1], stemPos[2], leanAngle, 0, 0);
  }

  // Machined horizontal saddle neck & wrap-around rail collar at y = railY
  const collarPos = toWorld(wallSign * railCoord, railY, alongCoord);
  if (wallAxis === 'x') {
    warmMetal.addCylinder(0.022, 0.022, 0.038, 8, collarPos[0], collarPos[1], collarPos[2], Math.PI / 2, 0, 0);
  } else {
    warmMetal.addCylinder(0.022, 0.022, 0.038, 8, collarPos[0], collarPos[1], collarPos[2], 0, 0, Math.PI / 2);
  }

  // Tiny recessed stainless hex fastener pin on flange
  const boltPos = toWorld(wallSign * (sillInner - 0.015) + inward * 0.012, SILL_Y + 0.022, alongCoord);
  stainless.addCylinder(0.0045, 0.0045, 0.004, 6, boltPos[0], boltPos[1], boltPos[2]);
}

interface SharedMaterials {
  scarletHull: THREE.MeshPhysicalMaterial;
  anthraciteFrame: THREE.MeshStandardMaterial;
  epdmRubber: THREE.MeshStandardMaterial;
  satinStainless: THREE.MeshStandardMaterial;
  acousticCeiling: THREE.MeshStandardMaterial;
  ledDiffuser: THREE.MeshStandardMaterial;
  balconyClearGlass: THREE.MeshPhysicalMaterial;
  roofDeck: THREE.MeshStandardMaterial;
  hangerSteel: THREE.MeshStandardMaterial;
  machinedSteel: THREE.MeshStandardMaterial;
  safetyAccent: THREE.MeshStandardMaterial;
  headlampWarm: THREE.MeshStandardMaterial;
  tailLampRed: THREE.MeshStandardMaterial;
}

interface LiveryMaterials {
  sideLivery: THREE.MeshStandardMaterial;
  boardingSideLivery: THREE.MeshStandardMaterial;
  noseLivery: THREE.MeshStandardMaterial;
}

interface PassengerMaterials extends SharedMaterials, LiveryMaterials {
  dadoComposite: THREE.MeshStandardMaterial;
  warmBrushedMount: THREE.MeshStandardMaterial;
  floorRubber: THREE.MeshStandardMaterial;
  passengerExteriorGlass: THREE.MeshPhysicalMaterial;
  routePlaque: THREE.MeshStandardMaterial;
  intercomPanel: THREE.MeshStandardMaterial;
  doorDecal: THREE.MeshBasicMaterial;
  doorIndicator: THREE.MeshBasicMaterial;
}

interface PassingMaterials extends SharedMaterials, LiveryMaterials {
  exteriorDarkGlass: THREE.MeshPhysicalMaterial;
}

let cachedSharedMats: SharedMaterials | null = null;
const cachedLiveryMats = new Map<string, LiveryMaterials>();
let cachedBogieTemplate: THREE.Group | null = null;
let fjellheisenBogie: THREE.Group | null = null;

function getSharedMaterials(): SharedMaterials {
  if (cachedSharedMats) return cachedSharedMats;
  const tex = getSharedTextures();
  cachedSharedMats = {
    scarletHull: new THREE.MeshPhysicalMaterial({
      color: 0xff2818,
      metalness: 0.07,
      roughness: 0.32,
      clearcoat: 0.36,
      clearcoatRoughness: 0.2,
      envMapIntensity: 0.85,
    }),
    anthraciteFrame: new THREE.MeshStandardMaterial({
      color: 0x2a2e34,
      metalness: 0.62,
      roughness: 0.38,
      roughnessMap: tex.brushedMetalRoughness,
      envMapIntensity: 0.8,
    }),
    epdmRubber: new THREE.MeshStandardMaterial({
      color: 0x1b1d20,
      metalness: 0.04,
      roughness: 0.86,
      envMapIntensity: 0.35,
    }),
    satinStainless: new THREE.MeshStandardMaterial({
      color: 0xc2c6ca,
      metalness: 0.82,
      roughness: 0.28,
      roughnessMap: tex.brushedMetalRoughness,
      bumpMap: tex.brushedMetalBump,
      bumpScale: 0.0015,
      envMapIntensity: 0.95,
    }),
    acousticCeiling: new THREE.MeshStandardMaterial({
      map: tex.ceilingColor,
      bumpMap: tex.ceilingBump,
      bumpScale: 0.004,
      roughness: 0.82,
      metalness: 0.08,
      envMapIntensity: 0.35,
    }),
    ledDiffuser: new THREE.MeshStandardMaterial({
      color: 0xede6d8,
      emissive: 0xffe4bc,
      emissiveIntensity: 0.42,
      roughness: 0.35,
      metalness: 0.0,
    }),
    balconyClearGlass: new THREE.MeshPhysicalMaterial({
      color: 0xdce4e6,
      transparent: true,
      opacity: 0.24,
      roughness: 0.08,
      metalness: 0.1,
      reflectivity: 0.9,
      envMapIntensity: 1.0,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    roofDeck: new THREE.MeshStandardMaterial({
      map: tex.roofDeckColor,
      bumpMap: tex.roofDeckBump,
      bumpScale: 0.01,
      roughness: 0.78,
      metalness: 0.32,
      envMapIntensity: 0.65,
    }),
    hangerSteel: new THREE.MeshStandardMaterial({
      color: 0x4b525b,
      metalness: 0.68,
      roughness: 0.4,
      roughnessMap: tex.brushedMetalRoughness,
      envMapIntensity: 0.85,
    }),
    machinedSteel: new THREE.MeshStandardMaterial({
      color: 0xaab0b8,
      metalness: 0.86,
      roughness: 0.24,
      envMapIntensity: 1.0,
    }),
    safetyAccent: new THREE.MeshStandardMaterial({
      color: 0xd4961a,
      metalness: 0.28,
      roughness: 0.42,
    }),
    headlampWarm: new THREE.MeshStandardMaterial({
      color: 0xf6eedb,
      emissive: 0xffe8ba,
      emissiveIntensity: 0.7,
      roughness: 0.2,
    }),
    tailLampRed: new THREE.MeshStandardMaterial({
      color: 0xc42828,
      emissive: 0xd62424,
      emissiveIntensity: 0.55,
      roughness: 0.25,
    }),
  };
  return cachedSharedMats;
}

function getLiveryMaterials(carNumber: 1 | 2, route: Route): LiveryMaterials {
  const key = `${route}:${carNumber}`;
  const existing = cachedLiveryMats.get(key);
  if (existing) return existing;
  const tex = getLiveryTextures(carNumber, route);
  const mats: LiveryMaterials = {
    sideLivery: new THREE.MeshStandardMaterial({
      map: tex.exteriorSideLivery,
      transparent: true,
      roughness: 0.35,
      metalness: 0.08,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    boardingSideLivery: new THREE.MeshStandardMaterial({
      map: tex.exteriorBoardingSideLivery,
      transparent: true,
      roughness: 0.35,
      metalness: 0.08,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    noseLivery: new THREE.MeshStandardMaterial({
      map: tex.exteriorNoseLivery,
      transparent: true,
      roughness: 0.35,
      metalness: 0.08,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  };
  cachedLiveryMats.set(key, mats);
  return mats;
}

// Narrow vertical runoff and a fine crystalline fringe at the cold seals.
// The centre stays clear even when looking through both cars.
const rime = `
  float frost(vec2 p, float edge) {
    float h = max(0., min(p.y-.66, 2.35-p.y));
    float streak = sin(p.x*148.+3.*sin(p.x*36.))*.53 + .47*sin(p.x*93.+.63*p.y);
    vec2 cell = p*vec2(1220.,875.);
    vec2 q = fract(floor(cell)*vec2(.1031,.0973));
    q += dot(q,q.yx+33.33);
    float crystals = fract((q.x+q.y)*q.x);
    float fine = 1.-smoothstep(.52,2.8,length(fwidth(cell)));
    float grain = mix(.5,crystals,fine);
    float ice = 1.-smoothstep(.008,.088+.029*streak+.033*grain,min(h,.01+1.75*edge));
    return (.19+.66*grain)*ice + .082*max(0.,streak)*(1.-smoothstep(.0,.47,h));
  }
`;

// All panes look back into the same cabin, including the moving door leaves.
function glazing(sun: THREE.Vector3, light: THREE.IUniform<number>, arctic: boolean) {
  const offset = new THREE.Vector2();
  const glare = { value: 1 };
  const pane = (leaf: -1 | 0 | 1 = 0) => new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uDoor: { value: offset }, uLeaf: { value: leaf }, light, glare, sunDir: { value: sun },
    },
    vertexShader: `
      uniform vec2 uDoor;
      uniform float uLeaf;
      varying vec3 vLocal, vPane, vInward, vSight, vWorldSight, vWorldNormal;
      void main() {
        vLocal = position;
        vPane = position + vec3(uDoor.x * abs(uLeaf), 0., uDoor.y * uLeaf);
        vInward = normal;
        vec4 view = modelViewMatrix * vec4(position, 1.);
        vSight = view.xyz * mat3(modelViewMatrix);
        vWorldSight = mat3(modelMatrix) * vSight;
        vWorldNormal = mat3(modelMatrix) * normal;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      ${arctic ? rime : ''}
      uniform vec3 sunDir;
      uniform float light;
      uniform vec2 uDoor;
      uniform float glare;
      varying vec3 vLocal, vPane, vInward, vSight, vWorldSight, vWorldNormal;

      const vec2 railSize = vec2(${RAIL_W.toFixed(3)}, ${RAIL_L.toFixed(3)});
      float mountGap(float along, float side) {
        vec2 pins = mix(vec2(${END_MOUNTS.join(', ')}), vec2(${SIDE_MOUNTS.join(', ')}), side);
        vec2 d = abs(pins - along);
        return min(d.x, d.y);
      }

      float bracket(vec3 ray, float t, float side, float blur) {
        vec3 p = vPane + ray * t;
        float gap = mountGap(mix(abs(p.x), abs(p.z), side), side);
        float radius = .012 + .012 * (1. - smoothstep(.652, .676, p.y));
        return (1. - smoothstep(radius - blur, radius + blur, gap))
          * smoothstep(.64, .662, p.y) * (1. - smoothstep(.82, .85, p.y));
      }

      // Intersect at rail height, not at the far wall. One rounded footprint
      // catches the nearby rail, its return around the corner and the far rail.
      vec2 railReflection(vec3 ray, vec3 n, float pixel) {
        if (ray.y > -.04) return vec2(0.);
        float t = (vPane.y - ${HANDRAIL_Y}) / -ray.y;
        if (t > 7.) return vec2(0.);
        vec2 p = vPane.xz + t * ray.xz;
        vec2 q = abs(p) - railSize;
        vec2 bend = max(q + ${RAIL_BEND}, 0.);
        float side = step(q.y, q.x);
        vec2 normal = length(bend) > 0. ? normalize(bend) : vec2(side, 1. - side);
        float dist = length(bend) + min(max(q.x, q.y) + ${RAIL_BEND}, 0.) - ${RAIL_BEND};
        float along = mix(abs(p.x), abs(p.y), side);
        float radius = ${RAIL_RADIUS} + .006 * (1. - smoothstep(.012, .027, mountGap(along, side)));
        float visible = step(0., t);
        if (side > .5 && along < .88) {
          bool sliding = p.x < 0.;
          float handle = along - (sliding ? uDoor.y : 0.);
          visible *= step(.10, handle) * step(handle, .78);
          dist = abs(p.x) - (sliding ? 1.85 - uDoor.x : 1.715);
          radius = sliding ? .009 : .015;
        }
        // Project the tube cross-section perpendicular to the reflected ray.
        vec2 outward = normal * sign(p);
        float slope = dot(ray.xz, outward);
        float h = dist * -ray.y * (slope < 0. ? -1. : 1.) * inversesqrt(slope*slope + ray.y*ray.y);
        float blur = .0025 + pixel * (length(vSight) + t);
        float tube = visible * (1. - smoothstep(radius - blur, radius + blur, abs(h)));
        float shine = 1. - smoothstep(0., radius * .54 + blur, abs(h - radius * .43));
        vec2 towardLamp = -p * inversesqrt(2.89 + dot(p, p));
        float axial = dot(vec2(-outward.y, outward.x), towardLamp - ray.xz);
        shine *= 1. - .54 * smoothstep(.04, .76, abs(axial));

        // The standoffs lean out from the rail to the sill on both sides.
        vec2 extent = railSize + .40 * (${HANDRAIL_Y} - vPane.y);
        float here = dot(abs(n.xz), abs(vPane.xz) - extent) / (dot(n, ray) - .40 * ray.y);
        vec2 farT = (extent - sign(ray.xz) * vPane.xz) / max(abs(ray.xz) + .40 * ray.y, .001);
        float post = max(.80 * bracket(ray, here, abs(n.x), blur),
                         .56 * bracket(ray, min(farT.x, farT.y), step(farT.x, farT.y), blur));
        return post > tube ? vec2(post, .54) : vec2(tube, shine);
      }

      float strip(vec2 p) {
        return (1. - smoothstep(.024, .049, abs(abs(p.x) - 1.06)))
             * (1. - smoothstep(2.28, 2.34, abs(p.y)));
      }

      void main() {
        vec3 n = normalize(vInward);
        vec3 eye = normalize(vSight);
        float ndv = clamp(-dot(eye, n), 0., 1.);
        vec3 ray = reflect(eye, n);
        vec3 wRay = reflect(normalize(vWorldSight), normalize(vWorldNormal));

        // Ray-box intersection against the cabin interior (x: +/-1.85, y: 0..2.55, z: +/-2.85).
        vec3 hitMask = step(vec3(1e-5), abs(ray));
        vec3 safeRay = mix(vec3(1.), ray, hitMask);
        vec3 target = mix(vec3(-1.85, 0., -2.85), vec3(1.85, 2.55, 2.85), step(vec3(0.), safeRay));
        vec3 tBox = mix(vec3(1e5), max((target - vPane) / safeRay, vec3(0.)), hitMask);
        float tWall = min(tBox.x, tBox.z);
        float tHit = min(tWall, tBox.y);
        vec3 hit = vPane + ray * tHit;

        float hitY = step(tBox.y, tWall);
        float hitCeil = hitY * step(0., ray.y);
        float hitFloor = hitY * (1. - step(0., ray.y));
        float hitX = (1. - hitY) * step(tBox.x, tBox.z);

        // Opposite wall openings, pillars, moving door stiles and sill bead.
        float winBand = smoothstep(.64, .70, hit.y) * (1. - smoothstep(2.30, 2.36, hit.y));
        float endOpen = 1. - smoothstep(1.50, 1.58, abs(hit.x));
        float parting = hit.x < 0. ? uDoor.y : 0.;
        float sideOpen = (1. - smoothstep(2.50, 2.58, abs(hit.z)))
          * smoothstep(.045, .105, abs(abs(hit.z) - .90))
          * smoothstep(.022, .062, abs(abs(hit.z) - parting));
        float oppWindow = (1. - hitY) * winBand * mix(endOpen, sideOpen, hitX);
        vec2 rail = railReflection(ray, n, .45 * length(fwidth(eye)));
        float sillBead = (1. - hitY) * (1. - smoothstep(.010, .032, abs(hit.y - .64)))
          * (1. - hitX * (1. - smoothstep(.80, .86, abs(hit.z))));

        // Reflected sky & horizon through opposite windows using world-space sun alignment.
        vec3 outsideRefl = mix(vec3(.30, .35, .33), vec3(.86, .89, .91), smoothstep(-.16, .04, wRay.y));
        outsideRefl = mix(outsideRefl, vec3(.56, .73, .91), smoothstep(.04, .48, wRay.y));
        outsideRefl += vec3(1., .95, .85) * (.38 * pow(max(dot(wRay, sunDir), 0.), 10.));
        float west = pow(max(0.,dot(wRay,sunDir)),5.);
        float warm = (1.-smoothstep(.10,.40,sunDir.y)) * (1.-light);
        outsideRefl = mix(outsideRefl,vec3(1.,.57,.26),warm*west);
        outsideRefl = mix(outsideRefl,mix(vec3(.09,.11,.18),vec3(.22,.29,.5),smoothstep(-.13,.27,wRay.y)),light);

        // The outer surface of the double glazing returns a softer second image.
        float ledBand = strip(hit.xz) + .24 * strip(hit.xz - .05 * n.xz);
        float ceilRib = 1. - smoothstep(.018, .05, abs(mod(hit.z + .45, .9) - .45));
        ledBand *= 1. - .74 * ceilRib;
        vec3 ceilCol = mix(vec3(.42,.44,.46), vec3(.58,.49,.38), light);
        ceilCol = mix(ceilCol * (1. - .64 * ceilRib), vec3(1., .90, .73), min(ledBand, 1.));

        vec3 wallCol = mix(vec3(.13, .15, .17), outsideRefl, oppWindow);
        wallCol = mix(wallCol, vec3(.54, .50, .46), sillBead * .48);
        vec3 refl = mix(wallCol, ceilCol, hitCeil);
        refl = mix(refl, vec3(.09, .10, .11), hitFloor);
        vec3 metal = mix(vec3(.34, .39, .46), mix(vec3(.96,.98,1.),vec3(1.,.87,.68),light), rail.y);
        refl = mix(refl, metal, rail.x);
        refl = mix(refl, refl * vec3(.95, .99, 1.), .30);

        float grazing = 1. - ndv;
        float fresnel = .010 + .185 * pow(grazing, 3.5);
        float luma = clamp(dot(refl, vec3(.299, .587, .114)), 0., 1.);
        float sunGlint = pow(max(dot(wRay, sunDir), 0.), 42.) * (.18 + .82 * grazing) * oppWindow;
        sunGlint *= 1.-light;
        refl += vec3(1., .96, .88) * (sunGlint * .35);

        // Uniform metric edge darkening behind the 3D EPDM gaskets (works identically on doors & fixed panes).
        float dy = min(vLocal.y - .675, 2.33 - vLocal.y);
        float az = abs(vLocal.z);
        float dxX = mix(min(az - .054, .794 - az), min(az - .96, 2.54 - az), step(.90, az));
        float dx = mix(1.54 - abs(vLocal.x), dxX, step(.5, abs(n.x)));
        float edge = 1. - smoothstep(.006, .028, min(dx, dy));

        float reflAlpha = fresnel * (.35 + .65 * smoothstep(.10, .82, luma)) + sunGlint * .04;
        float room = smoothstep(.25, 1.8, length(vSight) * ndv);
        float interior = mix(.034,.12,light) * (.62 + .38 * room + .45 * grazing);
        reflAlpha += interior * (hitCeil * (.25 + ledBand * 1.18) + rail.x * (.55 + .86 * rail.y));
        reflAlpha *= glare;
        vec3 finalCol = mix(refl, vec3(.045, .052, .058), edge);
        float finalAlpha = max(reflAlpha * (1. - .65 * edge), .30 * edge);
        ${arctic ? `
        float ice = frost(vec2(vLocal.x+vLocal.z,vLocal.y),dx);
        finalCol = mix(finalCol,mix(vec3(.79,.85,.99),vec3(.38,.46,.55),light),ice);
        finalAlpha = max(finalAlpha*.78,ice*(.14+.45*glare));
        ` : ''}
        gl_FragColor = vec4(finalCol, clamp(finalAlpha, 0., .34));
      }`,
  });
  return { pane, offset, glare };
}

function getPassengerMaterials(route: Route): PassengerMaterials {
  const shared = getSharedMaterials();
  const frame = shared.anthraciteFrame.clone();
  frame.roughness = .76;
  const sTex = getSharedTextures();
  const iTex = getInteriorTextures(route);
  const livery = getLiveryMaterials(1, route);
  return {
    ...shared,
    ...livery,
    anthraciteFrame: frame,
    dadoComposite: new THREE.MeshStandardMaterial({
      color: route === 'rio' ? 0x285957 : route === 'nyc' ? 0x254457 : 0x393e45,
      metalness: 0.12,
      roughness: 0.68,
      envMapIntensity: 0.5,
    }),
    warmBrushedMount: new THREE.MeshStandardMaterial({
      color: 0xc4b59e,
      metalness: 0.76,
      roughness: 0.3,
      roughnessMap: sTex.brushedMetalRoughness,
      bumpMap: sTex.brushedMetalBump,
      bumpScale: 0.0015,
      envMapIntensity: 0.9,
    }),
    floorRubber: new THREE.MeshStandardMaterial({
      map: iTex.floorColor,
      bumpMap: iTex.floorBump,
      bumpScale: 0.008,
      roughnessMap: iTex.floorRoughness,
      roughness: 0.92,
      metalness: 0.06,
      envMapIntensity: 0.45,
    }),
    // Outward-facing reflective glass (backface-culled from inside so valley vistas stay clear).
    passengerExteriorGlass: new THREE.MeshPhysicalMaterial({
      color: 0x23313d,
      transparent: true,
      opacity: 0.46,
      roughness: 0.07,
      metalness: 0.08,
      clearcoat: 0.65,
      clearcoatRoughness: 0.08,
      reflectivity: 0.95,
      envMapIntensity: 1.85,
      depthWrite: false,
      side: THREE.FrontSide,
    }),
    routePlaque: new THREE.MeshStandardMaterial({
      map: iTex.routePlaqueColor,
      roughness: 0.42,
      metalness: 0.32,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    intercomPanel: new THREE.MeshStandardMaterial({
      map: iTex.intercomPanelColor,
      roughness: 0.36,
      metalness: 0.55,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    doorDecal: new THREE.MeshBasicMaterial({
      map: iTex.doorSafetyDecal,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    doorIndicator: new THREE.MeshBasicMaterial({
      color: 0x52c878,
    }),
  };
}

function getPassingMaterials(route: Route): PassingMaterials {
  const shared = getSharedMaterials();
  const livery = getLiveryMaterials(2, route);
  return {
    ...shared,
    ...livery,
    exteriorDarkGlass: new THREE.MeshPhysicalMaterial({
      color: 0x23313d,
      transparent: true,
      opacity: route === 'rio' ? .44 : route === 'nyc' ? 0.58 : 0.54,
      roughness: 0.07,
      metalness: 0.08,
      clearcoat: 0.65,
      clearcoatRoughness: 0.08,
      reflectivity: 0.95,
      envMapIntensity: 2,
      depthWrite: false,
      side: THREE.FrontSide,
    }),
  };
}

// ── Shared Exterior Assemblies (reused by both Passenger Car #1 and Passing Car #2) ──
function addUnderbodyChassis(
  frameB: GeometryBucket,
  rubberB: GeometryBucket,
  steelB: GeometryBucket,
): void {
  frameB.add(
    extrudeHorizontalRing(HALF_W - 0.14, HALF_L - 0.14, OUTER_R - 0.08, null, null, null, -0.22, 0.08, 0.012, 6),
  );
  frameB.add(
    extrudeHorizontalRing(HALF_W - 0.05, HALF_L - 0.05, OUTER_R - 0.03, null, null, null, -0.14, 0.12, 0.01, 6),
  );
  // Lower rub-rail sits strictly below y = 0 so it never encroaches on the boarding threshold.
  rubberB.add(
    extrudeHorizontalRing(
      HALF_W + 0.01,
      HALF_L + 0.01,
      OUTER_R + 0.008,
      HALF_W - 0.04,
      HALF_L - 0.04,
      OUTER_R - 0.03,
      -0.042,
      0.04,
      0.006,
      6,
    ),
  );
  for (const sx of [-1, 1] as const) {
    steelB.addBox(0.06, 0.055, 1.35, sx * (HALF_W - 0.12), -0.175, 0);
    rubberB.addBox(0.024, 0.04, 1.25, sx * (HALF_W - 0.085), -0.175, 0);
  }
  for (const rz of [-1.8, -0.9, 0, 0.9, 1.8]) {
    frameB.addBox((HALF_W - 0.24) * 2, 0.04, 0.065, 0, -0.23, rz);
  }
}

function addNoseLamps(
  frameB: GeometryBucket,
  headLampB: GeometryBucket,
  tailLampB: GeometryBucket,
): void {
  for (const lx of [-1.18, 1.18]) {
    frameB.addBox(0.22, 0.072, 0.036, lx, 0.44, -HALF_L - 0.004);
    headLampB.addBox(0.18, 0.044, 0.014, lx, 0.44, -HALF_L - 0.018);
    frameB.addBox(0.22, 0.072, 0.036, lx, 0.44, HALF_L + 0.004);
    tailLampB.addBox(0.18, 0.044, 0.014, lx, 0.44, HALF_L + 0.018);
  }
}

// Fjellheisen's short, straight hanger sits on two transverse shoes. The
// service steps end below the inclined carriage at either end of the line.
function fjellheisenRoof(
  red: GeometryBucket, frame: GeometryBucket, alloy: GeometryBucket,
  hanger: GeometryBucket, steel: GeometryBucket, side: number,
) {
  for (const end of [-1, 1]) {
    frame.addBox(3.2, .6, .006, 0, .316, end * (HALF_L + .001));
    frame.addBox(3.2, .156, .018, 0, 2.5, end * HALF_L);
    // Hopper sash and turn catches in the upper part of each fixed pane.
    frame.addBox(3.1, .049, .088, 0, 2.115, end * 2.854);
    alloy.addBox(3.07, .014, .018, 0, 2.102, end * 2.806);
    frame.addBox(.048, .205, .08, 0, 2.226, end * 2.854);
    for (const sign of [-1, 1]) {
      red.addBox(.095, 2.50, .033, sign * 1.643, 1.29, end * 2.893);
      frame.addBox(.46, .177, .019, sign * 1.115, .215, end * 2.908);
      for (let j = -2; j <= 2; j++) {
        steel.addBox(.395, .013, .024, sign * 1.115, .215 + j * .027, end * 2.92, -.26 * end);
      }
      frame.addBox(.027, .089, .037, sign * .084, 2.165, end * 2.794);
      alloy.addCylinder(.012, .012, .026, 8, sign * .084, 2.149, end * 2.781, Math.PI / 2);
      frame.addBox(.106, .026, .043, sign * .92, 2.15, end * 2.802);
      alloy.addCylinder(.006, .006, .08, 8, sign * .92, 2.166, end * 2.797, 0, 0, Math.PI / 2);
      frame.addCylinder(.021, .021, 2.31, 12, sign * 1.706, 1.195, end * 1.087);
      for (const y of [.054, 2.34]) {
        alloy.addCylinder(.03, .03, .05, 10, sign * 1.706, y, end * 1.087);
        frame.addBox(.093, .047, .06, sign * 1.754, y, end * 1.087);
      }
      frame.addBox(.077, .046, 1.37, sign * 1.704, 2.67, end * 1.644);
      alloy.addCylinder(.011, .011, .006, 8, sign * 1.483, 2.387, end * 2.799, Math.PI / 2);
      frame.addCylinder(.004, .004, .007, 6, sign * 1.483, 2.387, end * 2.797, Math.PI / 2);
    }
    frame.addBox(.89, .023, .73, 0, 2.67, end * 1.97);
    red.addBox(.85, .034, .69, 0, 2.695, end * 1.97);
    frame.addBox(2.47, .046, .325, 0, 2.68, end * 1.12);
    hanger.addBox(2.32, .135, .276, 0, 2.762, end * 1.12);
    hanger.addBox(.265, 1.56, .174, 0, 3.345, end * .59, -end * .71);
    steel.addCylinder(.094, .094, .425, 14, 0, 2.822, end * 1.12, 0, 0, Math.PI / 2);
    for (const x of [-1.02, -.83, .83, 1.02]) {
      alloy.addCylinder(.041, .041, .033, 6, x, 2.844, end * 1.12);
    }
  }
  hanger.addBox(.264, 4.1, .35, 0, 4.875, 0);
  hanger.addBox(.42, .39, .46, 0, 3.878, 0);
  hanger.addBox(.53, .44, .59, 0, 2.95, 0);
  hanger.addBox(.49, .471, .773, -side * .65, 2.911, 0);
  frame.addBox(.428, .395, .016, -side * .65, 2.909, -.392);
  steel.addBox(.398, .37, .017, -side * .65, 2.91, -.397);
  for (const sign of [-1, 1]) {
    frame.addCylinder(.035, .035, .214, 10, -side * .376, 2.864, sign * .134, 0, 0, Math.PI / 2);
    frame.addCylinder(.044, .044, .124, 10, sign * .826, 2.879, 1.122);
    alloy.addCylinder(.036, .036, .113, 10, sign * .826, 2.981, 1.122);
    frame.addCylinder(.055, .055, .041, 14, sign * .826, 3.038, 1.122);
  }
  steel.addCylinder(.143, .143, .53, 18, 0, TRUNNION_Y, 0, 0, 0, Math.PI / 2);
  for (const sign of [-1, 1]) {
    alloy.addCylinder(.08, .08, .022, 12, sign * .27, TRUNNION_Y, 0, 0, 0, Math.PI / 2);
    frame.addBox(.014, 2.52, .03, -side * .132, 5.37, sign * .133);
    alloy.addCylinder(.012, .012, 2.48, 8, side * .28, 5.12, sign * .137);
    for (const y of [3.77, 3.99]) {
      steel.addCylinder(.03, .03, .456, 8, 0, y, sign * .13, 0, 0, Math.PI / 2);
    }
  }
  for (let step = 0; step < 9; step++) {
    const y = 4.114 + step * .28;
    alloy.addBox(.179, .023, .304, side * .211, y, 0);
  }
}

function finishRoof(
  root: THREE.Group,
  mats: SharedMaterials,
  scarletB: GeometryBucket,
  frameB: GeometryBucket,
  stainlessB: GeometryBucket,
  steelB: GeometryBucket,
  accentB: GeometryBucket,
  balconyGlassB: GeometryBucket,
  hangerB: GeometryBucket,
  bowSign: 1 | -1,
  route: Route,
): void {
  // Hollow lower crown fascia clears the interior ceiling (y = 2.55); solid deck starts above y = 2.576.
  frameB.add(
    extrudeHorizontalRing(HALF_W, HALF_L, OUTER_R, IN_W - 0.02, IN_L - 0.02, INNER_R, 2.365, 0.052, 0.004, 6),
  );
  scarletB.add(
    extrudeHorizontalRing(
      HALF_W,
      HALF_L,
      OUTER_R,
      IN_W - 0.02,
      IN_L - 0.02,
      INNER_R,
      2.416,
      0.16,
      0.008,
      6,
    ),
  );
  scarletB.add(
    extrudeHorizontalRing(HALF_W - 0.07, HALF_L - 0.07, OUTER_R - 0.04, null, null, null, 2.576, 0.084, 0.01, 6),
  );
  stainlessB.add(
    extrudeHorizontalRing(
      HALF_W + 0.006,
      HALF_L + 0.006,
      OUTER_R + 0.004,
      HALF_W - 0.02,
      HALF_L - 0.02,
      OUTER_R - 0.02,
      2.418,
      0.024,
      0,
      6,
    ),
  );

  if (route === 'tromso') {
    fjellheisenRoof(scarletB, frameB, stainlessB, hangerB, steelB, bowSign);
    return;
  }
  if (route !== 'wengen') {
    // The city tram has an enclosed services roof, not the Swiss sun deck.
    frameB.addBox(3.38, .145, 5.34, 0, 2.71, 0);
    for (const side of [-1, 1]) {
      steelB.addBox(1.64, .27, 1.04, 0, 2.89, side * 1.8);
      for (let i = -6; i <= 6; i++) {
        frameB.addBox(.065, .03, .79, i * .113, 3.035, side * 1.8);
      }
      stainlessB.addBox(.045, .055, 5.22, side * 1.62, 2.82, 0);
    }
    return buildArticulatedHanger(hangerB, steelB, scarletB, stainlessB, frameB, bowSign);
  }

  // Royal Ride open-air slatted rooftop deck
  const deckHalfW = 1.72;
  const deckHalfL = 2.72;
  const deckR = 0.18;
  const roofDeckGeo = normalizePlanarXZUVs(
    extrudeHorizontalRing(deckHalfW, deckHalfL, deckR, null, null, null, ROOF_DECK_Y, 0.022),
    -deckHalfW,
    deckHalfW,
    -deckHalfL,
    deckHalfL,
  );
  const roofDeckMesh = new THREE.Mesh(roofDeckGeo, mats.roofDeck);
  roofDeckMesh.name = 'RoyalRideRoofDeck';
  roofDeckMesh.castShadow = true;
  roofDeckMesh.receiveShadow = true;
  root.add(roofDeckMesh);

  const railHalfW = 1.65;
  const railHalfL = 2.64;
  const railR = 0.17;
  stainlessB.add(
    extrudeHorizontalRing(
      railHalfW + 0.025,
      railHalfL + 0.025,
      railR + 0.015,
      railHalfW - 0.015,
      railHalfL - 0.015,
      railR - 0.015,
      ROOF_DECK_Y + 0.02,
      0.155,
      0,
      6,
    ),
  );
  addHorizontalRoundedTubeLoop(stainlessB, railHalfW, railHalfL, railR, 3.7, 0.022, 8, 6, false);
  addHorizontalRoundedTubeLoop(stainlessB, railHalfW, railHalfL, railR, 3.24, 0.012, 6, 5, false);

  const postBaseY = ROOF_DECK_Y + 0.02;
  const postH = 3.7 - postBaseY;
  const postMidY = postBaseY + postH * 0.5;
  const addStanchion = (px: number, pz: number) => {
    stainlessB.addCylinder(0.016, 0.018, postH, 8, px, postMidY, pz);
    stainlessB.addCylinder(0.036, 0.04, 0.018, 8, px, postBaseY + 0.009, pz);
    stainlessB.addBox(0.045, 0.035, 0.045, px, 2.94, pz);
    stainlessB.addBox(0.045, 0.035, 0.045, px, 3.52, pz);
  };

  const sidePostZs = [-2.44, -1.64, -0.82, 0, 0.82, 1.64, 2.44];
  for (const sx of [-1, 1] as const) {
    for (const pz of sidePostZs) addStanchion(sx * railHalfW, pz);
    for (let i = 0; i < sidePostZs.length - 1; i++) {
      const z0 = sidePostZs[i];
      const z1 = sidePostZs[i + 1];
      balconyGlassB.add(
        new THREE.PlaneGeometry(z1 - z0 - 0.05, 0.72),
        composeMatrix(sx * railHalfW, 3.23, (z0 + z1) * 0.5, 0, Math.PI / 2, 0),
      );
    }
  }
  const endPostXs = [-1.45, -0.49, 0.49, 1.45];
  for (const sz of [-1, 1] as const) {
    for (const px of endPostXs) addStanchion(px, sz * railHalfL);
    for (let i = 0; i < endPostXs.length - 1; i++) {
      const x0 = endPostXs[i];
      const x1 = endPostXs[i + 1];
      balconyGlassB.add(
        new THREE.PlaneGeometry(x1 - x0 - 0.05, 0.72),
        composeMatrix((x0 + x1) * 0.5, 3.23, sz * railHalfL, 0, 0, 0),
      );
    }
  }

  // Rear access hatch fairing placed on the open side opposite the hanger bow
  const hatchX = -bowSign * 0.68;
  frameB.addBox(0.84, 0.22, 0.96, hatchX, ROOF_DECK_Y + 0.13, -1.62);
  scarletB.addBox(0.88, 0.05, 1.0, hatchX, ROOF_DECK_Y + 0.255, -1.62);
  for (const [hx, hz] of [
    [hatchX - 0.42, -2.08],
    [hatchX + 0.42, -2.08],
    [hatchX - 0.42, -1.16],
    [hatchX + 0.42, -1.16],
  ]) {
    stainlessB.addCylinder(0.013, 0.013, 0.68, 8, hx, ROOF_DECK_Y + 0.58, hz);
  }
  stainlessB.addCylinder(0.014, 0.014, 0.84, 8, hatchX, ROOF_DECK_Y + 0.92, -2.08, 0, 0, Math.PI / 2);
  stainlessB.addCylinder(0.014, 0.014, 0.92, 8, hatchX - 0.42, ROOF_DECK_Y + 0.92, -1.62, Math.PI / 2, 0, 0);
  stainlessB.addCylinder(0.014, 0.014, 0.92, 8, hatchX + 0.42, ROOF_DECK_Y + 0.92, -1.62, Math.PI / 2, 0, 0);

  // Roof anemometer, amber beacon & twin whip antennas
  stainlessB.addCylinder(0.012, 0.016, 0.62, 8, -bowSign * 1.28, ROOF_DECK_Y + 0.33, 2.15);
  accentB.addCylinder(0.036, 0.042, 0.072, 10, -bowSign * 1.28, ROOF_DECK_Y + 0.67, 2.15);
  steelB.addCylinder(0.005, 0.008, 0.88, 6, bowSign * 1.32, ROOF_DECK_Y + 0.46, 2.18);
  steelB.addCylinder(0.005, 0.008, 0.72, 6, bowSign * 1.18, ROOF_DECK_Y + 0.38, 2.24);
  buildArticulatedHanger(hangerB, steelB, scarletB, stainlessB, frameB, bowSign);
}

// ── MOVING BI-PARTING DOOR LEAF FOR PLAYER SIDE (-X) ──
function buildMovingDoorLeaf(
  mats: PassengerMaterials,
  leafSign: 1 | -1,
  innerGlass: THREE.Material,
): THREE.Group {
  const leaf = new THREE.Group();
  leaf.name = leafSign < 0 ? 'PlayerDoorLeafNegZ' : 'PlayerDoorLeafPosZ';

  const scarletB = new GeometryBucket();
  const frameB = new GeometryBucket();
  const rubberB = new GeometryBucket();
  const stainlessB = new GeometryBucket();
  const innerGlassB = new GeometryBucket();
  const outerGlassB = new GeometryBucket();
  const decalB = new GeometryBucket();

  // Closed outer face sits recessed 10 mm inside nominal -1.900 hull so plug-out of 64 mm
  // keeps outer face inside -1.958 (shy of -1.96 platform) and inner bar at -1.905 (clear of wall).
  const xOuter = -1.89;
  const xInner = -1.854;
  const xMid = (xOuter + xInner) * 0.5;
  const leafThick = xInner - xOuter; // 0.036 m

  const zLead = leafSign * 0.002;
  const zTrail = leafSign * DOOR_HALF_Z;
  const zMin = Math.min(zLead, zTrail);
  const zMax = Math.max(zLead, zTrail);
  const leafW = zMax - zMin; // 0.838 m
  const zMid = (zMin + zMax) * 0.5;

  // Lower solid door panel (y = 0.022..0.630): clean scarlet outside, anodized panel inside
  const lowerH = 0.608;
  const lowerMidY = 0.022 + lowerH * 0.5;
  scarletB.addBox(leafThick * 0.52, lowerH, leafW - 0.006, xOuter + leafThick * 0.26, lowerMidY, zMid);
  frameB.addBox(leafThick * 0.48, lowerH - 0.066, leafW - 0.014, xInner - leafThick * 0.24, lowerMidY + 0.033, zMid);
  stainlessB.addBox(0.006, 0.066, leafW - 0.016, xInner + 0.001, 0.055, zMid);
  stainlessB.addBox(0.006, 0.026, leafW - 0.004, xOuter - 0.002, 0.638, zMid);

  // Perimeter stiles & rails (y = 0.022..2.338)
  const fullH = 2.316;
  const fullMidY = 0.022 + fullH * 0.5;
  frameB.addBox(leafThick, fullH, 0.044, xMid, fullMidY, leafSign * (DOOR_HALF_Z - 0.022));
  frameB.addBox(leafThick, fullH, 0.036, xMid, fullMidY, leafSign * 0.034);
  frameB.addBox(leafThick, 0.044, leafW - 0.012, xMid, GLASS_BOT_Y - 0.022, zMid);
  frameB.addBox(leafThick, 0.04, leafW - 0.012, xMid, GLASS_TOP_Y + 0.018, zMid);

  // Overhead sliding trolley hangers (stay inside x >= -1.894 closed -> >= -1.958 open)
  for (const tz of [leafSign * 0.16, leafSign * 0.68]) {
    stainlessB.addBox(0.038, 0.032, 0.06, xMid, 2.354, tz);
    frameB.addCylinder(0.015, 0.015, 0.022, 8, xMid - 0.006, 2.372, tz, 0, 0, Math.PI / 2);
  }

  // EPDM central finger-guard meeting lip, floor sweep & inner/outer glass gaskets
  rubberB.addCylinder(0.015, 0.015, fullH, 8, xMid, fullMidY, leafSign * 0.011);
  rubberB.addBox(0.024, fullH, 0.016, xMid, fullMidY, leafSign * 0.016);
  rubberB.addBox(0.014, 0.014, leafW - 0.01, xMid, 0.015, zMid);

  const gZMin = leafSign < 0 ? -DOOR_HALF_Z + 0.046 : 0.054;
  const gZMax = leafSign < 0 ? -0.054 : DOOR_HALF_Z - 0.046;
  addWindowRubberGasket(rubberB, 'x', xInner - 0.004, gZMin, gZMax, GLASS_BOT_Y, GLASS_TOP_Y - 0.008, 0.013, 0.038);
  addWindowRubberGasket(rubberB, 'x', xOuter + 0.004, gZMin, gZMax, GLASS_BOT_Y, GLASS_TOP_Y - 0.008, 0.013, 0.038);

  // Slim interior stainless grab-bar (inner face -1.841 closed -> -1.905 open) + exterior recessed pull pocket
  const barLen = DOOR_HALF_Z - 0.16;
  const barCenterZ = leafSign * (DOOR_HALF_Z * 0.5 + 0.02);
  stainlessB.addCylinder(0.009, 0.009, barLen, 10, -1.85, HANDRAIL_Y, barCenterZ, Math.PI / 2, 0, 0);
  for (const endZ of [barCenterZ - barLen * 0.48, barCenterZ + barLen * 0.48]) {
    stainlessB.addCylinder(0.011, 0.011, 0.022, 8, xInner + 0.001, HANDRAIL_Y, endZ, 0, 0, Math.PI / 2);
  }
  stainlessB.addBox(0.006, 0.18, 0.042, xOuter - 0.001, 1.08, leafSign * 0.088);
  frameB.addBox(0.008, 0.14, 0.024, xOuter, 1.08, leafSign * 0.088);

  // Double-glazed door glass: clear inward-facing pane + reflective outward-facing pane
  const paneW = gZMax - gZMin + 0.02;
  const paneH = GLASS_TOP_Y - GLASS_BOT_Y + 0.01;
  const paneMidY = (GLASS_BOT_Y + GLASS_TOP_Y) * 0.5;
  const paneMidZ = (gZMin + gZMax) * 0.5;
  innerGlassB.add(
    new THREE.PlaneGeometry(paneW, paneH),
    composeMatrix(xInner - 0.008, paneMidY, paneMidZ, 0, Math.PI / 2, 0),
  );
  outerGlassB.add(
    new THREE.PlaneGeometry(paneW, paneH),
    composeMatrix(xOuter + 0.008, paneMidY, paneMidZ, 0, -Math.PI / 2, 0),
  );
  decalB.add(
    new THREE.PlaneGeometry(0.092, 0.092),
    composeMatrix(xInner - 0.003, 1.06, leafSign * 0.66, 0, Math.PI / 2, 0),
  );

  const parts: Array<THREE.Mesh | null> = [
    scarletB.buildMesh(mats.scarletHull, 'DoorLeafScarlet', true, true),
    frameB.buildMesh(mats.anthraciteFrame, 'DoorLeafFrame', true, true),
    rubberB.buildMesh(mats.epdmRubber, 'DoorLeafRubber', true, true),
    stainlessB.buildMesh(mats.satinStainless, 'DoorLeafHardware', true, true),
    innerGlassB.buildMesh(innerGlass, 'DoorLeafInnerGlass', false, false, 2),
    outerGlassB.buildMesh(mats.passengerExteriorGlass, 'DoorLeafOuterGlass', false, false, 2),
    decalB.buildMesh(mats.doorDecal, 'DoorLeafDecal', false, false, 3),
  ];
  for (const p of parts) {
    if (p) leaf.add(p);
  }
  return leaf;
}

// ── PLAYER CABIN #1 (Unified Close-Up Interior + Hero Parked Exterior + Animated -X Doors) ──
function buildPassengerCabin(mats: PassengerMaterials, route: Route, light: THREE.IUniform<number>, sun: THREE.Vector3) {
  const root = new THREE.Group();
  root.name = route === 'tromso' ? 'Fjellheisen · 01'
    : route === 'rio' ? 'UrcaPassenger' : route === 'nyc' ? 'EastRiverPassenger' : 'WengenCabinPassenger';
  const glass = glazing(sun, light, route === 'tromso');

  const frameB = new GeometryBucket();
  const dadoB = new GeometryBucket();
  const scarletB = new GeometryBucket();
  const rubberB = new GeometryBucket();
  const stainlessB = new GeometryBucket();
  const warmB = new GeometryBucket();
  const hangerB = new GeometryBucket();
  const steelB = new GeometryBucket();
  const accentB = new GeometryBucket();
  const ledB = new GeometryBucket();
  const statusLedB = new GeometryBucket();
  const headLampB = new GeometryBucket();
  const tailLampB = new GeometryBucket();
  const innerGlassB = new GeometryBucket();
  const outerGlassB = new GeometryBucket();
  const balconyGlassB = new GeometryBucket();

  // 1. Underbody chassis & nose lamps (reused from passing car)
  addUnderbodyChassis(frameB, rubberB, steelB);
  addNoseLamps(frameB, headLampB, tailLampB);

  // 2. Tactile studded rubber floor (y = 0.000 top) + bridging platform threshold at -X
  const floorGeo = normalizePlanarXZUVs(
    extrudeHorizontalRing(IN_W + 0.02, IN_L + 0.02, INNER_R, null, null, null, -0.05, 0.05),
    -IN_W,
    IN_W,
    -IN_L,
    IN_L,
  );
  // Project the narrowing patch of platform light through the actual gap.
  mats.floorRubber.onBeforeCompile = shader => {
    shader.uniforms.doorOffset = { value: glass.offset };
    shader.uniforms.cabinLight = light;
    shader.vertexShader = 'varying vec2 floorPoint;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n floorPoint = position.xz;');
    shader.fragmentShader = 'varying vec2 floorPoint; uniform vec2 doorOffset; uniform float cabinLight;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec2 inset = vec2(${IN_W.toFixed(2)}, ${IN_L.toFixed(2)}) - abs(floorPoint);
        float depth = floorPoint.x + 1.85;
        float feather = .035 + depth * .18;
        float gap = doorOffset.y * (1. + depth * .23);
        float spill = (1. - smoothstep(gap - feather, gap + feather, abs(floorPoint.y)))
          * smoothstep(.0, .22, gap) * (1. - smoothstep(.1, 2.25, depth));
        outgoingLight *= .48 + .52 * smoothstep(0., .26, min(inset.x, inset.y));
        outgoingLight += diffuseColor.rgb * spill * mix(vec3(.56,.62,.73),vec3(1.56,.93,.48),cabinLight);
        #include <opaque_fragment>
      `);
  };
  const floorMesh = new THREE.Mesh(floorGeo, mats.floorRubber);
  floorMesh.name = 'CabinFloor';
  floorMesh.receiveShadow = true;
  floorMesh.castShadow = false;
  root.add(floorMesh);

  // Interior baseboard cove (open across -X boarding doorway!)
  stainlessB.add(
    extrudeHorizontalOpenRing(
      IN_W + 0.006,
      IN_L + 0.006,
      INNER_R,
      IN_W - 0.018,
      IN_L - 0.018,
      INNER_R - 0.016,
      0.001,
      0.086,
      DOOR_HALF_Z,
      0,
      6,
    ),
  );

  // Bridging boarding threshold on -X spanning interior floor (-1.75) to station platform edge (-1.965) at y = 0..0.004
  const bridgeLenX = 1.965 - 1.75; // 0.215 m
  const bridgeMidX = -(1.75 + 1.965) * 0.5;
  stainlessB.addBox(bridgeLenX, 0.008, DOOR_HALF_Z * 2, bridgeMidX, 0.0, 0);
  frameB.addBox(bridgeLenX - 0.006, 0.044, DOOR_HALF_Z * 2, bridgeMidX, -0.026, 0);
  for (let i = -3; i <= 3; i++) {
    frameB.addBox(0.004, 0.002, DOOR_HALF_Z * 1.94, -(IN_W - 0.01 + i * 0.018), 0.0045, 0);
  }
  // Subtle Swiss safety-amber threshold lip line & rubber gap bumper kissing x = -1.96 platform
  accentB.addBox(0.022, 0.002, DOOR_HALF_Z * 1.92, -1.936, 0.0045, 0);
  rubberB.addBox(0.012, 0.022, DOOR_HALF_Z * 2, -1.964, -0.008, 0);

  // Closed +X side floor threshold plate
  stainlessB.addBox(0.085, 0.004, DOOR_HALF_Z * 2, IN_W - 0.048, 0.002, 0);
  for (let i = -3; i <= 3; i++) {
    frameB.addBox(0.004, 0.002, DOOR_HALF_Z * 1.92, IN_W - 0.048 + i * 0.01, 0.0045, 0);
  }
  rubberB.addBox(0.018, 0.005, DOOR_HALF_Z * 2.02, IN_W + 0.008, 0.003, 0);

  // Flush stainless center inspection hatch frame on floor
  const hW = 0.56;
  const hZ = 0.52;
  const hT = 0.014;
  stainlessB.addBox(hW, 0.002, hT, 0, 0.0012, hZ * 0.5);
  stainlessB.addBox(hW, 0.002, hT, 0, 0.0012, -hZ * 0.5);
  stainlessB.addBox(hT, 0.002, hZ - hT, hW * 0.5 - hT * 0.5, 0.0012, 0);
  stainlessB.addBox(hT, 0.002, hZ - hT, -hW * 0.5 + hT * 0.5, 0.0012, 0);

  // 3. Lower Wall Hull (y = 0.000..0.674) — OPEN across -X doorway (z in [-0.84, +0.84]), SHUT on +X
  scarletB.add(
    extrudeHorizontalOpenRing(
      HALF_W,
      HALF_L,
      OUTER_R,
      HALF_W - 0.045,
      HALF_L - 0.045,
      OUTER_R - 0.045,
      0.0,
      0.632,
      DOOR_HALF_Z,
      0.008,
      6,
    ),
  );
  // Exterior silver beltline pinstripe (open at -X doorway; moving door leaves carry their own slice)
  stainlessB.add(
    extrudeHorizontalOpenRing(
      HALF_W + 0.004,
      HALF_L + 0.004,
      OUTER_R + 0.003,
      HALF_W - 0.012,
      HALF_L - 0.012,
      OUTER_R - 0.012,
      0.625,
      0.026,
      DOOR_HALF_Z,
      0,
      6,
    ),
  );
  // Interior charcoal dado + horizontal shadow reveal (open at -X doorway)
  dadoB.add(
    extrudeHorizontalOpenRing(
      HALF_W - 0.044,
      HALF_L - 0.044,
      OUTER_R - 0.044,
      IN_W,
      IN_L,
      INNER_R,
      0.086,
      0.236,
      DOOR_HALF_Z,
      0,
      6,
    ),
  );
  frameB.add(
    extrudeHorizontalOpenRing(
      HALF_W - 0.044,
      HALF_L - 0.044,
      OUTER_R - 0.044,
      IN_W + 0.012,
      IN_L + 0.012,
      INNER_R + 0.01,
      0.322,
      0.022,
      DOOR_HALF_Z,
      0,
      6,
    ),
  );
  dadoB.add(
    extrudeHorizontalOpenRing(
      HALF_W - 0.044,
      HALF_L - 0.044,
      OUTER_R - 0.044,
      IN_W,
      IN_L,
      INNER_R,
      0.344,
      0.274,
      DOOR_HALF_Z,
      0,
      6,
    ),
  );

  // Recessed floor heater/ventilation grilles (outside doorways)
  for (const sz of [-1, 1] as const) {
    for (let i = -3; i <= 3; i++) {
      frameB.addBox(0.28, 0.012, 0.008, i * 0.34, 0.165, sz * (IN_L - 0.002));
      frameB.addBox(0.28, 0.012, 0.008, i * 0.34, 0.185, sz * (IN_L - 0.002));
    }
  }
  for (const sx of [-1, 1] as const) {
    for (const zCenter of [-1.75, 1.75]) {
      for (let i = -1; i <= 1; i++) {
        frameB.addBox(0.008, 0.012, 0.34, sx * (IN_W - 0.002), 0.165, zCenter + i * 0.42);
        frameB.addBox(0.008, 0.012, 0.34, sx * (IN_W - 0.002), 0.185, zCenter + i * 0.42);
      }
    }
  }

  // Low contoured window sill + warm brushed nose bead (open at -X doorway!)
  frameB.add(
    extrudeHorizontalOpenRing(
      HALF_W + 0.004,
      HALF_L + 0.004,
      OUTER_R + 0.003,
      IN_W - 0.058,
      IN_L - 0.058,
      INNER_R - 0.032,
      0.618,
      0.036,
      DOOR_HALF_Z,
      0.005,
      6,
    ),
  );
  warmB.add(
    extrudeHorizontalOpenRing(
      IN_W - 0.048,
      IN_L - 0.048,
      INNER_R - 0.026,
      IN_W - 0.06,
      IN_L - 0.06,
      INNER_R - 0.034,
      0.631,
      0.008,
      DOOR_HALF_Z,
      0,
      6,
    ),
  );

  // 4. Corner Pillars, Side Door Jambs & Static +X Closed Doors
  const corners: Array<[1 | -1, 1 | -1]> = [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ];
  for (const [qx, qz] of corners) {
    frameB.add(createCornerPillarGeometry(qx, qz, SILL_Y, 2.38));
  }

  const jambZ = (DOOR_HALF_Z + JAMB_OUTER_Z) * 0.5;
  const jambW = JAMB_OUTER_Z - DOOR_HALF_Z;
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      frameB.addBox(WALL_T, 2.38 - SILL_Y, jambW, sx * (IN_W + WALL_T * 0.5), (SILL_Y + 2.38) * 0.5, sz * jambZ);
      frameB.addBox(0.012, 2.38 - SILL_Y, jambW - 0.02, sx * (IN_W - 0.005), (SILL_Y + 2.38) * 0.5, sz * jambZ);
      frameB.addBox(0.014, SILL_Y - 0.086, 0.04, sx * (IN_W - 0.006), (SILL_Y + 0.086) * 0.5, sz * (DOOR_HALF_Z + 0.02));
    }

    // Recessed drive header and the boarding-side door indicator.
    frameB.addBox(0.088, 0.125, DOOR_HALF_Z * 2.18, sx * (IN_W - 0.008), 2.408, 0);
    stainlessB.addBox(0.008, 0.042, DOOR_HALF_Z * 1.98, sx * (IN_W - 0.053), 2.408, 0);
    frameB.addCylinder(0.014, 0.014, 0.01, 10, sx * (IN_W - 0.054), 2.408, 0, 0, 0, Math.PI / 2);
    if (sx < 0) {
      frameB.addBox(.012, .027, .145, -IN_W + .058, 2.408, 0);
      statusLedB.addBox(.003, .012, .12, -IN_W + .065, 2.408, 0);
    }
  }

  // -X active doorway jamb weather seals & full-travel exterior overhead sliding door track rail (z in [-1.72, +1.72])
  for (const sz of [-1, 1] as const) {
    // Solid anodized doorway jamb liner from floor to header capping the open wall cut
    frameB.addBox(WALL_T, 2.35, 0.018, -(IN_W + WALL_T * 0.5), 1.175, sz * (DOOR_HALF_Z + 0.009));
    // Vertical rubber weather-seal strip receiving the door edge when closed
    rubberB.addBox(0.036, 2.33, 0.012, -1.874, 1.175, sz * (DOOR_HALF_Z + 0.002));
  }
  frameB.addBox(0.036, 0.068, 3.44, -(HALF_W + 0.012), 2.37, 0);
  stainlessB.addBox(0.012, 0.016, 3.4, -(HALF_W + 0.028), 2.382, 0);

  // +X side stays SHUT: static bi-parting doors (interior + exterior trim)
  {
    const sx = 1;
    frameB.addBox(0.032, 0.068, DOOR_HALF_Z * 2.16, HALF_W + 0.01, 2.365, 0);
    stainlessB.addBox(0.012, 0.014, DOOR_HALF_Z * 2.12, HALF_W + 0.024, 2.38, 0);
    frameB.addBox(0.012, 0.6, 0.016, HALF_W + 0.002, 0.32, -DOOR_HALF_Z);
    frameB.addBox(0.012, 0.6, 0.016, HALF_W + 0.002, 0.32, DOOR_HALF_Z);

    for (const leafSign of [-1, 1] as const) {
      const outerStileZ = leafSign * (DOOR_HALF_Z - 0.022);
      const innerStileZ = leafSign * 0.036;
      const leafCenterZ = leafSign * (DOOR_HALF_Z * 0.5 + 0.008);
      const leafSpan = DOOR_HALF_Z - 0.03;

      frameB.addBox(0.056, GLASS_TOP_Y - 0.02, 0.042, sx * (IN_W + 0.048), (GLASS_TOP_Y + 0.02) * 0.5, outerStileZ);
      frameB.addBox(0.056, GLASS_TOP_Y - 0.02, 0.034, sx * (IN_W + 0.048), (GLASS_TOP_Y + 0.02) * 0.5, innerStileZ);
      frameB.addBox(0.054, 0.044, leafSpan, sx * (IN_W + 0.048), GLASS_BOT_Y - 0.02, leafCenterZ);
      frameB.addBox(0.054, 0.04, leafSpan, sx * (IN_W + 0.048), GLASS_TOP_Y + 0.016, leafCenterZ);

      const barLen = DOOR_HALF_Z - 0.16;
      const barCenterZ = leafSign * (DOOR_HALF_Z * 0.5 + 0.02);
      stainlessB.addCylinder(0.015, 0.015, barLen, 10, sx * (IN_W - 0.085), HANDRAIL_Y, barCenterZ, Math.PI / 2, 0, 0);
      for (const endZ of [barCenterZ - barLen * 0.48, barCenterZ + barLen * 0.48]) {
        warmB.addCylinder(0.014, 0.014, 0.11, 8, sx * (IN_W - 0.032), HANDRAIL_Y, endZ, 0, 0, Math.PI / 2);
        warmB.addCylinder(0.022, 0.022, 0.01, 10, sx * (IN_W + 0.018), HANDRAIL_Y, endZ, 0, 0, Math.PI / 2);
      }
    }
    rubberB.addCylinder(0.016, 0.016, GLASS_TOP_Y - 0.03, 8, sx * (IN_W + 0.036), (GLASS_TOP_Y + 0.03) * 0.5, -0.011);
    rubberB.addCylinder(0.016, 0.016, GLASS_TOP_Y - 0.03, 8, sx * (IN_W + 0.036), (GLASS_TOP_Y + 0.03) * 0.5, 0.011);
    rubberB.addBox(0.038, GLASS_TOP_Y - 0.03, 0.022, sx * (IN_W + 0.056), (GLASS_TOP_Y + 0.03) * 0.5, 0);
    rubberB.addBox(0.012, SILL_Y - 0.086, 0.018, sx * (IN_W - 0.005), (SILL_Y + 0.086) * 0.5, 0);
    rubberB.addBox(0.028, 2.32, 0.036, HALF_W - 0.012, 1.19, 0);
  }

  // 5. Window Rubber Gaskets (both interior and exterior faces; -X door gaskets live on moving leaves)
  for (const sz of [-1, 1] as const) {
    addWindowRubberGasket(rubberB, 'z', sz * (IN_L + 0.032), -END_WIN_HALF_X, END_WIN_HALF_X, GLASS_BOT_Y - 0.01, GLASS_TOP_Y + 0.01, 0.017, 0.05);
    addWindowRubberGasket(rubberB, 'z', sz * (HALF_L - 0.022), -END_WIN_HALF_X, END_WIN_HALF_X, GLASS_BOT_Y, GLASS_TOP_Y, 0.015, 0.046);
  }
  for (const sx of [-1, 1] as const) {
    addWindowRubberGasket(rubberB, 'x', sx * (IN_W + 0.032), -SIDE_WIN_OUTER_Z, -JAMB_OUTER_Z, GLASS_BOT_Y - 0.01, GLASS_TOP_Y + 0.01, 0.017, 0.05);
    addWindowRubberGasket(rubberB, 'x', sx * (IN_W + 0.032), JAMB_OUTER_Z, SIDE_WIN_OUTER_Z, GLASS_BOT_Y - 0.01, GLASS_TOP_Y + 0.01, 0.017, 0.05);
    addWindowRubberGasket(rubberB, 'x', sx * (HALF_W - 0.022), -SIDE_WIN_OUTER_Z, -JAMB_OUTER_Z, GLASS_BOT_Y, GLASS_TOP_Y, 0.015, 0.046);
    addWindowRubberGasket(rubberB, 'x', sx * (HALF_W - 0.022), JAMB_OUTER_Z, SIDE_WIN_OUTER_Z, GLASS_BOT_Y, GLASS_TOP_Y, 0.015, 0.046);
  }
  // +X closed door gaskets only
  for (const leafSign of [-1, 1] as const) {
    const zMin = leafSign < 0 ? -DOOR_HALF_Z + 0.045 : 0.055;
    const zMax = leafSign < 0 ? -0.055 : DOOR_HALF_Z - 0.045;
    addWindowRubberGasket(rubberB, 'x', IN_W + 0.036, zMin, zMax, GLASS_BOT_Y, GLASS_TOP_Y - 0.008, 0.014, 0.04);
  }

  // 6. Continuous Slim Brushed Stainless Perimeter Handrail (y = 0.85 m, skips side doorways) + Warm Mounts
  addHorizontalRoundedTubeLoop(stainlessB, RAIL_W, RAIL_L, RAIL_BEND, HANDRAIL_Y, RAIL_RADIUS, 10, 6, true, DOOR_HALF_Z);
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const zEnd = sz * (DOOR_HALF_Z + 0.04);
      warmB.addCylinder(0.015, 0.015, 0.135, 8, sx * (RAIL_W + 0.068), HANDRAIL_Y, zEnd, 0, 0, Math.PI / 2);
      warmB.addCylinder(0.024, 0.024, 0.01, 10, sx * (IN_W - 0.002), HANDRAIL_Y, zEnd, 0, 0, Math.PI / 2);
      const cap = new THREE.SphereGeometry(0.017, 8, 6);
      cap.translate(sx * RAIL_W, HANDRAIL_Y, zEnd);
      stainlessB.add(cap);
    }
  }
  for (const wall of [-1, 1] as const) {
    for (const side of [-1, 1]) {
      for (const x of END_MOUNTS) addRailStandoffMount(warmB, stainlessB, 'z', wall, side * x, HANDRAIL_Y);
      for (const z of SIDE_MOUNTS) addRailStandoffMount(warmB, stainlessB, 'x', wall, side * z, HANDRAIL_Y);
    }
  }

  // 7. Upper Window Header, Interior Ceiling Valance, Perforated Acoustic Ceiling & LEDs
  frameB.add(extrudeHorizontalRing(HALF_W, HALF_L, OUTER_R, IN_W, IN_L, INNER_R, 2.345, 0.085, 0.004, 6));
  dadoB.add(extrudeHorizontalRing(HALF_W - 0.02, HALF_L - 0.02, OUTER_R - 0.02, IN_W - 0.09, IN_L - 0.09, INNER_R - 0.04, 2.43, 0.065, 0.006, 6));
  dadoB.add(extrudeHorizontalRing(HALF_W - 0.04, HALF_L - 0.04, OUTER_R - 0.04, IN_W - 0.16, IN_L - 0.16, INNER_R - 0.05, 2.495, 0.058, 0.005, 6));

  const ceilingGeo = normalizePlanarXZUVs(
    extrudeHorizontalRing(IN_W - 0.14, IN_L - 0.14, INNER_R - 0.04, null, null, null, CEILING_Y, 0.022),
    -(IN_W - 0.14),
    IN_W - 0.14,
    -(IN_L - 0.14),
    IN_L - 0.14,
  );
  const ceilingMesh = new THREE.Mesh(ceilingGeo, mats.acousticCeiling);
  ceilingMesh.name = 'CabinAcousticCeiling';
  ceilingMesh.receiveShadow = true;
  ceilingMesh.castShadow = false;
  root.add(ceilingMesh);

  for (const rz of [-1.8, -0.9, 0, 0.9, 1.8]) {
    frameB.addBox((IN_W - 0.15) * 2, 0.026, 0.048, 0, CEILING_Y - 0.013, rz);
    warmB.addBox((IN_W - 0.2) * 2, 0.004, 0.012, 0, CEILING_Y - 0.027, rz);
  }
  for (const sx of [-1, 1] as const) {
    const lx = sx * 1.06;
    const lLen = 4.62;
    stainlessB.addBox(0.11, 0.018, lLen + 0.06, lx, CEILING_Y - 0.009, 0);
    for (const ez of [-lLen * 0.5 - 0.025, lLen * 0.5 + 0.025]) {
      warmB.addBox(0.115, 0.024, 0.036, lx, CEILING_Y - 0.011, ez);
    }
    ledB.addBox(0.072, 0.008, lLen, lx, CEILING_Y - 0.017, 0);
    for (let i = -5; i <= 5; i++) {
      frameB.addBox(0.028, 0.008, 0.32, sx * 1.58, 2.492, i * 0.42);
    }
    stainlessB.addCylinder(0.014, 0.014, 3.6, 10, sx * 1.12, 2.27, 0, Math.PI / 2, 0, 0);
    for (const gz of [-1.8, -0.9, 0, 0.9, 1.8]) {
      warmB.addCylinder(0.01, 0.012, 0.27, 8, sx * 1.12, 2.405, gz);
      warmB.addCylinder(0.022, 0.022, 0.014, 10, sx * 1.12, CEILING_Y - 0.022, gz);
      warmB.addCylinder(0.019, 0.019, 0.032, 10, sx * 1.12, 2.27, gz, Math.PI / 2, 0, 0);
    }
  }

  // Emergency roof escape hatch frame & PA speakers
  const ehW = 0.72;
  const ehL = 0.62;
  stainlessB.addBox(ehW, 0.012, 0.028, 0, CEILING_Y - 0.007, ehL * 0.5);
  stainlessB.addBox(ehW, 0.012, 0.028, 0, CEILING_Y - 0.007, -ehL * 0.5);
  stainlessB.addBox(0.028, 0.012, ehL - 0.028, ehW * 0.5 - 0.014, CEILING_Y - 0.007, 0);
  stainlessB.addBox(0.028, 0.012, ehL - 0.028, -ehW * 0.5 + 0.014, CEILING_Y - 0.007, 0);
  warmB.addBox(0.14, 0.018, 0.028, 0, CEILING_Y - 0.014, -ehL * 0.36);
  for (const sz of [-1.35, 1.35]) {
    frameB.addCylinder(0.095, 0.095, 0.008, 16, 0, CEILING_Y - 0.005, sz);
    stainlessB.addCylinder(0.082, 0.082, 0.006, 16, 0, CEILING_Y - 0.007, sz);
    frameB.addCylinder(0.072, 0.072, 0.005, 14, 0, CEILING_Y - 0.008, sz);
  }

  // 8. Static Glazing (Inward-facing clear glass + Outward-facing reflective exterior glass; -X door excluded)
  const winH = GLASS_TOP_Y - GLASS_BOT_Y + 0.03;
  const winMidY = (GLASS_BOT_Y + GLASS_TOP_Y) * 0.5;
  const inGlassX = IN_W + 0.05; // 1.85 m
  const inGlassZ = IN_L + 0.05; // 2.85 m
  const outGlassX = HALF_W - 0.025; // 1.875 m (25 mm outside inner pane -> zero z-fighting!)
  const outGlassZ = HALF_L - 0.025; // 2.875 m

  // Ends (-Z and +Z)
  innerGlassB.add(new THREE.PlaneGeometry(END_WIN_HALF_X * 2 + 0.02, winH), composeMatrix(0, winMidY, -inGlassZ, 0, 0, 0));
  innerGlassB.add(new THREE.PlaneGeometry(END_WIN_HALF_X * 2 + 0.02, winH), composeMatrix(0, winMidY, inGlassZ, 0, Math.PI, 0));
  outerGlassB.add(new THREE.PlaneGeometry(END_WIN_HALF_X * 2 + 0.04, winH + 0.01), composeMatrix(0, winMidY, outGlassZ, 0, 0, 0));
  outerGlassB.add(new THREE.PlaneGeometry(END_WIN_HALF_X * 2 + 0.04, winH + 0.01), composeMatrix(0, winMidY, -outGlassZ, 0, Math.PI, 0));

  // Flanking side windows (-X and +X)
  const sideWinW = SIDE_WIN_OUTER_Z - JAMB_OUTER_Z + 0.02;
  const sideWinMidZ = (SIDE_WIN_OUTER_Z + JAMB_OUTER_Z) * 0.5;
  for (const sx of [-1, 1] as const) {
    const inRotY = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
    const outRotY = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    for (const sz of [-1, 1] as const) {
      innerGlassB.add(new THREE.PlaneGeometry(sideWinW, winH), composeMatrix(sx * inGlassX, winMidY, sz * sideWinMidZ, 0, inRotY, 0));
      outerGlassB.add(new THREE.PlaneGeometry(sideWinW + 0.01, winH + 0.01), composeMatrix(sx * outGlassX, winMidY, sz * sideWinMidZ, 0, outRotY, 0));
    }
  }
  // +X closed door glass (both faces)
  const doorGlassW = DOOR_HALF_Z - 0.09;
  const doorGlassMidZ = (0.055 + DOOR_HALF_Z - 0.045) * 0.5;
  for (const leafSign of [-1, 1] as const) {
    innerGlassB.add(
      new THREE.PlaneGeometry(doorGlassW, winH - 0.02),
      composeMatrix(inGlassX + 0.004, winMidY, leafSign * doorGlassMidZ, 0, -Math.PI / 2, 0),
    );
  }
  outerGlassB.add(
    new THREE.PlaneGeometry(DOOR_HALF_Z * 2 - 0.05, winH - 0.01),
    composeMatrix(outGlassX + 0.002, winMidY, 0, 0, Math.PI / 2, 0),
  );

  // 9. Interior Route Plaques, Intercom Box & +X Closed Door Safety Decals
  const plaqueBucket = new GeometryBucket();
  for (const sx of [-1, 1] as const) {
    const rotY = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
    frameB.addBox(0.008, 0.174, 0.118, sx * (IN_W - 0.012), 1.48, jambZ);
    plaqueBucket.add(new THREE.PlaneGeometry(0.112, 0.168), composeMatrix(sx * (IN_W - 0.017), 1.48, jambZ, 0, rotY, 0));
  }
  const plaqueMesh = plaqueBucket.buildMesh(mats.routePlaque, 'RoutePlaques', false, true);
  if (plaqueMesh) root.add(plaqueMesh);

  frameB.addBox(0.016, 0.19, 0.098, IN_W - 0.016, 1.38, -jambZ);
  const intercomMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.18), mats.intercomPanel);
  intercomMesh.name = 'CabinIntercomPanel';
  intercomMesh.position.set(IN_W - 0.025, 1.38, -jambZ);
  intercomMesh.rotation.y = -Math.PI / 2;
  root.add(intercomMesh);

  const decalBucket = new GeometryBucket();
  for (const dz of [-0.68, 0.68]) {
    decalBucket.add(new THREE.PlaneGeometry(0.092, 0.092), composeMatrix(inGlassX - 0.005, 1.06, dz, 0, -Math.PI / 2, 0));
  }
  const decalMesh = decalBucket.buildMesh(mats.doorDecal, 'DoorSafetyDecals', false, false, 3);
  if (decalMesh) root.add(decalMesh);

  // 10. Hero Exterior Livery (Car #1): full route text on shut +X side; clean cross/mark & #1 on fixed -X outer bays
  const sideLiveryB = new GeometryBucket();
  addSideLiverySlice(sideLiveryB, HALF_W + 0.006, 0.32, -LIVERY_SPAN_Z * 0.5, LIVERY_SPAN_Z * 0.5, 1);
  const sideLiveryMesh = sideLiveryB.buildMesh(mats.sideLivery, 'ExteriorSideLivery', false, false, 1);
  if (sideLiveryMesh) root.add(sideLiveryMesh);

  // Outermost fixed bays on -X (z in [-2.56, -1.68] and [+1.68, +2.56]) stay 4 cm clear of fully open sliding doors (±1.64).
  const boardingLiveryB = new GeometryBucket();
  for (const [zMin, zMax, u0, u1] of [
    [-2.56, -1.68, 0, 0.5],
    [1.68, 2.56, 0.5, 1],
  ] as const) {
    const g = new THREE.PlaneGeometry(zMax - zMin, 0.5);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setX(i, u0 + uv.getX(i) * (u1 - u0));
    }
    boardingLiveryB.add(g, composeMatrix(-(HALF_W + 0.005), 0.32, (zMin + zMax) * 0.5, 0, -Math.PI / 2, 0));
  }
  const boardingLiveryMesh = boardingLiveryB.buildMesh(
    mats.boardingSideLivery,
    'ExteriorBoardingSideLivery',
    false,
    false,
    1,
  );
  if (boardingLiveryMesh) root.add(boardingLiveryMesh);

  const noseLiveryB = new GeometryBucket();
  noseLiveryB.add(new THREE.PlaneGeometry(1.35, 0.53), composeMatrix(0, 0.32, HALF_L + 0.006, 0, 0, 0));
  noseLiveryB.add(new THREE.PlaneGeometry(1.35, 0.53), composeMatrix(0, 0.32, -(HALF_L + 0.006), 0, Math.PI, 0));
  const noseLiveryMesh = noseLiveryB.buildMesh(mats.noseLivery, 'ExteriorNoseLivery', false, false, 1);
  if (noseLiveryMesh) root.add(noseLiveryMesh);

  // 11. Roof, hanger and bogie
  finishRoof(root, mats, scarletB, frameB, stainlessB, steelB, accentB, balconyGlassB, hangerB, 1, route);
  const bogie = getBogieInstance(mats, route);
  root.add(bogie);

  // 12. Moving -X Bi-Parting Plug-Sliding Doors
  const doorNegZ = buildMovingDoorLeaf(mats, -1, glass.pane(-1));
  const doorPosZ = buildMovingDoorLeaf(mats, 1, glass.pane(1));
  root.add(doorNegZ, doorPosZ);

  // 13. Finalize Batched Static Meshes
  const meshes: Array<THREE.Mesh | null> = [
    frameB.buildMesh(mats.anthraciteFrame, 'InteriorAluminumFrame', true, true),
    dadoB.buildMesh(mats.dadoComposite, 'InteriorDadoPanels', true, true),
    scarletB.buildMesh(mats.scarletHull, 'CabinScarletHull', true, true),
    rubberB.buildMesh(mats.epdmRubber, 'InteriorRubberGaskets', true, true),
    stainlessB.buildMesh(mats.satinStainless, 'InteriorStainlessHardware', true, true),
    warmB.buildMesh(mats.warmBrushedMount, 'InteriorWarmBrushedMounts', true, true),
    hangerB.buildMesh(mats.hangerSteel, 'ExteriorArticulatedHanger', true, true),
    steelB.buildMesh(mats.machinedSteel, 'ExteriorMachinedHardware', true, true),
    accentB.buildMesh(mats.safetyAccent, 'ExteriorSafetyAccents', true, true),
    ledB.buildMesh(mats.ledDiffuser, 'InteriorCeilingLEDs', false, false),
    statusLedB.buildMesh(mats.doorIndicator, 'InteriorDoorStatusLEDs', false, false),
    headLampB.buildMesh(mats.headlampWarm, 'ExteriorHeadlamps', false, false),
    tailLampB.buildMesh(mats.tailLampRed, 'ExteriorTailMarkers', false, false),
    innerGlassB.buildMesh(glass.pane(), 'InteriorPanoramicGlass', false, false, 2),
    outerGlassB.buildMesh(mats.passengerExteriorGlass, 'PassengerExteriorGlass', false, false, 2),
    balconyGlassB.buildMesh(mats.balconyClearGlass, 'ExteriorBalconyWindscreens', false, false, 3),
  ];
  for (const m of meshes) {
    if (m) root.add(m);
  }

  return {
    car: root,
    bogie,
    doors: [doorNegZ, doorPosZ] as const,
    setDoorOpening({ phase, doorPlug, doorSlide }: Pick<Journey, 'phase' | 'doorPlug' | 'doorSlide'>) {
      const x = -DOOR_PLUG_X * doorPlug;
      const z = DOOR_SLIDE_Z * doorSlide;
      doorNegZ.position.set(x, 0, -z);
      doorPosZ.position.set(x, 0, z);
      glass.offset.set(x, z);
      const cycling = phase === 'closing' || phase === 'opening';
      mats.doorIndicator.color.setHex(cycling ? 0xffae42 : phase === 'station' ? 0x67e8a2 : 0x23302b);
    },
    setViewfinder(raised: boolean) {
      glass.glare.value = raised ? .16 : 1;
    },
  };
}

// ── PASSING HERO CABIN #2 (Seen From Outside) ──
function buildPassingCabin(mats: PassingMaterials, route: Route) {
  const root = new THREE.Group();
  root.name = route === 'tromso' ? 'Fjellheisen · 02' : route === 'nyc' ? 'EastRiverExterior' : 'WengenCabinExterior';

  const scarletB = new GeometryBucket();
  const frameB = new GeometryBucket();
  const rubberB = new GeometryBucket();
  const stainlessB = new GeometryBucket();
  const hangerB = new GeometryBucket();
  const steelB = new GeometryBucket();
  const accentB = new GeometryBucket();
  const ledB = new GeometryBucket();
  const headLampB = new GeometryBucket();
  const tailLampB = new GeometryBucket();
  const darkGlassB = new GeometryBucket();
  const balconyGlassB = new GeometryBucket();

  addUnderbodyChassis(frameB, rubberB, steelB);
  addNoseLamps(frameB, headLampB, tailLampB);

  // Scarlet lower hull + silver beltline + lower drip sill
  scarletB.add(extrudeHorizontalRing(HALF_W, HALF_L, OUTER_R, IN_W, IN_L, INNER_R, 0.0, 0.633, 0.008, 6));
  stainlessB.add(extrudeHorizontalRing(HALF_W + 0.006, HALF_L + 0.006, OUTER_R + 0.004, HALF_W - 0.012, HALF_L - 0.012, OUTER_R - 0.012, 0.625, 0.026, 0, 6));
  frameB.add(extrudeHorizontalRing(HALF_W + 0.004, HALF_L + 0.004, OUTER_R + 0.003, IN_W - 0.04, IN_L - 0.04, INNER_R - 0.02, 0.648, 0.028, 0, 6));

  // Corner pillars, side door jambs, closed exterior doors & rubber seals
  const corners: Array<[1 | -1, 1 | -1]> = [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ];
  for (const [qx, qz] of corners) {
    frameB.add(createCornerPillarGeometry(qx, qz, 0.65, 2.38));
  }

  const jambZ = (DOOR_HALF_Z + JAMB_OUTER_Z) * 0.5;
  const jambW = JAMB_OUTER_Z - DOOR_HALF_Z;
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      frameB.addBox(WALL_T, 1.73, jambW, sx * (IN_W + WALL_T * 0.5), 1.515, sz * jambZ);
    }
    frameB.addBox(0.032, 0.068, DOOR_HALF_Z * 2.16, sx * (HALF_W + 0.01), 2.365, 0);
    stainlessB.addBox(0.012, 0.014, DOOR_HALF_Z * 2.12, sx * (HALF_W + 0.024), 2.38, 0);
    rubberB.addBox(0.028, 2.32, 0.036, sx * (HALF_W - 0.012), 1.19, 0);
    frameB.addBox(0.012, 0.6, 0.016, sx * (HALF_W + 0.002), 0.32, -DOOR_HALF_Z);
    frameB.addBox(0.012, 0.6, 0.016, sx * (HALF_W + 0.002), 0.32, DOOR_HALF_Z);
    for (const leafSign of [-1, 1] as const) {
      frameB.addBox(0.044, 1.68, 0.038, sx * (HALF_W - 0.022), 1.505, leafSign * (DOOR_HALF_Z - 0.02));
    }
    addWindowRubberGasket(rubberB, 'x', sx * (HALF_W - 0.026), -SIDE_WIN_OUTER_Z, -JAMB_OUTER_Z, GLASS_BOT_Y, GLASS_TOP_Y, 0.015, 0.046);
    addWindowRubberGasket(rubberB, 'x', sx * (HALF_W - 0.026), JAMB_OUTER_Z, SIDE_WIN_OUTER_Z, GLASS_BOT_Y, GLASS_TOP_Y, 0.015, 0.046);
  }
  for (const sz of [-1, 1] as const) {
    addWindowRubberGasket(rubberB, 'z', sz * (HALF_L - 0.026), -END_WIN_HALF_X, END_WIN_HALF_X, GLASS_BOT_Y, GLASS_TOP_Y, 0.015, 0.046);
  }

  // Simplified 3D interior depth visible through dark windows
  frameB.add(extrudeHorizontalRing(IN_W, IN_L, INNER_R, null, null, null, -0.02, 0.025));
  const innerCeilGeo = normalizePlanarXZUVs(
    extrudeHorizontalRing(IN_W - 0.06, IN_L - 0.06, INNER_R - 0.02, null, null, null, CEILING_Y - 0.02, 0.02),
    -IN_W,
    IN_W,
    -IN_L,
    IN_L,
  );
  const innerCeilMesh = new THREE.Mesh(innerCeilGeo, mats.acousticCeiling);
  innerCeilMesh.name = 'ExteriorInteriorDepthCeiling';
  root.add(innerCeilMesh);

  for (const sx of [-1, 1] as const) {
    ledB.addBox(0.08, 0.016, 4.4, sx * 1.04, CEILING_Y - 0.032, 0);
  }
  addHorizontalRoundedTubeLoop(stainlessB, IN_W - 0.14, IN_L - 0.14, 0.095, HANDRAIL_Y, 0.018, 8, 6, false);
  if (route === 'tromso') {
    for (const sx of [-1, 1]) {
      frameB.addBox(.042,.075,5.16,sx*1.903,2.436,0);
      stainlessB.addBox(.025,.023,5.11,sx*1.921,2.43,0);
      for (const sz of [-1, 1]) {
        const x = sx*1.917;
        stainlessB.addBox(.026,.031,1.47,x,.653,sz*1.737);
        rubberB.addBox(.041,.053,1.472,x,.688,sz*1.737);
        frameB.addBox(.033,.089,.172,x,.56,sz*.70);
        accentB.addBox(.036,.035,.11,x,.56,sz*.70);
        frameB.addBox(.041,.152,.13,x,2.175,sz*.811);
        stainlessB.addBox(.024,.089,.086,sx*1.941,2.173,sz*.81);
        for (const z of [.34,1.11,1.66,2.34]) {
          stainlessB.addCylinder(.009,.009,.024,8,sx*1.906,.084,sz*z,0,0,Math.PI/2);
        }
      }
    }
  }

  // Wraparound dark glazing
  const extWinH = GLASS_TOP_Y - GLASS_BOT_Y + 0.04;
  const extWinMidY = (GLASS_BOT_Y + GLASS_TOP_Y) * 0.5;
  const extGlassX = HALF_W - 0.028;
  const extGlassZ = HALF_L - 0.028;
  darkGlassB.add(new THREE.PlaneGeometry(END_WIN_HALF_X * 2 + 0.04, extWinH), composeMatrix(0, extWinMidY, extGlassZ, 0, 0, 0));
  darkGlassB.add(new THREE.PlaneGeometry(END_WIN_HALF_X * 2 + 0.04, extWinH), composeMatrix(0, extWinMidY, -extGlassZ, 0, Math.PI, 0));
  const sideWinW = SIDE_WIN_OUTER_Z - JAMB_OUTER_Z + 0.03;
  const sideWinMidZ = (SIDE_WIN_OUTER_Z + JAMB_OUTER_Z) * 0.5;
  for (const sx of [-1, 1] as const) {
    const rotY = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    darkGlassB.add(new THREE.PlaneGeometry(sideWinW, extWinH), composeMatrix(sx * extGlassX, extWinMidY, -sideWinMidZ, 0, rotY, 0));
    darkGlassB.add(new THREE.PlaneGeometry(sideWinW, extWinH), composeMatrix(sx * extGlassX, extWinMidY, sideWinMidZ, 0, rotY, 0));
    darkGlassB.add(new THREE.PlaneGeometry(DOOR_HALF_Z * 2 - 0.05, extWinH - 0.02), composeMatrix(sx * (extGlassX + 0.004), extWinMidY, 0, 0, rotY, 0));
  }

  // Car #2 side & nose livery
  const decalOffset = 0.012;
  const sideLiveryB = new GeometryBucket();
  for (const sx of [-1, 1] as const) {
    addSideLiverySlice(sideLiveryB, sx * (HALF_W + decalOffset), 0.32, -LIVERY_SPAN_Z * 0.5, LIVERY_SPAN_Z * 0.5, sx);
  }
  const sideLiveryMesh = sideLiveryB.buildMesh(mats.sideLivery, 'ExteriorSideLivery', false, false, 1);
  if (sideLiveryMesh) root.add(sideLiveryMesh);

  const noseLiveryB = new GeometryBucket();
  noseLiveryB.add(new THREE.PlaneGeometry(1.35, 0.53), composeMatrix(0, 0.32, HALF_L + decalOffset, 0, 0, 0));
  noseLiveryB.add(new THREE.PlaneGeometry(1.35, 0.53), composeMatrix(0, 0.32, -HALF_L - decalOffset, 0, Math.PI, 0));
  const noseLiveryMesh = noseLiveryB.buildMesh(mats.noseLivery, 'ExteriorNoseLivery', false, false, 1);
  if (noseLiveryMesh) root.add(noseLiveryMesh);

  finishRoof(root, mats, scarletB, frameB, stainlessB, steelB, accentB, balconyGlassB, hangerB, -1, route);
  const bogie = getBogieInstance(mats, route);
  root.add(bogie);

  const meshes: Array<THREE.Mesh | null> = [
    scarletB.buildMesh(mats.scarletHull, 'ExteriorScarletHull', true, true),
    frameB.buildMesh(mats.anthraciteFrame, 'ExteriorAnthraciteTrim', true, true),
    rubberB.buildMesh(mats.epdmRubber, 'ExteriorRubberBumpersAndSeals', true, true),
    stainlessB.buildMesh(mats.satinStainless, 'ExteriorStainlessBalconyAndTrim', true, true),
    hangerB.buildMesh(mats.hangerSteel, 'ExteriorArticulatedHanger', true, true),
    steelB.buildMesh(mats.machinedSteel, 'ExteriorMachinedHardware', true, true),
    accentB.buildMesh(mats.safetyAccent, 'ExteriorSafetyAccents', true, true),
    ledB.buildMesh(mats.ledDiffuser, 'ExteriorInteriorGlowLEDs', false, false),
    headLampB.buildMesh(mats.headlampWarm, 'ExteriorHeadlamps', false, false),
    tailLampB.buildMesh(mats.tailLampRed, 'ExteriorTailMarkers', false, false),
    darkGlassB.buildMesh(mats.exteriorDarkGlass, 'ExteriorDarkWraparoundGlass', false, false, 2),
    balconyGlassB.buildMesh(mats.balconyClearGlass, 'ExteriorBalconyWindscreens', false, false, 3),
  ];
  for (const m of meshes) {
    if (m) root.add(m);
  }

  return { car: root, bogie };
}

// Rio's passing car has curved panoramic windows and a pale rolled roof.
// Loft all trim rings over the same outline so the rails follow the glass.
function buildBondinho(mats: PassingMaterials) {
  const car = new THREE.Group();
  car.name = 'Bondinho';
  const bogie = getBogieInstance(mats);
  car.add(bogie);
  const frame = new GeometryBucket(), trim = new GeometryBucket(), shell = new GeometryBucket();
  const outline: THREE.Vector2[] = [];
  for (let corner = 0; corner < 4; corner++) {
    const a = corner * Math.PI / 2;
    const x = 1.08 * Math.sign(Math.cos(a + Math.PI / 4));
    const z = 2.18 * Math.sign(Math.sin(a + Math.PI / 4));
    for (let i = 0; i <= 8; i++) {
      const theta = a + i * Math.PI / 16;
      outline.push(new THREE.Vector2(x + .84 * Math.cos(theta), z + .84 * Math.sin(theta)));
    }
    if (corner % 2) {
      for (const v of [-1.54, -.8, 0, .8, 1.54]) outline.push(new THREE.Vector2(Math.sign(x) * 1.92, v * Math.sign(x)));
    } else outline.push(new THREE.Vector2(0, Math.sign(z) * 3.02));
  }
  function wrap(profile: [y: number, scale: number][]) {
    const pos: number[] = [], index: number[] = [];
    const n = outline.length;
    for (const [j, [y, s]] of profile.entries()) {
      outline.forEach(({ x, y: z }, i) => {
        pos.push(x * s, y, z * s);
        if (!j) return;
        const a = (j - 1) * n + i, b = (j - 1) * n + (i + 1) % n;
        index.push(a, a + n, b + n, a, b + n, b);
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    return geo;
  }
  const glass: [number, number][] = [[.23,.947],[.67,.985],[1.28,1],[1.79,.993],[2.16,.971],[2.41,.931]];
  mats.exteriorDarkGlass.side = THREE.DoubleSide;
  mats.exteriorDarkGlass.color.setHex(0x132e35);
  const windows = new THREE.Mesh(wrap(glass), mats.exteriorDarkGlass);
  windows.renderOrder = 2;
  car.add(windows);

  shell.add(wrap([[-.18,.85],[-.11,.916],[.03,.948],[.24,.95]]));
  shell.add(wrap([[2.4,.938],[2.53,.928],[2.64,.897],[2.69,.845]]));
  for (const y of [-.19, 2.65]) {
    shell.add(extrudeHorizontalRing(1.64, 2.58, .723, null, null, null, y, .05, .015));
  }
  frame.add(extrudeHorizontalRing(1.78, 2.81, .79, null, null, null, -.05, .06));
  frame.add(extrudeHorizontalRing(1.76, 2.77, .77, null, null, null, 2.43, .06));
  for (const [y,s] of [[.27,.955],[.83,.997],[1.07,1.003],[2.36,.95]]) {
    frame.add(wrap([[y-.036,s],[y+.036,s]]));
  }
  for (const p of outline) {
    const door = Math.abs(p.y) < 1;
    if (Math.min(Math.abs(p.x), Math.abs(p.y)) > 0 && Math.abs(p.x) < 1.90 && Math.abs(p.y) < 3) continue;
    for (let i = 1; i < glass.length; i++) {
      const [y0,s0] = glass[i-1], [y1,s1] = glass[i];
      const delta = new THREE.Vector3((s1-s0)*p.x, y1-y0, (s1-s0)*p.y);
      const r = door ? .039 : .025;
      const strut = new THREE.CylinderGeometry(r,r,delta.length()+.01,6);
      strut.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize()));
      frame.add(strut.translate(p.x*(s0+s1)/2,(y0+y1)/2,p.y*(s0+s1)/2));
    }
  }
  addHorizontalRoundedTubeLoop(trim, 1.71, 2.72, .71, .84, .02);
  for (const side of [-1,1]) {
    frame.addBox(1.27, .105, .82, 0, 2.735, side*1.87);
    for (let j = -4; j <= 4; j++) trim.addBox(.045, .035, .73, j*.13, 2.795, side*1.87);
    trim.addBox(.054, .045, 4.04, side*1.13, 2.72, 0);
    const name = new THREE.Mesh(new THREE.PlaneGeometry(2.38,.225), mats.sideLivery);
    name.position.set(side*1.827,.12,0);
    name.rotation.y = side * Math.PI / 2;
    name.renderOrder = 1;
    car.add(name);
  }
  // Four splayed legs transfer the load from the carriage into the long roof.
  const hanger = new GeometryBucket();
  const legHeight = TRUNNION_Y - 2.76;
  for (const side of [-1,1]) {
    for (const end of [-1,1]) {
      const foot = new THREE.Vector3(side * .98, 2.76, end * 2.24);
      const head = new THREE.Vector3(side * .18, TRUNNION_Y, end * .46);
      const axis = head.clone().sub(foot);
      const spar = new THREE.BoxGeometry(.096, axis.length(), .143);
      spar.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0), axis.normalize()));
      const mid = foot.clone().lerp(head,.5);
      hanger.add(spar.translate(mid.x,mid.y,mid.z));
      hanger.addBox(.29,.125,.55,foot.x,foot.y,foot.z);
      trim.addCylinder(.086,.086,.20,10,head.x,head.y,head.z,0,0,Math.PI/2);
    }
    hanger.addBox(.05,legHeight,.05,0,TRUNNION_Y-legHeight/2,side*.21);
    hanger.addBox(.13,.2,1.57,side*.18,TRUNNION_Y,0);
  }
  for (let i=0; i<13; i++) hanger.addBox(.04,.036,.43,0,2.96+i*.31,0);
  const ivory = mats.scarletHull;
  ivory.color.setHex(0xfff7e1);
  for (const x of [-.94,.94]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(.086,.038,4.5), mats.ledDiffuser);
    strip.position.set(x,2.395,0);
    car.add(strip);
  }
  for (const mesh of [
    shell.buildMesh(ivory, 'Ivory roof and skirt'),
    frame.buildMesh(mats.anthraciteFrame, 'Bondinho frame'),
    trim.buildMesh(mats.satinStainless, 'Wraparound rails'),
    hanger.buildMesh(mats.hangerSteel, 'Suspension'),
  ]) if (mesh) car.add(mesh);
  return { car, bogie };
}

function buildArticulatedHanger(
  hangerB: GeometryBucket,
  steelB: GeometryBucket,
  scarletB: GeometryBucket,
  stainlessB: GeometryBucket,
  frameB: GeometryBucket,
  bowSign: 1 | -1,
): void {
  const bridgeX = bowSign * 0.14;
  hangerB.addBox(1.86, 0.16, 0.96, bridgeX, ROOF_DECK_Y + 0.09, 0);
  scarletB.addBox(1.76, 0.055, 1.0, bridgeX, ROOF_DECK_Y + 0.095, 0);

  const encOuterX = bowSign * 1.12;
  const encInnerX = -bowSign * 0.84;
  for (const [cx, cz] of [
    [encOuterX, -0.54],
    [encInnerX, -0.54],
    [encOuterX, 0.54],
    [encInnerX, 0.54],
  ]) {
    stainlessB.addCylinder(0.013, 0.013, 0.88, 8, cx, ROOF_DECK_Y + 0.46, cz);
  }
  stainlessB.addCylinder(0.015, 0.015, 1.96, 8, bridgeX, ROOF_DECK_Y + 0.9, -0.54, 0, 0, Math.PI / 2);
  stainlessB.addCylinder(0.015, 0.015, 1.96, 8, bridgeX, ROOF_DECK_Y + 0.9, 0.54, 0, 0, Math.PI / 2);
  stainlessB.addCylinder(0.015, 0.015, 1.08, 8, encOuterX, ROOF_DECK_Y + 0.9, 0, Math.PI / 2, 0, 0);
  stainlessB.addCylinder(0.015, 0.015, 1.08, 8, encInnerX, ROOF_DECK_Y + 0.9, 0, Math.PI / 2, 0, 0);

  const spine = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(bowSign * 0.62, ROOF_DECK_Y + 0.14, 0),
      new THREE.Vector3(bowSign * 0.98, 3.65, 0),
      new THREE.Vector3(bowSign * 1.14, 4.78, 0),
      new THREE.Vector3(bowSign * 0.92, 5.88, 0),
      new THREE.Vector3(bowSign * 0.34, 6.62, 0),
      new THREE.Vector3(0.0, TRUNNION_Y, 0),
    ],
    false,
    'centripetal',
  );

  const samples = 18;
  const leftEdge: THREE.Vector2[] = [];
  const rightEdge: THREE.Vector2[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const pt = spine.getPoint(t);
    const tan = spine.getTangent(t).normalize();
    const nx = -tan.y;
    const ny = tan.x;
    const halfThick = 0.088 + 0.028 * Math.sin(t * Math.PI) - 0.014 * t;
    leftEdge.push(new THREE.Vector2(pt.x + nx * halfThick, pt.y + ny * halfThick));
    rightEdge.push(new THREE.Vector2(pt.x - nx * halfThick, pt.y - ny * halfThick));
  }

  const sparShape = new THREE.Shape();
  sparShape.moveTo(leftEdge[0].x, leftEdge[0].y);
  for (let i = 1; i < leftEdge.length; i++) sparShape.lineTo(leftEdge[i].x, leftEdge[i].y);
  for (let i = rightEdge.length - 1; i >= 0; i--) sparShape.lineTo(rightEdge[i].x, rightEdge[i].y);
  sparShape.closePath();

  const sparDepth = 0.082;
  const sparTemplate = new THREE.ExtrudeGeometry(sparShape, {
    depth: sparDepth,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 1,
    curveSegments: 1,
  });
  for (const sz of [-0.32, 0.32]) {
    const sparGeo = sparTemplate.clone();
    sparGeo.translate(0, 0, sz - sparDepth * 0.5);
    hangerB.add(sparGeo);
  }
  sparTemplate.dispose();

  const buttressStart = new THREE.Vector3(-bowSign * 0.58, ROOF_DECK_Y + 0.16, 0);
  const buttressEnd = spine.getPoint(0.26);
  const bVec = new THREE.Vector3().subVectors(buttressEnd, buttressStart);
  const bLen = bVec.length();
  const bMid = new THREE.Vector3().addVectors(buttressStart, buttressEnd).multiplyScalar(0.5);
  const bAngleZ = Math.atan2(bVec.y, bVec.x) - Math.PI / 2;
  for (const sz of [-0.32, 0.32]) {
    hangerB.addBox(0.115, bLen, 0.072, bMid.x, bMid.y, sz, 0, 0, bAngleZ);
    steelB.addCylinder(0.068, 0.068, 0.125, 12, buttressStart.x, buttressStart.y + 0.02, sz, Math.PI / 2, 0, 0);
  }

  for (const t of [0.16, 0.32, 0.48, 0.64, 0.8, 0.92]) {
    const pt = spine.getPoint(t);
    const tan = spine.getTangent(t);
    const angZ = Math.atan2(tan.y, tan.x) - Math.PI / 2;
    hangerB.addCylinder(0.048, 0.048, 0.64, 10, pt.x, pt.y, 0, Math.PI / 2, 0, 0);
    hangerB.addBox(0.14, 0.18, 0.56, pt.x, pt.y, 0, 0, 0, angZ);
    for (const sz of [-0.375, 0.375]) {
      steelB.addCylinder(0.036, 0.036, 0.024, 10, pt.x, pt.y, sz, Math.PI / 2, 0, 0);
    }
  }

  for (const sz of [-0.14, 0.14]) {
    addHydraulicDamper(
      frameB,
      steelB,
      new THREE.Vector3(bowSign * 0.08, ROOF_DECK_Y + 0.18, sz),
      new THREE.Vector3(bowSign * 0.82, 3.55, sz),
      0.034,
      0.017,
    );
  }

  // Upper pendulum trunnion head at (0, TRUNNION_Y, 0) + pitch dampers to bogie
  hangerB.addCylinder(0.135, 0.135, 0.78, 16, 0, TRUNNION_Y, 0, Math.PI / 2, 0, 0);
  steelB.addCylinder(0.072, 0.072, 0.88, 14, 0, TRUNNION_Y, 0, Math.PI / 2, 0, 0);
  for (const sz of [-0.45, 0.45]) {
    steelB.addCylinder(0.095, 0.095, 0.03, 14, 0, TRUNNION_Y, sz, Math.PI / 2, 0, 0);
  }

  const cosP = Math.cos(CABLE_PITCH);
  const sinP = Math.sin(CABLE_PITCH);
  for (const sz of [-1, 1] as const) {
    const localY = 0.26;
    const localZ = sz * 0.92;
    const bogiePt = new THREE.Vector3(
      0,
      BOGIE_Y + localY * cosP + localZ * sinP,
      -localY * sinP + localZ * cosP,
    );
    addHydraulicDamper(frameB, steelB, new THREE.Vector3(bowSign * 0.22, 6.42, sz * 0.28), bogiePt, 0.036, 0.018);
  }
}

function addHydraulicDamper(
  cylinderB: GeometryBucket,
  pistonB: GeometryBucket,
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  barrelR: number,
  rodR: number,
): void {
  const dir = new THREE.Vector3().subVectors(p1, p0);
  const totalLen = dir.length();
  const unit = dir.clone().normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), unit);

  const barrelLen = totalLen * 0.56;
  const barrelMid = p0.clone().addScaledVector(unit, barrelLen * 0.5);
  const barrelGeo = new THREE.CylinderGeometry(barrelR, barrelR, barrelLen, 10);
  const mBarrel = new THREE.Matrix4().compose(barrelMid, quat, new THREE.Vector3(1, 1, 1));
  cylinderB.add(barrelGeo, mBarrel);

  const rodLen = totalLen * 0.54;
  const rodMid = p1.clone().addScaledVector(unit, -rodLen * 0.5);
  const rodGeo = new THREE.CylinderGeometry(rodR, rodR, rodLen, 8);
  const mRod = new THREE.Matrix4().compose(rodMid, quat, new THREE.Vector3(1, 1, 1));
  pistonB.add(rodGeo, mRod);

  // Spherical clevis end eyes
  for (const pt of [p0, p1]) {
    const eye = new THREE.SphereGeometry(barrelR * 0.9, 8, 6);
    eye.translate(pt.x, pt.y, pt.z);
    pistonB.add(eye);
  }
}

function buildBogie(mats: SharedMaterials): THREE.Group {
  const bogieGroup = new THREE.Group();
  bogieGroup.name = 'GaraventaTwinTrackBogie';
  bogieGroup.position.set(0, BOGIE_Y, 0);
  bogieGroup.rotation.x = -CABLE_PITCH;

  const chassisB = new GeometryBucket();
  const sheaveB = new GeometryBucket();
  const brakeB = new GeometryBucket();
  const darkB = new GeometryBucket();

  // Lathe profile for a precision machined grooved cableway roller sheave (Laufrolle)
  // Centered at local y = +0.112 so tread groove tangent rests at y = 0.000 (cable centerline)
  // and the side flanges extend around the cable.
  const wheelProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.038, -0.036),
    new THREE.Vector2(0.148, -0.036), // Outer flange
    new THREE.Vector2(0.148, -0.024),
    new THREE.Vector2(0.112, -0.015), // Machined cable tread groove
    new THREE.Vector2(0.112, 0.015),
    new THREE.Vector2(0.148, 0.024),
    new THREE.Vector2(0.148, 0.036), // Inner flange
    new THREE.Vector2(0.038, 0.036),
  ];
  // Build one template sheave geometry and reuse across all 16 rollers
  const wheelTemplate = new THREE.LatheGeometry(wheelProfile, 12);
  wheelTemplate.rotateZ(Math.PI / 2);

  // 8 wheels per side (16 total) arranged in 4 articulated 2-wheel rocker pairs
  const wheelZs = [-1.72, -1.26, -0.74, -0.28, 0.28, 0.74, 1.26, 1.72];
  const wheelCenterY = 0.112;

  for (const sx of [-1, 1] as const) {
    const trackX = sx * CABLE_HALF_X;

    for (const wz of wheelZs) {
      const wheelGeo = wheelTemplate.clone();
      wheelGeo.translate(trackX, wheelCenterY, wz);
      sheaveB.add(wheelGeo);

      // Machined steel axle pin & bearing end cap
      sheaveB.addCylinder(0.03, 0.03, 0.115, 8, trackX, wheelCenterY, wz, 0, 0, Math.PI / 2);
      darkB.addCylinder(0.022, 0.022, 0.125, 8, trackX, wheelCenterY, wz, 0, 0, Math.PI / 2);
    }

    // 4 primary 2-wheel rocker beams (Rollenwippen) per track side
    for (const [z0, z1] of [
      [-1.72, -1.26],
      [-0.74, -0.28],
      [0.28, 0.74],
      [1.26, 1.72],
    ]) {
      const zMid = (z0 + z1) * 0.5;
      const span = z1 - z0 + 0.12;
      for (const sideOff of [-0.056, 0.056]) {
        chassisB.addBox(0.018, 0.078, span, trackX + sideOff, wheelCenterY + 0.068, zMid);
      }
      // Primary rocker pivot boss
      sheaveB.addCylinder(0.032, 0.032, 0.15, 10, trackX, wheelCenterY + 0.115, zMid, 0, 0, Math.PI / 2);
    }

    // 2 secondary balance beams (Hauptwippen) uniting adjacent rocker pairs
    for (const [z0, z1] of [
      [-1.49, -0.51],
      [0.51, 1.49],
    ]) {
      const zMid = (z0 + z1) * 0.5;
      const span = z1 - z0 + 0.14;
      chassisB.addBox(0.115, 0.088, span, trackX, wheelCenterY + 0.175, zMid);
      sheaveB.addCylinder(0.04, 0.04, 0.165, 12, trackX, wheelCenterY + 0.225, zMid, 0, 0, Math.PI / 2);
    }

    // Main longitudinal structural bogie side-beam running above the secondary rockers
    chassisB.addBox(0.135, 0.115, 2.58, trackX, wheelCenterY + 0.295, 0);

    // Hydraulic track-rope emergency brake calipers (Tragseilbremse) hugging each cable at z = +/-1.00 m
    for (const bz of [-1.0, 1.0]) {
      darkB.addBox(0.15, 0.145, 0.2, trackX, 0.055, bz);
      // Signature Swiss safety-amber spring-loaded brake actuator canister
      brakeB.addCylinder(0.046, 0.046, 0.19, 12, trackX + sx * 0.07, 0.18, bz);
      sheaveB.addBox(0.06, 0.09, 0.16, trackX, 0.18, bz);
    }
  }

  // Heavy transverse steel cross-yokes uniting the left (-0.38) and right (+0.38) bogie side-beams
  const yokeY = wheelCenterY + 0.305;
  for (const yz of [-1.0, 0, 1.0]) {
    chassisB.addBox(CABLE_HALF_X * 2 + 0.16, 0.125, 0.16, 0, yokeY, yz);
  }
  // Central longitudinal haul-rope clamp spine & conical rope-socket fairings at x = 0
  chassisB.addBox(0.24, 0.14, 2.38, 0, yokeY - 0.04, 0);
  darkB.addBox(0.18, 0.12, 1.95, 0, 0.16, 0);
  for (const sz of [-1, 1] as const) {
    sheaveB.addCylinder(0.042, 0.075, 0.26, 12, 0, 0.16, sz * 1.12, (sz * Math.PI) / 2, 0, 0);
    // Rubber end-buffer bumpers on carriage extremities
    darkB.addCylinder(0.048, 0.048, 0.09, 10, 0, yokeY, sz * 1.24, Math.PI / 2, 0, 0);
  }

  // Transform cabin offset (0, TRUNNION_Y - BOGIE_Y, 0) into bogieGroup local space via rotateX(+CABLE_PITCH)
  const dY = TRUNNION_Y - BOGIE_Y; // -0.22 m
  const clevisLocalY = dY * Math.cos(CABLE_PITCH); // -0.1928 m
  const clevisLocalZ = dY * Math.sin(CABLE_PITCH); // -0.1060 m

  // Twin vertical forged steel clevis cheeks dropping from central cross-yoke down to the trunnion pin
  const cheekTopY = yokeY;
  const cheekMidY = (cheekTopY + clevisLocalY) * 0.5;
  const cheekH = cheekTopY - clevisLocalY + 0.1;
  for (const cx of [-0.145, 0.145]) {
    chassisB.addBox(0.056, cheekH, 0.26, cx, cheekMidY, clevisLocalZ);
    sheaveB.addCylinder(0.088, 0.088, 0.08, 16, cx, clevisLocalY, clevisLocalZ, 0, 0, Math.PI / 2);
  }
  // Main horizontal forged steel pivot trunnion pin spanning the clevis cheeks
  sheaveB.addCylinder(0.058, 0.058, 0.44, 16, 0, clevisLocalY, clevisLocalZ, 0, 0, Math.PI / 2);

  // Finalize batched bogie meshes
  wheelTemplate.dispose();
  const parts: Array<THREE.Mesh | null> = [
    chassisB.buildMesh(mats.hangerSteel, 'BogieCarriageFrame', true, true),
    sheaveB.buildMesh(mats.machinedSteel, 'BogieSheavesAndPins', true, true),
    brakeB.buildMesh(mats.safetyAccent, 'BogieTrackBrakeCanisters', true, true),
    darkB.buildMesh(mats.anthraciteFrame, 'BogieCalipersAndHardware', true, true),
  ];
  for (const p of parts) {
    if (p) bogieGroup.add(p);
  }

  return bogieGroup;
}

function getBogieInstance(mats: SharedMaterials, route?: Route): THREE.Group {
  if (route === 'tromso') {
    fjellheisenBogie ??= buildBogie(mats);
    fjellheisenBogie.name = 'Fjellheisen · Løpeverk';
    return fjellheisenBogie.clone(true);
  }
  if (!cachedBogieTemplate) {
    cachedBogieTemplate = buildBogie(mats);
  }
  return cachedBogieTemplate.clone(true);
}

// The lit roof strips bounce softly onto the paint and lettering. The
// templates are shared with subsequent rides; keep lighting on local copies.
function tramFinish(mats: PassengerMaterials | PassingMaterials, rio: boolean) {
  mats.scarletHull = mats.scarletHull.clone();
  mats.ledDiffuser = mats.ledDiffuser.clone();
  mats.acousticCeiling = mats.acousticCeiling.clone();
  mats.acousticCeiling.emissiveMap = mats.acousticCeiling.map;
  mats.acousticCeiling.emissive.setHex(0xffebcc);
  mats.acousticCeiling.emissiveIntensity = 0;
  mats.sideLivery = mats.sideLivery.clone();
  mats.boardingSideLivery = mats.boardingSideLivery.clone();
  mats.noseLivery = mats.noseLivery.clone();
  const decals = [mats.sideLivery, mats.boardingSideLivery, mats.noseLivery];
  for (const decal of decals) {
    decal.emissiveMap = decal.map;
    decal.emissiveIntensity = 0;
    decal.emissive.setHex(0xffefd8);
  }
  const lamp = new THREE.PointLight(0xffdfad, 0, 5.2);
  lamp.position.set(0, CEILING_Y + .04, 0);
  return {
    lamp,
    setLevel(level: number) {
      lamp.intensity = (rio ? 7.4 : 10.2) * level;
      if ('exteriorDarkGlass' in mats) {
        mats.exteriorDarkGlass.opacity = THREE.MathUtils.lerp(rio ? .44 : .58, .39, level);
        mats.exteriorDarkGlass.emissive.setHex(rio ? 0x825230 : 0x493021).multiplyScalar(level);
      }
      mats.acousticCeiling.emissiveIntensity = .42 * level;
      mats.scarletHull.emissive.setHex(rio ? 0x655045 : 0x7a0e04).multiplyScalar(level);
      mats.ledDiffuser.emissiveIntensity = .42 + .86 * level;
      for (const decal of decals) decal.emissiveIntensity = .52 * level;
    },
  };
}

function fjellheisenFinish(mats: PassengerMaterials | PassingMaterials) {
  mats.scarletHull.color.setHex(0xed2031);
  mats.anthraciteFrame = mats.anthraciteFrame.clone();
  mats.anthraciteFrame.color.setHex(0x161b21);
  mats.anthraciteFrame.metalness = .29;
  mats.hangerSteel = mats.hangerSteel.clone();
  mats.hangerSteel.color.setHex(0xcbd1d6);
  mats.hangerSteel.metalness = .32;
  if ('dadoComposite' in mats) mats.dadoComposite.color.setHex(0x535459);
  if ('exteriorDarkGlass' in mats) {
    const glass = mats.exteriorDarkGlass;
    glass.roughness = .13;
    glass.envMapIntensity = 2.8;
    glass.onBeforeCompile = shader => {
      const varying = 'varying vec3 panel;\nvarying vec2 seam;\n';
      shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        panel = position;
        seam = uv;
      `);
      shader.fragmentShader = varying + rime + shader.fragmentShader.replace('#include <opaque_fragment>', `
        float ice = frost(vec2(panel.x+panel.z, panel.y), 1.58*min(seam.x,1.-seam.x));
        float slant = pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
        outgoingLight += vec3(.22,.26,.33)*ice;
        diffuseColor.a = clamp(diffuseColor.a-.088+.42*ice+.27*slant,.26,.89);
        #include <opaque_fragment>
      `);
    };
  }
}

export function createPassengerCar(route: Route, light: THREE.IUniform<number>, sun: THREE.Vector3) {
  const materials = getPassengerMaterials(route);
  const lighting = route === 'wengen' ? undefined : tramFinish(materials, route === 'rio');
  if (route === 'rio') materials.scarletHull.color.setHex(0xfff7e1);
  if (route === 'tromso') fjellheisenFinish(materials);
  const cabin = buildPassengerCabin(materials, route, light, sun);
  if (lighting) cabin.car.add(lighting.lamp);
  return { ...cabin, lighting };
}

export function createPassingCar(route: Route) {
  const materials = getPassingMaterials(route);
  const lighting = route === 'wengen' ? undefined : tramFinish(materials, route === 'rio');
  if (route === 'tromso') fjellheisenFinish(materials);
  const cabin = route === 'rio' ? buildBondinho(materials) : buildPassingCabin(materials, route);
  if (lighting) cabin.car.add(lighting.lamp);
  return { ...cabin, lighting };
}
