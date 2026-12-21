import type { Journey } from './journey';

const PASS_HALF_WINDOW = 8;
const TRANSIENT_DURATION = 0.25;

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
  const rumbleSource = startLoopSource(
    ctx,
    createLoopedNoiseBuffer(ctx, 7.3, 2, "brown", 0x74839201, 0.8),
  );
  const swishSource = startLoopSource(ctx, createLoopedNoiseBuffer(ctx, 5.9, 1, "pink", 0x336699cc));
  const transientBuffer = createTransientBuffer(ctx, 0x9e3779b9);
  const outdoor = addBand(ctx, airSource, ambienceGate, "lowpass", 1300, .35, 0);
  const platform = addBand(ctx, rumbleSource, ambienceGate, "bandpass", 330, 1.4, 0);
  const doorMotor = addBand(ctx, swishSource, ambienceGate, "bandpass", 740, 2, 0);
  let nextCall = 0;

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

    updateMix(trip: Journey, pan: number, now: number): void {
      const ceiling = maxFreq(ctx);
      const t = trip.clock;
      const progress = trip.fraction;
      const outside = trip.phase === 'station' ? smoothstep(4, 13, -trip.x) : 0;
      const wind = progress > .5 ? .185 : .08;
      const slides = Math.sin(trip.doors * Math.PI);
      motion.gain.setTargetAtTime(Math.sqrt(trip.speed), now, .1);
      outdoor.gain.gain.setTargetAtTime(outside * wind * (1 + .21 * Math.sin(.67 * t)), now, .3);
      platform.gain.gain.setTargetAtTime((1 - outside) * (1 - trip.speed) * .15, now, .15);
      doorMotor.gain.gain.setTargetAtTime(.19 * slides, now, .025);
      doorMotor.filter.frequency.setTargetAtTime(450 + slides * 360, now, .04);
      if (outside > .55 && progress < .5 && now > nextCall) {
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
      rollerGrain.filter.frequency.setTargetAtTime(clamp(222 + tension * 64 + microLoad * 16, 150, ceiling), now, 0.1);
      rollerGrain.gain.gain.setTargetAtTime(0.115 + tension * 0.036, now, 0.1);
      rollerLfo.frequency.setTargetAtTime(2.05 + 0.25 * Math.sin(t * 0.37 + 0.5), now, 0.2);

      const harmonicShift = 1 + (tension - 0.5) * 0.08;
      const harmonicSwell = 0.72 + 0.42 * tension;
      for (const mode of harmonics) {
        mode.filter.frequency.setTargetAtTime(mode.baseFreq * harmonicShift, now, 0.15);
        mode.gain.gain.setTargetAtTime(mode.baseGain * harmonicSwell, now, 0.15);
      }
      humOsc.frequency.setTargetAtTime(82 * harmonicShift, now, 0.18);
      humGain.gain.setTargetAtTime(0.003 + 0.004 * tension, now, 0.18);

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
        playTap(ctx, ambienceGate, ctx.currentTime + delay, {
          type: 'sine', f0: tone, f1: tone, glide: .1,
          attack: .012, peak: .047, decay: 1.14, stop: 1.17,
        });
      }
    },

    latch(): void {
      playBurst(ctx, transientBuffer, ambienceGate, ctx.currentTime, 0, {
        freq: 245, q: 1.5, attack: .004, peak: .37, decay: .109, duration: .12,
      });
    },

    triggerFootstep(now: number, index: number, decking: boolean): void {
      const t0 = now + 0.004;
      const isRight = (index & 1) === 1;
      const jitter = fxRand();
      const intensity = (0.88 + jitter * 0.24) * (decking ? 1.4 : 1);
      const panner = ctx.createStereoPanner();
      panner.pan.value = (isRight ? 0.08 : -0.08) + (jitter - 0.5) * 0.03;
      panner.connect(walkBus);

      playBurst(ctx, transientBuffer, panner, t0, fxRand() * 0.14, {
        freq: (isRight ? 830 : 750) + (jitter - 0.5) * 140, q: 1.55,
        attack: 0.009, peak: 0.058 * intensity, decay: 0.058, duration: 0.064,
      });
      const pitch = (isRight ? 114 : 106) + (jitter - 0.5) * 10 + (decking ? 62 : 0);
      const thud = playTap(ctx, panner, t0, {
        type: "sine", f0: pitch, f1: pitch * 0.52, glide: 0.048,
        attack: 0.006, peak: 0.048 * intensity, decay: 0.066, stop: 0.072,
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
  private lastUpdateTime = -1;
  private wasWalking = false;
  private nextStepTime = 0;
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

  public update(trip: Journey, playing: boolean, pan: number): void {
    if (!this.ctx || !this.graph || this.ctx.state !== "running") {
      this.wasWalking = false;
      return;
    }

    const now = this.ctx.currentTime;
    const isPlaying = Boolean(playing);
    const playingChanged = this.lastPlaying !== isPlaying;
    if (playingChanged) {
      this.lastPlaying = isPlaying;
      this.graph.setPlaying(isPlaying, now);
    }

    if (!isPlaying) {
      this.wasWalking = false;
      return;
    }

    if (!playingChanged && this.phase === trip.phase && now - this.lastUpdateTime < 1 / 60) {
      return;
    }
    this.lastUpdateTime = now;

    if (this.phase !== trip.phase) {
      if (trip.phase === 'closing') this.graph.chime();
      if ((this.phase === 'closing' && trip.phase === 'moving' && !trip.quick)
        || (this.phase === 'opening' && trip.phase === 'station')) this.graph.latch();
      this.phase = trip.phase;
    }
    const clampedPan = Number.isFinite(pan) ? clamp(pan, -1, 1) : 0;
    this.graph.updateMix(trip, clampedPan, now);

    if (trip.walking) {
      if (!this.wasWalking) {
        this.wasWalking = true;
        this.nextStepTime = Math.max(now + 0.07, this.lastStepTime + 0.36);
      }
      if (now >= this.nextStepTime) {
        this.graph.triggerFootstep(now, this.stepIndex, trip.origin === 'Männlichen' && trip.x < -9);
        this.lastStepTime = now;
        this.stepIndex += 1;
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
