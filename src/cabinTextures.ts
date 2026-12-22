import * as THREE from 'three';
import type { Route } from './journey';

export interface SharedTextureSet {
  ceilingColor: THREE.CanvasTexture;
  ceilingBump: THREE.CanvasTexture;
  brushedMetalRoughness: THREE.CanvasTexture;
  brushedMetalBump: THREE.CanvasTexture;
  roofDeckColor: THREE.CanvasTexture;
  roofDeckBump: THREE.CanvasTexture;
}

export interface InteriorTextureSet {
  floorColor: THREE.CanvasTexture;
  floorBump: THREE.CanvasTexture;
  floorRoughness: THREE.CanvasTexture;
  routePlaqueColor: THREE.CanvasTexture;
  intercomPanelColor: THREE.CanvasTexture;
  doorSafetyDecal: THREE.CanvasTexture;
}

export interface LiveryTextureSet {
  exteriorSideLivery: THREE.CanvasTexture;
  exteriorBoardingSideLivery: THREE.CanvasTexture;
  exteriorNoseLivery: THREE.CanvasTexture;
}

let cachedShared: SharedTextureSet | null = null;
const interiors = new Map<Route, InteriorTextureSet>();

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for cabin textures');
  }
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  options: {
    srgb?: boolean;
    repeatX?: number;
    repeatY?: number;
    clamp?: boolean;
    anisotropy?: number;
  } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (options.clamp) {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  } else {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  if (options.repeatX !== undefined || options.repeatY !== undefined) {
    tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  }
  tex.anisotropy = options.anisotropy ?? 8;
  tex.needsUpdate = true;
  return tex;
}

function drawSwissCross(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  boxSize: number,
  withBorder = true,
): void {
  const half = boxSize * 0.5;
  ctx.save();
  ctx.fillStyle = '#c81c24';
  ctx.fillRect(cx - half, cy - half, boxSize, boxSize);
  if (withBorder) {
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = Math.max(1.5, boxSize * 0.045);
    ctx.strokeRect(cx - half, cy - half, boxSize, boxSize);
  }
  // Federal Swiss cross proportions: arm length 7/6 of width
  const armW = boxSize * 0.195;
  const armL = armW * (19 / 6); // total span ~0.62 of box
  ctx.fillStyle = '#f4f4f1';
  ctx.fillRect(cx - armL * 0.5, cy - armW * 0.5, armL, armW);
  ctx.fillRect(cx - armW * 0.5, cy - armL * 0.5, armW, armL);
  ctx.restore();
}

