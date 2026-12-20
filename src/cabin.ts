import * as THREE from 'three';
import { cableSpacing as CABLE_HALF_X, hangerHeight as BOGIE_Y } from './lift';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  getExteriorTextures,
  getInteriorTextures,
  getSharedTextures,
} from './cabinTextures';

// Metres from the floor centre, +Y up and +Z uphill.
const HALF_W = 1.9; // Outer width = 3.80 m
const HALF_L = 2.9; // Outer length = 5.80 m
const WALL_T = 0.1; // Wall structural thickness
const IN_W = HALF_W - WALL_T; // 1.80 m inner wall face
const IN_L = HALF_L - WALL_T; // 2.80 m inner end face
const OUTER_R = 0.24; // Aerodynamic rounded exterior corner radius
const INNER_R = OUTER_R - WALL_T; // 0.14 m interior corner radius

const CEILING_Y = 2.55; // Interior finished ceiling plane
const ROOF_DECK_Y = 2.66; // Exterior Royal Ride balcony deck height
const SILL_Y = 0.64; // Low panoramic sill top
const GLASS_BOT_Y = 0.675; // Clear glazing bottom inside rubber gasket
const GLASS_TOP_Y = 2.33; // Clear glazing top inside rubber gasket
const HANDRAIL_Y = 0.85; // Slim brushed stainless handrail centerline

// Window & door structural spans
const END_WIN_HALF_X = 1.54; // 3.08 m unobstructed central picture window across -Z and +Z
const DOOR_HALF_Z = 0.84; // 1.68 m bi-parting panoramic door opening along +/-X
const JAMB_OUTER_Z = 0.96; // 12 cm slender door-jamb structural pillars
const SIDE_WIN_OUTER_Z = 2.54; // 1.58 m flanking panoramic side windows

const CABLE_PITCH = Math.atan(.59);
const TRUNNION_Y = BOGIE_Y - .22;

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
}

interface InteriorMaterials extends SharedMaterials {
  dadoComposite: THREE.MeshStandardMaterial;
  warmBrushedMount: THREE.MeshStandardMaterial;
  floorRubber: THREE.MeshStandardMaterial;
  interiorGlass: THREE.MeshBasicMaterial;
  routePlaque: THREE.MeshStandardMaterial;
  intercomPanel: THREE.MeshStandardMaterial;
  doorDecal: THREE.MeshBasicMaterial;
  statusGreenLed: THREE.MeshBasicMaterial;
}

interface ExteriorMaterials extends SharedMaterials {
  exteriorDarkGlass: THREE.MeshPhysicalMaterial;
  balconyClearGlass: THREE.MeshPhysicalMaterial;
  sideLivery: THREE.MeshStandardMaterial;
  noseLivery: THREE.MeshStandardMaterial;
  roofDeck: THREE.MeshStandardMaterial;
  hangerSteel: THREE.MeshStandardMaterial;
  machinedSteel: THREE.MeshStandardMaterial;
  safetyAccent: THREE.MeshStandardMaterial;
  headlampWarm: THREE.MeshStandardMaterial;
  tailLampRed: THREE.MeshStandardMaterial;
}

let cachedSharedMats: SharedMaterials | null = null;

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
  };
  return cachedSharedMats;
}

