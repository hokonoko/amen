// AMEN — audio engine.
// Four looped stems ("rings") share one transport. Each ring is a looping bed
// plus scheduled one-shots; the 16-step articulation grid and the hold-to-
// damage macros are both just automation and one-shots on top of that bed.

import { PARTS, MACROS, STUTTER_RATES, BPM_MIN, BPM_MAX, clamp, mod } from './session.js';

export const LOOKAHEAD = 0.1; // s of pattern scheduling horizon
export const TICK_MS = 25; // scheduler interval
export const BIN = 64; // envelope bin, frames
export const SRC_BPM = 138; // native tempo of the source break
const DUCK_DIVS = [1, 0.5, 2]; // duck cycle length in beats: 1/4, 1/8, 1/2

const MACRO_HORIZON = 0.04; // s — macros react faster than the pattern
const HIDDEN_HORIZON = 1.5; // s — background tabs throttle timers to 1 Hz
const STEPS_PER_BAR = 16;
const SRC_BARS = 4;
// The source file is 6.967 s: four bars at 138 BPM starting on the first
// sample, plus a ~11 ms tail that folds back onto the head.
const LOOP_START = 0.0; // s — first sample of the downbeat
const LOOP_SECONDS = 6.9565; // 64 sixteenths at 138 BPM
const TAIL_FADE = 0.05; // s — fade the folded tail so the file end never clicks
const ENV_BINS = 8192; // 524 288 frames ≈ 11.9 s of envelope history
const ENV_MASK = ENV_BINS - 1;
const STEM_BASE = new URL('../assets/audio/amen138/stems/', import.meta.url).href;
const WORKLET_BASE = new URL('./worklets/', import.meta.url).href;

function identityOrderSafe(n) { return Array.from({ length: n }, (_, i) => i); }

const chain = (...nodes) => {
  for (let i = 0; i < nodes.length - 1; i++) if (nodes[i] && nodes[i + 1]) nodes[i].connect(nodes[i + 1]);
};

/** Trim the lead-in, keep four bars, fold the tail onto the head. */
function makeLoopBuffer(ctx, raw) {
  const sr = raw.sampleRate;
  const n = raw.length;
  const s = Math.round(LOOP_START * sr);
  const len = Math.round(LOOP_SECONDS * sr);
  const fade = Math.round(TAIL_FADE * sr);
  const out = ctx.createBuffer(raw.numberOfChannels, len, sr);
  for (let ch = 0; ch < raw.numberOfChannels; ch++) {
    const x = raw.getChannelData(ch);
    const y = out.getChannelData(ch);
    for (let i = 0; i < len && s + i < n; i++) y[i] = x[s + i];
    const tail = n - (s + len);
    for (let i = 0; i < tail && i < len; i++) {
      const g = i > tail - fade ? (tail - i) / fade : 1;
      y[i] += x[s + len + i] * g;
    }
  }
  return out;
}

function reverseBuffer(ctx, buf) {
  const out = ctx.createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const x = buf.getChannelData(ch);
    const y = out.getChannelData(ch);
    for (let i = 0, n = x.length; i < n; i++) y[i] = x[n - 1 - i];
  }
  return out;
}

/** Min/max envelope of the mono mix, one bin per BIN frames. */
function buildScore(buf) {
  const n = buf.length;
  const bins = Math.ceil(n / BIN);
  const min = new Float32Array(bins);
  const max = new Float32Array(bins);
  const chans = [];
  for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
  let peak = 0;
  for (let b = 0; b < bins; b++) {
    let lo = 0;
    let hi = 0;
    const i1 = Math.min(n, (b + 1) * BIN);
    for (let i = b * BIN; i < i1; i++) {
      let v = 0;
      for (const ch of chans) v += ch[i];
      v /= chans.length;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    min[b] = lo;
    max[b] = hi;
    const a = Math.max(-lo, hi);
    if (a > peak) peak = a;
  }
  return { min, max, bins, peak, frames: n, sr: buf.sampleRate };
}

/** Transparent below 0.85, then a soft knee that tops out at 0.98. Input range ±4. */
function softClipCurve() {
  const N = 8193;
  const c = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const x = (i / (N - 1)) * 2 - 1;
    const v = x * 4;
    const a = Math.abs(v);
    const y = a <= 0.85 ? a : 0.85 + 0.13 * Math.tanh((a - 0.85) / 0.13);
    c[i] = Math.sign(v) * y;
  }
  return c;
}

