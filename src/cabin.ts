import * as THREE from 'three';
import { cableSpacing as CABLE_HALF_X, hangerHeight as BOGIE_Y } from './lift';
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
  const railCoord = wallAxis === 'x' ? IN_W - 0.13 : IN_L - 0.13;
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
  interiorGlass: THREE.ShaderMaterial;
  passengerExteriorGlass: THREE.MeshPhysicalMaterial;
  routePlaque: THREE.MeshStandardMaterial;
  intercomPanel: THREE.MeshStandardMaterial;
  doorDecal: THREE.MeshBasicMaterial;
  statusGreenLed: THREE.MeshBasicMaterial;
}

interface PassingMaterials extends SharedMaterials, LiveryMaterials {
  exteriorDarkGlass: THREE.MeshPhysicalMaterial;
}

let cachedSharedMats: SharedMaterials | null = null;
const cachedLiveryMats = new Map<string, LiveryMaterials>();
let cachedBogieTemplate: THREE.Group | null = null;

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

function getLiveryMaterials(carNumber: 1 | 2, city: boolean): LiveryMaterials {
  const key = `${city}:${carNumber}`;
  const existing = cachedLiveryMats.get(key);
  if (existing) return existing;
  const tex = getLiveryTextures(carNumber, city);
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

// Subtle view-dependent reflection of the cabin interior and opposite sky without extra passes.
function glazing(city: boolean, blueHour: THREE.IUniform<boolean>, leafOffset = new THREE.Vector3()) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uLeafOffset: { value: leafOffset }, blueHour,
    },
    vertexShader: `
      uniform vec3 uLeafOffset;
      varying vec3 vLocal, vPane, vInward, vSight, vWorldSight, vWorldNormal;
      void main() {
        vLocal = position;
        vPane = position + uLeafOffset;
        vInward = normal;
        mat3 rot = mat3(modelMatrix);
        vec3 worldPos = (modelMatrix * vec4(position, 1.)).xyz;
        vWorldSight = worldPos - cameraPosition;
        vSight = vWorldSight * rot;
        vWorldNormal = rot * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      const vec3 sunDir = normalize(vec3(${city ? '-.86, .68, -.42' : '9., 11., 5.'}));
      uniform bool blueHour;
      varying vec3 vLocal, vPane, vInward, vSight, vWorldSight, vWorldNormal;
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

        // Opposite wall openings, pillars, door stiles, sill bead and brushed handrail.
        float winBand = smoothstep(.64, .70, hit.y) * (1. - smoothstep(2.30, 2.36, hit.y));
        float endOpen = 1. - smoothstep(1.50, 1.58, abs(hit.x));
        float sideOpen = (1. - smoothstep(2.50, 2.58, abs(hit.z)))
          * smoothstep(.045, .105, abs(abs(hit.z) - .90))
          * smoothstep(.022, .062, abs(hit.z));
        float oppWindow = (1. - hitY) * winBand * mix(endOpen, sideOpen, hitX);
        float handrail = (1. - hitY) * (1. - smoothstep(.012, .036, abs(hit.y - .85)));
        float sillBead = (1. - hitY) * (1. - smoothstep(.010, .032, abs(hit.y - .64)))
          * (1. - hitX * (1. - smoothstep(.80, .86, abs(hit.z))));

        // Reflected sky & horizon through opposite windows using world-space sun alignment.
        vec3 outsideRefl = mix(vec3(.30, .35, .33), vec3(.86, .89, .91), smoothstep(-.16, .04, wRay.y));
        outsideRefl = mix(outsideRefl, vec3(.56, .73, .91), smoothstep(.04, .48, wRay.y));
        outsideRefl += vec3(1., .95, .85) * (.38 * pow(max(dot(wRay, sunDir), 0.), 10.));
        if (blueHour) outsideRefl = mix(vec3(.09,.11,.18),vec3(.22,.29,.5),smoothstep(-.13,.27,wRay.y));

        // Acoustic ceiling cassettes & warm overhead linear LED strips (x = +/-1.06, |z| < 2.31).
        float ledBand = (1. - smoothstep(.022, .075, abs(abs(hit.x) - 1.06)))
          * (1. - smoothstep(2.24, 2.36, abs(hit.z)));
        float ceilRib = 1. - smoothstep(.018, .05, abs(mod(hit.z + .45, .9) - .45));
        vec3 ceilCol = mix(vec3(.42, .44, .46), vec3(.22, .24, .26), ceilRib * .45);
        ceilCol = mix(ceilCol, vec3(1., .97, .90), ledBand * .88);

        vec3 wallCol = mix(vec3(.13, .15, .17), outsideRefl, oppWindow);
        wallCol = mix(wallCol, vec3(.54, .50, .46), sillBead * .48);
        wallCol = mix(wallCol, vec3(.84, .86, .88), handrail * .72);
        vec3 refl = mix(wallCol, ceilCol, hitCeil);
        refl = mix(refl, vec3(.09, .10, .11), hitFloor);
        refl = mix(refl, refl * vec3(.95, .99, 1.), .30);

        float grazing = 1. - ndv;
        float fresnel = .010 + .185 * pow(grazing, 3.5);
        float luma = clamp(dot(refl, vec3(.299, .587, .114)), 0., 1.);
        float sunGlint = pow(max(dot(wRay, sunDir), 0.), 42.) * (.18 + .82 * grazing) * oppWindow;
        if (blueHour) sunGlint = 0.;
        refl += vec3(1., .96, .88) * (sunGlint * .35);

        // Uniform metric edge darkening behind the 3D EPDM gaskets (works identically on doors & fixed panes).
        float dy = min(vLocal.y - .675, 2.33 - vLocal.y);
        float az = abs(vLocal.z);
        float dxX = mix(min(az - .054, .794 - az), min(az - .96, 2.54 - az), step(.90, az));
        float dx = mix(1.54 - abs(vLocal.x), dxX, step(.5, abs(n.x)));
        float edge = 1. - smoothstep(.006, .028, min(dx, dy));

        float reflAlpha = fresnel * (.35 + .65 * smoothstep(.10, .82, luma)) + sunGlint * .04;
        if (blueHour) reflAlpha += hitCeil*ledBand*.105+handrail*.022;
        vec3 finalCol = mix(refl, vec3(.045, .052, .058), edge);
        float finalAlpha = max(reflAlpha * (1. - .65 * edge), .30 * edge);
        gl_FragColor = vec4(finalCol, clamp(finalAlpha, 0., .34));
      }`,
  });
}