function buildFloorTextures(): {
  floorColor: THREE.CanvasTexture;
  floorBump: THREE.CanvasTexture;
  floorRoughness: THREE.CanvasTexture;
} {
  const size = 256;
  const step = 32;
  const studR = step * 0.31;
  const [cCol, ctxCol] = makeCanvas(size, size);
  const [cBmp, ctxBmp] = makeCanvas(size, size);
  const [cRgh, ctxRgh] = makeCanvas(size, size);
  const rand = createRng(4109);

  // Build single 32x32 stud stamps for color, bump, and roughness, then tile in 1 GPU/CPU pattern fill
  const [tCol, ctCol] = makeCanvas(step, step);
  const [tBmp, ctBmp] = makeCanvas(step, step);
  const [tRgh, ctRgh] = makeCanvas(step, step);
  const half = step * 0.5;

  ctCol.fillStyle = '#2d3136';
  ctCol.fillRect(0, 0, step, step);
  const aoGrad = ctCol.createRadialGradient(half, half, studR * 0.72, half, half, studR * 1.28);
  aoGrad.addColorStop(0, 'rgba(14, 16, 18, 0.55)');
  aoGrad.addColorStop(1, 'rgba(14, 16, 18, 0)');
  ctCol.fillStyle = aoGrad;
  ctCol.beginPath();
  ctCol.arc(half, half, studR * 1.28, 0, Math.PI * 2);
  ctCol.fill();

  const studGrad = ctCol.createRadialGradient(
    half - studR * 0.2,
    half - studR * 0.2,
    studR * 0.1,
    half,
    half,
    studR,
  );
  studGrad.addColorStop(0, '#3d4249');
  studGrad.addColorStop(0.78, '#33383e');
  studGrad.addColorStop(1, '#23272b');
  ctCol.fillStyle = studGrad;
  ctCol.beginPath();
  ctCol.arc(half, half, studR, 0, Math.PI * 2);
  ctCol.fill();

  ctBmp.fillStyle = '#404040';
  ctBmp.fillRect(0, 0, step, step);
  const bmpGrad = ctBmp.createRadialGradient(half, half, studR * 0.65, half, half, studR * 1.05);
  bmpGrad.addColorStop(0, '#e6e6e6');
  bmpGrad.addColorStop(0.75, '#d0d0d0');
  bmpGrad.addColorStop(1, '#404040');
  ctBmp.fillStyle = bmpGrad;
  ctBmp.beginPath();
  ctBmp.arc(half, half, studR * 1.05, 0, Math.PI * 2);
  ctBmp.fill();

  ctRgh.fillStyle = '#e0e0e0';
  ctRgh.fillRect(0, 0, step, step);
  ctRgh.fillStyle = '#a2a2a2';
  ctRgh.beginPath();
  ctRgh.arc(half, half, studR * 0.85, 0, Math.PI * 2);
  ctRgh.fill();

  const pCol = ctxCol.createPattern(tCol, 'repeat');
  const pBmp = ctxBmp.createPattern(tBmp, 'repeat');
  const pRgh = ctxRgh.createPattern(tRgh, 'repeat');
  if (pCol) {
    ctxCol.fillStyle = pCol;
    ctxCol.fillRect(0, 0, size, size);
  }
  if (pBmp) {
    ctxBmp.fillStyle = pBmp;
    ctxBmp.fillRect(0, 0, size, size);
  }
  if (pRgh) {
    ctxRgh.fillStyle = pRgh;
    ctxRgh.fillRect(0, 0, size, size);
  }

  // Light mineral quartz flecks across the rubber tile (economical count)
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.8 + rand() * 1.2;
    const pick = rand();
    ctxCol.fillStyle =
      pick < 0.55
        ? 'rgba(18, 20, 23, 0.3)'
        : pick < 0.86
          ? 'rgba(86, 92, 100, 0.24)'
          : 'rgba(160, 165, 172, 0.28)';
    ctxCol.fillRect(x, y, r, r);
  }

  // Subtle modular tile joint along outer tile seam (every ~0.52 m)
  ctxCol.strokeStyle = 'rgba(14, 16, 18, 0.62)';
  ctxCol.lineWidth = 2;
  ctxCol.strokeRect(0, 0, size, size);
  ctxBmp.strokeStyle = '#181818';
  ctxBmp.lineWidth = 2;
  ctxBmp.strokeRect(0, 0, size, size);

  return {
    floorColor: finalizeTexture(cCol, { srgb: true, repeatX: 7, repeatY: 11, anisotropy: 4 }),
    floorBump: finalizeTexture(cBmp, { srgb: false, repeatX: 7, repeatY: 11, anisotropy: 4 }),
    floorRoughness: finalizeTexture(cRgh, { srgb: false, repeatX: 7, repeatY: 11, anisotropy: 4 }),
  };
}

