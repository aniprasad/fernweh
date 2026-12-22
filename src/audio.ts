import type { Journey } from './journey';
import { supports } from './lift';

const PASS_HALF_WINDOW = 8;
const TRANSIENT_DURATION = 0.25;
const FOUNTAIN_X = -16.5;
const FOUNTAIN_Z = 7.6;
// Prevailing ridge wind at Männlichen (aligned with the summit Swiss flag).
const WIND_FROM_X = -0.381;
const WIND_FROM_Z = 0.925;
const MAX_TOWER_STEP = 0.005;
const TOWER_COOLDOWN = 4;
const ROCKER_DELAYS = [0.03, 0.175, 0.33, 0.475] as const;

type FerrySound = { level: number, dx: number, dz: number, shift: number };

// [baseFreqHz, Q, baseGain]
const HARMONIC_MODES: readonly (readonly [number, number, number])[] = [
  [124, 8.0, 0.095],
  [188, 9.0, 0.056],
  [295, 10.0, 0.026],
];

// [filterType, baseFreqHz, minFreqHz, Q, peakGain, envPower]
const SWISH_BANDS: readonly (readonly [BiquadFilterType, number, number, number, number, number])[] = [
  ["bandpass", 540, 180, 1.05, 0.42, 1.0],
  ["lowpass", 220, 90, 1.4, 0.36, 1.35],
  ["bandpass", 290, 110, 3.2, 0.19, 1.6],
];

interface BurstSpec {
  freq: number;
  q: number;
  attack: number;
  peak: number;
  decay: number;
  duration: number;
}

interface TapSpec {
  type: OscillatorType;
  f0: number;
  f1: number;
  glide: number;
  attack: number;
  peak: number;
  decay: number;
  stop: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function maxFreq(ctx: AudioContext): number {
  return Math.min(18000, ctx.sampleRate * 0.45);
}

function hasWebkitAudioContext(
  scope: object,
): scope is { webkitAudioContext: typeof AudioContext } {
  return (
    "webkitAudioContext" in scope &&
    typeof Reflect.get(scope, "webkitAudioContext") === "function"
  );
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof globalThis.AudioContext === "function") {
    return globalThis.AudioContext;
  }
  const scope: object = globalThis;
  return hasWebkitAudioContext(scope) ? scope.webkitAudioContext : null;
}

function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateNoise(length: number, kind: "pink" | "brown", rand: () => number): Float32Array {
  const out = new Float32Array(length);
  if (kind === "pink") {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i += 1) {
      const w = rand() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      out[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
      b6 = w * 0.115926;
    }
    return out;
  }

  let brown = 0, prevIn = 0, prevOut = 0;
  for (let i = 0; i < length; i += 1) {
    brown = 0.985 * brown + 0.045 * (rand() * 2 - 1);
    const hp = brown - prevIn + 0.995 * prevOut;
    prevIn = brown;
    prevOut = hp;
    out[i] = hp;
  }
  return out;
}

function makeSeamlessLoop(raw: Float32Array, loopLength: number, overlap: number): Float32Array {
  const out = raw.slice(0, loopLength);
  for (let i = 0; i < overlap; i += 1) {
    const phase = (i / overlap) * (Math.PI * 0.5);
    out[i] = out[i] * Math.sin(phase) + raw[loopLength + i] * Math.cos(phase);
  }
  let sumSq = 0;
  for (let i = 0; i < loopLength; i += 1) {
    sumSq += out[i] * out[i];
  }
  const scale = 0.3 / (Math.sqrt(sumSq / loopLength) || 1);
  for (let i = 0; i < loopLength; i += 1) {
    out[i] = clamp(out[i] * scale, -0.95, 0.95);
  }
  return out;
}

function createLoopedNoiseBuffer(
  ctx: AudioContext,
  durationSeconds: number,
  channels: 1 | 2,
  kind: "pink" | "brown",
  seed: number,
  stereoCorrelation = 0,
): AudioBuffer {
  const sr = ctx.sampleRate;
  const loopLength = Math.max(1024, Math.floor(sr * durationSeconds));
  const overlap = Math.min(Math.floor(sr * 0.5), Math.floor(loopLength * 0.25));
  const rand = createPrng(seed);
  const buffer = ctx.createBuffer(channels, loopLength, sr);
  const ch0 = makeSeamlessLoop(generateNoise(loopLength + overlap, kind, rand), loopLength, overlap);

  if (channels === 1) {
    buffer.getChannelData(0).set(ch0);
    return buffer;
  }

  const ch1 = makeSeamlessLoop(generateNoise(loopLength + overlap, kind, rand), loopLength, overlap);
  if (stereoCorrelation > 0) {
    const keep = Math.sqrt(1 - stereoCorrelation * stereoCorrelation);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);
    for (let i = 0; i < loopLength; i += 1) {
      left[i] = clamp(ch0[i] * stereoCorrelation + ch1[i] * keep, -0.95, 0.95);
      right[i] = clamp(ch0[i] * stereoCorrelation - ch1[i] * keep, -0.95, 0.95);
    }
  } else {
    buffer.getChannelData(0).set(ch0);
    buffer.getChannelData(1).set(ch1);
  }
  return buffer;
}

function createTransientBuffer(ctx: AudioContext, seed: number): AudioBuffer {
  const length = Math.max(256, Math.floor(ctx.sampleRate * TRANSIENT_DURATION));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const rand = createPrng(seed);
  for (let i = 0; i < length; i += 1) {
    data[i] = (rand() * 2 - 1) * 0.95;
  }
  return buffer;
}