function getInteriorMaterials(): InteriorMaterials {
  const shared = getSharedMaterials();
  const sTex = getSharedTextures();
  const iTex = getInteriorTextures();
  return {
    ...shared,
    dadoComposite: new THREE.MeshStandardMaterial({
      color: 0x393e45,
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
    interiorGlass: new THREE.MeshBasicMaterial({
      map: iTex.interiorGlassColor,
      alphaMap: iTex.interiorGlassAlpha,
      transparent: true,
      depthWrite: false,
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

function getExteriorMaterials(): ExteriorMaterials {
  const shared = getSharedMaterials();
  const sTex = getSharedTextures();
  const eTex = getExteriorTextures();
  return {
    ...shared,
    exteriorDarkGlass: new THREE.MeshPhysicalMaterial({
      color: 0x23313d,
      transparent: true,
      opacity: 0.72,
      roughness: 0.07,
      metalness: 0.08,
      clearcoat: 0.65,
      clearcoatRoughness: 0.08,
      reflectivity: 0.95,
      envMapIntensity: 2,
      depthWrite: false,
      side: THREE.FrontSide,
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
    sideLivery: new THREE.MeshStandardMaterial({
      map: eTex.exteriorSideLivery,
      transparent: true,
      roughness: 0.35,
      metalness: 0.08,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    noseLivery: new THREE.MeshStandardMaterial({
      map: eTex.exteriorNoseLivery,
      transparent: true,
      roughness: 0.35,
      metalness: 0.08,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    roofDeck: new THREE.MeshStandardMaterial({
      map: eTex.roofDeckColor,
      bumpMap: eTex.roofDeckBump,
      bumpScale: 0.01,
      roughness: 0.78,
      metalness: 0.32,
      envMapIntensity: 0.65,
    }),
    hangerSteel: new THREE.MeshStandardMaterial({
      color: 0x4b525b,
      metalness: 0.68,
      roughness: 0.4,
      roughnessMap: sTex.brushedMetalRoughness,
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
}

function buildInteriorCabin(mats: InteriorMaterials): THREE.Group {
  const root = new THREE.Group();
  root.name = 'WengenCabinInterior';

  const frameB = new GeometryBucket();
  const dadoB = new GeometryBucket();
  const scarletB = new GeometryBucket();
  const rubberB = new GeometryBucket();
  const stainlessB = new GeometryBucket();
  const warmB = new GeometryBucket();
  const ledB = new GeometryBucket();
  const statusLedB = new GeometryBucket();
  const glassB = new GeometryBucket();

  // 1. Tactile Studded Alpine Rubber Floor (y = 0.000 top surface)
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

  // Subtle recessed brushed stainless perimeter baseboard cove (y = 0.001..0.088)
  stainlessB.add(
    extrudeHorizontalRing(
      IN_W + 0.006,
      IN_L + 0.006,
      INNER_R,
      IN_W - 0.018,
      IN_L - 0.018,
      INNER_R - 0.016,
      0.001,
      0.086,
      0,
      6,
    ),
  );

  // Recessed floor sliding-door threshold grates & track slots along +/-X doors
  for (const sx of [-1, 1] as const) {
    // Brushed aluminum threshold tread plate (3 mm proud, zero z-fighting)
    stainlessB.addBox(0.085, 0.004, DOOR_HALF_Z * 2, sx * (IN_W - 0.048), 0.002, 0);
    // Machined traction ribs on threshold plate
    for (let i = -3; i <= 3; i++) {
      frameB.addBox(0.004, 0.002, DOOR_HALF_Z * 1.92, sx * (IN_W - 0.048 + i * 0.01), 0.0045, 0);
    }
    // Dark recessed door-runner guide slot right against the door bottom
    rubberB.addBox(0.018, 0.005, DOOR_HALF_Z * 2.02, sx * (IN_W + 0.008), 0.003, 0);
  }

  // Subtle flush stainless inspection hatch trim ring on floor (perimeter strips only, zero coplanar overlap)
  const hW = 0.56;
  const hZ = 0.52;
  const hT = 0.014;
  stainlessB.addBox(hW, 0.002, hT, 0, 0.0012, hZ * 0.5);
  stainlessB.addBox(hW, 0.002, hT, 0, 0.0012, -hZ * 0.5);
  stainlessB.addBox(hT, 0.002, hZ - hT, hW * 0.5 - hT * 0.5, 0.0012, 0);
  stainlessB.addBox(hT, 0.002, hZ - hT, -hW * 0.5 + hT * 0.5, 0.0012, 0);

  // 2. Lower Wall Architecture (y = 0.086..0.620)
  // Outer scarlet aluminum protective shell (casts sunlight shadows & frames outer window edges cleanly)
  scarletB.add(
    extrudeHorizontalRing(
      HALF_W,
      HALF_L,
      OUTER_R,
      HALF_W - 0.045,
      HALF_L - 0.045,
      OUTER_R - 0.045,
      -0.08,
      0.705,
      0.008,
      10,
    ),
  );

  // Interior sculpted warm-charcoal composite dado panels (split into lower & upper with shadow reveal at y=0.33)
  dadoB.add(
    extrudeHorizontalRing(
      HALF_W - 0.044,
      HALF_L - 0.044,
      OUTER_R - 0.044,
      IN_W,
      IN_L,
      INNER_R,
      0.086,
      0.236,
      0,
      6,
    ),
  );
  // Crisp horizontal anodized shadow-gap reveal channel at y = 0.322..0.342
  frameB.add(
    extrudeHorizontalRing(
      HALF_W - 0.044,
      HALF_L - 0.044,
      OUTER_R - 0.044,
      IN_W + 0.012,
      IN_L + 0.012,
      INNER_R + 0.01,
      0.322,
      0.022,
      0,
      6,
    ),
  );
  // Upper interior dado band (y = 0.344..0.618)
  dadoB.add(
    extrudeHorizontalRing(
      HALF_W - 0.044,
      HALF_L - 0.044,
      OUTER_R - 0.044,
      IN_W,
      IN_L,
      INNER_R,
      0.344,
      0.274,
      0,
      6,
    ),
  );

  // Recessed floor-level stainless heater/ventilation slot grilles on ends & flanking side walls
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

  // 3. Low Contoured Extruded Window Sill Ledge (y = 0.618..0.654)
  frameB.add(
    extrudeHorizontalRing(
      HALF_W + 0.006,
      HALF_L + 0.006,
      OUTER_R + 0.004,
      IN_W - 0.058,
      IN_L - 0.058,
      INNER_R - 0.032,
      0.618,
      0.036,
      0.007,
      10,
    ),
  );
  // Subtle warm brushed aluminum accent bead along inner sill nose (no bevel needed on 8 mm trim)
  warmB.add(
    extrudeHorizontalRing(
      IN_W - 0.048,
      IN_L - 0.048,
      INNER_R - 0.026,
      IN_W - 0.06,
      IN_L - 0.06,
      INNER_R - 0.034,
      0.631,
      0.008,
      0,
      6,
    ),
  );

  // 4. Structural Corner Pillars, Side Door-Jamb Pillars & Bi-Parting Door Frames (y = 0.64..2.38)
  const corners: Array<[1 | -1, 1 | -1]> = [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ];
  for (const [qx, qz] of corners) {
    frameB.add(createCornerPillarGeometry(qx, qz, SILL_Y, 2.38));
    // Exterior scarlet trim strip wrapping outer corner edge cleanly
    scarletB.add(
      createCornerPillarGeometry(
        qx,
        qz,
        SILL_Y,
        2.38,
        HALF_W + 0.002,
        HALF_L + 0.002,
        OUTER_R + 0.002,
        HALF_W - 0.022,
        HALF_L - 0.022,
        OUTER_R - 0.022,
        END_WIN_HALF_X + 0.06,
        SIDE_WIN_OUTER_Z + 0.06,
      ),
    );
  }

  // Slender side door-jamb structural pillars (at z = +/-0.90, width 0.12 m)
  const jambZ = (DOOR_HALF_Z + JAMB_OUTER_Z) * 0.5;
  const jambW = JAMB_OUTER_Z - DOOR_HALF_Z;
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      // Main dark anodized aluminum extrusion
      frameB.addBox(WALL_T, 2.38 - SILL_Y, jambW, sx * (IN_W + WALL_T * 0.5), (SILL_Y + 2.38) * 0.5, sz * jambZ);
      // Chamfered inner satin face trim strip
      frameB.addBox(
        0.012,
        2.38 - SILL_Y,
        jambW - 0.02,
        sx * (IN_W - 0.005),
        (SILL_Y + 2.38) * 0.5,
        sz * jambZ,
      );
      // Lower jamb vertical continuation down to floor baseboard framing the doorway
      frameB.addBox(
        0.014,
        SILL_Y - 0.086,
        0.04,
        sx * (IN_W - 0.006),
        (SILL_Y + 0.086) * 0.5,
        sz * (DOOR_HALF_Z + 0.02),
      );
    }

    // Bi-parting panoramic sliding door frames (z in [-0.84, +0.84])
    // Door inner recessed outer vertical stiles + top/bottom horizontal rails
    for (const leafSign of [-1, 1] as const) {
      const outerStileZ = leafSign * (DOOR_HALF_Z - 0.022);
      const innerStileZ = leafSign * 0.036;
      const leafCenterZ = leafSign * (DOOR_HALF_Z * 0.5 + 0.008);
      const leafSpan = DOOR_HALF_Z - 0.03;

      // Vertical anodized aluminum door stiles (recessed cleanly at wall centerline)
      frameB.addBox(0.056, GLASS_TOP_Y - 0.02, 0.042, sx * (IN_W + 0.048), (GLASS_TOP_Y + 0.02) * 0.5, outerStileZ);
      frameB.addBox(0.056, GLASS_TOP_Y - 0.02, 0.034, sx * (IN_W + 0.048), (GLASS_TOP_Y + 0.02) * 0.5, innerStileZ);
      // Door bottom & mid rail (keeps lower door panel sleek & continuous with sill height)
      frameB.addBox(0.054, 0.044, leafSpan, sx * (IN_W + 0.048), GLASS_BOT_Y - 0.02, leafCenterZ);
      frameB.addBox(0.054, 0.04, leafSpan, sx * (IN_W + 0.048), GLASS_TOP_Y + 0.016, leafCenterZ);

      const barLen = DOOR_HALF_Z - 0.16;
      const barCenterZ = leafSign * (DOOR_HALF_Z * 0.5 + 0.02);
      stainlessB.addCylinder(
        0.015,
        0.015,
        barLen,
        12,
        sx * (IN_W - 0.085),
        HANDRAIL_Y,
        barCenterZ,
        Math.PI / 2,
        0,
        0,
      );
      // Warm brushed end-returns anchoring each door bar neatly into the door stiles
      for (const endZ of [barCenterZ - barLen * 0.48, barCenterZ + barLen * 0.48]) {
        warmB.addCylinder(
          0.014,
          0.014,
          0.11,
          10,
          sx * (IN_W - 0.032),
          HANDRAIL_Y,
          endZ,
          0,
          0,
          Math.PI / 2,
        );
        warmB.addCylinder(
          0.022,
          0.022,
          0.01,
          12,
          sx * (IN_W + 0.018),
          HANDRAIL_Y,
          endZ,
          0,
          0,
          Math.PI / 2,
        );
      }
    }

    // Soft double-lip rounded matte black EPDM finger-guard meeting seal right at z = 0
    rubberB.addCylinder(0.016, 0.016, GLASS_TOP_Y - 0.03, 8, sx * (IN_W + 0.036), (GLASS_TOP_Y + 0.03) * 0.5, -0.011);
    rubberB.addCylinder(0.016, 0.016, GLASS_TOP_Y - 0.03, 8, sx * (IN_W + 0.036), (GLASS_TOP_Y + 0.03) * 0.5, 0.011);
    rubberB.addBox(0.038, GLASS_TOP_Y - 0.03, 0.022, sx * (IN_W + 0.056), (GLASS_TOP_Y + 0.03) * 0.5, 0);
    // Subtle vertical anodized door-meeting seam on lower interior dado so sliding leaves read floor-to-ceiling
    rubberB.addBox(0.012, SILL_Y - 0.086, 0.018, sx * (IN_W - 0.005), (SILL_Y + 0.086) * 0.5, 0);

    // Overhead recessed sliding-door drive mechanism track header box (y = 2.34..2.47)
    frameB.addBox(0.088, 0.125, DOOR_HALF_Z * 2.18, sx * (IN_W - 0.008), 2.408, 0);
    // Brushed aluminum service access trim band across track header
    stainlessB.addBox(0.008, 0.042, DOOR_HALF_Z * 1.98, sx * (IN_W - 0.053), 2.408, 0);
    frameB.addCylinder(0.014, 0.014, 0.01, 10, sx * (IN_W - 0.054), 2.408, 0, 0, 0, Math.PI / 2);
    statusLedB.addCylinder(0.008, 0.008, 0.012, 8, sx * (IN_W - 0.056), 2.408, 0, 0, 0, Math.PI / 2);
  }

  // Window gaskets
  // Rear (-Z) and Front (+Z) grand unobstructed panoramic picture windows
  for (const sz of [-1, 1] as const) {
    addWindowRubberGasket(
      rubberB,
      'z',
      sz * (IN_L + 0.032),
      -END_WIN_HALF_X,
      END_WIN_HALF_X,
      GLASS_BOT_Y - 0.01,
      GLASS_TOP_Y + 0.01,
      0.017,
      0.05,
    );
  }
  // Side (-X and +X) aft, forward, and dual sliding-door windows
  for (const sx of [-1, 1] as const) {
    // Aft side panoramic window
    addWindowRubberGasket(
      rubberB,
      'x',
      sx * (IN_W + 0.032),
      -SIDE_WIN_OUTER_Z,
      -JAMB_OUTER_Z,
      GLASS_BOT_Y - 0.01,
      GLASS_TOP_Y + 0.01,
      0.017,
      0.05,
    );
    // Forward side panoramic window
    addWindowRubberGasket(
      rubberB,
      'x',
      sx * (IN_W + 0.032),
      JAMB_OUTER_Z,
      SIDE_WIN_OUTER_Z,
      GLASS_BOT_Y - 0.01,
      GLASS_TOP_Y + 0.01,
      0.017,
      0.05,
    );
    // Dual door glass gaskets
    for (const leafSign of [-1, 1] as const) {
      const zMin = leafSign < 0 ? -DOOR_HALF_Z + 0.045 : 0.055;
      const zMax = leafSign < 0 ? -0.055 : DOOR_HALF_Z - 0.045;
      addWindowRubberGasket(
        rubberB,
        'x',
        sx * (IN_W + 0.036),
        zMin,
        zMax,
        GLASS_BOT_Y,
        GLASS_TOP_Y - 0.008,
        0.014,
        0.04,
      );
    }
  }

  // 6. Continuous Slim Brushed Stainless Perimeter Handrail (y = 0.85 m) + Warm Brushed Mounts
  const railW = IN_W - 0.13; // 1.67 m (15 cm outside walkable 1.52 m!)
  const railL = IN_L - 0.13; // 2.67 m (19 cm outside walkable 2.48 m!)
  const railCornerR = 0.095;
  addHorizontalRoundedTubeLoop(
    stainlessB,
    railW,
    railL,
    railCornerR,
    HANDRAIL_Y,
    0.016,
    12,
    8,
    true,
    DOOR_HALF_Z,
  );

  // Polished end-return elbows tying side handrails into door-jamb pillars at z = +/-0.88
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const zEnd = sz * (DOOR_HALF_Z + 0.04);
      warmB.addCylinder(0.015, 0.015, 0.135, 10, sx * (railW + 0.068), HANDRAIL_Y, zEnd, 0, 0, Math.PI / 2);
      warmB.addCylinder(0.024, 0.024, 0.01, 12, sx * (IN_W - 0.002), HANDRAIL_Y, zEnd, 0, 0, Math.PI / 2);
      // Smooth ball/cap finial at elbow corner
      const cap = new THREE.SphereGeometry(0.017, 10, 8);
      cap.translate(sx * railW, HANDRAIL_Y, zEnd);
      stainlessB.add(cap);
    }
  }

  // Warm brushed aluminum standoff mounts along -Z, +Z, -X, +X
  for (const sz of [-1, 1] as const) {
    for (const xPos of [-1.25, -0.42, 0.42, 1.25]) {
      addRailStandoffMount(warmB, stainlessB, 'z', sz, xPos, HANDRAIL_Y);
    }
  }
  for (const sx of [-1, 1] as const) {
    for (const zPos of [-2.22, -1.35, 1.35, 2.22]) {
      addRailStandoffMount(warmB, stainlessB, 'x', sx, zPos, HANDRAIL_Y);
    }
  }

  // 7. Upper Window Header, Coved Ceiling Valance & Tactile Perforated Ceiling (y = 2.34..2.66)
  // Upper dark anodized window header ring
  frameB.add(
    extrudeHorizontalRing(
      HALF_W,
      HALF_L,
      OUTER_R,
      IN_W,
      IN_L,
      INNER_R,
      2.345,
      0.085,
      0.004,
      10,
    ),
  );
  // Subtle angled interior ceiling cove valance transitioning smoothly to ceiling plane
  dadoB.add(
    extrudeHorizontalRing(
      HALF_W - 0.02,
      HALF_L - 0.02,
      OUTER_R - 0.02,
      IN_W - 0.09,
      IN_L - 0.09,
      INNER_R - 0.04,
      2.43,
      0.065,
      0.008,
      10,
    ),
  );
  dadoB.add(
    extrudeHorizontalRing(
      HALF_W - 0.04,
      HALF_L - 0.04,
      OUTER_R - 0.04,
      IN_W - 0.16,
      IN_L - 0.16,
      INNER_R - 0.05,
      2.495,
      0.058,
      0.006,
      10,
    ),
  );

  // Outer scarlet roof crown shell (provides true overhead shade/shadow casting & clean top eave)
  scarletB.add(
    extrudeHorizontalRing(
      HALF_W + 0.008,
      HALF_L + 0.008,
      OUTER_R + 0.006,
      null,
      null,
      null,
      2.56,
      0.1,
      0.015,
      10,
    ),
  );

  // Perforated warm-stone acoustic ceiling panel slab (finished underside at y = CEILING_Y = 2.55)
  const ceilingGeo = normalizePlanarXZUVs(
    extrudeHorizontalRing(IN_W - 0.14, IN_L - 0.14, INNER_R - 0.04, null, null, null, CEILING_Y, 0.024),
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

  // Five transverse dark anodized ceiling arch-ribs creating rhythmic Swiss bays
  for (const rz of [-1.8, -0.9, 0, 0.9, 1.8]) {
    frameB.addBox((IN_W - 0.15) * 2, 0.026, 0.048, 0, CEILING_Y - 0.013, rz);
    warmB.addBox((IN_W - 0.2) * 2, 0.004, 0.012, 0, CEILING_Y - 0.027, rz);
  }

  // Twin longitudinal recessed linear LED light coves with warm frosted diffusers (x = +/-1.06 m)
  for (const sx of [-1, 1] as const) {
    const lx = sx * 1.06;
    const lLen = 4.62;
    // Recessed brushed aluminum bezel housing
    stainlessB.addBox(0.11, 0.018, lLen + 0.06, lx, CEILING_Y - 0.009, 0);
    // Warm brushed end-caps
    for (const ez of [-lLen * 0.5 - 0.025, lLen * 0.5 + 0.025]) {
      warmB.addBox(0.115, 0.024, 0.036, lx, CEILING_Y - 0.011, ez);
    }
    // Frosted warm-white LED polycarbonate diffuser strip (offset 1 mm below housing)
    ledB.addBox(0.072, 0.008, lLen, lx, CEILING_Y - 0.017, 0);

    // Side cove air-ventilation slot louvers along x = +/-1.58 m
    for (let i = -5; i <= 5; i++) {
      frameB.addBox(0.028, 0.008, 0.32, sx * 1.58, 2.492, i * 0.42);
    }

    // Slim overhead satin stainless grab rails (y = 2.27 m, x = +/-1.12 m, well above 1.62 m eye height)
    const grabLen = 3.6;
    stainlessB.addCylinder(0.014, 0.014, grabLen, 12, sx * 1.12, 2.27, 0, Math.PI / 2, 0, 0);
    for (const gz of [-1.8, -0.9, 0, 0.9, 1.8]) {
      // Warm brushed ceiling stanchion hanger dropping from transverse rib to grab rail
      warmB.addCylinder(0.01, 0.012, 0.27, 10, sx * 1.12, 2.405, gz);
      warmB.addCylinder(0.022, 0.022, 0.014, 12, sx * 1.12, CEILING_Y - 0.022, gz);
      warmB.addCylinder(0.019, 0.019, 0.032, 12, sx * 1.12, 2.27, gz, Math.PI / 2, 0, 0);
    }
  }

  // Central flush emergency roof-escape hatch frame (y = 2.542) + recessed latch handle
  const ehW = 0.72;
  const ehL = 0.62;
  stainlessB.addBox(ehW, 0.012, 0.028, 0, CEILING_Y - 0.007, ehL * 0.5);
  stainlessB.addBox(ehW, 0.012, 0.028, 0, CEILING_Y - 0.007, -ehL * 0.5);
  stainlessB.addBox(0.028, 0.012, ehL - 0.028, ehW * 0.5 - 0.014, CEILING_Y - 0.007, 0);
  stainlessB.addBox(0.028, 0.012, ehL - 0.028, -ehW * 0.5 + 0.014, CEILING_Y - 0.007, 0);
  warmB.addBox(0.14, 0.018, 0.028, 0, CEILING_Y - 0.014, -ehL * 0.36);

  // Two precision circular recessed PA speaker bezels on ceiling centerline
  for (const sz of [-1.35, 1.35]) {
    frameB.addCylinder(0.095, 0.095, 0.008, 20, 0, CEILING_Y - 0.005, sz);
    stainlessB.addCylinder(0.082, 0.082, 0.006, 20, 0, CEILING_Y - 0.007, sz);
    frameB.addCylinder(0.072, 0.072, 0.005, 18, 0, CEILING_Y - 0.008, sz);
  }

  // Glazing faces inward on the passenger car.
  const winH = GLASS_TOP_Y - GLASS_BOT_Y + 0.03;
  const winMidY = (GLASS_BOT_Y + GLASS_TOP_Y) * 0.5;
  const glassPlaneOffset = IN_W + 0.05; // 1.85 m
  const glassEndOffset = IN_L + 0.05; // 2.85 m

  // Rear (-Z) grand picture window (faces +Z inward)
  glassB.add(
    new THREE.PlaneGeometry(END_WIN_HALF_X * 2 + 0.02, winH),
    composeMatrix(0, winMidY, -glassEndOffset, 0, 0, 0),
  );
  // Front (+Z) uphill picture window (faces -Z inward)
  glassB.add(
    new THREE.PlaneGeometry(END_WIN_HALF_X * 2 + 0.02, winH),
    composeMatrix(0, winMidY, glassEndOffset, 0, Math.PI, 0),
  );

  // Side (-X and +X) aft, forward, and door glass panes
  const sideWinW = SIDE_WIN_OUTER_Z - JAMB_OUTER_Z + 0.02;
  const sideWinMidZ = (SIDE_WIN_OUTER_Z + JAMB_OUTER_Z) * 0.5;
  const doorGlassW = DOOR_HALF_Z - 0.09;
  const doorGlassMidZ = (0.055 + DOOR_HALF_Z - 0.045) * 0.5;

  for (const sx of [-1, 1] as const) {
    const rotY = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
    // Aft side window
    glassB.add(
      new THREE.PlaneGeometry(sideWinW, winH),
      composeMatrix(sx * glassPlaneOffset, winMidY, -sideWinMidZ, 0, rotY, 0),
    );
    // Forward side window
    glassB.add(
      new THREE.PlaneGeometry(sideWinW, winH),
      composeMatrix(sx * glassPlaneOffset, winMidY, sideWinMidZ, 0, rotY, 0),
    );
    // Left & right sliding door panes
    for (const leafSign of [-1, 1] as const) {
      glassB.add(
        new THREE.PlaneGeometry(doorGlassW, winH - 0.02),
        composeMatrix(sx * (glassPlaneOffset + 0.004), winMidY, leafSign * doorGlassMidZ, 0, rotY, 0),
      );
    }
  }

  // 9. Swiss Route Plaques, Emergency Intercom Box & Restrained Door Safety Decals
  // Route specification plaques on both forward door-jamb pillars (z = +0.90, eye height 1.48 m)
  const plaqueBucket = new GeometryBucket();
  for (const sx of [-1, 1] as const) {
    const rotY = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
    // Sculpted aluminum plaque backing frame
    frameB.addBox(0.008, 0.174, 0.118, sx * (IN_W - 0.012), 1.48, jambZ);
    plaqueBucket.add(
      new THREE.PlaneGeometry(0.112, 0.168),
      composeMatrix(sx * (IN_W - 0.017), 1.48, jambZ, 0, rotY, 0),
    );
  }
  const plaqueMesh = plaqueBucket.buildMesh(mats.routePlaque, 'RoutePlaques', false, true);
  if (plaqueMesh) root.add(plaqueMesh);

  // Compact brushed stainless intercom / emergency call unit on right aft door-jamb (+X, z = -0.90)
  frameB.addBox(0.016, 0.19, 0.098, IN_W - 0.016, 1.38, -jambZ);
  const intercomMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.18), mats.intercomPanel);
  intercomMesh.name = 'CabinIntercomPanel';
  intercomMesh.position.set(IN_W - 0.025, 1.38, -jambZ);
  intercomMesh.rotation.y = -Math.PI / 2;
  root.add(intercomMesh);

  // Restrained small translucent frosted safety decals on lower door glass corners (offset 5 mm inward)
  const decalBucket = new GeometryBucket();
  for (const sx of [-1, 1] as const) {
    const rotY = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
    decalBucket.add(
      new THREE.PlaneGeometry(0.092, 0.092),
      composeMatrix(sx * (glassPlaneOffset - 0.005), 1.06, -0.68, 0, rotY, 0),
    );
    decalBucket.add(
      new THREE.PlaneGeometry(0.092, 0.092),
      composeMatrix(sx * (glassPlaneOffset - 0.005), 1.06, 0.68, 0, rotY, 0),
    );
  }
  const decalMesh = decalBucket.buildMesh(mats.doorDecal, 'DoorSafetyDecals', false, false, 3);
  if (decalMesh) root.add(decalMesh);

  const meshes: Array<THREE.Mesh | null> = [
    frameB.buildMesh(mats.anthraciteFrame, 'InteriorAluminumFrame', true, true),
    dadoB.buildMesh(mats.dadoComposite, 'InteriorDadoPanels', true, true),
    scarletB.buildMesh(mats.scarletHull, 'InteriorOuterSkinWrap', true, false),
    rubberB.buildMesh(mats.epdmRubber, 'InteriorRubberGaskets', true, true),
    stainlessB.buildMesh(mats.satinStainless, 'InteriorStainlessHardware', true, true),
    warmB.buildMesh(mats.warmBrushedMount, 'InteriorWarmBrushedMounts', true, true),
    ledB.buildMesh(mats.ledDiffuser, 'InteriorCeilingLEDs', false, false),
    statusLedB.buildMesh(mats.statusGreenLed, 'InteriorDoorStatusLEDs', false, false),
    glassB.buildMesh(mats.interiorGlass, 'InteriorPanoramicGlass', false, false, 2),
  ];
  for (const m of meshes) {
    if (m) root.add(m);
  }

  return root;
}

function buildExteriorCabin(mats: ExteriorMaterials) {
  const root = new THREE.Group();
  root.name = 'WengenCabinExterior';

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

  // 1. Sculpted Aerodynamic Underbody Chassis & Docking Bumpers (y = -0.22..0.00 m)
  frameB.add(
    extrudeHorizontalRing(HALF_W - 0.14, HALF_L - 0.14, OUTER_R - 0.08, null, null, null, -0.22, 0.08, 0.014, 10),
  );
  frameB.add(
    extrudeHorizontalRing(HALF_W - 0.05, HALF_L - 0.05, OUTER_R - 0.03, null, null, null, -0.14, 0.12, 0.012, 10),
  );
  // Matte charcoal protective lower rub-rail bumper around chassis chin
  rubberB.add(
    extrudeHorizontalRing(
      HALF_W + 0.012,
      HALF_L + 0.012,
      OUTER_R + 0.008,
      HALF_W - 0.04,
      HALF_L - 0.04,
      OUTER_R - 0.03,
      -0.025,
      0.045,
      0.008,
      10,
    ),
  );
  // Station docking guide-rail shoes & structural underbelly ribs
  for (const sx of [-1, 1] as const) {
    steelB.addBox(0.06, 0.055, 1.35, sx * (HALF_W - 0.12), -0.175, 0);
    rubberB.addBox(0.024, 0.04, 1.25, sx * (HALF_W - 0.085), -0.175, 0);
  }
  for (const rz of [-1.8, -0.9, 0, 0.9, 1.8]) {
    frameB.addBox((HALF_W - 0.24) * 2, 0.04, 0.065, 0, -0.23, rz);
  }

  // 2. Signature Swiss Scarlet Lower Hull Body (y = 0.015..0.635 m)
  scarletB.add(
    extrudeHorizontalRing(
      HALF_W,
      HALF_L,
      OUTER_R,
      IN_W,
      IN_L,
      INNER_R,
      0.015,
      0.618,
      0.008,
      12,
    ),
  );
  // Crisp Alpine brushed-silver beltline pinstripe separating scarlet body from dark window ribbon
  stainlessB.add(
    extrudeHorizontalRing(
      HALF_W + 0.006,
      HALF_L + 0.006,
      OUTER_R + 0.004,
      HALF_W - 0.012,
      HALF_L - 0.012,
      OUTER_R - 0.012,
      0.625,
      0.026,
      0,
      6,
    ),
  );
  // Dark anodized lower window drip sill ledge (y = 0.648..0.672)
  frameB.add(
    extrudeHorizontalRing(
      HALF_W + 0.004,
      HALF_L + 0.004,
      OUTER_R + 0.003,
      IN_W - 0.04,
      IN_L - 0.04,
      INNER_R - 0.02,
      0.648,
      0.028,
      0,
      6,
    ),
  );

  // Dual recessed LED station-approach headlamps (-Z downhill nose) & ruby tail markers (+Z nose)
  for (const lx of [-1.18, 1.18]) {
    // Downhill -Z leading nose lamps (warm white)
    frameB.addBox(0.22, 0.072, 0.036, lx, 0.44, -HALF_L - 0.004);
    headLampB.addBox(0.18, 0.044, 0.014, lx, 0.44, -HALF_L - 0.018);
    // Uphill +Z trailing marker lamps (ruby red)
    frameB.addBox(0.22, 0.072, 0.036, lx, 0.44, HALF_L + 0.004);
    tailLampB.addBox(0.18, 0.044, 0.014, lx, 0.44, HALF_L + 0.018);
  }

  // 3. Wraparound Anthracite Window Band, Structural Pillars, Doors & Exterior Gaskets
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
    // Exterior door panel vertical seam frames & overhead sliding track rail fairing
    frameB.addBox(0.032, 0.068, DOOR_HALF_Z * 2.16, sx * (HALF_W + 0.01), 2.365, 0);
    stainlessB.addBox(0.012, 0.014, DOOR_HALF_Z * 2.12, sx * (HALF_W + 0.024), 2.38, 0);
    // Central bi-parting vertical rubber door seal
    rubberB.addBox(0.028, 2.32, 0.036, sx * (HALF_W - 0.012), 1.19, 0);
    frameB.addBox(0.012, 0.6, 0.016, sx * (HALF_W + 0.002), 0.32, -DOOR_HALF_Z);
    frameB.addBox(0.012, 0.6, 0.016, sx * (HALF_W + 0.002), 0.32, DOOR_HALF_Z);
    // Door outer stiles
    for (const leafSign of [-1, 1] as const) {
      frameB.addBox(0.044, 1.68, 0.038, sx * (HALF_W - 0.022), 1.505, leafSign * (DOOR_HALF_Z - 0.02));
    }

    // Outer EPDM window rubber seals
    addWindowRubberGasket(
      rubberB,
      'x',
      sx * (HALF_W - 0.026),
      -SIDE_WIN_OUTER_Z,
      -JAMB_OUTER_Z,
      GLASS_BOT_Y,
      GLASS_TOP_Y,
      0.015,
      0.046,
    );
    addWindowRubberGasket(
      rubberB,
      'x',
      sx * (HALF_W - 0.026),
      JAMB_OUTER_Z,
      SIDE_WIN_OUTER_Z,
      GLASS_BOT_Y,
      GLASS_TOP_Y,
      0.015,
      0.046,
    );
  }
  for (const sz of [-1, 1] as const) {
    addWindowRubberGasket(
      rubberB,
      'z',
      sz * (HALF_L - 0.026),
      -END_WIN_HALF_X,
      END_WIN_HALF_X,
      GLASS_BOT_Y,
      GLASS_TOP_Y,
      0.015,
      0.046,
    );
  }

  // The floor, ceiling and rails are visible through the tinted windows.
  // Dark floor slab
  frameB.add(
    extrudeHorizontalRing(IN_W, IN_L, INNER_R, null, null, null, -0.02, 0.025),
  );
  // Warm light-stone acoustic ceiling panel visible inside upper glass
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
  // Interior brushed stainless handrails glinting inside the dark glass
  addHorizontalRoundedTubeLoop(
    stainlessB,
    IN_W - 0.14,
    IN_L - 0.14,
    0.095,
    HANDRAIL_Y,
    0.018,
    8,
    6,
    false,
  );

  const extWinH = GLASS_TOP_Y - GLASS_BOT_Y + 0.04;
  const extWinMidY = (GLASS_BOT_Y + GLASS_TOP_Y) * 0.5;
  const extGlassX = HALF_W - 0.028;
  const extGlassZ = HALF_L - 0.028;

  // Front (+Z, faces +Z) & Rear (-Z, faces -Z)
  darkGlassB.add(
    new THREE.PlaneGeometry(END_WIN_HALF_X * 2 + 0.04, extWinH),
    composeMatrix(0, extWinMidY, extGlassZ, 0, 0, 0),
  );
  darkGlassB.add(
    new THREE.PlaneGeometry(END_WIN_HALF_X * 2 + 0.04, extWinH),
    composeMatrix(0, extWinMidY, -extGlassZ, 0, Math.PI, 0),
  );
  // Sides (+X faces +X, -X faces -X) — continuous wraparound dark glass ribbons
  const sideWinW = SIDE_WIN_OUTER_Z - JAMB_OUTER_Z + 0.03;
  const sideWinMidZ = (SIDE_WIN_OUTER_Z + JAMB_OUTER_Z) * 0.5;
  for (const sx of [-1, 1] as const) {
    const rotY = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    darkGlassB.add(
      new THREE.PlaneGeometry(sideWinW, extWinH),
      composeMatrix(sx * extGlassX, extWinMidY, -sideWinMidZ, 0, rotY, 0),
    );
    darkGlassB.add(
      new THREE.PlaneGeometry(sideWinW, extWinH),
      composeMatrix(sx * extGlassX, extWinMidY, sideWinMidZ, 0, rotY, 0),
    );
    // Door glass panes
    darkGlassB.add(
      new THREE.PlaneGeometry(DOOR_HALF_Z * 2 - 0.05, extWinH - 0.02),
      composeMatrix(sx * (extGlassX + 0.004), extWinMidY, 0, 0, rotY, 0),
    );
  }

  // The bevel on the lower hull extends 8 mm beyond the nominal outline.
  const decalOffset = .012;
  const sideLiveryB = new GeometryBucket();
  for (const sx of [-1, 1] as const) {
    const rotY = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    sideLiveryB.add(
      new THREE.PlaneGeometry(5.12, .5),
      composeMatrix(sx * (HALF_W + decalOffset), .32, 0, 0, rotY, 0),
    );
  }
  const sideLiveryMesh = sideLiveryB.buildMesh(mats.sideLivery, 'ExteriorSideLivery', false, false, 1);
  if (sideLiveryMesh) root.add(sideLiveryMesh);

  const noseLiveryB = new GeometryBucket();
  noseLiveryB.add(
    new THREE.PlaneGeometry(1.35, 0.53),
    composeMatrix(0, 0.32, HALF_L + decalOffset, 0, 0, 0),
  );
  noseLiveryB.add(
    new THREE.PlaneGeometry(1.35, 0.53),
    composeMatrix(0, 0.32, -HALF_L - decalOffset, 0, Math.PI, 0),
  );
  const noseLiveryMesh = noseLiveryB.buildMesh(mats.noseLivery, 'ExteriorNoseLivery', false, false, 1);
  if (noseLiveryMesh) root.add(noseLiveryMesh);

  // 7. Aerodynamic Chamfered Scarlet Roof Crown (y = 2.38..2.66 m)
  frameB.add(
    extrudeHorizontalRing(HALF_W, HALF_L, OUTER_R, IN_W - 0.04, IN_L - 0.04, INNER_R, 2.365, 0.055, 0.004, 10),
  );
  // Stepped aerodynamic scarlet fascia band curving cleanly inward to the roof balcony
  scarletB.add(
    extrudeHorizontalRing(HALF_W, HALF_L, OUTER_R, null, null, null, 2.415, 0.145, 0.012, 12),
  );
  scarletB.add(
    extrudeHorizontalRing(HALF_W - 0.07, HALF_L - 0.07, OUTER_R - 0.04, null, null, null, 2.555, 0.105, 0.014, 12),
  );
  // Brushed alpine silver crown drip-rail accent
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

  // 8. Signature Rooftop "Royal Ride" Open-Air Balcony (y = 2.66..3.72 m)
  const deckHalfW = 1.72;
  const deckHalfL = 2.72;
  const deckR = 0.18;

  // Textured slatted non-slip aluminum rooftop observation deck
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

  // Low brushed aluminum toe-kick / windbreak coaming around balcony perimeter (y = 2.68..2.84)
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

  // Smooth rounded-corner brushed stainless perimeter top handrail (y = 3.70) & mid guard rail (y = 3.24)
  addHorizontalRoundedTubeLoop(stainlessB, railHalfW, railHalfL, railR, 3.7, 0.022, 8, 6, false);
  addHorizontalRoundedTubeLoop(stainlessB, railHalfW, railHalfL, railR, 3.24, 0.012, 6, 5, false);

  // Upright stainless stanchion posts with deck-mounting flanges around balcony perimeter
  const postBaseY = ROOF_DECK_Y + 0.02;
  const postH = 3.7 - postBaseY;
  const postMidY = postBaseY + postH * 0.5;
  const addStanchion = (px: number, pz: number) => {
    stainlessB.addCylinder(0.016, 0.018, postH, 8, px, postMidY, pz);
    stainlessB.addCylinder(0.036, 0.04, 0.018, 10, px, postBaseY + 0.009, pz);
    // Glass-spider clamp bosses
    stainlessB.addBox(0.045, 0.035, 0.045, px, 2.94, pz);
    stainlessB.addBox(0.045, 0.035, 0.045, px, 3.52, pz);
  };

  // Side stanchions (7 per side)
  const sidePostZs = [-2.44, -1.64, -0.82, 0, 0.82, 1.64, 2.44];
  for (const sx of [-1, 1] as const) {
    for (const pz of sidePostZs) {
      addStanchion(sx * railHalfW, pz);
    }
    // Clear tempered-glass balcony windscreen panels along sides
    for (let i = 0; i < sidePostZs.length - 1; i++) {
      const z0 = sidePostZs[i];
      const z1 = sidePostZs[i + 1];
      balconyGlassB.add(
        new THREE.PlaneGeometry(z1 - z0 - 0.05, 0.72),
        composeMatrix(sx * railHalfW, 3.23, (z0 + z1) * 0.5, 0, Math.PI / 2, 0),
      );
    }
  }
  // End stanchions (4 per end)
  const endPostXs = [-1.45, -0.49, 0.49, 1.45];
  for (const sz of [-1, 1] as const) {
    for (const px of endPostXs) {
      addStanchion(px, sz * railHalfL);
    }
    // Clear tempered-glass balcony windscreen panels along front & rear
    for (let i = 0; i < endPostXs.length - 1; i++) {
      const x0 = endPostXs[i];
      const x1 = endPostXs[i + 1];
      balconyGlassB.add(
        new THREE.PlaneGeometry(x1 - x0 - 0.05, 0.72),
        composeMatrix((x0 + x1) * 0.5, 3.23, sz * railHalfL, 0, 0, 0),
      );
    }
  }

  // Compact rear deck stair-access hatch fairing & protective brushed balustrade (z in [-2.05, -1.15], x in [+0.25, +1.05])
  frameB.addBox(0.84, 0.22, 0.96, 0.68, ROOF_DECK_Y + 0.13, -1.62);
  scarletB.addBox(0.88, 0.05, 1.0, 0.68, ROOF_DECK_Y + 0.255, -1.62);
  for (const [hx, hz] of [
    [0.26, -2.08],
    [1.1, -2.08],
    [0.26, -1.16],
    [1.1, -1.16],
  ]) {
    stainlessB.addCylinder(0.013, 0.013, 0.68, 8, hx, ROOF_DECK_Y + 0.58, hz);
  }
  stainlessB.addCylinder(0.014, 0.014, 0.84, 8, 0.68, ROOF_DECK_Y + 0.92, -2.08, 0, 0, Math.PI / 2);
  stainlessB.addCylinder(0.014, 0.014, 0.92, 8, 0.26, ROOF_DECK_Y + 0.92, -1.62, Math.PI / 2, 0, 0);
  stainlessB.addCylinder(0.014, 0.014, 0.92, 8, 1.1, ROOF_DECK_Y + 0.92, -1.62, Math.PI / 2, 0, 0);

  // Compact roof anemometer sensor, twin radio whip antennas & amber rooftop navigation beacon
  stainlessB.addCylinder(0.012, 0.016, 0.62, 8, 1.28, ROOF_DECK_Y + 0.33, 2.15);
  accentB.addCylinder(0.036, 0.042, 0.072, 12, 1.28, ROOF_DECK_Y + 0.67, 2.15);
  steelB.addCylinder(0.005, 0.008, 0.88, 6, -1.32, ROOF_DECK_Y + 0.46, 2.18);
  steelB.addCylinder(0.005, 0.008, 0.72, 6, -1.18, ROOF_DECK_Y + 0.38, 2.24);

  // 9. Articulated Twin-Spar Swan-Neck C-Hanger Arm (y = 2.66 -> Trunnion at (0, 6.98, 0))
  buildArticulatedHanger(hangerB, steelB, scarletB, stainlessB, frameB);

  const bogie = buildBogie(mats);
  root.add(bogie);

  // 11. Finalize Batched Exterior Meshes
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

/**
 * Builds the sculpted twin-spar curved swan-neck C-hanger arm (Gehänge) arching gracefully
 * out toward -X (clearing tower cable saddles on +X while framing the Royal Ride roof deck)
 * and anchoring cleanly to both the roof bulkhead saddle and the bogie trunnion at (0, 6.98, 0).
 */
function buildArticulatedHanger(
  hangerB: GeometryBucket,
  steelB: GeometryBucket,
  scarletB: GeometryBucket,
  stainlessB: GeometryBucket,
  frameB: GeometryBucket,
): void {
  // Heavy transverse roof suspension bridge & elastomeric shock cradle anchored into roof bulkhead
  hangerB.addBox(1.86, 0.16, 0.96, -0.14, ROOF_DECK_Y + 0.09, 0);
  // Subtle scarlet Swiss accent collar along the roof suspension cradle sides
  scarletB.addBox(1.76, 0.055, 1.0, -0.14, ROOF_DECK_Y + 0.095, 0);
  // Protective brushed stainless safety railing enclosure around the central hanger base on the balcony deck
  for (const [cx, cz] of [
    [-1.12, -0.54],
    [0.84, -0.54],
    [-1.12, 0.54],
    [0.84, 0.54],
  ]) {
    stainlessB.addCylinder(0.013, 0.013, 0.88, 8, cx, ROOF_DECK_Y + 0.46, cz);
  }
  stainlessB.addCylinder(0.015, 0.015, 1.96, 8, -0.14, ROOF_DECK_Y + 0.9, -0.54, 0, 0, Math.PI / 2);
  stainlessB.addCylinder(0.015, 0.015, 1.96, 8, -0.14, ROOF_DECK_Y + 0.9, 0.54, 0, 0, Math.PI / 2);
  stainlessB.addCylinder(0.015, 0.015, 1.08, 8, -1.12, ROOF_DECK_Y + 0.9, 0, Math.PI / 2, 0, 0);
  stainlessB.addCylinder(0.015, 0.015, 1.08, 8, 0.84, ROOF_DECK_Y + 0.9, 0, Math.PI / 2, 0, 0);

  // Smooth C-arch spline in the XY plane (bows toward -X to clear inner tower arms on +X)
  const spine = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-0.62, ROOF_DECK_Y + 0.14, 0),
      new THREE.Vector3(-0.98, 3.65, 0),
      new THREE.Vector3(-1.14, 4.78, 0),
      new THREE.Vector3(-0.92, 5.88, 0),
      new THREE.Vector3(-0.34, 6.62, 0),
      new THREE.Vector3(0.0, TRUNNION_Y, 0),
    ],
    false,
    'centripetal',
  );

  // Build exact welded box-girder curved spar 2D shape with structural taper
  const samples = 18;
  const leftEdge: THREE.Vector2[] = [];
  const rightEdge: THREE.Vector2[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const pt = spine.getPoint(t);
    const tan = spine.getTangent(t).normalize();
    // 2D perpendicular normal in XY
    const nx = -tan.y;
    const ny = tan.x;
    // Slightly wider at high bending-moment elbow (~t=0.35), tapering smoothly toward pivot
    const halfThick = 0.088 + 0.028 * Math.sin(t * Math.PI) - 0.014 * t;
    leftEdge.push(new THREE.Vector2(pt.x + nx * halfThick, pt.y + ny * halfThick));
    rightEdge.push(new THREE.Vector2(pt.x - nx * halfThick, pt.y - ny * halfThick));
  }

  const sparShape = new THREE.Shape();
  sparShape.moveTo(leftEdge[0].x, leftEdge[0].y);
  for (let i = 1; i < leftEdge.length; i++) {
    sparShape.lineTo(leftEdge[i].x, leftEdge[i].y);
  }
  for (let i = rightEdge.length - 1; i >= 0; i--) {
    sparShape.lineTo(rightEdge[i].x, rightEdge[i].y);
  }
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

  // Diagonal right-side compression buttress struts tying the +X side of the roof bridge to the lower elbow
  const buttressStart = new THREE.Vector3(0.58, ROOF_DECK_Y + 0.16, 0);
  const buttressEnd = spine.getPoint(0.26); // Around (-1.02, 3.85)
  const bVec = new THREE.Vector3().subVectors(buttressEnd, buttressStart);
  const bLen = bVec.length();
  const bMid = new THREE.Vector3().addVectors(buttressStart, buttressEnd).multiplyScalar(0.5);
  const bAngleZ = Math.atan2(bVec.y, bVec.x) - Math.PI / 2;
  for (const sz of [-0.32, 0.32]) {
    hangerB.addBox(0.115, bLen, 0.072, bMid.x, bMid.y, sz, 0, 0, bAngleZ);
    // Machined pinned clevis lug at roof anchor
    steelB.addCylinder(0.068, 0.068, 0.125, 14, buttressStart.x, buttressStart.y + 0.02, sz, Math.PI / 2, 0, 0);
  }

  // Transverse tubular cross-braces & bolted web gussets uniting the twin parallel spars along the arch
  for (const t of [0.16, 0.32, 0.48, 0.64, 0.8, 0.92]) {
    const pt = spine.getPoint(t);
    const tan = spine.getTangent(t);
    const angZ = Math.atan2(tan.y, tan.x) - Math.PI / 2;
    hangerB.addCylinder(0.048, 0.048, 0.64, 12, pt.x, pt.y, 0, Math.PI / 2, 0, 0);
    hangerB.addBox(0.14, 0.18, 0.56, pt.x, pt.y, 0, 0, 0, angZ);
    // Bright machined bolt cap collars on outer faces
    for (const sz of [-0.375, 0.375]) {
      steelB.addCylinder(0.036, 0.036, 0.024, 12, pt.x, pt.y, sz, Math.PI / 2, 0, 0);
    }
  }

  // Lower hydraulic roll-dampers connecting roof cradle to lower hanger elbow
  for (const sz of [-0.14, 0.14]) {
    const d0 = new THREE.Vector3(-0.08, ROOF_DECK_Y + 0.18, sz);
    const d1 = new THREE.Vector3(-0.82, 3.55, sz);
    addHydraulicDamper(frameB, steelB, d0, d1, 0.034, 0.017);
  }

  // Heavy machined upper pendulum suspension trunnion head centered precisely at (0, TRUNNION_Y, 0)
  hangerB.addCylinder(0.135, 0.135, 0.78, 18, 0, TRUNNION_Y, 0, Math.PI / 2, 0, 0);
  steelB.addCylinder(0.072, 0.072, 0.88, 16, 0, TRUNNION_Y, 0, Math.PI / 2, 0, 0);
  for (const sz of [-0.45, 0.45]) {
    steelB.addCylinder(0.095, 0.095, 0.03, 16, 0, TRUNNION_Y, sz, Math.PI / 2, 0, 0);
  }

  // Upper twin longitudinal hydraulic pitch dampers connecting hanger head up to the tilted bogie chassis
  const cosP = Math.cos(CABLE_PITCH);
  const sinP = Math.sin(CABLE_PITCH);
  for (const sz of [-1, 1] as const) {
    // Anchor on tilted bogie frame at local (0, +0.26, sz * 0.92) transformed into upright cabin space
    const localY = 0.26;
    const localZ = sz * 0.92;
    const bogiePt = new THREE.Vector3(
      0,
      BOGIE_Y + localY * cosP + localZ * sinP,
      -localY * sinP + localZ * cosP,
    );
    const hangerPt = new THREE.Vector3(-0.22, 6.42, sz * 0.28);
    addHydraulicDamper(frameB, steelB, hangerPt, bogiePt, 0.036, 0.018);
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

function buildBogie(mats: ExteriorMaterials): THREE.Group {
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

export function createPassengerCar() {
  return buildInteriorCabin(getInteriorMaterials());
}

export function createPassingCar() {
  return buildExteriorCabin(getExteriorMaterials());
}