function buildCeilingTextures(): {
  ceilingColor: THREE.CanvasTexture;
  ceilingBump: THREE.CanvasTexture;
} {
  // Single architectural acoustic cassette tile (256x256, repeated 4x6 = ~90cm x 93cm cassettes)
  const size = 256;
  const [cCol, ctxCol] = makeCanvas(size, size);
  const [cBmp, ctxBmp] = makeCanvas(size, size);

  ctxCol.fillStyle = '#d3d1cb';
  ctxCol.fillRect(0, 0, size, size);
  ctxBmp.fillStyle = '#c8c8c8';
  ctxBmp.fillRect(0, 0, size, size);

  const cell = 8;
  const [hCol, chCol] = makeCanvas(cell, cell);
  const [hBmp, chBmp] = makeCanvas(cell, cell);
  chCol.fillStyle = '#d3d1cb';
  chCol.fillRect(0, 0, cell, cell);
  chCol.fillStyle = '#929390';
  chCol.beginPath();
  chCol.arc(cell * 0.5, cell * 0.5, 1.55, 0, Math.PI * 2);
  chCol.fill();
  chCol.fillStyle = '#757674';
  chCol.beginPath();
  chCol.arc(cell * 0.5, cell * 0.5, 0.95, 0, Math.PI * 2);
  chCol.fill();

  chBmp.fillStyle = '#c8c8c8';
  chBmp.fillRect(0, 0, cell, cell);
  chBmp.fillStyle = '#383838';
  chBmp.beginPath();
  chBmp.arc(cell * 0.5, cell * 0.5, 1.65, 0, Math.PI * 2);
  chBmp.fill();

  const margin = 18;
  const patCol = ctxCol.createPattern(hCol, 'repeat');
  const patBmp = ctxBmp.createPattern(hBmp, 'repeat');
  if (patCol) {
    ctxCol.fillStyle = patCol;
    ctxCol.fillRect(margin, margin, size - margin * 2, size - margin * 2);
  }
  if (patBmp) {
    ctxBmp.fillStyle = patBmp;
    ctxBmp.fillRect(margin, margin, size - margin * 2, size - margin * 2);
  }

  // Cassette bevel border reveal
  ctxCol.strokeStyle = 'rgba(72, 75, 79, 0.36)';
  ctxCol.lineWidth = 3;
  ctxCol.strokeRect(1.5, 1.5, size - 3, size - 3);
  ctxBmp.strokeStyle = '#686868';
  ctxBmp.lineWidth = 3;
  ctxBmp.strokeRect(1.5, 1.5, size - 3, size - 3);

  return {
    ceilingColor: finalizeTexture(cCol, { srgb: true, repeatX: 4, repeatY: 6, anisotropy: 4 }),
    ceilingBump: finalizeTexture(cBmp, { srgb: false, repeatX: 4, repeatY: 6, anisotropy: 4 }),
  };
}

function buildBrushedMetalTextures(): {
  brushedMetalRoughness: THREE.CanvasTexture;
  brushedMetalBump: THREE.CanvasTexture;
} {
  const size = 128;
  const [cRgh, ctxRgh] = makeCanvas(size, size);
  const [cBmp, ctxBmp] = makeCanvas(size, size);
  const rand = createRng(7331);

  ctxRgh.fillStyle = '#585858';
  ctxRgh.fillRect(0, 0, size, size);
  ctxBmp.fillStyle = '#808080';
  ctxBmp.fillRect(0, 0, size, size);

  for (let i = 0; i < 180; i++) {
    const y = rand() * size;
    const h = 0.7 + rand() * 1.4;
    const vRgh = 62 + Math.floor(rand() * 58);
    ctxRgh.fillStyle = `rgba(${vRgh},${vRgh},${vRgh},0.45)`;
    ctxRgh.fillRect(0, y, size, h);

    const vBmp = 104 + Math.floor(rand() * 48);
    ctxBmp.fillStyle = `rgba(${vBmp},${vBmp},${vBmp},0.4)`;
    ctxBmp.fillRect(0, y, size, h);
  }

  return {
    brushedMetalRoughness: finalizeTexture(cRgh, { srgb: false, repeatX: 2, repeatY: 2, anisotropy: 2 }),
    brushedMetalBump: finalizeTexture(cBmp, { srgb: false, repeatX: 2, repeatY: 2, anisotropy: 2 }),
  };
}

function buildRoutePlaqueTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 768;
  const [canvas, ctx] = makeCanvas(w / 2, h / 2);
  ctx.scale(0.5, 0.5);

  // Dark satin anodized aluminum Swiss signage plate
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#272b30');
  bg.addColorStop(1, '#1c1f24');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Crisp silver anodized hairline frame
  ctx.strokeStyle = 'rgba(205, 210, 216, 0.55)';
  ctx.lineWidth = 5;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  // Corner countersunk brushed rivets
  ctx.fillStyle = '#9aa0a8';
  for (const [rx, ry] of [
    [34, 34],
    [w - 34, 34],
    [34, h - 34],
    [w - 34, h - 34],
  ]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#121417';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Swiss cross & LWM brand mark
  drawSwissCross(ctx, 88, 96, 62, true);

  ctx.fillStyle = '#ecebe6';
  ctx.font = '700 42px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillText('LWM', 138, 94);
  ctx.fillStyle = '#b4b9c0';
  ctx.font = '500 22px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillText('LUFTSEILBAHN', 138, 124);

  // Red Swiss divider bar
  ctx.fillStyle = '#c81c24';
  ctx.fillRect(48, 154, w - 96, 5);

  // Route title
  ctx.fillStyle = '#f2f1ec';
  ctx.font = '700 32px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillText('WENGEN', 48, 212);
  ctx.fillStyle = '#c81c24';
  ctx.fillText('—', 196, 212);
  ctx.fillStyle = '#f2f1ec';
  ctx.fillText('MÄNNLICHEN', 238, 212);

  ctx.fillStyle = '#a8aeb6';
  ctx.font = '500 21px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillText('ROYAL RIDE · BERNER OBERLAND', 48, 248);

  // Minimalist schematic ascent elevation diagram
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.fillRect(48, 282, w - 96, 178);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 282, w - 96, 178);

  // Mountain slope silhouette
  ctx.beginPath();
  ctx.moveTo(64, 434);
  ctx.lineTo(132, 420);
  ctx.lineTo(254, 368);
  ctx.lineTo(396, 314);
  ctx.lineTo(448, 326);
  ctx.lineTo(448, 446);
  ctx.lineTo(64, 446);
  ctx.closePath();
  ctx.fillStyle = 'rgba(180, 190, 200, 0.13)';
  ctx.fill();

  // Cable ascent vector line
  ctx.strokeStyle = '#d42932';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(92, 420);
  ctx.lineTo(408, 312);
  ctx.stroke();

  // Station nodes
  for (const [nx, ny] of [
    [92, 420],
    [408, 312],
  ]) {
    ctx.fillStyle = '#f2f1ec';
    ctx.beginPath();
    ctx.arc(nx, ny, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Elevation labels
  ctx.fillStyle = '#e6e5e0';
  ctx.font = '700 24px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillText('1283 m', 68, 396);
  ctx.fillText('2230 m', 346, 354);
  ctx.fillStyle = '#9aa1aa';
  ctx.font = '500 18px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillText('Wengen', 68, 444);
  ctx.fillText('Männlichen', 332, 378);
  ctx.restore();

  // Clean tabular technical specs
  const specs: Array<[string, string]> = [
    ['HÖHENDIFFERENZ', '947 m'],
    ['STRECKENLÄNGE', '1909 m'],
    ['FAHRZEIT', '5 min'],
    ['KABINE', 'Nr. 1 · Max. 75 Pers.'],
    ['ANLAGE', '71.057'],
  ];

  let y = 510;
  for (const [label, val] of specs) {
    ctx.fillStyle = '#8e959e';
    ctx.font = '600 18px "Helvetica Neue", Helvetica, Arial, sans-serif';
    ctx.fillText(label, 52, y);
    ctx.fillStyle = '#ecebe6';
    ctx.font = '600 21px "Helvetica Neue", Helvetica, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(val, w - 52, y);
    ctx.textAlign = 'left';

    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(52, y + 14);
    ctx.lineTo(w - 52, y + 14);
    ctx.stroke();
    y += 42;
  }

  // Swiss safety footer
  ctx.fillStyle = '#9aa1aa';
  ctx.font = '500 16px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillText('WENGEN · BERNER OBERLAND', 52, h - 42);

  return finalizeTexture(canvas, { srgb: true, clamp: true });
}

function buildIntercomPanelTexture(route: Route): THREE.CanvasTexture {
  const city = route === 'nyc';
  const rio = route === 'rio';
  const north = route === 'tromso';
  const w = 256;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w / 2, h / 2);
  ctx.scale(0.5, 0.5);

  // Satin brushed stainless steel faceplate
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, '#a6abb1');
  grad.addColorStop(0.5, '#c0c4c8');
  grad.addColorStop(1, '#9ca2a8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#383d42';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  // Header label
  ctx.fillStyle = '#1f2328';
  ctx.font = '700 22px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(north ? 'NØDANROP' : rio ? 'INTERFONE' : city ? 'INTERCOM' : 'SPRECHSTELLE', w * 0.5, 56);
  ctx.font = '600 16px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillStyle = '#424850';
  ctx.fillText(north ? 'EMERGENCY CALL' : rio ? 'EMERGÊNCIA' : city ? 'CALL OPERATOR' : 'INTERCOM · NOTRUF', w * 0.5, 80);

  // Speaker grille slots
  ctx.fillStyle = '#1c1f24';
  for (let i = 0; i < 8; i++) {
    const sy = 112 + i * 16;
    ctx.beginPath();
    ctx.roundRect(52, sy, w - 104, 7, 3.5);
    ctx.fill();
  }

  // Status LED indicator
  ctx.fillStyle = '#1d2226';
  ctx.beginPath();
  ctx.arc(w * 0.5, 272, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#46b868';
  ctx.beginPath();
  ctx.arc(w * 0.5, 272, 7, 0, Math.PI * 2);
  ctx.fill();

  // Tactile recessed Swiss red call button
  ctx.fillStyle = '#25292e';
  ctx.beginPath();
  ctx.arc(w * 0.5, 362, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c4222a';
  ctx.beginPath();
  ctx.arc(w * 0.5, 362, 42, 0, Math.PI * 2);
  ctx.fill();

  // Clean bell/call icon inside button
  ctx.strokeStyle = '#f4f4f1';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(w * 0.5, 360, 15, Math.PI, 0, false);
  ctx.lineTo(w * 0.5 + 19, 376);
  ctx.lineTo(w * 0.5 - 19, 376);
  ctx.closePath();
  ctx.stroke();

  ctx.fillStyle = '#262b30';
  ctx.font = '600 15px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillText(north ? 'TRYKK OG SNAKK' : rio ? 'APERTE PARA FALAR' : city ? 'PUSH TO TALK' : 'DRÜCKEN / PRESS', w * 0.5, 456);

  return finalizeTexture(canvas, { srgb: true, clamp: true });
}

function buildDoorSafetyDecal(route: Route): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size / 2, size / 2);
  ctx.scale(0.5, 0.5);
  ctx.clearRect(0, 0, size, size);

  // Restrained translucent frosted-glass safety decal
  ctx.fillStyle = 'rgba(240, 240, 236, 0.72)';
  ctx.beginPath();
  ctx.roundRect(14, 14, size - 28, size - 28, 18);
  ctx.fill();

  ctx.strokeStyle = 'rgba(32, 36, 40, 0.65)';
  ctx.lineWidth = 5;
  ctx.stroke();

  // Minimalist red Swiss prohibition ring
  ctx.strokeStyle = '#c22028';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(size * 0.5, 98, 48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(size * 0.5 - 32, 98 - 32);
  ctx.lineTo(size * 0.5 + 32, 98 + 32);
  ctx.stroke();

  // Stylized door arrows inside
  ctx.fillStyle = '#22262b';
  ctx.fillRect(size * 0.5 - 24, 92, 16, 12);
  ctx.fillRect(size * 0.5 + 8, 92, 16, 12);

  ctx.fillStyle = '#1f2328';
  ctx.font = '700 22px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.textAlign = 'center';
  const warning = route === 'tromso' ? 'IKKE LEN DEG' : route === 'rio' ? 'NÃO SE APOIE'
    : route === 'nyc' ? 'STAND CLEAR' : 'NICHT ANLEHNEN';
  ctx.fillText(warning, size * 0.5, 186);
  ctx.font = '600 17px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillStyle = '#3b4046';
  ctx.fillText('DO NOT LEAN', size * 0.5, 214);

  return finalizeTexture(canvas, { srgb: true, clamp: true });
}

function buildExteriorSideLivery(carNumber: 1 | 2): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 100);
  ctx.fillStyle = '#fff';
  ctx.fillRect(18, 39, 66, 22);
  ctx.fillRect(40, 17, 22, 66);
  ctx.textAlign = 'center';
  ctx.font = 'bold 54px Helvetica, Arial, sans-serif';
  ctx.fillText('WENGEN   –   MÄNNLICHEN', 512, 72);
  ctx.font = 'bold 65px Helvetica, Arial, sans-serif';
  ctx.fillText(String(carNumber), 970, 74);
  return finalizeTexture(canvas, { srgb: true, clamp: true });
}