function makeFilter(
  ctx: AudioContext,
  type: BiquadFilterType,
  frequency: number,
  q: number,
  gain = 0,
): BiquadFilterNode {
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  filter.Q.value = q;
  if (gain !== 0) {
    filter.gain.value = gain;
  }
  return filter;
}

function addBand(
  ctx: AudioContext,
  source: AudioNode,
  dest: AudioNode,
  type: BiquadFilterType,
  frequency: number,
  q: number,
  gainValue: number,
) {
  const filter = makeFilter(ctx, type, frequency, q);
  const gain = ctx.createGain();
  gain.gain.value = gainValue;
  source.connect(filter).connect(gain).connect(dest);
  return { filter, gain };
}

function applyEnvelope(
  param: AudioParam,
  t0: number,
  attack: number,
  peak: number,
  decay: number,
): void {
  param.setValueAtTime(1e-4, t0);
  param.linearRampToValueAtTime(peak, t0 + attack);
  param.exponentialRampToValueAtTime(1e-4, t0 + decay);
}

function playBurst(
  ctx: AudioContext,
  buffer: AudioBuffer,
  dest: AudioNode,
  t0: number,
  offset: number,
  spec: BurstSpec,
): void {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const gain = ctx.createGain();
  applyEnvelope(gain.gain, t0, spec.attack, spec.peak, spec.decay);
  src.connect(makeFilter(ctx, "bandpass", clamp(spec.freq, 200, maxFreq(ctx)), spec.q))
    .connect(gain)
    .connect(dest);
  src.start(t0, offset, spec.duration);
}

function playTap(ctx: AudioContext, dest: AudioNode, t0: number, spec: TapSpec): OscillatorNode {
  const osc = ctx.createOscillator();
  const ceiling = maxFreq(ctx);
  osc.type = spec.type;
  osc.frequency.setValueAtTime(clamp(spec.f0, 40, ceiling), t0);
  osc.frequency.exponentialRampToValueAtTime(clamp(spec.f1, 40, ceiling), t0 + spec.glide);
  const gain = ctx.createGain();
  applyEnvelope(gain.gain, t0, spec.attack, spec.peak, spec.decay);
  osc.connect(gain).connect(dest);
  osc.start(t0);
  osc.stop(t0 + spec.stop);
  return osc;
}

function startLoopSource(ctx: AudioContext, buffer: AudioBuffer): AudioBufferSourceNode {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.start();
  return source;
}