export class Engine {
  constructor(session, opts = {}) {
    this.session = session;
    this.ctx = opts.ctx || null;
    this.offline = !!opts.ctx;
    this.handlers = new Map();
    this.ready = false;
    this.playing = false;
    this.tape = null;
    this.focus = 'all';
    this.macroHeld = Object.fromEntries(MACROS.map((m) => [m, false]));
    this.buf = { fwd: {}, rev: {} };
    this.score = {};
    this.nodes = {};
    this.rt = Object.fromEntries(PARTS.map((p) => [p, { retrig: null, gate: null, revTail: null }]));
    this.shots = [];
    this.beds = new Set();
    this.pendingSwitch = new Set();
    this.rec = { active: false, stopping: false, chunks: [], frames: 0, start: 0, duration: 0, timer: null, mr: null, dest: null };
    this.take = null;
    this.takeCount = 0;
    this.takeSrc = null;
    this.envMin = {};
    this.envMax = {};
    this.envStamp = {};
    this.envHead = {};
    this.level = {};
    for (const p of PARTS) {
      this.envMin[p] = new Float32Array(ENV_BINS);
      this.envMax[p] = new Float32Array(ENV_BINS);
      this.envStamp[p] = new Int32Array(ENV_BINS).fill(-1);
      this.envHead[p] = -1;
      this.level[p] = 0;
    }
    this.hasWorklet = false;
    this.timer = null;
    this.meterBuf = new Float32Array(2048);
    this.driveCurves = new Map();
    this.mixBuf = null;
    this.sliceBus = null;
    this.seqPlaying = false;
    this.seqPos = 0;
    this.seqNextT = 0;
    this.seqTimer = null;
    this.seqCur = null;
    this.seqSrcs = new Set();
    this.revCache = new Map();
    this.editorBpm = 138;
    this.sliceBuf = null;
    this.editorName = '';
    this.regions = [];
    this.t0 = 0;
    this.pos0 = 0;
    this.rate = 1;
  }

  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(fn);
    return () => this.handlers.get(type).delete(fn);
  }

  emit(type, detail) {
    const set = this.handlers.get(type);
    if (set) for (const fn of set) fn(detail);
    const any = this.handlers.get('*');
    if (any) for (const fn of any) fn(type, detail);
  }

  // ------------------------------------------------------------------ setup

  async init(onProgress = () => {}) {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      try {
        this.ctx = new AC({ latencyHint: 'interactive', sampleRate: 44100 });
      } catch {
        this.ctx = new AC({ latencyHint: 'interactive' });
      }
    }
    const c = this.ctx;
    this.sr = c.sampleRate;
    this.hasWorklet = !this.offline && !!c.audioWorklet;
    if (this.hasWorklet) {
      try {
        await Promise.all(['bitcrush', 'recorder', 'tap'].map((n) => c.audioWorklet.addModule(WORKLET_BASE + n + '.js')));
      } catch (err) {
        console.warn('[amen] AudioWorklet unavailable, running without worklets:', err);
        this.hasWorklet = false;
      }
    }
    let done = 0;
    await Promise.all(
      PARTS.map(async (p) => {
        const raw = await this.loadStem(p);
        this.buf.fwd[p] = makeLoopBuffer(c, raw);
        this.buf.rev[p] = reverseBuffer(c, this.buf.fwd[p]);
        this.score[p] = buildScore(this.buf.fwd[p]);
        onProgress(++done / PARTS.length);
      }),
    );
    this.srcDur = this.buf.fwd.kick.duration;
    this.barBuf = this.srcDur / SRC_BARS;
    this.stepBuf = this.barBuf / STEPS_PER_BAR;
    this.mixBuf = this.makeMixdown();
    this.build();
    this.syncFromSession();
    this.ready = true;
  }

  loadStem(p) {
    return fetch(STEM_BASE + p + '.wav')
      .then((r) => {
        if (!r.ok) throw new Error(p + '.wav: HTTP ' + r.status);
        return r.arrayBuffer();
      })
      .then(
        (ab) =>
          new Promise((resolve, reject) => {
            const pr = this.ctx.decodeAudioData(ab, resolve, reject);
            if (pr && pr.catch) pr.catch(reject);
          }),
      );
  }

  buildMasterWet(c, G) {
    // Tempo-synced feedback delay.
    this.dlyIn = G(1);
    this.dly = c.createDelay(2.0);
    this.dly.delayTime.value = this.delayTimeSec();
    this.dlyFilt = c.createBiquadFilter();
    this.dlyFilt.type = 'lowpass';
    this.dlyFilt.frequency.value = 2200;
    this.dlyFb = G(0.35);
    this.dlyWet = G(0);
    chain(this.fxSend, this.dlyIn, this.dly);
    chain(this.dly, this.dlyFilt, this.dlyFb, this.dlyIn);
    chain(this.dly, this.dlyWet, this.wetSum);

    // Generated-impulse reverb.
    this.revIn = G(1);
    this.verb = c.createConvolver();
    this.revImpulseKey = -1;
    this.verb.buffer = this.makeImpulse(1.8);
    this.revWet = G(0);
    chain(this.fxSend, this.revIn, this.verb, this.revWet, this.wetSum);

    // Two-voice modulated chorus.
    this.chIn = G(1);
    this.chWet = G(0);
    this.chLfos = [];
    this.fxSend.connect(this.chIn);
    for (let i = 0; i < 2; i++) {
      const d = c.createDelay(0.1);
      d.delayTime.value = 0.018 + i * 0.004;
      const osc = c.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 0.4;
      const lg = G(0.0032);
      osc.connect(lg);
      lg.connect(d.delayTime);
      osc.start();
      this.chIn.connect(d);
      chain(d, this.chWet);
      this.chLfos.push({ osc, lg });
    }
    chain(this.chWet, this.wetSum);

    // Four-stage phaser, one shared LFO.
    this.phIn = G(1);
    this.phWet = G(0);
    this.phStages = [];
    this.fxSend.connect(this.phIn);
    let prev = this.phIn;
    for (let i = 0; i < 4; i++) {
      const ap = c.createBiquadFilter();
      ap.type = 'allpass';
      ap.frequency.value = 700;
      ap.Q.value = 1.1;
      chain(prev, ap);
      prev = ap;
      this.phStages.push(ap);
    }
    chain(prev, this.phWet, this.wetSum);
    this.phLfo = c.createOscillator();
    this.phLfo.type = 'sine';
    this.phLfo.frequency.value = 0.25;
    this.phLfoGain = G(380);
    this.phLfo.connect(this.phLfoGain);
    for (const ap of this.phStages) this.phLfoGain.connect(ap.frequency);
    this.phLfo.start();

    // Flanger: short swept delay with resonant feedback.
    this.flIn = G(1);
    this.flDly = c.createDelay(0.05);
    this.flDly.delayTime.value = 0.0032;
    this.flFb = G(0.45);
    this.flWet = G(0);
    this.flLfo = c.createOscillator();
    this.flLfo.type = 'sine';
    this.flLfo.frequency.value = 0.3;
    this.flLfoGain = G(0.0016);
    this.flLfo.connect(this.flLfoGain);
    this.flLfoGain.connect(this.flDly.delayTime);
    this.flLfo.start();
    chain(this.fxSend, this.flIn, this.flDly);
    chain(this.flDly, this.flFb, this.flIn);
    chain(this.flDly, this.flWet, this.wetSum);
  }

  makeImpulse(sec) {
    const sr = this.ctx.sampleRate;
    const len = Math.max(1, Math.round(sr * sec));
    const buf = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
    }
    return buf;
  }

  delayTimeSec() {
    const fx = this.session.masterFx;
    const beats = [0.5, 0.75, 1, 1.5, 2][(fx && fx.delay.div | 0) || 0];
    return Math.min(1.9, beats * (60 / this.session.bpm));
  }

  applyMasterFx() {
    const fx = this.session.masterFx;
    if (!fx || !this.fxSend) return;
    const now = this.ctx.currentTime;
    const tc = 0.02;
    const hp = fx.filterType === 'hp';
    this.mFilter.type = hp ? 'highpass' : 'lowpass';
    const hz = hp ? 20 * Math.pow(1000, 1 - fx.filter) : 20 * Math.pow(1000, fx.filter);
    this.mFilter.frequency.setTargetAtTime(fx.filterOn ? clamp(hz, 20, 20000) : hp ? 20 : 20000, now, tc);
    const curve = fx.driveOn && fx.drive > 0.004 ? this.driveCurve(fx.drive) : null;
    if (this.mDrive.curve !== curve) {
      this.mDrive.curve = curve;
      this.mDrive.oversample = curve ? '2x' : 'none';
    }
    this.mDriveGain.gain.setTargetAtTime(fx.driveOn ? 1 / (1 + fx.drive * 1.2) : 1, now, tc);
    if (!(this.macroHeld.bitcrush && this.focus === 'all')) this.setCrush('master', fx.crushOn ? fx.crush : 0);
    this.dlyWet.gain.setTargetAtTime(fx.delay.on ? fx.delay.mix : 0, now, tc);
    this.dlyFb.gain.setTargetAtTime(clamp(fx.delay.fb, 0, 0.9), now, tc);
    this.dly.delayTime.setTargetAtTime(this.delayTimeSec(), now, 0.03);
    this.revWet.gain.setTargetAtTime(fx.reverb.on ? fx.reverb.mix : 0, now, tc);
    const ikey = Math.round(fx.reverb.size * 10);
    if (ikey !== this.revImpulseKey) {
      this.revImpulseKey = ikey;
      this.verb.buffer = this.makeImpulse(fx.reverb.size);
    }
    this.chWet.gain.setTargetAtTime(fx.chorus.on ? fx.chorus.mix * 0.7 : 0, now, tc);
    for (const { osc } of this.chLfos) osc.frequency.setTargetAtTime(fx.chorus.rate, now, tc);
    this.phWet.gain.setTargetAtTime(fx.phaser.on ? fx.phaser.mix : 0, now, tc);
    this.phLfo.frequency.setTargetAtTime(fx.phaser.rate, now, tc);
    this.flWet.gain.setTargetAtTime(fx.flanger.on ? fx.flanger.mix : 0, now, tc);
    this.flFb.gain.setTargetAtTime(clamp(fx.flanger.fb, 0, 0.9), now, tc);
    this.flLfo.frequency.setTargetAtTime(fx.flanger.rate, now, tc);
    this.tremLfo.frequency.setTargetAtTime(fx.tremolo.rate, now, tc);
    this.tremLfoGain.gain.setTargetAtTime(fx.tremolo.on ? fx.tremolo.depth / 2 : 0, now, tc);
    this.tremGain.gain.setTargetAtTime(fx.tremolo.on ? 1 - fx.tremolo.depth / 2 : 1, now, tc);
    if (!fx.duck.on) {
      this.duckGain.gain.setTargetAtTime(1, now, 0.01);
      this.duckNext = 0;
    }
    this.eqLow.gain.setTargetAtTime(fx.eq.on ? fx.eq.low : 0, now, tc);
    this.eqMid.gain.setTargetAtTime(fx.eq.on ? fx.eq.mid : 0, now, tc);
    this.eqHigh.gain.setTargetAtTime(fx.eq.on ? fx.eq.high : 0, now, tc);
    const wideW = fx.widener.on ? fx.widener.width : 1;
    this.gSideL.gain.setTargetAtTime(wideW, now, tc);
    this.gSideR.gain.setTargetAtTime(-wideW, now, tc);
  }

  pumpDuck() {
    const fx = this.session.masterFx && this.session.masterFx.duck;
    if (!fx || !fx.on) return;
    const beat = (60 / this.session.bpm) * DUCK_DIVS[fx.div | 0];
    const now = this.ctx.currentTime;
    if (!this.duckNext || this.duckNext < now) this.duckNext = Math.ceil(now / beat) * beat;
    let guard = 0;
    while (this.duckNext < now + 0.12 && guard++ < 32) {
      const t = this.duckNext;
      const g = this.duckGain.gain;
      g.setTargetAtTime(1 - fx.depth, t, 0.004);
      g.setTargetAtTime(1, t + beat * 0.18, Math.max(0.01, beat * 0.22));
      this.duckNext += beat;
    }
  }

  makeMixdown() {
    const c = this.ctx;
    const ref = this.buf.fwd.kick;
    const out = c.createBuffer(ref.numberOfChannels, ref.length, ref.sampleRate);
    let peak = 0;
    for (let ch = 0; ch < ref.numberOfChannels; ch++) {
      const y = out.getChannelData(ch);
      for (const p of PARTS) {
        const x = this.buf.fwd[p].getChannelData(Math.min(ch, this.buf.fwd[p].numberOfChannels - 1));
        for (let i = 0; i < y.length; i++) y[i] += x[i];
      }
      for (let i = 0; i < y.length; i++) { const a = Math.abs(y[i]); if (a > peak) peak = a; }
    }
    if (peak > 0.95) {
      const norm = 0.95 / peak;
      for (let ch = 0; ch < ref.numberOfChannels; ch++) {
        const y = out.getChannelData(ch);
        for (let i = 0; i < y.length; i++) y[i] *= norm;
      }
    }
    return out;
  }

  currentOrder() {
    const n = this.regions.length;
    const ord = this.session.slices.order;
    if (!Array.isArray(ord) || !ord.length) return identityOrderSafe(n);
    const out = [];
    for (const v of ord) {
      const i = v | 0;
      if (i >= 0 && i < n) out.push(i);
    }
    if (!out.length) return identityOrderSafe(n);
    if (this.session.slices.orderN !== n) {
      const seen = new Set(out);
      for (let i = 0; i < n; i++) if (!seen.has(i)) out.push(i);
    }
    return out;
  }

  persistOrder(o) {
    this.session.slices.order = o;
    this.session.slices.orderN = this.regions.length;
  }

  setOrder(ord) {
    this.persistOrder(ord.slice(0, 256).map((v) => clamp(v | 0, 0, 63)));
  }

  moveOrder(fromPos, toPos) {
    const o = this.currentOrder();
    if (fromPos < 0 || fromPos >= o.length) return;
    const [x] = o.splice(fromPos, 1);
    o.splice(clamp(toPos, 0, o.length), 0, x);
    this.persistOrder(o);
  }

  moveOrderGroup(fromPositions, toPos) {
    const o = this.currentOrder();
    const from = [...new Set(fromPositions)].filter((p) => p >= 0 && p < o.length).sort((a, b) => a - b);
    if (!from.length) return;
    const items = from.map((p) => o[p]);
    const rest = o.filter((_, i) => !from.includes(i));
    const removedBefore = from.filter((p) => p < toPos).length;
    const at = clamp(toPos - removedBefore, 0, rest.length);
    rest.splice(at, 0, ...items);
    this.persistOrder(rest);
  }

  insertOrder(pos, rIdx) {
    const o = this.currentOrder();
    o.splice(clamp(pos, 0, o.length), 0, clamp(rIdx, 0, Math.max(0, this.regions.length - 1)));
    this.persistOrder(o);
  }

  removeOrderPos(pos) {
    const o = this.currentOrder();
    if (pos < 0 || pos >= o.length || o.length <= 1) return;
    o.splice(pos, 1);
    this.persistOrder(o);
  }

  toggleMute(rIdx) {
    const m = this.session.slices.mutes;
    if (rIdx >= 0 && rIdx < 64) m[rIdx] = !m[rIdx];
  }

  regionFx(rIdx) {
    return this.session.slices.fx[rIdx] || { p: 0, v: false };
  }

  setRegionPitch(rIdx, semis) {
    const fx = this.session.slices.fx[rIdx];
    if (fx) fx.p = clamp(semis, -12, 12);
  }

  setRegionRev(rIdx, rev) {
    const fx = this.session.slices.fx[rIdx];
    if (fx) fx.v = !!rev;
  }

  resetRegion(rIdx) {
    if (this.session.slices.fx[rIdx]) this.session.slices.fx[rIdx] = { p: 0, v: false };
    if (this.session.slices.mutes[rIdx] !== undefined) this.session.slices.mutes[rIdx] = false;
    this.revCache.delete(rIdx);
  }

  regionRevBuf(rIdx) {
    const reg = this.regions[rIdx];
    if (!reg) return null;
    const key = reg.s.toFixed(4) + ':' + reg.e.toFixed(4) + ':' + this.sliceBuf.duration.toFixed(3);
    const hit = this.revCache.get(rIdx);
    if (hit && hit.key === key) return hit.buf;
    const buf = this.reversedSlice(this.sliceBuf, reg.s, reg.e - reg.s);
    this.revCache.set(rIdx, { key, buf });
    return buf;
  }

  srcBpmOf() {
    return this.sliceBuf === this.mixBuf ? SRC_BPM : (this.editorBpm || this.session.bpm);
  }

  /** Preview one region at native pitch (times its per-region pitch). */
  triggerRegion(rIdx, vel = 1) {
    const reg = this.regions[rIdx];
    if (!reg || !this.sliceBus) return;
    const fx = this.regionFx(rIdx);
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = fx.v ? this.regionRevBuf(rIdx) : this.sliceBuf;
    if (!src.buffer) return;
    const rate = Math.pow(2, fx.p / 12);
    src.playbackRate.value = rate;
    const g = c.createGain();
    const t = c.currentTime + 0.001;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.9 * vel, t + 0.001);
    src.connect(g);
    g.connect(this.sliceBus);
    src.start(t, fx.v ? 0 : reg.s, (reg.e - reg.s) / rate + 0.05);
    src.onended = () => { try { g.disconnect(); } catch { /* already gone */ } };
  }

  scheduleRegion(rIdx, t, rate) {
    const reg = this.regions[rIdx];
    if (!reg) return;
    const fx = this.regionFx(rIdx);
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = fx.v ? this.regionRevBuf(rIdx) : this.sliceBuf;
    if (!src.buffer) return;
    src.playbackRate.value = rate;
    const g = c.createGain();
    const durReal = (reg.e - reg.s) / rate;
    const end = t + durReal;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.9, t + 0.001);
    g.gain.setValueAtTime(0.9, Math.max(t + 0.001, end - 0.003));
    g.gain.linearRampToValueAtTime(0, end);
    src.connect(g);
    g.connect(this.sliceBus);
    src.start(t, fx.v ? 0 : reg.s, durReal + 0.05);
    this.seqSrcs.add(src);
    src.onended = () => {
      this.seqSrcs.delete(src);
      try { g.disconnect(); } catch { /* already gone */ }
    };
  }

  startSeq() {
    if (this.seqPlaying || !this.ready) return;
    this.seqPlaying = true;
    this.seqPos = 0;
    this.seqCur = null;
    this.seqNextT = this.ctx.currentTime + 0.06;
    this.seqTimer = setInterval(() => this.pumpSeq(), 25);
    this.pumpSeq();
    this.emit('seq', { playing: true });
  }

  stopSeq() {
    if (!this.seqPlaying) return;
    this.seqPlaying = false;
    clearInterval(this.seqTimer);
    this.seqTimer = null;
    for (const src of this.seqSrcs) {
      try { src.stop(); } catch { /* already stopped */ }
    }
    this.seqSrcs.clear();
    this.seqCur = null;
    this.emit('seq', { playing: false });
  }

  pumpSeq() {
    if (!this.seqPlaying) return;
    const ahead = this.ctx.currentTime + 0.12;
    const order = this.currentOrder();
    if (!order.length) return;
    let guard = 0;
    while (this.seqNextT < ahead && guard++ < 64) {
      const pos = this.seqPos % order.length;
      const rIdx = order[pos];
      const reg = this.regions[rIdx];
      const fx = this.regionFx(rIdx);
      const rate = (this.session.bpm / this.srcBpmOf()) * Math.pow(2, fx.p / 12);
      const durReal = (reg.e - reg.s) / rate;
      if (!this.session.slices.mutes[rIdx]) this.scheduleRegion(rIdx, this.seqNextT, rate);
      this.seqCur = { regionIdx: rIdx, orderPos: pos, t0: this.seqNextT, t1: this.seqNextT + durReal };
      this.seqNextT += durReal;
      this.seqPos++;
    }
  }

  equalRegions(buf, n = 64) {
    const out = [];
    const step = buf.duration / n;
    for (let i = 0; i < n; i++) out.push({ s: i * step, e: (i + 1) * step });
    out[n - 1].e = buf.duration;
    return out;
  }

  /** Transient-based slicing (MPC Regions by threshold, simplified flux). */
  autoRegions(buf, thrDb = -22) {
    const sr = buf.sampleRate;
    const hop = 256;
    const L = buf.getChannelData(0);
    const R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
    const frames = Math.floor(L.length / hop);
    if (frames < 8) return this.equalRegions(buf);
    const env = new Float32Array(frames);
    for (let f = 0; f < frames; f++) {
      let sum = 0;
      const a = f * hop;
      for (let i = 0; i < hop; i += 16) { const v = (L[a + i] + R[a + i]) / 2; sum += v * v; }
      env[f] = Math.sqrt(sum / (hop / 16));
    }
    const flux = new Float32Array(frames);
    let peakFlux = 0;
    for (let f = 1; f < frames; f++) {
      flux[f] = Math.max(0, env[f] - env[f - 1]);
      if (flux[f] > peakFlux) peakFlux = flux[f];
    }
    if (peakFlux <= 0) return this.equalRegions(buf);
    const thr = peakFlux * Math.pow(10, thrDb / 20);
    const minGap = Math.max(2, Math.round((0.045 * sr) / hop));
    const bounds = [0];
    let last = -minGap;
    for (let f = 2; f < frames - 2; f++) {
      if (flux[f] < thr) continue;
      if (flux[f] < flux[f - 1] || flux[f] < flux[f + 1]) continue;
      if (f - last < minGap) continue;
      bounds.push(Math.max(0, (f - 2) * hop) / sr);
      last = f;
    }
    bounds.push(buf.duration);
    if (bounds.length < 3) return this.equalRegions(buf);
    let regions = [];
    for (let i = 0; i < bounds.length - 1; i++) regions.push({ s: bounds[i], e: bounds[i + 1] });
    for (let i = 0; i < regions.length - 1; i++) {
      if (regions[i].e - regions[i].s < 0.025) {
        regions[i + 1].s = regions[i].s;
        regions.splice(i, 1);
        i--;
      }
    }
    if (regions.length && regions[regions.length - 1].e - regions[regions.length - 1].s < 0.025 && regions.length > 1) {
      regions[regions.length - 2].e = regions[regions.length - 1].e;
      regions.pop();
    }
    while (regions.length > 64) {
      let mi = 0;
      let ml = Infinity;
      for (let i = 0; i < regions.length; i++) {
        const len = regions[i].e - regions[i].s;
        if (len < ml) { ml = len; mi = i; }
      }
      const a = regions[mi];
      const b = regions[Math.min(mi + 1, regions.length - 1)];
      const merged = { s: Math.min(a.s, b.s), e: Math.max(a.e, b.e) };
      regions.splice(Math.min(mi, regions.length - 2), 2, merged);
    }
    return regions.length >= 2 ? regions : this.equalRegions(buf);
  }

  initEditorSource() {
    this.sliceBuf = this.mixBuf;
    this.editorName = '';
    this.editorBpm = SRC_BPM;
    const saved = this.session.slices.regions;
    if (Array.isArray(saved) && saved.length === 64) {
      const snapped = this.snapRegionList(saved.filter((r) => r.e > r.s).map((r) => ({ s: clamp(r.s, 0, this.mixBuf.duration), e: clamp(r.e, 0, this.mixBuf.duration) })));
      this.regions = snapped.length >= 2 ? snapped : this.equalRegions(this.mixBuf);
    } else {
      this.regions = this.equalRegions(this.mixBuf);
    }
    this.revCache.clear();
  }

  setEditorSample(buf, name = '', bpm = null) {
    this.sliceBuf = buf;
    this.editorName = name;
    this.editorBpm = bpm || this.session.bpm;
    this.regions = this.autoRegions(buf);
    this.session.slices.regions = null;
    this.revCache.clear();
  }

  snapRegionList(regs) {
    const step = 60 / this.srcBpmOf() / 4;
    const dur = this.sliceBuf.duration;
    const bounds = new Set([0, dur]);
    for (const r of regs) {
      bounds.add(clamp(Math.round(r.s / step) * step, 0, dur));
      bounds.add(clamp(Math.round(r.e / step) * step, 0, dur));
    }
    const sorted = [...bounds].sort((a, b) => a - b);
    const out = [];
    for (let i = 0; i < sorted.length - 1; i++) {
      if (sorted[i + 1] - sorted[i] > 0.004) out.push({ s: sorted[i], e: sorted[i + 1] });
    }
    return out;
  }

  autoSlice(thrDb) {
    let regs = this.autoRegions(this.sliceBuf, thrDb);
    if (this.session.slices.snap) {
      const snapped = this.snapRegionList(regs);
      if (snapped.length >= 2) regs = snapped;
    }
    this.regions = regs;
    if (this.sliceBuf === this.mixBuf) this.session.slices.regions = this.regions.map((r) => ({ ...r }));
    this.revCache.clear();
  }

  resetRegions() {
    this.regions = this.autoRegions(this.sliceBuf);
    if (this.sliceBuf === this.mixBuf) this.session.slices.regions = null;
    this.revCache.clear();
  }

  setRegionBoundary(idx, which, sec) {
    const reg = this.regions[idx];
    if (!reg) return;
    if (this.session.slices.snap) {
      const step = 60 / this.srcBpmOf() / 4;
      sec = Math.round(sec / step) * step;
    }
    const prevEnd = idx > 0 ? this.regions[idx - 1].e : 0;
    const nextStart = idx < this.regions.length - 1 ? this.regions[idx + 1].s : this.sliceBuf.duration;
    if (which === 's') {
      const lo = prevEnd + 0.004;
      const hi = reg.e - 0.004;
      if (hi > lo) reg.s = clamp(sec, lo, hi);
    } else {
      const lo = reg.s + 0.004;
      const hi = nextStart - 0.004;
      if (hi > lo) reg.e = clamp(sec, lo, hi);
    }
    if (this.sliceBuf === this.mixBuf) this.session.slices.regions = this.regions.map((r) => ({ ...r }));
    this.revCache.delete(idx);
  }

  reversedSlice(buf, off, dur) {
    const c = this.ctx;
    const sr = buf.sampleRate;
    const start = Math.max(0, Math.round(off * sr));
    const len = Math.max(1, Math.min(buf.length - start, Math.round(dur * sr)));
    const out = c.createBuffer(buf.numberOfChannels, len, sr);
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const x = buf.getChannelData(ch);
      const y = out.getChannelData(ch);
      for (let i = 0; i < len; i++) y[i] = x[start + len - 1 - i];
    }
    return out;
  }

  peaksOf(buf, off, dur, n = 48) {
    const sr = buf.sampleRate;
    const start = Math.max(0, Math.round(off * sr));
    const len = Math.max(1, Math.min(buf.length - start, Math.round(dur * sr)));
    const mins = new Float32Array(n);
    const maxs = new Float32Array(n);
    const chans = [];
    for (let ch = 0; ch < buf.numberOfChannels; ch++) chans.push(buf.getChannelData(ch));
    for (let k = 0; k < n; k++) {
      const a = start + Math.floor((k * len) / n);
      const b = Math.max(a + 1, start + Math.floor(((k + 1) * len) / n));
      let lo = 0;
      let hi = 0;
      for (let i = a; i < b; i++) {
        let v = 0;
        for (const ch of chans) v += ch[i];
        v /= chans.length;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      mins[k] = lo;
      maxs[k] = hi;
    }
    return { mins, maxs, n };
  }

  makeCrush() {
    if (!this.hasWorklet) return null;
    return new AudioWorkletNode(this.ctx, 'amen-bitcrush', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
  }

  build() {
    const c = this.ctx;
    const G = (v = 1) => {
      const g = c.createGain();
      g.gain.value = v;
      return g;
    };
    this.bus = G();
    this.sliceBus = G(1);
    chain(this.sliceBus, this.bus);
    this.mFilter = c.createBiquadFilter();
    this.mFilter.type = 'lowpass';
    this.mFilter.frequency.value = 20000;
    this.mFilter.Q.value = 0.7;
    this.mDrive = c.createWaveShaper();
    this.mDriveGain = G(1);
    this.masterCrush = this.makeCrush();
    this.masterCrushParam = this.masterCrush ? this.masterCrush.parameters.get('amount') : null;
    this.masterGain = G(0.8);
    this.limiter = c.createDynamicsCompressor();
    this.limiter.threshold.value = -7;
    this.limiter.knee.value = 5;
    this.limiter.ratio.value = 14;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.09;
    this.postGain = G(1);
    this.clipIn = G(0.25);
    this.clip = c.createWaveShaper();
    this.clip.curve = softClipCurve();
    this.tapeGain = G(1);
    this.analyser = c.createAnalyser();
    this.analyser.fftSize = 2048;
    this.out = G(1);
    this.fxSend = G(1); // junction: dry continues to tapeGain, wet branches tap here
    this.eqLow = c.createBiquadFilter();
    this.eqLow.type = 'lowshelf';
    this.eqLow.frequency.value = 200;
    this.eqMid = c.createBiquadFilter();
    this.eqMid.type = 'peaking';
    this.eqMid.frequency.value = 1000;
    this.eqMid.Q.value = 0.9;
    this.eqHigh = c.createBiquadFilter();
    this.eqHigh.type = 'highshelf';
    this.eqHigh.frequency.value = 8000;
    this.tremGain = G(1);
    this.tremLfo = c.createOscillator();
    this.tremLfo.type = 'sine';
    this.tremLfo.frequency.value = 6;
    this.tremLfoGain = G(0);
    this.tremLfo.connect(this.tremLfoGain);
    this.tremLfoGain.connect(this.tremGain.gain);
    this.tremLfo.start();
    this.duckGain = G(1);
    this.duckNext = 0;
    this.duckTimer = setInterval(() => this.pumpDuck(), 25);
    this.wideIn = G(1);
    this.wideSplit = c.createChannelSplitter(2);
    this.wmL = G(0.5); this.wmR = G(0.5); this.wmSum = G(1);
    this.wsL = G(0.5); this.wsR = G(-0.5); this.wsSum = G(1);
    this.gSideL = G(1); this.gSideR = G(-1);
    this.wOutL = G(1); this.wOutR = G(1);
    this.wMerge = c.createChannelMerger(2);
    chain(this.wideIn, this.wideSplit);
    this.wideSplit.connect(this.wmL, 0);
    this.wideSplit.connect(this.wsL, 0);
    this.wideSplit.connect(this.wmR, 1);
    this.wideSplit.connect(this.wsR, 1);
    chain(this.wmL, this.wmSum);
    chain(this.wmR, this.wmSum);
    chain(this.wsL, this.wsSum);
    chain(this.wsR, this.wsSum);
    chain(this.wmSum, this.wOutL);
    chain(this.wsSum, this.gSideL, this.wOutL);
    chain(this.wmSum, this.wOutR);
    chain(this.wsSum, this.gSideR, this.wOutR);
    this.wOutL.connect(this.wMerge, 0, 0);
    this.wOutR.connect(this.wMerge, 0, 1);
    chain(this.bus, this.mFilter, this.mDrive, this.mDriveGain, this.masterCrush || G(), this.eqLow, this.eqMid, this.eqHigh, this.masterGain, this.limiter, this.postGain, this.fxSend, this.clipIn, this.clip, this.tremGain, this.duckGain, this.wideIn);
    chain(this.wMerge, this.tapeGain, this.analyser, this.out, c.destination);
    this.wetSum = G(1); // all wet branches sum here, before the safety clipper
    chain(this.wetSum, this.clipIn);
    this.buildMasterWet(c, G);

    for (const p of PARTS) {
      const n = {};
      n.fxIn = G();
      n.filter = c.createBiquadFilter();
      n.filter.type = 'lowpass';
      n.filter.frequency.value = 20000;
      n.filter.Q.value = 0.7;
      n.drive = c.createWaveShaper();
      n.crush = this.makeCrush();
      n.crushParam = n.crush ? n.crush.parameters.get('amount') : null;
      n.chop = G();
      n.fader = G();
      n.pan = c.createStereoPanner ? c.createStereoPanner() : null;
      n.chan = G();
      n.bedGate = G();
      n.macroGate = G();
      n.shotBus = G();
      n.bed = null;
      chain(n.bedGate, n.macroGate, n.fxIn);
      chain(n.shotBus, n.macroGate);
      chain(n.fxIn, n.filter, n.drive, n.crush || G(), n.chop, n.fader, n.pan || G(), n.chan, this.bus);
      this.nodes[p] = n;
    }

    if (this.hasWorklet) {
      this.tap = new AudioWorkletNode(c, 'amen-tap', {
        numberOfInputs: PARTS.length,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        channelCount: 1,
        channelCountMode: 'explicit',
        channelInterpretation: 'speakers',
      });
      PARTS.forEach((p, i) => this.nodes[p].chan.connect(this.tap, 0, i));
      const sink = G(0);
      chain(this.tap, sink, c.destination);
      this.tap.port.onmessage = (e) => this.ingest(e.data);

      this.recorder = new AudioWorkletNode(c, 'amen-recorder', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        channelCount: 2,
        channelCountMode: 'explicit',
        channelInterpretation: 'speakers',
      });
      const rsink = G(0);
      chain(this.tapeGain, this.recorder, rsink, c.destination);
      this.recorder.port.onmessage = (e) => this.onRecorderMessage(e.data);
    }
  }

  // --------------------------------------------------------------- session

  refreshTiming() {
    const s = this.session;
    this.stepsPerLoop = STEPS_PER_BAR * s.loopBars;
    this.loopBuf = this.barBuf * s.loopBars;
    this.rate = s.bpm / SRC_BPM;
    this.stepDurReal = 60 / s.bpm / 4;
    this.swingDelay = (s.swing / 100) * this.stepDurReal;
    this.sliced = s.swing > 0;
    if (this.dly) this.dly.delayTime.setTargetAtTime(this.delayTimeSec(), this.ctx ? this.ctx.currentTime : 0, 0.03);
  }

  syncFromSession() {
    if (!this.nodes.kick) return;
    this.refreshTiming();
    for (const p of PARTS) this.applyPart(p);
    this.updateAudibility();
    this.masterGain.gain.setTargetAtTime(this.session.master, this.ctx.currentTime, 0.015);
    this.applyMasterFx();
    if (!this.sliceBuf || this.sliceBuf === this.mixBuf) this.initEditorSource();
  }

  driveCurve(amount) {
    const key = Math.round(amount * 48);
    let c = this.driveCurves.get(key);
    if (!c) {
      const N = 2049;
      c = new Float32Array(N);
      const a = key / 48;
      const g = 1 + 8 * a;
      const w = Math.min(1, a * 8);
      const norm = Math.tanh(g);
      for (let i = 0; i < N; i++) {
        const x = (i / (N - 1)) * 2 - 1;
        c[i] = x * (1 - w) + (Math.tanh(g * x) / norm) * w;
      }
      this.driveCurves.set(key, c);
    }
    return c;
  }

  static cutoffHz(part) {
    return part.filterType === 'hp' ? 20 * Math.pow(1000, 1 - part.filter) : 20 * Math.pow(1000, part.filter);
  }

  applyPart(p) {
    const s = this.session.parts[p];
    const n = this.nodes[p];
    const now = this.ctx.currentTime;
    const tc = 0.012;
    const type = s.filterType === 'hp' ? 'highpass' : 'lowpass';
    if (n.filter.type !== type) n.filter.type = type;
    n.filter.frequency.setTargetAtTime(clamp(Engine.cutoffHz(s), 20, 20000), now, tc);
    const curve = s.drive > 0.004 ? this.driveCurve(s.drive) : null;
    if (n.drive.curve !== curve) {
      n.drive.curve = curve;
      n.drive.oversample = curve ? '2x' : 'none';
    }
    if (n.crush && n.crushParam && !(this.macroHeld.bitcrush && this.focus === p)) n.crushParam.setTargetAtTime(s.bitcrush, now, tc);
    n.fader.gain.setTargetAtTime(s.gainDb <= -59.5 ? 0 : Math.pow(10, s.gainDb / 20), now, tc);
    if (n.pan) n.pan.pan.setTargetAtTime(clamp(s.pan, -1, 1), now, tc);
  }

  audible(p) {
    const s = this.session.parts;
    const anySolo = PARTS.some((q) => s[q].solo);
    return !s[p].mute && (!anySolo || s[p].solo);
  }

  updateAudibility() {
    const now = this.ctx.currentTime;
    for (const p of PARTS) this.nodes[p].chan.gain.setTargetAtTime(this.audible(p) ? 1 : 0, now, 0.0015);
  }

  setBpm(bpm) {
    this.session.bpm = clamp(Math.round(bpm), BPM_MIN, BPM_MAX);
    if (this.playing && !this.tape) {
      const now = this.ctx.currentTime;
      const pos = this.posAt(now);
      this.refreshTiming();
      this.pos0 = pos;
      this.t0 = now;
      for (const b of this.beds) b.src.playbackRate.setValueAtTime(this.rate, now);
    } else {
      this.refreshTiming();
    }
  }

  setSwing(swing) {
    this.session.swing = clamp(Math.round(swing), 0, 60);
    this.refreshTiming();
    if (this.playing && !this.tape) for (const p of PARTS) this.patternChanged(p);
  }

  setLoopBars(bars) {
    this.session.loopBars = bars;
    this.refreshTiming();
    for (const b of this.beds) b.src.loopEnd = this.loopBuf;
  }

  setMaster(v) {
    this.session.master = clamp(v, 0, 1);
    this.masterGain.gain.setTargetAtTime(this.session.master, this.ctx.currentTime, 0.015);
  }

  setPart(p, key, value) {
    this.session.parts[p][key] = value;
    if (key === 'mute' || key === 'solo') this.updateAudibility();
    else this.applyPart(p);
    if (key === 'reverse' && this.playing) {
      if (this.tape) this.pendingSwitch.add(p);
      else this.switchBed(p);
    }
  }

  setFocus(f) {
    this.focus = f;
    this.emit('focus', f);
  }

  setOutputMuted(muted) {
    this.out.gain.value = muted ? 0 : 1;
  }

  // ------------------------------------------------------------- transport

  baseBuf(p) {
    return this.session.parts[p].reverse ? this.buf.rev[p] : this.buf.fwd[p];
  }

  otherBuf(p) {
    return this.session.parts[p].reverse ? this.buf.fwd[p] : this.buf.rev[p];
  }

  heardTime() {
    return Math.max(0, this.ctx.currentTime - (this.ctx.outputLatency || 0));
  }

  /** Position in loop-buffer seconds. Monotonic; loop position is pos % loopBuf. */
  posAt(t) {
    if (this.tape) {
      const tp = this.tape;
      const tau = clamp(t - tp.t, 0, tp.dur);
      if (tp.phase === 'down') return tp.pos + tp.rate * (tau - (tau * tau) / (2 * tp.dur));
      return tp.pos + this.rate * ((tau * tau) / (2 * tp.dur));
    }
    return this.pos0 + (t - this.t0) * this.rate;
  }

  position() {
    return this.playing ? this.posAt(this.heardTime()) : 0;
  }

  locate(pos) {
    const k = Math.floor(mod(pos, this.loopBuf) / this.stepBuf + 1e-9);
    const step = k % STEPS_PER_BAR;
    return { k, bar: Math.floor(k / STEPS_PER_BAR), beat: Math.floor(step / 4), step };
  }

  /** Context time at which absolute step n starts (odd steps are swung). */
  stepTime(n) {
    const base = this.t0 + (n * this.stepBuf - this.pos0) / this.rate;
    return n & 1 ? base + this.swingDelay : base;
  }

  startBed(p, when, offset, fadeIn) {
    const c = this.ctx;
    const n = this.nodes[p];
    const src = c.createBufferSource();
    src.buffer = this.baseBuf(p);
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = this.loopBuf;
    src.playbackRate.value = this.rate;
    const fade = c.createGain();
    if (fadeIn) {
      fade.gain.setValueAtTime(0, when);
      fade.gain.linearRampToValueAtTime(1, when + 0.003);
    }
    chain(src, fade, n.bedGate);
    src.start(when, mod(offset, this.loopBuf));
    const bed = { src, fade, part: p };
    n.bed = bed;
    this.beds.add(bed);
    src.onended = () => {
      this.beds.delete(bed);
      fade.disconnect();
      if (n.bed === bed) n.bed = null;
    };
  }

  switchBed(p) {
    const n = this.nodes[p];
    const old = n.bed;
    if (!old) return;
    const now = this.ctx.currentTime;
    const when = now + 0.006;
    const offset = this.posAt(when);
    old.fade.gain.cancelScheduledValues(now);
    old.fade.gain.setTargetAtTime(0, now, 0.0012);
    try {
      old.src.stop(when + 0.008);
    } catch {
      /* already stopped */
    }
    this.startBed(p, when, offset, true);
  }

  play() {
    if (!this.ready) return;
    if (this.playing) {
      if (this.tape && this.tape.phase === 'down') this.tapeStart();
      return;
    }
    const now = this.ctx.currentTime;
    const t = now + 0.05;
    this.refreshTiming();
    this.tape = null;
    this.pendingSwitch.clear();
    this.pos0 = 0;
    this.t0 = t;
    this.nextStep = 0;
    this.playing = true;
    for (const p of PARTS) {
      const n = this.nodes[p];
      const init = (g, v) => {
        g.cancelScheduledValues(0);
        g.setValueAtTime(v, 0);
      };
      init(n.bedGate.gain, this.sliced ? 0 : 1);
      init(n.macroGate.gain, 1);
      init(n.chop.gain, 1);
      this.startBed(p, t, 0, false);
    }
    this.tapeGain.gain.cancelScheduledValues(0);
    this.tapeGain.gain.setValueAtTime(1, 0);
    if (!this.offline) {
      this.timer = setInterval(() => this.tick(), TICK_MS);
      this.tick();
    }
    this.emit('transport', { playing: true });
  }

  stop() {
    if (this.seqPlaying) this.stopSeq();
    if (!this.playing) return;
    const now = this.ctx.currentTime;
    this.playing = false;
    this.tape = null;
    this.pendingSwitch.clear();
    clearInterval(this.timer);
    this.timer = null;
    for (const m of MACROS) if (this.macroHeld[m]) this.macroUp(m, true);
    for (const p of PARTS) {
      const n = this.nodes[p];
      for (const g of [n.bedGate.gain, n.macroGate.gain, n.chop.gain]) {
        g.cancelScheduledValues(now);
        g.setTargetAtTime(0, now, 0.003);
      }
      const bed = n.bed;
      if (bed) {
        bed.fade.gain.cancelScheduledValues(now);
        bed.fade.gain.setTargetAtTime(0, now, 0.003);
        try {
          bed.src.stop(now + 0.03);
        } catch {
          /* already stopped */
        }
        n.bed = null;
      }
    }
    this.killShots(now, 'all', true);
    this.tapeGain.gain.cancelScheduledValues(now);
    this.tapeGain.gain.setTargetAtTime(1, now, 0.004);
    this.emit('transport', { playing: false });
  }

  // -------------------------------------------------------------- one-shots

  /** Schedule one slice of a stem. Never clicks: 0.5 ms in, release at the end. */
  shot(p, buf, offset, len, t, rel = 0.003, dest = null, macro = false) {
    const c = this.ctx;
    const now = c.currentTime;
    const late = Math.max(0, now + 0.0015 - t);
    const start = t + late;
    offset += late * this.rate;
    len -= late * this.rate;
    if (len <= 0.0008 || offset < 0 || offset >= buf.duration) return null;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = this.rate;
    const g = c.createGain();
    const atk = 0.0005;
    const end = start + len / this.rate;
    const r = Math.min(rel, Math.max(0.0004, (end - start) * 0.5));
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(1, start + atk);
    g.gain.setValueAtTime(1, Math.max(start + atk, end - r));
    g.gain.linearRampToValueAtTime(0, end);
    chain(src, g, dest || this.nodes[p].shotBus);
    src.start(start, offset);
    src.stop(end + 0.002);
    const rec = { src, g, start, part: p, macro };
    this.shots.push(rec);
    src.onended = () => {
      const i = this.shots.indexOf(rec);
      if (i >= 0) this.shots.splice(i, 1);
      g.disconnect();
    };
    return rec;
  }

  /** Retrigger the first 1/sub of a slice, sub times. */
  stutter(p, buf, pos, sub, durReal, t, dest = null) {
    const subDur = durReal / sub;
    const len = subDur * this.rate;
    for (let i = 0; i < sub; i++) this.shot(p, buf, pos, len, t + i * subDur, 0.002, dest, !!dest);
  }

  killShots(now, part = 'all', playing = false, macroOnly = false) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      if (part !== 'all' && s.part !== part) continue;
      if (macroOnly && !s.macro) continue;
      if (!playing && s.start < now) continue;
      if (s.start >= now) {
        try {
          s.src.stop();
        } catch {
          /* never started */
        }
        s.g.disconnect();
      } else {
        s.g.gain.cancelScheduledValues(now);
        s.g.gain.setTargetAtTime(0, now, 0.002);
        try {
          s.src.stop(now + 0.012);
        } catch {
          /* already stopped */
        }
      }
      this.shots.splice(i, 1);
    }
  }

  // -------------------------------------------------------------- scheduler

  tick() {
    if (!this.playing) return;
    const now = this.ctx.currentTime;
    if (this.tape) {
      if (this.tape.phase === 'up' && now >= this.tape.t + this.tape.dur) {
        this.tape = null;
        this.resyncSteps(now);
        this.emit('tape', { phase: null });
        for (const p of this.pendingSwitch) this.switchBed(p);
        this.pendingSwitch.clear();
      } else {
        return;
      }
    }
    try {
      const hidden = typeof document !== 'undefined' && document.hidden;
      const horizon = now + (hidden ? HIDDEN_HORIZON : LOOKAHEAD);
      this.pumpPattern(now, horizon);
      this.pumpMacros(now, now + (hidden ? HIDDEN_HORIZON : MACRO_HORIZON));
    } catch (err) {
      console.error('[amen] scheduler:', err);
    }
  }

  /** Schedule every step that starts before horizon. Safe to call with a huge horizon. */
  pumpPattern(now, horizon) {
    if (this.stepTime(this.nextStep) < now - 0.25) this.resyncSteps(now);
    let guard = 0;
    while (guard++ < 4096) {
      const t = this.stepTime(this.nextStep);
      if (t >= horizon) break;
      if (t >= now - 0.02) for (const p of PARTS) this.scheduleStep(p, this.nextStep, t);
      this.nextStep++;
    }
  }

  /** 3+1 phrase programme: every 4th bar gets deterministic variation. */
  phraseState(p, step, n, state) {
    const amt = this.session.gen.phraseAmt;
    const h = (seed) => {
      let x = (Math.imul(n + 1, 374761393) ^ Math.imul(step + 1, 668265263) ^ Math.imul(seed + 1, 1442695041)) >>> 0;
      x = Math.imul(x ^ (x >>> 13), 1274126177) >>> 0;
      return ((x ^ (x >>> 16)) >>> 0) / 4294967295;
    };
    if (p === 'snare') {
      if (step >= 12 && h(1) < amt) return 'stut';
      if (step === 3 && h(2) < amt * 0.6) return 'rev';
    } else if (p === 'ghost') {
      if (step === 15 && h(3) < amt) return 'stut';
      if (step === 7 && h(4) < amt * 0.5) return 'on';
    } else if (p === 'kick') {
      if (step === 10 && h(5) < amt * 0.5) return 'mute';
      if (step === 0) return 'on';
    } else if (p === 'hat') {
      if (step >= 8 && h(6) < amt * 0.35) return 'stut';
    }
    return state;
  }

  scheduleStep(p, n, t) {
    const k = mod(n, this.stepsPerLoop);
    let state = this.session.pattern[p][k % STEPS_PER_BAR];
    if (this.session.gen && this.session.gen.phrase && Math.floor(n / STEPS_PER_BAR) % 4 === 3) {
      state = this.phraseState(p, k % STEPS_PER_BAR, n, state);
    }
    const pos = k * this.stepBuf;
    const durReal = this.stepTime(n + 1) - t;
    const len = Math.min(this.stepBuf, durReal * this.rate);
    const g = this.nodes[p].bedGate.gain;
    const base = this.baseBuf(p);
    const sub = STUTTER_RATES[this.session.parts[p].stutter | 0];
    if (this.sliced) {
      // Swing engages the razor: every step is a slice, the bed stays shut.
      if (state === 'on') this.shot(p, base, pos, len, t);
      else if (state === 'rev') this.shot(p, this.otherBuf(p), this.srcDur - pos - this.stepBuf, len, t);
      else if (state === 'stut') this.stutter(p, base, pos, sub, durReal, t);
      return;
    }
    switch (state) {
      case 'on':
        g.setTargetAtTime(1, t - 0.003, 0.001);
        break;
      case 'mute':
        g.setTargetAtTime(0, t - 0.001, 0.0007);
        break;
      case 'rev':
        g.setTargetAtTime(0, t - 0.001, 0.0007);
        this.shot(p, this.otherBuf(p), this.srcDur - pos - this.stepBuf, len, t);
        break;
      case 'stut':
        g.setTargetAtTime(0, t - 0.001, 0.0007);
        this.stutter(p, base, pos, sub, durReal, t);
        break;
      default:
        break;
    }
  }

  /** After a stall (or a tape restart): line the cursor up with the audio again. */
  resyncSteps(now) {
    const cur = Math.floor((this.posAt(now) - this.pos0) / this.stepBuf + 1e-9);
    this.nextStep = cur + 1;
    for (const p of PARTS) {
      const g = this.nodes[p].bedGate.gain;
      const state = this.session.pattern[p][mod(cur, this.stepsPerLoop) % STEPS_PER_BAR];
      g.cancelScheduledValues(now);
      g.setTargetAtTime(!this.sliced && state === 'on' ? 1 : 0, now, 0.001);
    }
  }

  /** A cell changed: drop what was scheduled for it and redo the bar from here. */
  patternChanged(p) {
    if (!this.ready || !this.playing || this.tape) return;
    const now = this.ctx.currentTime;
    const n = this.nodes[p];
    n.bedGate.gain.cancelScheduledValues(now);
    this.killShots(now, p, false);
    const cur = Math.floor((this.posAt(now) - this.pos0) / this.stepBuf + 1e-9);
    if (this.sliced) n.bedGate.gain.setTargetAtTime(0, now, 0.0007);
    this.scheduleStep(p, cur, this.stepTime(cur));
    if (this.nextStep > cur + 1) this.nextStep = cur + 1;
  }

  // ----------------------------------------------------------------- macros

  macroParts(type) {
    if (type === 'tapeStop') return [];
    return this.focus === 'all' ? PARTS.slice() : [this.focus];
  }

  setCrush(target, amount) {
    const param = target === 'master' ? this.masterCrushParam : this.nodes[target].crushParam;
    if (param) param.setTargetAtTime(amount, this.ctx.currentTime, 0.003);
  }

  macroDown(type) {
    if (!this.ready || this.macroHeld[type]) return;
    this.macroHeld[type] = true;
    const now = this.ctx.currentTime;
    const parts = this.macroParts(type);
    const cfg = this.session.macro;
    const grid = (sub) => {
      const subDur = this.stepDurReal / sub;
      return this.t0 + Math.ceil((now + 0.004 - this.t0) / subDur - 1e-9) * subDur;
    };
    if (type === 'bitcrush') {
      this.setCrush(parts.length ? parts[0] : 'master', cfg.bitcrush);
    } else if (type === 'tapeStop') {
      if (this.playing) {
        if (this.tape && this.tape.phase === 'down') this.tapeStart();
        else if (!this.tape) this.tapeStop();
      }
    } else if (this.playing && !this.tape) {
      if (type === 'roll' || type === 'stutter') {
        for (const p of parts) {
          const stages = type === 'roll' ? cfg.roll : [STUTTER_RATES[this.session.parts[p].stutter | 0]];
          const sub = stages[0];
          const tStart = grid(sub);
          this.rt[p].retrig = { type, stages, stageDur: cfg.rollBeats * 4 * this.stepDurReal, t0: tStart, next: tStart, sub, closed: false };
        }
      } else if (type === 'gate') {
        const tStart = grid(cfg.gateSub);
        for (const p of parts) this.rt[p].gate = { sub: cfg.gateSub, duty: cfg.gateDuty, next: tStart };
      } else if (type === 'reverseTail') {
        for (const p of parts) {
          if (this.rt[p].revTail) continue;
          const n = Math.ceil(((now + 0.004 - this.t0) * this.rate) / this.stepBuf - 1e-9);
          const t = Math.max(this.stepTime(n), now + 0.004);
          this.rt[p].revTail = { nextBar: this.startRevTail(p, n, t) };
        }
      }
    }
    this.emit('macro', { type, down: true, parts });
  }

  macroUp(type, silent = false) {
    if (!this.macroHeld[type]) return;
    this.macroHeld[type] = false;
    const now = this.ctx.currentTime;
    if (type === 'bitcrush') {
      this.applyMasterFx();
      for (const p of PARTS) this.setCrush(p, this.session.parts[p].bitcrush);
    } else if (type === 'roll' || type === 'stutter') {
      for (const p of PARTS) {
        const rg = this.rt[p].retrig;
        if (!rg || rg.type !== type) continue;
        this.rt[p].retrig = null;
        this.nodes[p].macroGate.gain.setTargetAtTime(1, now, 0.001);
        this.killShots(now, p, false, true);
      }
    } else if (type === 'gate') {
      for (const p of PARTS) {
        if (!this.rt[p].gate) continue;
        this.rt[p].gate = null;
        const g = this.nodes[p].chop.gain;
        g.cancelScheduledValues(now);
        g.setTargetAtTime(1, now, 0.001);
      }
    } else if (type === 'reverseTail') {
      for (const p of PARTS) this.rt[p].revTail = null;
    } else if (type === 'tapeStop') {
      if (this.tape && this.tape.phase === 'down') this.tapeStart();
    }
    if (!silent) this.emit('macro', { type, down: false, parts: this.macroParts(type) });
  }

  releaseAll() {
    for (const m of MACROS) this.macroUp(m);
  }

  /** Reverse the rest of the bar, landing on the bar line. Returns the bar-end time. */
  startRevTail(p, n, t) {
    const k = mod(n, this.stepsPerLoop);
    const posA = k * this.stepBuf;
    const posB = (Math.floor(k / STEPS_PER_BAR) + 1) * this.barBuf;
    const len = posB - posA;
    const gate = this.nodes[p].macroGate.gain;
    this.shot(p, this.otherBuf(p), this.srcDur - posB, len, t, 0.003, this.nodes[p].fxIn, true);
    const dur = len / this.rate;
    gate.setTargetAtTime(0, t - 0.001, 0.0007);
    gate.setTargetAtTime(1, t + dur - 0.003, 0.001);
    return t + dur;
  }

  pumpMacros(now, horizon) {
    for (const p of PARTS) {
      const r = this.rt[p];
      const n = this.nodes[p];
      const rg = r.retrig;
      if (rg) {
        if (!rg.closed) {
          rg.closed = true;
          n.macroGate.gain.setTargetAtTime(0, rg.t0 - 0.001, 0.0007);
        }
        let guard = 0;
        while (rg.next < horizon && guard++ < 512) {
          let t = rg.next;
          if (rg.stages.length > 1) {
            const si = Math.min(rg.stages.length - 1, Math.floor((t - rg.t0) / rg.stageDur + 1e-9));
            if (rg.stages[si] !== rg.sub) {
              rg.sub = rg.stages[si];
              const sd = this.stepDurReal / rg.sub;
              t = this.t0 + Math.ceil((t - this.t0) / sd - 1e-9) * sd;
              rg.next = t;
            }
          }
          const subDur = this.stepDurReal / rg.sub;
          const idx = Math.floor(((t - this.t0) * this.rate) / this.stepBuf + 1e-6);
          const k = mod(idx, this.stepsPerLoop);
          this.shot(p, this.baseBuf(p), k * this.stepBuf, this.stepBuf / rg.sub, t, 0.002, n.fxIn, true);
          rg.next = t + subDur;
        }
      }
      const gt = r.gate;
      if (gt) {
        const subDur = this.stepDurReal / gt.sub;
        const g = n.chop.gain;
        let guard = 0;
        while (gt.next < horizon && guard++ < 512) {
          const t = gt.next;
          g.setTargetAtTime(1, t - 0.001, 0.0007);
          g.setTargetAtTime(0, t + gt.duty * subDur - 0.001, 0.0007);
          gt.next += subDur;
        }
      }
      const rv = r.revTail;
      if (rv && rv.nextBar < horizon + 0.05) {
        const nAbs = Math.round(((rv.nextBar - this.t0) * this.rate) / this.stepBuf);
        rv.nextBar = this.startRevTail(p, nAbs, rv.nextBar);
      }
    }
  }

  // ------------------------------------------------------------- tape stop

  rampSources(now, from, to, dur) {
    const all = [];
    for (const b of this.beds) all.push(b.src);
    for (const s of this.shots) all.push(s.src);
    for (const src of all) {
      const pr = src.playbackRate;
      pr.cancelScheduledValues(now);
      pr.setValueAtTime(from, now);
      pr.linearRampToValueAtTime(to, now + dur);
    }
  }

  tapeStop() {
    const now = this.ctx.currentTime;
    const dur = clamp(this.session.macro.tapeStop, 0.2, 0.8);
    const pos = this.posAt(now);
    for (const m of MACROS) if (m !== 'tapeStop' && this.macroHeld[m]) this.macroUp(m, true);
    this.tape = { phase: 'down', t: now, dur, pos, rate: this.rate };
    this.rampSources(now, this.rate, 0, dur);
    const g = this.tapeGain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(1, now + dur - 0.04);
    g.linearRampToValueAtTime(0, now + dur + 0.005);
    this.killShots(now, 'all', false);
    this.emit('tape', { phase: 'down' });
  }

  tapeStart() {
    const tp = this.tape;
    if (!tp || tp.phase !== 'down') return;
    const now = this.ctx.currentTime;
    const dur = 0.28;
    const pos = tp.pos + (tp.rate * tp.dur) / 2;
    this.tape = { phase: 'up', t: now, dur, pos, rate: this.rate };
    this.pos0 = pos + (this.rate * dur) / 2;
    this.t0 = now + dur;
    this.rampSources(now, 0, this.rate, dur);
    const g = this.tapeGain.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(1, now, 0.004);
    this.emit('tape', { phase: 'up' });
  }

  // ---------------------------------------------------------------- display

  /** Fold a tap block into the per-ring min/max envelope history. */
  ingest({ f, ch }) {
    for (let i = 0; i < PARTS.length; i++) {
      const p = PARTS[i];
      const data = ch[i];
      const mn = this.envMin[p];
      const mx = this.envMax[p];
      const st = this.envStamp[p];
      let b = f >> 6;
      let j = b & ENV_MASK;
      let k = 0;
      let peak = 0;
      const n = data.length;
      while (k < n) {
        const end = Math.min(n, ((b + 1) << 6) - f);
        let lo;
        let hi;
        if (st[j] !== b) {
          st[j] = b;
          lo = 0;
          hi = 0;
        } else {
          lo = mn[j];
          hi = mx[j];
        }
        for (; k < end; k++) {
          const v = data[k];
          if (v < lo) lo = v;
          if (v > hi) hi = v;
          const a = v < 0 ? -v : v;
          if (a > peak) peak = a;
        }
        mn[j] = lo;
        mx[j] = hi;
        b++;
        j = (j + 1) & ENV_MASK;
      }
      this.envHead[p] = b - 1;
      if (peak > this.level[p]) this.level[p] = peak;
    }
  }

  /** Peak of a ring since the last call (the caller owns the decay). */
  takeLevel(p) {
    const v = this.level[p];
    this.level[p] = 0;
    return v;
  }

  readOutputPeak() {
    this.analyser.getFloatTimeDomainData(this.meterBuf);
    let peak = 0;
    for (let i = 0; i < this.meterBuf.length; i++) {
      const a = Math.abs(this.meterBuf[i]);
      if (a > peak) peak = a;
    }
    return peak;
  }

  // -------------------------------------------------------------- recording

  recordStart(duration = null) {
    if (!this.ready || this.rec.active) return false;
    const c = this.ctx;
    this.rec = { active: true, stopping: false, chunks: [], frames: 0, start: c.currentTime, duration, timer: null, mr: null, dest: null };
    if (this.recorder) {
      this.recorder.port.postMessage({ cmd: 'start' });
    } else {
      // No AudioWorklet: fall back to MediaRecorder (WebM/Opus, or MP4 on Safari).
      const dest = c.createMediaStreamDestination();
      this.tapeGain.connect(dest);
      const mr = new MediaRecorder(dest.stream);
      const chunks = [];
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      mr.onstop = () => {
        this.tapeCount++;
        this.take = { number: this.takeCount, blob: new Blob(chunks, { type: mr.mimeType || 'audio/webm' }), sr: c.sampleRate, frames: 0, duration: c.currentTime - this.rec.start };
        this.rec.active = false;
        this.rec.stopping = false;
        this.emit('record', { phase: 'done', take: this.take });
      };
      mr.start(250);
      this.rec.mr = mr;
      this.rec.dest = dest;
    }
    clearTimeout(this.rec.timer);
    if (duration) this.rec.timer = setTimeout(() => this.recordStop(), duration * 1000);
    this.emit('record', { phase: 'start', duration });
    return true;
  }

  recordStop() {
    if (!this.rec.active || this.rec.stopping) return;
    clearTimeout(this.rec.timer);
    this.rec.stopping = true;
    if (this.recorder) this.recorder.port.postMessage({ cmd: 'stop' });
    else if (this.rec.mr) {
      this.rec.mr.stop();
      this.tapeGain.disconnect(this.rec.dest);
    }
  }

  onRecorderMessage(m) {
    if (m.cmd === 'chunk') {
      this.rec.chunks.push(m.l, m.r);
      this.rec.frames += m.n;
      this.emit('record', { phase: 'progress', frames: this.rec.frames });
    } else if (m.cmd === 'done') {
      this.finishTake();
    }
  }

  finishTake() {
    const total = this.rec.frames;
    const L = new Float32Array(total);
    const R = new Float32Array(total);
    const ch = this.rec.chunks;
    let o = 0;
    for (let i = 0; i < ch.length; i += 2) {
      L.set(ch[i], o);
      R.set(ch[i + 1], o);
      o += ch[i].length;
    }
    this.takeCount++;
    this.take = { number: this.takeCount, sr: this.sr, frames: total, L, R, duration: total / this.sr };
    this.rec.chunks = [];
    this.rec.frames = 0;
    this.rec.active = false;
    this.rec.stopping = false;
    this.emit('record', { phase: 'done', take: this.take });
  }

  playTake() {
    if (!this.take) return false;
    if (this.takeSrc) {
      this.stopTake();
      return false;
    }
    if (this.take.blob) return false; // fallback takes preview through the browser
    const c = this.ctx;
    const buf = c.createBuffer(2, this.take.frames, this.take.sr);
    buf.getChannelData(0).set(this.take.L);
    buf.getChannelData(1).set(this.take.R);
    const src = c.createBufferSource();
    src.buffer = buf;
    const g = c.createGain();
    chain(src, g, c.destination);
    src.onended = () => {
      this.takeSrc = null;
      this.emit('take', { playing: false });
    };
    src.start();
    this.takeSrc = src;
    this.emit('take', { playing: true });
    return true;
  }

  stopTake() {
    if (!this.takeSrc) return;
    const src = this.takeSrc;
    this.takeSrc = null;
    try {
      src.stop();
    } catch {
      /* already stopped */
    }
    this.emit('take', { playing: false });
  }

  /** Offline rendering helper (tests): schedule the whole session up front. */
  renderOffline(seconds) {
    this.play();
    this.pumpPattern(0, seconds);
    return this.ctx.startRendering();
  }
}