// 352x100 (200 px/m) split into two 176x100 halves for the fixed outer bays (z +/-1.68..2.56)
// flanking the -X sliding doors so nothing is overlapped or clipped when doors open.
function buildExteriorBoardingSideLivery(carNumber: 1 | 2): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(352, 100);
  ctx.fillStyle = '#fff';
  // Left fixed bay (u 0..0.5): bright Swiss cross + clean minimalist alpine peak & rule mark
  ctx.fillRect(18, 39, 66, 22);
  ctx.fillRect(40, 17, 22, 66);
  ctx.fillRect(104, 62, 54, 4);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 4;
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(106, 56);
  ctx.lineTo(123, 35);
  ctx.lineTo(133, 47);
  ctx.lineTo(144, 30);
  ctx.lineTo(157, 56);
  ctx.stroke();

  // Right fixed bay (u 0.5..1): matching clean accent bar + bold car number
  ctx.fillRect(196, 48, 56, 4);
  ctx.textAlign = 'center';
  ctx.font = 'bold 65px Helvetica, Arial, sans-serif';
  ctx.fillText(String(carNumber), 298, 74);
  return finalizeTexture(canvas, { srgb: true, clamp: true });
}

function buildExteriorNoseLivery(carNumber: 1 | 2): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w / 2, h / 2);
  ctx.scale(0.5, 0.5);
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(242, 241, 236, 0.85)';
  ctx.fillRect(24, 124, 136, 5);
  ctx.fillRect(w - 160, 124, 136, 5);

  drawSwissCross(ctx, w * 0.5 - 52, 126, 74, true);

  ctx.fillStyle = '#f4f3ee';
  ctx.font = '800 44px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('LWM', w * 0.5 + 2, 124);
  ctx.font = '600 24px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillStyle = 'rgba(244, 243, 238, 0.9)';
  ctx.fillText(`KABINE ${carNumber}`, w * 0.5 + 3, 156);

  return finalizeTexture(canvas, { srgb: true, clamp: true });
}