function createSoundGraph(ctx: AudioContext, initiallyMuted: boolean, fxRand: () => number) {
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -6;
  compressor.knee.value = 12;
  compressor.ratio.value = 6;
  compressor.attack.value = 0.005;
  compressor.release.value = 0.12;
  compressor.connect(ctx.destination);

  const muteGain = ctx.createGain();
  muteGain.gain.value = initiallyMuted ? 0 : 1;
  muteGain.connect(compressor);

  const ambienceGate = ctx.createGain();
  ambienceGate.gain.value = 0;
  ambienceGate.connect(muteGain);
  const motion = ctx.createGain();
  motion.gain.value = 0;
  motion.connect(ambienceGate);

  const walkBus = ctx.createGain();
  walkBus.connect(ambienceGate);

  const sfxBus = ctx.createGain();
  sfxBus.connect(muteGain);

  const airSource = startLoopSource(ctx, createLoopedNoiseBuffer(ctx, 9.7, 2, "pink", 0x10293847));
  const rumbleBuffer = createLoopedNoiseBuffer(ctx, 7.3, 2, "brown", 0x74839201, 0.8);
  const rumbleSource = startLoopSource(ctx, rumbleBuffer);
  const swishSource = startLoopSource(ctx, createLoopedNoiseBuffer(ctx, 5.9, 1, "pink", 0x336699cc));
  const transientBuffer = createTransientBuffer(ctx, 0x9e3779b9);
  const outdoor = addBand(ctx, airSource, ambienceGate, "lowpass", 1300, .35, 0);
  const exterior = makeFilter(ctx, "lowpass", 12500, .65);
  exterior.connect(ambienceGate);
  const platform = addBand(ctx, rumbleSource, exterior, "bandpass", 330, 1.4, 0);
  const doorway = ctx.createStereoPanner();
  doorway.connect(ambienceGate);
  const doorAir = addBand(ctx, swishSource, doorway, "bandpass", 1400, .72, 0);
  const doorMotor = addBand(ctx, swishSource, doorway, "bandpass", 740, 2, 0);
  const doorDrive = addBand(ctx, rumbleSource, doorway, "bandpass", 190, 5, 0);
  let nextCall = 0;
  let nextChirrup = 0;
  let gateReady = true;
  const trees = ctx.createStereoPanner();
  trees.connect(exterior);
  const leaves = addBand(ctx, swishSource, trees, "bandpass", 3350, .62, 0);

  // Wengen village fountain at (-16.5, 7.6): localized stereo stream & trough pour.
  const fountainPanner = ctx.createStereoPanner();
  const fountainGain = ctx.createGain();
  fountainGain.gain.value = 0;
  const fountainTone = makeFilter(ctx, "lowpass", 2200, 0.7);
  fountainTone.connect(fountainPanner).connect(fountainGain).connect(ambienceGate);
  const fountainSplash = addBand(ctx, swishSource, fountainTone, "bandpass", 1680, 0.85, 0.22);
  const fountainPour = addBand(ctx, swishSource, fountainTone, "bandpass", 720, 1.55, 0.28);
  addBand(ctx, swishSource, fountainTone, "lowpass", 310, 0.85, 0.16);

  // Ridge wind responds to shelter and listener heading.
  const summitPanner = ctx.createStereoPanner();
  summitPanner.connect(ambienceGate);
  const summitWind = addBand(ctx, swishSource, summitPanner, "bandpass", 460, 0.85, 0);
  const summitAir = addBand(ctx, swishSource, summitPanner, "lowpass", 240, 0.7, 0);
  const traffic = ctx.createStereoPanner();
  traffic.connect(exterior);
  const tires = addBand(ctx, swishSource, traffic, "bandpass", 930, .67, 0);
  const engines = addBand(ctx, rumbleSource, traffic, "bandpass", 116, 1.65, 0);
  const river = addBand(ctx, airSource, ambienceGate, "bandpass", 630, .55, 0);
  const waterline = ctx.createStereoPanner();
  waterline.connect(ambienceGate);
  const lap = addBand(ctx, swishSource, waterline, "bandpass", 1450, 1.15, 0);
  const wash = addBand(ctx, airSource, waterline, "lowpass", 450, .69, 0);
  const ferry = ctx.createStereoPanner();
  ferry.connect(ambienceGate);
  const propeller = addBand(ctx, rumbleSource, ferry, "bandpass", 86, 4.2, 0);
  const diesel = addBand(ctx, airSource, ferry, "bandpass", 167, 5.2, 0);

  // Layer 1: Enclosed cabin mountain air & subtle high-altitude seal draft
  const airLowpass = makeFilter(ctx, "lowpass", 320, 0.6);
  const airBedGain = ctx.createGain();
  airBedGain.gain.value = 0.15;
  airSource.connect(airLowpass).connect(makeFilter(ctx, "highpass", 55, 0.7)).connect(airBedGain).connect(ambienceGate);
  const airDraft = addBand(ctx, airSource, ambienceGate, "bandpass", 820, 1.8, 0.032);

  // Layer 2: Cable roller rumble, sheave strand grain, and understated modal harmonics
  const rollerLowpass = makeFilter(ctx, "lowpass", 162, 1.05);
  const rollerBodyGain = ctx.createGain();
  rollerBodyGain.gain.value = 0.22;
  rumbleSource
    .connect(makeFilter(ctx, "highpass", 28, 0.7))
    .connect(rollerLowpass)
    .connect(makeFilter(ctx, "peaking", 78, 1.4, 2.5))
    .connect(rollerBodyGain)
    .connect(motion);

  const rollerGrain = addBand(ctx, airSource, motion, "bandpass", 250, 2.2, 0.135);
  const rollerLfo = ctx.createOscillator();
  rollerLfo.frequency.value = 2.15;
  const rollerLfoDepth = ctx.createGain();
  rollerLfoDepth.gain.value = 0.02;
  rollerLfo.connect(rollerLfoDepth).connect(rollerGrain.gain.gain);
  rollerLfo.start();

  const harmonics = HARMONIC_MODES.map(([baseFreq, q, baseGain]) => ({
    baseFreq,
    baseGain,
    ...addBand(ctx, airSource, motion, "bandpass", baseFreq, q, baseGain),
  }));

  const humOsc = ctx.createOscillator();
  humOsc.frequency.value = 82;
  const humGain = ctx.createGain();
  humGain.gain.value = 0.0045;
  humOsc.connect(humGain).connect(motion);
  humOsc.start();

  // The opposite cabin passes at the midpoint of either ride length.
  const passPanner = ctx.createStereoPanner();
  passPanner.connect(motion);
  const swishBands = SWISH_BANDS.map(([type, baseFreq, minFreq, q, peakGain, exp]) => ({
    baseFreq,
    minFreq,
    peakGain,
    exp,
    ...addBand(ctx, swishSource, passPanner, type, baseFreq, q, 0),
  }));

  return {
    setMuted(muted: boolean): void {
      const target = muted ? 0 : 1;
      const now = ctx.currentTime;
      if (ctx.state === "running") {
        muteGain.gain.setTargetAtTime(target, now, 0.025);
      } else {
        muteGain.gain.cancelScheduledValues(now);
        muteGain.gain.setValueAtTime(target, now);
      }
    },

    setPlaying(playing: boolean, now: number): void {
      ambienceGate.gain.setTargetAtTime(playing ? 1 : 0, now, playing ? 0.32 : 0.16);
    },

    updateMix(trip: Journey, pan: number, now: number, vessel?: FerrySound): void {
      const ceiling = maxFreq(ctx);
      const t = trip.clock;
      const progress = trip.fraction;
      const rightX = Math.cos(trip.yaw);
      const rightZ = -Math.sin(trip.yaw);
      const fwdX = -Math.sin(trip.yaw);
      const fwdZ = -Math.cos(trip.yaw);

      const city = trip.route === 'nyc';
      const alps = trip.route === 'wengen';
      const rio = trip.route === 'rio';
      const arctic = trip.route === 'tromso';
      const praia = rio && !trip.upperLine ? 1 - smoothstep(.02, .6, progress) : 0;
      const atSummit = (alps || arctic) && trip.phase === 'station' && progress > .5;
      const rx = -trip.x;
      const hallLeak = atSummit ? smoothstep(2.4, 8.2, rx) : 0;
      const breezeway = atSummit ? smoothstep(7.6, 11.4, rx) : 0;
      const deckOpen = atSummit ? (arctic ? smoothstep(11.5, 16, rx) : smoothstep(13.0, 26.5, rx)) : 0;
      const edgeExpose = atSummit
        ? smoothstep(28.0, 35.5, rx) * .12 + smoothstep(1.5, 5.0, -trip.z) * .08 * deckOpen
        : 0;
      const summitExposure = clamp(.14 * hallLeak + .48 * breezeway + .30 * deckOpen + edgeExpose, 0, 1);

      const outside = trip.phase === 'station'
        ? (atSummit ? summitExposure : smoothstep(4, 13, rx))
        : 0;
      // The open doorway is a directional path into the cabin. As the
      // rubber seals seat, the glass cuts tire hiss more than engine rumble.
      const dx = -1.85 - trip.x;
      const distance = Math.hypot(dx, trip.z, .65);
      doorway.pan.setTargetAtTime(.8 * (dx * rightX - trip.z * rightZ) / distance, now, .04);
      const slide = trip.doorSlide;
      const plug = trip.doorPlug;
      const gap = .82 * Math.sqrt(slide) + .18 * plug;
      const inside = smoothstep(-2.4, -1.55, trip.x);
      const transmission = 1 - inside * (1 - gap);
      const opening = inside * gap / (1 + .07 * distance * distance);
      exterior.frequency.setTargetAtTime(Math.min(ceiling, 530 + 12000 * transmission ** 2), now, .045);
      doorAir.filter.frequency.setTargetAtTime((city ? 1550 : 1020) * (.56 + .44 * gap), now, .06);
      doorAir.gain.gain.setTargetAtTime(opening * (city ? .125 : .097) * (1 + .12 * Math.sin(t * 1.7)), now, .045);
      const speed = trip.speed;
      motion.gain.setTargetAtTime(Math.sqrt(speed), now, .1);

      if ((alps || arctic) && progress > .5) {
        const windRight = WIND_FROM_X * rightX + WIND_FROM_Z * rightZ;
        const windFace = WIND_FROM_X * fwdX + WIND_FROM_Z * fwdZ;
        const gust = .84 + .18 * Math.sin(.53 * t + .6) + .11 * Math.sin(1.17 * t + 2.4) + .06 * Math.sin(2.09 * t + 4.1)
          + (arctic ? .32 * Math.sin(.176*t + .6) ** 4 : 0);
        outdoor.filter.frequency.setTargetAtTime(
          clamp(380 + summitExposure * 920 + Math.max(0, windFace) * 190 * summitExposure + (gust - .84) * 420, 260, ceiling),
          now, .2,
        );
        outdoor.gain.gain.setTargetAtTime(summitExposure * .145 * gust * (.92 + .12 * windFace), now, .28);
        summitPanner.pan.setTargetAtTime(
          clamp(windRight * .58 * smoothstep(.12, .72, summitExposure), -.62, .62),
          now, .06,
        );
        summitWind.filter.frequency.setTargetAtTime(
          clamp(340 + summitExposure * 310 + windFace * 115 * summitExposure + (gust - .84) * 280, 220, ceiling),
          now, .16,
        );
        summitWind.gain.gain.setTargetAtTime(
          summitExposure * .095 * gust * (.86 + .24 * (.5 + .5 * windFace)),
          now, .24,
        );
        summitAir.filter.frequency.setTargetAtTime(
          clamp(170 + summitExposure * 120 + windFace * 45 * summitExposure, 120, ceiling),
          now, .18,
        );
        summitAir.gain.gain.setTargetAtTime(summitExposure * .075 * gust, now, .24);
      } else {
        outdoor.filter.frequency.setTargetAtTime(1250, now, .25);
        outdoor.gain.gain.setTargetAtTime(outside * .08 * (1 + .21 * Math.sin(.67 * t)), now, .3);
        summitPanner.pan.setTargetAtTime(0, now, .15);
        summitWind.gain.gain.setTargetAtTime(0, now, .2);
        summitAir.gain.gain.setTargetAtTime(0, now, .2);
      }

      // The avenue traffic recedes behind the cabin. On the river the
      // moving bridge deck is to the south, regardless of travel direction.
      const channel = smoothstep(.54, .68, progress) * (1 - smoothstep(.86, .95, progress));
      const pier = city && progress > .95 ? outside * smoothstep(38, 101, -trip.z) : 0;
      const street = Math.max(outside, opening);
      const road = city ? (.65 + .35 * street) * (1 - .68 * smoothstep(.30, .83, progress)) * (1-.43*pier)
        : arctic ? (.12 + .29 * street) * (1 - smoothstep(.01, .31, progress))
        : praia * (.38 + .26 * street);
      const pass = (.5 + .5 * Math.sin(t * .82 + Math.sin(t * .67) * 2)) ** 4;
      traffic.pan.setTargetAtTime(clamp(-.54 * rightX + .21 * rightZ * Math.sin(t * .67), -.8, .8), now, .15);
      tires.filter.frequency.setTargetAtTime(510 + 650 * street + 380 * pass, now, .15);
      tires.gain.gain.setTargetAtTime(road * (.066 + .054 * pass), now, .17);
      engines.filter.frequency.setTargetAtTime(84 + 44 * pass, now, .27);
      engines.gain.gain.setTargetAtTime(road * (.095 + .048 * pass), now, .24);
      const surge = (.5+.5*Math.sin(2.18*t+1.64*Math.sin(t*.43))) ** 2;
      river.gain.gain.setTargetAtTime(city ? .038 * (channel + outside * progress) : 0, now, .33);
      // The beach falls behind the first car. At the interchange its
      // bearing changes in cabin coordinates but not in world space.
      const coast = rio ? (.68 + .28 * Math.sin(t * .76 + .7 * Math.sin(t * .39))) * (1 + .8 * praia) : 0;
      const waterPan = !rio ? -rightZ*.42+.18*rightX*Math.sin(1.17*t)
        : trip.upperLine ? -.55 * rightX - .24 * rightZ : -(.15 + .42*praia) * rightX - (.58 - .79*praia) * rightZ;
      waterline.pan.setTargetAtTime(clamp(waterPan,-.66,.66),now,.18);
      lap.filter.frequency.setTargetAtTime(1020+840*surge,now,.17);
      lap.gain.gain.setTargetAtTime(pier*(.037+.118*surge)+coast*.034,now,.11);
      wash.gain.gain.setTargetAtTime(pier*(.046+.058*surge)+coast*.082,now,.31);
      const load = vessel ? Math.min(1,vessel.level)*(.27*channel+.79*pier) : 0;
      const bearing = vessel ? (vessel.dx*rightX+vessel.dz*rightZ)/Math.max(.35,vessel.level) : 0;
      const pitch = 1 + .003*(vessel?.shift ?? 0) + .007*Math.sin(t*2.8);
      ferry.pan.setTargetAtTime(clamp(.83*bearing,-.83,.83),now,.12);
      propeller.filter.frequency.setTargetAtTime(81*pitch,now,.1);
      diesel.filter.frequency.setTargetAtTime(162*pitch,now,.1);
      propeller.gain.gain.setTargetAtTime(load*.098*(.94+.06*Math.sin(t*19.2)),now,.14);
      diesel.gain.gain.setTargetAtTime(load*.046,now,.19);

      const atWengen = alps && !trip.quick ? 1 - smoothstep(0, .02, progress) : 0;
      if (atWengen > .001) {
        const fdx = FOUNTAIN_X - trip.x;
        const fdz = FOUNTAIN_Z - trip.z;
        const fDist = Math.hypot(fdx, fdz);
        const plazaOpen = 1 - smoothstep(-11.5, -7.5, trip.x);
        const hallCut = 1 - smoothstep(-7.5, -2.5, trip.x);
        const distGain = (1 / (1 + (fDist / 4.2) ** 2)) * (1 - smoothstep(14, 21, fDist));
        const ripple = 1 + .08 * Math.sin(t * 1.37) + .05 * Math.sin(t * 2.79 + 1.1);
        const fLevel = atWengen * distGain * (.12 + .88 * plazaOpen) * hallCut;
        const fPan = fDist > .05
          ? clamp(((fdx * rightX + fdz * rightZ) / fDist) * .82 * smoothstep(.5, 2.2, fDist), -.85, .85)
          : 0;
        const bright = 1 - smoothstep(3, 13, fDist);
        fountainPanner.pan.setTargetAtTime(fPan, now, .04);
        fountainTone.frequency.setTargetAtTime(clamp(620 + (1180 + 2400 * bright) * plazaOpen, 500, ceiling), now, .14);
        fountainSplash.filter.frequency.setTargetAtTime(
          clamp(1550 + 260 * Math.sin(t * 1.13 + .4) + 120 * Math.sin(t * 2.41 + 1.9), 900, ceiling),
          now, .12,
        );
        fountainPour.filter.frequency.setTargetAtTime(
          clamp(710 + 70 * Math.sin(t * .89 + 2.3) + 35 * Math.sin(t * 1.87), 420, ceiling),
          now, .12,
        );
        fountainGain.gain.setTargetAtTime(fLevel * .24 * ripple, now, .12);
      } else {
        fountainGain.gain.setTargetAtTime(0, now, .15);
      }

      platform.gain.gain.setTargetAtTime((1 - outside) * (1 - speed) * (.065 + .085 * transmission), now, .075);
      const sliding = 2 * Math.sqrt(slide * (1 - slide));
      const seating = 2 * Math.sqrt(plug * (1 - plug));
      doorMotor.gain.gain.setTargetAtTime(.18 * sliding + .075 * seating, now, .025);
      doorMotor.filter.frequency.setTargetAtTime(390 + sliding * 450, now, .04);
      doorDrive.gain.gain.setTargetAtTime(.104 * sliding + .19 * seating, now, .025);
      doorDrive.filter.frequency.setTargetAtTime(154 + 78 * sliding - 56 * seating, now, .035);
      const twilight = smoothstep(385, 682, trip.sunsetSeconds);
      const foliage = rio ? outside * (1-.66*praia) : 0;
      const gust = .68 + .17*Math.sin(t*.86) + .12*Math.cos(t*1.54);
      leaves.gain.gain.setTargetAtTime(foliage * (.057 + twilight*.031) * gust, now, .23);
      leaves.filter.frequency.setTargetAtTime(2980 + 830*gust, now, .15);
      trees.pan.setTargetAtTime(.49*rightX + .23*rightZ, now, .14);
      if (foliage * twilight > .1 && now > nextChirrup) {
        nextChirrup = now + .65 + 2.1*fxRand();
        const pitch = 2800 + fxRand()*1150;
        for (const delay of [0,.058,.119,.179]) {
          playTap(ctx, trees, now + delay, {
            type: 'sine', f0: pitch*.963, f1: pitch, glide: .033, attack: .008,
            peak: .0024*foliage*twilight, decay: .044, stop: .05,
          });
        }
      }
      // One quiet confirmation as the passenger passes the reader. Re-arm
      // only outside the gates, not on every footstep or pause.
      if (!rio || trip.phase !== 'station' || Math.abs(rx-9.48) > 1.3) gateReady = true;
      else if (gateReady && trip.walking && Math.abs(rx-9.48) < .31) {
        gateReady = false;
        playTap(ctx, exterior, now, {
          type: 'sine', f0: 997, f1: 998, glide: .03, attack: .008, peak: .013, decay: .104, stop: .12,
        });
        playBurst(ctx, transientBuffer, exterior, now+.08, 0, {
          freq: 728, q: 2, attack: .004, peak: .033, decay: .07, duration: .09,
        });
      }
      if (rio && outside > .75 && now > nextCall && twilight < .89) {
        nextCall = now + 9 + fxRand() * 12;
        const pitch = 1230 + fxRand() * 310;
        for (const [delay, tone] of [[0, 1.4], [.2, 1.25], [.55, .91], [.68, 1.23]]) {
          playTap(ctx, exterior, now + delay, {
            type: 'sine', f0: pitch * tone, f1: pitch * (tone - .24),
            glide: .105, attack: .026, peak: .006*(1-twilight), decay: .165, stop: .19,
          });
        }
      } else if (alps && outside > .55 && progress < .5 && now > nextCall) {
        nextCall = now + 6 + fxRand() * 10;
        const pitch = 1750 + fxRand() * 600;
        for (const delay of [0, .19, .43]) {
          playTap(ctx, ambienceGate, now + delay, {
            type: 'sine', f0: pitch * (.88 + .3 * fxRand()), f1: pitch * (1.4 - delay),
            glide: .084, attack: .025, peak: .008, decay: .16, stop: .18,
          });
        }
      }
      const climb = 0.25 + 0.75 * smoothstep(0, 1, progress);
      const spanArch = Math.sin(Math.PI * progress);
      const breeze =
        0.5 + 0.27 * Math.sin(t * 0.43 + 0.7) + 0.15 * Math.sin(t * 0.91 + 2.1) + 0.08 * Math.sin(t * 1.57 + 4.3);

      airLowpass.frequency.setTargetAtTime(clamp(255 + climb * 75 + spanArch * 28 + breeze * 58, 180, ceiling), now, 0.14);
      airBedGain.gain.setTargetAtTime(0.125 + climb * 0.028 + breeze * 0.028, now, 0.14);
      airDraft.filter.frequency.setTargetAtTime(clamp(690 + climb * 160 + breeze * 190, 420, ceiling), now, 0.16);
      airDraft.gain.gain.setTargetAtTime(0.018 + (0.014 + 0.022 * spanArch) * breeze, now, 0.16);

      const tension = 0.5 + 0.29 * Math.sin(t * 0.31 + 1.2) + 0.21 * Math.sin(t * 0.79 + 3.7);
      const microLoad = 0.5 + 0.5 * Math.sin(t * 1.93 + 0.4);

      rollerLowpass.frequency.setTargetAtTime(clamp(138 + tension * 46 + microLoad * 12, 90, ceiling), now, 0.12);
      rollerBodyGain.gain.setTargetAtTime(0.205 + tension * 0.042 + microLoad * 0.012, now, 0.12);
      const loadOnCable = Math.abs(trip.pull);
      const rolling = .76 + .24 * speed;
      rollerGrain.filter.frequency.setTargetAtTime(clamp((222 + tension * 64 + microLoad * 16) * rolling, 150, ceiling), now, 0.1);
      rollerGrain.gain.gain.setTargetAtTime(0.115 + tension * 0.036, now, 0.1);
      rollerLfo.frequency.setTargetAtTime(2.05 + 0.25 * Math.sin(t * 0.37 + 0.5), now, 0.2);

      const harmonicShift = 1 + (tension - 0.5) * 0.08;
      const harmonicSwell = 0.72 + 0.42 * tension;
      for (const mode of harmonics) {
        mode.filter.frequency.setTargetAtTime(mode.baseFreq * harmonicShift, now, 0.15);
        mode.gain.gain.setTargetAtTime(mode.baseGain * harmonicSwell, now, 0.15);
      }
      humOsc.frequency.setTargetAtTime(82 * harmonicShift * rolling, now, 0.18);
      humGain.gain.setTargetAtTime(0.003 + 0.004 * tension + .014 * loadOnCable, now, 0.18);

      const delta = trip.seconds - trip.duration / 2;
      const absDelta = Math.abs(delta);
      let swishEnv = 0;
      if (absDelta < PASS_HALF_WINDOW) {
        const sigma = delta < 0 ? 1.25 : 1.35;
        // A faint approach gives time to turn toward the sound before the flyby.
        const approach = delta < 0 ? .21 * Math.sin(Math.PI * absDelta / PASS_HALF_WINDOW) : 0;
        swishEnv = (approach + Math.exp(-0.5 * (delta / sigma) ** 2)) * (1 - smoothstep(5, PASS_HALF_WINDOW, absDelta));
      }

      const doppler = 2 ** (-0.48 * Math.tanh(delta / 0.72));
      passPanner.pan.setTargetAtTime(pan, now, 0.03);
      for (const band of swishBands) {
        band.filter.frequency.setTargetAtTime(clamp(band.baseFreq * doppler, band.minFreq, ceiling), now, 0.04);
        band.gain.gain.setTargetAtTime(band.peakGain * (swishEnv > 0 ? swishEnv ** band.exp : 0), now, 0.045);
      }
    },

    chime(): void {
      for (const [delay, tone] of [[0, 830], [.24, 622]]) {
        playTap(ctx, doorway, ctx.currentTime + delay, {
          type: 'sine', f0: tone, f1: tone, glide: .1,
          attack: .012, peak: .056, decay: 1.14, stop: 1.17,
        });
      }
    },

    latch(sealed: boolean): void {
      const now = ctx.currentTime;
      playBurst(ctx, transientBuffer, doorway, now, 0, {
        freq: 245, q: 1.5, attack: .004, peak: .37, decay: .109, duration: .12,
      });
      if (sealed) {
        playTap(ctx, doorway, now, {
          type: "sine", f0: 121, f1: 59, glide: .045,
          attack: .006, peak: .071, decay: .16, stop: .18,
        });
        playBurst(ctx, transientBuffer, doorway, now + .047, .13, {
          freq: 1270, q: 1.8, attack: .003, peak: .12, decay: .057, duration: .064,
        });
      }
    },

    triggerTowerCrossing(now: number, ascending: boolean): void {
      const t0 = now + 0.005;
      const scale = ascending ? 1 : 0.95;
      const bus = ctx.createGain();
      bus.connect(motion);

      const saddle = ctx.createBufferSource();
      saddle.buffer = rumbleBuffer;
      const saddleGain = ctx.createGain();
      applyEnvelope(saddleGain.gain, t0, 0.09, 0.24, 0.86);
      saddle.connect(makeFilter(ctx, "lowpass", 145 * scale, 1.3)).connect(saddleGain).connect(bus);
      saddle.start(t0, fxRand() * 5, 0.92);

      ROCKER_DELAYS.forEach((delay, index) => {
        const hitTime = t0 + delay + (fxRand() - 0.5) * 0.012;
        const j = fxRand();
        playTap(ctx, bus, hitTime, {
          type: "sine", f0: (112 + j * 14) * scale, f1: 54 * scale, glide: 0.046,
          attack: 0.005, peak: 0.052 + j * 0.01, decay: 0.088, stop: 0.098,
        });
        playBurst(ctx, transientBuffer, bus, hitTime, fxRand() * 0.14, {
          freq: (420 + j * 110) * scale, q: 2.5, attack: 0.004, peak: 0.09 + j * 0.02, decay: 0.068, duration: 0.078,
        });
        if (index === 1 || index === 2) {
          playTap(ctx, bus, hitTime + 0.004, {
            type: "sine", f0: (840 + j * 70) * scale, f1: 790 * scale, glide: 0.1,
            attack: 0.006, peak: 0.0075, decay: 0.14, stop: 0.16,
          });
        }
      });

      const settle = playTap(ctx, bus, t0 + 0.62, {
        type: "sine", f0: 78 * scale, f1: 44 * scale, glide: 0.08,
        attack: 0.016, peak: 0.044, decay: 0.25, stop: 0.29,
      });
      settle.onended = () => bus.disconnect();
    },

    triggerFootstep(now: number, index: number, decking: boolean, snow: boolean): void {
      const t0 = now + 0.004;
      const isRight = (index & 1) === 1;
      const jitter = fxRand();
      const intensity = (0.88 + jitter * 0.24) * (decking ? 1.4 : 1);
      const panner = ctx.createStereoPanner();
      panner.pan.value = (isRight ? 0.08 : -0.08) + (jitter - 0.5) * 0.03;
      panner.connect(walkBus);

      // The heel breaks the packed crust before the toe scuffs through it.
      if (snow) {
        for (const [delay, freq, peak] of [[0, 420, .12], [.023, 2150, .042], [.075, 1130, .065]]) {
          playBurst(ctx, transientBuffer, panner, t0 + delay, fxRand() * .06, {
            freq: freq * intensity, q: 1.1, attack: .019, peak, decay: .124, duration: .14,
          });
        }
      }
      playBurst(ctx, transientBuffer, panner, t0, fxRand() * 0.14, {
        freq: (isRight ? 830 : 750) + (jitter - 0.5) * 140, q: 1.55,
        attack: 0.009, peak: 0.058 * intensity, decay: 0.058, duration: 0.064,
      });
      const pitch = (isRight ? 114 : 106) + (jitter - 0.5) * 10 + (decking ? 62 : 0);
      const thud = playTap(ctx, panner, t0, {
        type: "sine", f0: pitch, f1: pitch * 0.52, glide: 0.048,
        attack: 0.006, peak: (snow ? .023 : .048) * intensity, decay: 0.066, stop: snow ? .22 : .072,
      });
      thud.onended = () => panner.disconnect();
    },

    triggerShutter(): void {
      const t0 = ctx.currentTime + 0.003;
      const t1 = t0 + 0.042;
      const out = ctx.createGain();
      out.connect(sfxBus);

      playBurst(ctx, transientBuffer, out, t0, fxRand() * 0.14, {
        freq: 2850, q: 1.35, attack: 0.002, peak: 0.24, decay: 0.018, duration: 0.024,
      });
      playTap(ctx, out, t0, {
        type: "triangle", f0: 1420, f1: 520, glide: 0.01, attack: 0.0015, peak: 0.048, decay: 0.013, stop: 0.016,
      });
      playTap(ctx, out, t0, {
        type: "sine", f0: 230, f1: 102, glide: 0.018, attack: 0.002, peak: 0.075, decay: 0.023, stop: 0.026,
      });
      playBurst(ctx, transientBuffer, out, t1, fxRand() * 0.14, {
        freq: 2050, q: 1.45, attack: 0.002, peak: 0.165, decay: 0.024, duration: 0.028,
      });
      const closingTap = playTap(ctx, out, t1, {
        type: "sine", f0: 182, f1: 82, glide: 0.022, attack: 0.0025, peak: 0.055, decay: 0.028, stop: 0.032,
      });
      closingTap.onended = () => out.disconnect();
    },
  };
}