function getPassengerMaterials(city: boolean, blueHour: THREE.IUniform<boolean>): PassengerMaterials {
  const shared = getSharedMaterials();
  const sTex = getSharedTextures();
  const iTex = getInteriorTextures(city);
  const livery = getLiveryMaterials(1, city);
  return {
    ...shared,
    ...livery,
    dadoComposite: new THREE.MeshStandardMaterial({
      color: city ? 0x254457 : 0x393e45,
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
    interiorGlass: glazing(city, blueHour),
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
    statusGreenLed: new THREE.MeshBasicMaterial({
      color: 0x52c878,
    }),
  };
}

function getPassingMaterials(city: boolean): PassingMaterials {
  const shared = getSharedMaterials();
  const livery = getLiveryMaterials(2, city);
  return {
    ...shared,
    ...livery,
    exteriorDarkGlass: new THREE.MeshPhysicalMaterial({
      color: 0x23313d,
      transparent: true,
      opacity: city ? 0.58 : 0.72,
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

function addRoofCrownAndBalcony(
  root: THREE.Group,
  mats: SharedMaterials,
  scarletB: GeometryBucket,
  frameB: GeometryBucket,
  stainlessB: GeometryBucket,
  steelB: GeometryBucket,
  accentB: GeometryBucket,
  balconyGlassB: GeometryBucket,
  bowSign: 1 | -1,
  city: boolean,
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

  if (city) {
    // The city tram has an enclosed services roof, not the Swiss sun deck.
    frameB.addBox(3.38, .145, 5.34, 0, 2.71, 0);
    for (const side of [-1, 1]) {
      steelB.addBox(1.64, .27, 1.04, 0, 2.89, side * 1.8);
      for (let i = -6; i <= 6; i++) {
        frameB.addBox(.065, .03, .79, i * .113, 3.035, side * 1.8);
      }
      stainlessB.addBox(.045, .055, 5.22, side * 1.62, 2.82, 0);
    }
    return;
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
}

// ── MOVING BI-PARTING DOOR LEAF FOR PLAYER SIDE (-X) ──
function buildMovingDoorLeaf(
  mats: PassengerMaterials,
  leafSign: 1 | -1,
  innerGlass: THREE.Material = mats.interiorGlass,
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
function buildPassengerCabin(mats: PassengerMaterials, city: boolean, blueHour: THREE.IUniform<boolean>) {
  const root = new THREE.Group();
  root.name = city ? 'EastRiverPassenger' : 'WengenCabinPassenger';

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

    // Interior recessed sliding-door drive header box + green lock status LED
    frameB.addBox(0.088, 0.125, DOOR_HALF_Z * 2.18, sx * (IN_W - 0.008), 2.408, 0);
    stainlessB.addBox(0.008, 0.042, DOOR_HALF_Z * 1.98, sx * (IN_W - 0.053), 2.408, 0);
    frameB.addCylinder(0.014, 0.014, 0.01, 10, sx * (IN_W - 0.054), 2.408, 0, 0, 0, Math.PI / 2);
    statusLedB.addCylinder(0.008, 0.008, 0.012, 8, sx * (IN_W - 0.056), 2.408, 0, 0, 0, Math.PI / 2);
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
  const railW = IN_W - 0.13;
  const railL = IN_L - 0.13;
  addHorizontalRoundedTubeLoop(stainlessB, railW, railL, 0.095, HANDRAIL_Y, 0.016, 10, 6, true, DOOR_HALF_Z);
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const zEnd = sz * (DOOR_HALF_Z + 0.04);
      warmB.addCylinder(0.015, 0.015, 0.135, 8, sx * (railW + 0.068), HANDRAIL_Y, zEnd, 0, 0, Math.PI / 2);
      warmB.addCylinder(0.024, 0.024, 0.01, 10, sx * (IN_W - 0.002), HANDRAIL_Y, zEnd, 0, 0, Math.PI / 2);
      const cap = new THREE.SphereGeometry(0.017, 8, 6);
      cap.translate(sx * railW, HANDRAIL_Y, zEnd);
      stainlessB.add(cap);
    }
  }
  for (const sz of [-1, 1] as const) {
    for (const xPos of [-1.25, -0.42, 0.42, 1.25]) addRailStandoffMount(warmB, stainlessB, 'z', sz, xPos, HANDRAIL_Y);
  }
  for (const sx of [-1, 1] as const) {
    for (const zPos of [-2.22, -1.35, 1.35, 2.22]) addRailStandoffMount(warmB, stainlessB, 'x', sx, zPos, HANDRAIL_Y);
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

  // 11. Shared Roof Crown, Royal Ride Rooftop Balcony, Mirrored Swan-Neck Hanger (+X bow) & Bogie
  addRoofCrownAndBalcony(root, mats, scarletB, frameB, stainlessB, steelB, accentB, balconyGlassB, 1, city);
  buildArticulatedHanger(hangerB, steelB, scarletB, stainlessB, frameB, 1);
  const bogie = getBogieInstance(mats);
  root.add(bogie);

  // 12. Moving -X Bi-Parting Plug-Sliding Doors
  const doorNegOffset = new THREE.Vector3();
  const doorPosOffset = new THREE.Vector3();
  const doorNegZ = buildMovingDoorLeaf(mats, -1, glazing(city, blueHour, doorNegOffset));
  const doorPosZ = buildMovingDoorLeaf(mats, 1, glazing(city, blueHour, doorPosOffset));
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
    statusLedB.buildMesh(mats.statusGreenLed, 'InteriorDoorStatusLEDs', false, false),
    headLampB.buildMesh(mats.headlampWarm, 'ExteriorHeadlamps', false, false),
    tailLampB.buildMesh(mats.tailLampRed, 'ExteriorTailMarkers', false, false),
    innerGlassB.buildMesh(mats.interiorGlass, 'InteriorPanoramicGlass', false, false, 2),
    outerGlassB.buildMesh(mats.passengerExteriorGlass, 'PassengerExteriorGlass', false, false, 2),
    balconyGlassB.buildMesh(mats.balconyClearGlass, 'ExteriorBalconyWindscreens', false, false, 3),
  ];
  for (const m of meshes) {
    if (m) root.add(m);
  }

  return {
    car: root,
    bogie,
    setDoorOpening(fraction: number) {
      const x = -DOOR_PLUG_X * THREE.MathUtils.smoothstep(fraction, 0, .18);
      const z = DOOR_SLIDE_Z * THREE.MathUtils.smoothstep(fraction, .18, 1);
      doorNegZ.position.set(x, 0, -z);
      doorPosZ.position.set(x, 0, z);
      doorNegOffset.set(x, 0, -z);
      doorPosOffset.set(x, 0, z);
    },
  };
}

// ── PASSING HERO CABIN #2 (Seen From Outside) ──
function buildPassingCabin(mats: PassingMaterials, city: boolean) {
  const root = new THREE.Group();
  root.name = city ? 'EastRiverExterior' : 'WengenCabinExterior';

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

  // Shared roof crown, Royal Ride balcony, swan-neck hanger (-X bow) & cached bogie
  addRoofCrownAndBalcony(root, mats, scarletB, frameB, stainlessB, steelB, accentB, balconyGlassB, -1, city);
  buildArticulatedHanger(hangerB, steelB, scarletB, stainlessB, frameB, -1);

  const bogie = getBogieInstance(mats);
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

function getBogieInstance(mats: SharedMaterials): THREE.Group {
  if (!cachedBogieTemplate) {
    cachedBogieTemplate = buildBogie(mats);
  }
  return cachedBogieTemplate.clone(true);
}

// The lit roof strips bounce softly onto the paint and lettering. The
// templates are shared with subsequent rides; keep lighting on local copies.
function tramFinish(mats: PassengerMaterials | PassingMaterials) {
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
    setEvening(evening: boolean) {
      lamp.intensity = evening ? 10.2 : 0;
      if ('exteriorDarkGlass' in mats) {
        mats.exteriorDarkGlass.opacity = evening ? .39 : .58;
        mats.exteriorDarkGlass.emissive.setHex(evening ? 0x493021 : 0);
      }
      mats.acousticCeiling.emissiveIntensity = evening ? .42 : 0;
      mats.scarletHull.emissive.setHex(evening ? 0x7a0e04 : 0);
      mats.ledDiffuser.emissiveIntensity = evening ? 1.28 : .42;
      for (const decal of decals) decal.emissiveIntensity = evening ? .52 : 0;
    },
  };
}

export function createPassengerCar(city: boolean, blueHour: THREE.IUniform<boolean>) {
  const materials = getPassengerMaterials(city, blueHour);
  const lighting = city ? tramFinish(materials) : undefined;
  const cabin = buildPassengerCabin(materials, city, blueHour);
  if (lighting) cabin.car.add(lighting.lamp);
  return { ...cabin, lighting };
}

export function createPassingCar(city: boolean) {
  const materials = getPassingMaterials(city);
  const lighting = city ? tramFinish(materials) : undefined;
  const cabin = buildPassingCabin(materials, city);
  if (lighting) cabin.car.add(lighting.lamp);
  return { ...cabin, lighting };
}