function buildRoofDeckTextures(): {
  roofDeckColor: THREE.CanvasTexture;
  roofDeckBump: THREE.CanvasTexture;
} {
  const size = 256;
  const [cCol, ctxCol] = makeCanvas(size, size);
  const [cBmp, ctxBmp] = makeCanvas(size, size);

  ctxCol.fillStyle = '#2d3238';
  ctxCol.fillRect(0, 0, size, size);
  ctxBmp.fillStyle = '#707070';
  ctxBmp.fillRect(0, 0, size, size);

  // Extruded non-slip aluminum rooftop balcony slats with drainage grooves
  const slats = 16;
  const slatW = size / slats;
  for (let i = 0; i < slats; i++) {
    const x = i * slatW;
    ctxCol.fillStyle = '#171a1e';
    ctxCol.fillRect(x, 0, 2.5, size);
    ctxBmp.fillStyle = '#181818';
    ctxBmp.fillRect(x, 0, 2.5, size);

    ctxCol.fillStyle = '#383e45';
    ctxCol.fillRect(x + 2.5, 0, slatW - 2.5, size);
    ctxBmp.fillStyle = '#c8c8c8';
    ctxBmp.fillRect(x + 2.5, 0, slatW - 2.5, size);

    for (let g = 1; g <= 3; g++) {
      const gx = x + 2.5 + ((slatW - 2.5) * g) / 4;
      ctxCol.fillStyle = '#262a30';
      ctxCol.fillRect(gx, 0, 1, size);
      ctxBmp.fillStyle = '#686868';
      ctxBmp.fillRect(gx, 0, 1, size);
    }
  }

  return {
    roofDeckColor: finalizeTexture(cCol, { srgb: true, repeatX: 3, repeatY: 4, anisotropy: 4 }),
    roofDeckBump: finalizeTexture(cBmp, { srgb: false, repeatX: 3, repeatY: 4, anisotropy: 4 }),
  };
}