type SoundGraph = ReturnType<typeof createSoundGraph>;

export class RideAudio {
  private ctx: AudioContext | null = null;
  private graph: SoundGraph | null = null;
  private resumePromise: Promise<void> | null = null;
  private muted = false;
  private lastPlaying: boolean | null = null;
  private phase?: Journey['phase'];
  private lastTrip: Journey | null = null;
  private lastFraction: number | null = null;
  private lastTowerTime = -Infinity;
  private lastUpdateTime = -1;
  private wasWalking = false;
  private nextStepTime = 0;
  private nextStepDistance = 0;
  private lastStepTime = -1;
  private stepIndex = 0;
  private readonly fxRand = createPrng(0x5a17f3c9);

  public async start(): Promise<void> {
    if (!this.ctx || this.ctx.state === "closed") {
      const AudioCtx = getAudioContextConstructor();
      if (!AudioCtx) {
        throw new Error("Web Audio API is unavailable in this browser.");
      }

      let ctx: AudioContext;
      try {
        ctx = new AudioCtx();
      } catch (err) {
        throw new Error(`Unable to initialize Web Audio context: ${err instanceof Error ? err.message : String(err)}`);
      }

      try {
        this.graph = createSoundGraph(ctx, this.muted, this.fxRand);
        this.ctx = ctx;
        this.lastPlaying = null;
        this.lastTrip = null;
        this.lastFraction = null;
        this.lastTowerTime = -Infinity;
        this.lastUpdateTime = -1;
        this.wasWalking = false;
        this.lastStepTime = -1;
      } catch (err) {
        this.graph = null;
        this.ctx = null;
        try {
          await ctx.close();
        } catch (closeErr) {
          console.warn("Failed to close partially initialized AudioContext:", closeErr);
        }
        throw new Error(`Unable to construct cabin audio graph: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    const ctx = this.ctx;
    if (ctx.state === "suspended") {
      this.resumePromise ??= ctx.resume().finally(() => {
        this.resumePromise = null;
      });
      await this.resumePromise;
    }

    if (this.graph && ctx.state === "running") {
      this.graph.setMuted(this.muted);
    }
  }

  public setMuted(muted: boolean): void {
    const nextMuted = Boolean(muted);
    if (nextMuted === this.muted) {
      return;
    }
    this.muted = nextMuted;
    this.graph?.setMuted(nextMuted);
  }

  public update(trip: Journey, playing: boolean, pan: number, vessel?: FerrySound): void {
    if (!this.ctx || !this.graph || this.ctx.state !== "running") {
      this.wasWalking = false;
      this.lastFraction = null;
      return;
    }

    const now = this.ctx.currentTime;
    const isPlaying = Boolean(playing);
    const playingChanged = this.lastPlaying !== isPlaying;
    if (playingChanged) {
      this.lastPlaying = isPlaying;
      this.graph.setPlaying(isPlaying, now);
    }

    const tripChanged = this.lastTrip !== trip;
    if (tripChanged) {
      this.lastTrip = trip;
      this.lastFraction = trip.fraction;
      this.lastTowerTime = -Infinity;
      this.phase = trip.phase;
      this.nextStepDistance = 0;
      this.wasWalking = false;
    }

    if (!isPlaying) {
      this.wasWalking = false;
      this.lastFraction = trip.fraction;
      return;
    }

    if (!playingChanged && !tripChanged && this.phase === trip.phase && now - this.lastUpdateTime < 1 / 60) {
      return;
    }
    this.lastUpdateTime = now;

    if (this.phase !== trip.phase) {
      if (trip.phase === 'closing') this.graph.chime();
      if (this.phase === 'closing' && trip.phase === 'moving' && !trip.quick) this.graph.latch(true);
      if (this.phase === 'opening' && trip.phase === 'station') this.graph.latch(false);
      this.phase = trip.phase;
    }

    const fraction = trip.fraction;
    if (
      !tripChanged &&
      this.lastFraction !== null &&
      (!trip.quick || trip.route === 'nyc') &&
      trip.phase === 'moving' &&
      trip.speed > 0.15
    ) {
      const prev = this.lastFraction;
      if (Math.abs(fraction - prev) <= MAX_TOWER_STEP && trip.clock - this.lastTowerTime > TOWER_COOLDOWN) {
        const crossed = supports[trip.route].some(tower =>
          (prev < tower && fraction >= tower) || (prev > tower && fraction <= tower));
        if (crossed) {
          this.lastTowerTime = trip.clock;
          this.graph.triggerTowerCrossing(now, fraction > prev);
        }
      }
    }
    this.lastFraction = fraction;

    const clampedPan = Number.isFinite(pan) ? clamp(pan, -1, 1) : 0;
    this.graph.updateMix(trip, clampedPan, now, vessel);

    if (trip.walking) {
      if (!this.wasWalking) {
        this.wasWalking = true;
        this.nextStepTime = Math.max(now + 0.07, this.lastStepTime + 0.36);
      }
      if (now >= this.nextStepTime && trip.distanceWalked >= this.nextStepDistance) {
        const wood = (trip.origin === 'Männlichen' && trip.x < -9) ||
          (trip.origin === 'Pão de Açúcar' && trip.x < -11) || (trip.origin === 'Morro da Urca' && trip.x < -12);
        const snow = trip.route === 'tromso' && trip.x < -11.5;
        this.graph.triggerFootstep(now, this.stepIndex, wood, snow);
        this.lastStepTime = now;
        this.stepIndex += 1;
        // The slow move between Rio's windows covers only a few strides.
        this.nextStepDistance = trip.route === 'rio' || trip.route === 'tromso' ? trip.distanceWalked + .56 : 0;
        this.nextStepTime = now + 0.51 + (this.fxRand() - 0.5) * 0.06;
      }
    } else {
      this.wasWalking = false;
    }
  }

  public shutter(): void {
    if (!this.ctx || !this.graph || this.ctx.state !== "running") {
      return;
    }
    this.graph.triggerShutter();
  }
}