export function getSharedTextures(): SharedTextureSet {
  if (!cachedShared) {
    cachedShared = {
      ...buildCeilingTextures(),
      ...buildBrushedMetalTextures(),
      ...buildRoofDeckTextures(),
    };
  }
  return cachedShared;
}

function tramPlaque(rio: boolean) {
  const [canvas, ctx] = makeCanvas(384, 576);
  ctx.fillStyle = rio ? '#0c423f' : '#102637';
  ctx.fillRect(0, 0, 384, 576);
  ctx.fillStyle = '#f4b641';
  ctx.fillRect(0, 0, 384, 14);
  ctx.font = 'bold 22px Arial';
  ctx.fillText(rio ? 'RIO DE JANEIRO' : 'NEW YORK CITY', 30, 60);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 38px Arial';
  ctx.fillText(rio ? 'Pão de Açúcar' : 'East River', 28, 115);
  ctx.fillText(rio ? 'Trechos 1 e 2' : 'Tramway', 28, 157);
  ctx.fillStyle = rio ? '#f4b641' : '#dc3d2f';
  ctx.fillRect(51, 219, 10, rio ? 186 : 156);
  const stops = rio ? ['Praia Vermelha', 'Morro da Urca', 'Pão de Açúcar'] : ['Manhattan', 'Roosevelt Island'];
  const details = rio ? ['Av. Pasteur', '220 m', '396 m'] : ['Second Avenue', 'Main Street'];
  for (const [i, stop] of stops.entries()) {
    const y = 219 + i * (rio ? 93 : 156);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(56, y, 15, 0, Math.PI * 2); ctx.fill();
    ctx.font = 'bold 29px Arial';
    ctx.fillText(stop, 88, y + 10);
    ctx.font = '22px Arial';
    ctx.fillText(details[i], 88, y + 44);
  }
  ctx.fillStyle = '#f4b641';
  ctx.font = 'bold 23px Arial';
  ctx.fillText(rio ? 'NÃO SE APOIE NA PORTA' : 'STAND CLEAR OF DOORS', 30, 504);
  ctx.font = '21px Arial';
  ctx.fillText(rio ? 'Segure no corrimão' : 'Hold handrail while in motion', 30, 544);
  return finalizeTexture(canvas, { srgb: true, clamp: true });
}

function fjellheisenPlaque() {
  const [canvas, ctx] = makeCanvas(384, 576);
  ctx.fillStyle = '#eae6db';
  ctx.fillRect(0, 0, 384, 576);
  ctx.fillStyle = '#19282f';
  ctx.fillRect(0, 0, 384, 132);
  ctx.fillStyle = '#faf6ef';
  ctx.font = 'bold 51px Arial';
  ctx.fillText('Fjellheisen', 32, 79);
  ctx.font = 'bold 19px Arial';
  ctx.fillText('T R O M S Ø     /     V O G N   0 1', 35, 111);
  ctx.fillStyle = '#b3202e';
  ctx.fillRect(47, 201, 10, 137);
  for (const [y, stop, altitude] of [[201, 'Storsteinen', '421 moh.'], [338, 'Tromsdalen', 'Solliveien']] as const) {
    ctx.fillStyle = '#19282f';
    ctx.beginPath(); ctx.arc(52, y, 15, 0, 2 * Math.PI); ctx.fill();
    ctx.font = 'bold 39px Arial';
    ctx.fillText(stop, 88, y + 12);
    ctx.font = '26px Arial';
    ctx.fillText(altitude, 89, y + 51);
  }
  ctx.fillStyle = '#912026';
  ctx.fillRect(28, 443, 328, 3);
  ctx.font = 'bold 27px Arial';
  ctx.fillText('Hold deg fast', 34, 491);
  ctx.fillStyle = '#19282f';
  ctx.font = '23px Arial';
  ctx.fillText('Hold the handrail', 34, 525);
  return finalizeTexture(canvas, { srgb: true, clamp: true });
}

function fjellheisenVinyl(carNumber: 1 | 2): LiveryTextureSet {
  function panel(width: number, labels: [string, number, number, number][]) {
    const [canvas, ctx] = makeCanvas(width, 180);
    ctx.fillStyle = '#fffaf1';
    ctx.textAlign = 'center';
    for (const [text, x, baseline, size] of labels) {
      ctx.font = `600 ${size}px Arial, sans-serif`;
      ctx.fillText(text, x, baseline);
    }
    return finalizeTexture(canvas, { srgb: true, clamp: true });
  }
  const number = `0${carNumber}`;
  return {
    // Clear all three closure strips on the bi-parting doors. The two
    // fixed bays on the platform side share a single, split UV island.
    exteriorSideLivery: panel(1840, [['Fjellheisen', 287, 111, 85], ['T R O M S Ø', 1468, 103, 46], [number, 1761, 117, 75]]),
    exteriorBoardingSideLivery: panel(632, [['Fjellheisen', 158, 89, 54], ['T R O M S Ø', 158, 133, 25], [number, 474, 126, 102]]),
    exteriorNoseLivery: panel(460, [['Fjellheisen', 230, 85, 62], [`T R O M S Ø    /    ${number}`, 230, 137, 26]]),
  };
}

export function getInteriorTextures(route: Route): InteriorTextureSet {
  const existing = interiors.get(route);
  if (existing) return existing;
  const textures = {
    ...buildFloorTextures(),
    routePlaqueColor: route === 'wengen' ? buildRoutePlaqueTexture()
      : route === 'tromso' ? fjellheisenPlaque() : tramPlaque(route === 'rio'),
    intercomPanelColor: buildIntercomPanelTexture(route),
    doorSafetyDecal: buildDoorSafetyDecal(route),
  };
  interiors.set(route, textures);
  return textures;
}

export function getLiveryTextures(carNumber: 1 | 2, route: Route): LiveryTextureSet {
  if (route === 'tromso') return fjellheisenVinyl(carNumber);
  if (route === 'wengen') {
    return {
      exteriorSideLivery: buildExteriorSideLivery(carNumber),
      exteriorBoardingSideLivery: buildExteriorBoardingSideLivery(carNumber),
      exteriorNoseLivery: buildExteriorNoseLivery(carNumber),
    };
  }
  function lettering(width: number, label: string, split = false) {
    const [canvas, ctx] = makeCanvas(width, 128);
    ctx.fillStyle = route === 'rio' ? '#104238' : '#f6f4e7';
    ctx.textAlign = 'center';
    ctx.font = 'bold 56px Arial';
    ctx.fillText(label, split ? width * .25 : width * .455, 85, width * (split ? .37 : .78));
    ctx.font = 'bold 65px Arial';
    ctx.fillText(`0${carNumber}`, width * (split ? .75 : .929), 86, width * (split ? .28 : .11));
    ctx.fillStyle = '#fabd42';
    ctx.fillRect(10, 113, width - 20, 6);
    return finalizeTexture(canvas, { srgb: true, clamp: true });
  }
  return {
    exteriorSideLivery: lettering(1200, route === 'rio' ? 'PÃO DE AÇÚCAR' : 'ROOSEVELT ISLAND TRAMWAY'),
    exteriorBoardingSideLivery: lettering(430, route === 'rio' ? 'URCA' : 'TRAM', true),
    exteriorNoseLivery: lettering(394, route === 'rio' ? 'RIO' : 'NEW YORK'),
  };
}
