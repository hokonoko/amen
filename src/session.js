// AMEN — session model: state, presets, share-link + localStorage codecs.

export const PARTS = ['kick', 'snare', 'hat', 'ghost'];
export const MACROS = ['roll', 'reverseTail', 'stutter', 'tapeStop', 'bitcrush', 'gate'];
export const CELL_STATES = ['on', 'mute', 'rev', 'stut'];
export const STUTTER_RATES = [4, 8, 16];
export const BPM_MIN = 120;
export const BPM_MAX = 300;
export const STORAGE_KEY = 'amen.session.v1';

const GAIN_MIN = -60;
const GAIN_MAX = 18;

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
export const mod = (n, m) => ((n % m) + m) % m;

function partState(gainDb) {
  return {
    mute: false,
    solo: false,
    reverse: false,
    gainDb,
    pan: 0,
    filterType: 'lp',
    filter: 1,
    drive: 0,
    bitcrush: 0,
    stutter: 1,
  };
}

function sliceFxState() {
  return Array.from({ length: 64 }, () => ({ p: 0, v: false }));
}

function masterFxState() {
  return {
    filterOn: false,
    filterType: 'lp',
    filter: 1,
    driveOn: false,
    drive: 0.5,
    crushOn: false,
    crush: 0.8,
    delay: { on: false, div: 1, fb: 0.35, mix: 0.3 },
    reverb: { on: false, size: 1.8, mix: 0.3 },
    chorus: { on: false, rate: 0.4, mix: 0.4 },
    phaser: { on: false, rate: 0.25, mix: 0.5 },
    flanger: { on: false, rate: 0.3, fb: 0.45, mix: 0.4 },
    tremolo: { on: false, rate: 6, depth: 0.5 },
    duck: { on: false, depth: 0.7, div: 0 },
    eq: { on: false, low: 0, mid: 0, high: 0 },
    widener: { on: false, width: 1.4 },
  };
}

export function defaultSession() {
  return {
    version: 1,
    kit: 'amen138',
    bpm: 180,
    swing: 0,
    loopBars: 4,
    master: 0.8,
    masterCrush: 0,
    masterFx: masterFxState(),
    focus: 'all',
    mode: 'parts',
    slices: { bank: 0, regions: null, order: null, orderN: null, snap: true, mutes: new Array(64).fill(false), fx: sliceFxState() },
    parts: {
      kick: partState(0),
      snare: partState(0),
      hat: partState(3),
      ghost: partState(6), // ghosts sit ~8 dB under the accented snare; lift them back up
    },
    pattern: Object.fromEntries(PARTS.map((p) => [p, new Array(16).fill('on')])),
    macro: {
      roll: [2, 4, 8, 16],
      rollBeats: 2,
      gateSub: 2,
      gateDuty: 0.6,
      bitcrush: 0.8,
      tapeStop: 0.45,
    },
    recording: { duration: 30, format: 'wav' },
    gen: { density: 0.6, chaos: 0.35, throws: false, throwAmount: 0.5, phrase: false, phraseAmt: 0.6 },
  };
}

function row(...cells) {
  const map = { o: 'on', x: 'mute', r: 'rev', s: 'stut' };
  return cells.join('').split('').map((c) => map[c] || 'on');
}

export const PATTERN_PRESETS = {
  straight: {
    label: 'Straight',
    pattern: {
      kick: row('oooooooooooooooo'),
      snare: row('oooooooooooooooo'),
      hat: row('oooooooooooooooo'),
      ghost: row('oooooooooooooooo'),
    },
  },
  chop: {
    label: 'Chop',
    pattern: {
      kick: row('oxoo', 'xxxx', 'oxoo', 'ooxo'),
      snare: row('oooo', 'ooor', 'oooo', 'oorx'),
      hat: row('oxox', 'oxox', 'oxox', 'oxox'),
      ghost: row('oooooooo', 'ooxooxoo'),
    },
  },
  rollout: {
    label: 'Roll-out',
    pattern: {
      kick: row('oooo', 'oooo', 'oooo', 'ooos'),
      snare: row('oooooooo', 'oooooooo'),
      hat: row('ssss', 'ssss', 'ssss', 'ssss'),
      ghost: row('oooooooo', 'ooooooos'),
    },
  },
  ghosts: {
    label: 'Ghosts',
    pattern: {
      kick: row('oxox', 'oxox', 'oxox', 'oxox'),
      snare: row('xxxx', 'xxxx', 'xxxx', 'xxxx'),
      hat: row('oooooooo', 'oooooooo'),
      ghost: row('oooooooo', 'oooooooo'),
    },
  },
  stutter: {
    label: 'Stutter',
    pattern: {
      kick: row('osoosoox', 'osoosoox'),
      snare: row('ooosoosx', 'ooosoosx'),
      hat: row('sxsxsxsx', 'sxsxsxsx'),
      ghost: row('ossoosso', 'ossoosso'),
    },
  },
  halftime: {
    label: 'Half-time',
    pattern: {
      kick: row('oxox', 'oxox', 'oxox', 'oxox'),
      snare: row('xxxx', 'xoox', 'xxxx', 'xoox'),
      hat: row('oooooooo', 'oooooooo'),
      ghost: row('xxxx', 'xxxx', 'xxxx', 'xxxx'),
    },
  },
  roller: {
    label: 'Roller 2-Step',
    pattern: {
      kick: row('oxoo', 'ooxo', 'oxoo', 'xxxx'),
      snare: row('xxxx', 'oooo', 'xxxx', 'oooo'),
      hat: row('oooooooo', 'oooooooo'),
      ghost: row('xxxx', 'xxxx', 'xxxx', 'xoox'),
    },
  },
  suckback: {
    label: 'Suck-Back',
    pattern: {
      kick: row('oxox', 'oooo', 'oxoo', 'oooo'),
      snare: row('xxxr', 'oooo', 'xxxr', 'oooo'),
      hat: row('oooooooo', 'oooooooo'),
      ghost: row('xxxx', 'xxxx', 'xxxx', 'xxxs'),
    },
  },
  rushfill: {
    label: 'Snare Rush',
    pattern: {
      kick: row('oxoo', 'oooo', 'oxoo', 'ooxo'),
      snare: row('xxxx', 'xoox', 'oooo', 'ooss'),
      hat: row('oooo', 'oooo', 'oooo', 'xxxx'),
      ghost: row('xxxx', 'xxxo', 'xxxo', 'xxxs'),
    },
  },
  darkside: {
    label: 'Darkside 94',
    pattern: {
      kick: row('oxxx', 'xxxx', 'oxxx', 'xxxr'),
      snare: row('xxxx', 'oooo', 'xxxx', 'oooo'),
      hat: row('oxox', 'oxox', 'oxox', 'oxox'),
      ghost: row('xxxx', 'xxxx', 'xoox', 'xxxx'),
    },
  },
  breakcore: {
    label: 'Breakcore',
    pattern: {
      kick: row('oxro', 'xoox', 'roox', 'osox'),
      snare: row('oorx', 'ooor', 'xosx', 'oorx'),
      hat: row('sxsx', 'xsxs', 'sxsx', 'xssx'),
      ghost: row('oosr', 'osoo', 'roos', 'osoo'),
    },
  },
};

export const MACRO_PRESETS = {
  subtle: {
    label: 'Subtle',
    macro: { roll: [2, 4], rollBeats: 1, gateSub: 2, gateDuty: 0.8, bitcrush: 0.5, tapeStop: 0.35 },
  },
  warehouse: {
    label: 'Warehouse',
    macro: { roll: [2, 4, 8], rollBeats: 2, gateSub: 2, gateDuty: 0.6, bitcrush: 0.8, tapeStop: 0.45 },
  },
  gabber: {
    label: 'Gabber',
    macro: { roll: [4, 8, 16], rollBeats: 2, gateSub: 4, gateDuty: 0.5, bitcrush: 1, tapeStop: 0.6 },
  },
  idm: {
    label: 'IDM',
    macro: { roll: [2, 4, 8, 16, 32], rollBeats: 4, gateSub: 8, gateDuty: 0.4, bitcrush: 0.65, tapeStop: 0.3 },
  },
};

const num = (v, dflt, lo, hi) => clamp(v === undefined || v === null ? dflt : Number(v), lo, hi);

function sanitize(input) {
  const s = defaultSession();
  if (!input || typeof input !== 'object') return s;
  s.bpm = Math.round(num(input.bpm, s.bpm, BPM_MIN, BPM_MAX));
  s.swing = Math.round(num(input.swing, 0, 0, 60));
  s.loopBars = [1, 2, 4].includes(input.loopBars) ? input.loopBars : 4;
  s.master = num(input.master, 0.8, 0, 1);
  s.masterCrush = num(input.masterCrush, 0, 0, 1);
  {
    const fx = masterFxState();
    const src = input.masterFx;
    if (src && typeof src === 'object') {
      fx.filterOn = !!src.filterOn;
      fx.filterType = src.filterType === 'hp' ? 'hp' : 'lp';
      fx.filter = num(src.filter, 1, 0, 1);
      fx.driveOn = !!src.driveOn;
      fx.drive = num(src.drive, 0.5, 0, 1);
      fx.crushOn = !!src.crushOn;
      fx.crush = num(src.crush, 0.8, 0, 1);
      if (src.delay) {
        fx.delay.on = !!src.delay.on;
        fx.delay.div = [0, 1, 2, 3, 4].includes(src.delay.div | 0) ? src.delay.div | 0 : 1;
        fx.delay.fb = num(src.delay.fb, 0.35, 0, 0.85);
        fx.delay.mix = num(src.delay.mix, 0.3, 0, 1);
      }
      if (src.reverb) {
        fx.reverb.on = !!src.reverb.on;
        fx.reverb.size = num(src.reverb.size, 1.8, 0.3, 5);
        fx.reverb.mix = num(src.reverb.mix, 0.3, 0, 1);
      }
      if (src.chorus) {
        fx.chorus.on = !!src.chorus.on;
        fx.chorus.rate = num(src.chorus.rate, 0.4, 0.05, 8);
        fx.chorus.mix = num(src.chorus.mix, 0.4, 0, 1);
      }
      if (src.phaser) {
        fx.phaser.on = !!src.phaser.on;
        fx.phaser.rate = num(src.phaser.rate, 0.25, 0.02, 4);
        fx.phaser.mix = num(src.phaser.mix, 0.5, 0, 1);
      }
      if (src.flanger) {
        fx.flanger.on = !!src.flanger.on;
        fx.flanger.rate = num(src.flanger.rate, 0.3, 0.02, 5);
        fx.flanger.fb = num(src.flanger.fb, 0.45, 0, 0.85);
        fx.flanger.mix = num(src.flanger.mix, 0.4, 0, 1);
      }
      if (src.tremolo) {
        fx.tremolo.on = !!src.tremolo.on;
        fx.tremolo.rate = num(src.tremolo.rate, 6, 0.1, 12);
        fx.tremolo.depth = num(src.tremolo.depth, 0.5, 0, 1);
      }
      if (src.duck) {
        fx.duck.on = !!src.duck.on;
        fx.duck.depth = num(src.duck.depth, 0.7, 0, 1);
        fx.duck.div = [0, 1, 2].includes(src.duck.div | 0) ? src.duck.div | 0 : 0;
      }
      if (src.eq) {
        fx.eq.on = !!src.eq.on;
        fx.eq.low = num(src.eq.low, 0, -12, 12);
        fx.eq.mid = num(src.eq.mid, 0, -12, 12);
        fx.eq.high = num(src.eq.high, 0, -12, 12);
      }
      if (src.widener) {
        fx.widener.on = !!src.widener.on;
        fx.widener.width = num(src.widener.width, 1.4, 0, 2);
      }
    } else if (s.masterCrush > 0) {
      // migrate the pre-masterFx masterCrush slider
      fx.crushOn = true;
      fx.crush = s.masterCrush;
    }
    s.masterFx = fx;
  }
  s.focus = input.focus === 'all' || PARTS.includes(input.focus) ? input.focus : 'all';
  s.mode = input.mode === 'slices' ? 'slices' : 'parts';
  if (input.slices && typeof input.slices === 'object') {
    const srcS = input.slices;
    s.slices.bank = [0, 1, 2, 3].includes(srcS.bank | 0) ? srcS.bank | 0 : 0;
    if (Array.isArray(srcS.regions) && srcS.regions.length) {
      const regs = [];
      for (const r of srcS.regions.slice(0, 64)) {
        if (!r || typeof r !== 'object') continue;
        const s0 = num(r.s, -1, 0, 3600);
        const e0 = num(r.e, -1, 0, 3600);
        if (s0 >= 0 && e0 > s0 + 0.002) regs.push({ s: s0, e: e0 });
      }
      if (regs.length) s.slices.regions = regs;
    }
    if (Array.isArray(srcS.order)) {
      s.slices.order = srcS.order.slice(0, 256).map((v) => clamp(Math.round(num(v, -1, -1, 63)), -1, 63)).filter((v) => v >= 0);
      if (!s.slices.order.length) s.slices.order = null;
    }
    s.slices.orderN = srcS.orderN === null || srcS.orderN === undefined ? null : clamp(Math.round(num(srcS.orderN, 0, 0, 64)), 0, 64);
    s.slices.snap = srcS.snap === undefined ? true : !!srcS.snap;
    if (Array.isArray(srcS.mutes)) for (let i = 0; i < 64; i++) s.slices.mutes[i] = !!srcS.mutes[i];
    if (Array.isArray(srcS.fx)) {
      for (let i = 0; i < 64; i++) {
        const f = srcS.fx[i];
        if (f && typeof f === 'object') s.slices.fx[i] = { p: num(f.p, 0, -12, 12), v: !!f.v };
      }
    }
    // migrate v2 per-pad assignments into per-region fx
    if (Array.isArray(srcS.pads) && !Array.isArray(srcS.fx)) {
      for (const pad of srcS.pads) {
        if (!pad || typeof pad !== 'object') continue;
        const g = clamp(Math.round(num(pad.g !== undefined ? pad.g : pad.o, -1, -1, 63)), -1, 63);
        if (g >= 0) s.slices.fx[g] = { p: num(pad.p, 0, -12, 12), v: !!(pad.v !== undefined ? pad.v : pad.r) };
      }
    }
  }
  for (const p of PARTS) {
    const src = input.parts && input.parts[p];
    if (!src) continue;
    const t = s.parts[p];
    t.mute = !!src.mute;
    t.solo = !!src.solo;
    t.reverse = !!src.reverse;
    t.gainDb = num(src.gainDb, t.gainDb, GAIN_MIN, GAIN_MAX);
    t.pan = num(src.pan, 0, -1, 1);
    t.filterType = src.filterType === 'hp' ? 'hp' : 'lp';
    t.filter = num(src.filter, 1, 0, 1);
    t.drive = num(src.drive, 0, 0, 1);
    t.bitcrush = num(src.bitcrush, 0, 0, 1);
    t.stutter = [0, 1, 2].includes(src.stutter | 0) ? src.stutter | 0 : 1;
  }
  for (const p of PARTS) {
    const src = input.pattern && input.pattern[p];
    if (Array.isArray(src)) for (let i = 0; i < 16; i++) if (CELL_STATES.includes(src[i])) s.pattern[p][i] = src[i];
  }
  if (input.macro) {
    const m = input.macro;
    if (Array.isArray(m.roll) && m.roll.length) s.macro.roll = m.roll.map((v) => clamp(Math.round(v), 1, 64)).filter((v) => v > 0).slice(0, 6);
    if (!s.macro.roll.length) s.macro.roll = [2, 4, 8, 16];
    s.macro.rollBeats = num(m.rollBeats, 2, 0.25, 8);
    s.macro.gateSub = clamp(Math.round(num(m.gateSub, 2, 1, 16)), 1, 16);
    s.macro.gateDuty = num(m.gateDuty, 0.6, 0.1, 0.95);
    s.macro.bitcrush = num(m.bitcrush, 0.8, 0, 1);
    s.macro.tapeStop = num(m.tapeStop, 0.45, 0.2, 0.8);
  }
  {
    const g = s.gen;
    const src = input.gen;
    if (src && typeof src === 'object') {
      g.density = num(src.density, g.density, 0, 1);
      g.chaos = num(src.chaos, g.chaos, 0, 1);
      g.throws = !!src.throws;
      g.throwAmount = num(src.throwAmount, g.throwAmount, 0, 1);
      g.phrase = !!src.phrase;
      g.phraseAmt = num(src.phraseAmt, g.phraseAmt, 0, 1);
    }
  }
  if (input.recording) {
    s.recording.duration = [30, 60, 0].includes(input.recording.duration) ? input.recording.duration : 30;
    s.recording.format = 'wav';
  }
  return s;
}

const b64urlEncode = (bytes) => {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const b64urlDecode = (str) => {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
};

export function encodeSession(session) {
  const json = JSON.stringify(session);
  return 's1.' + b64urlEncode(new TextEncoder().encode(json));
}

export function decodeSession(token) {
  try {
    const json = new TextDecoder().decode(b64urlDecode(token.replace(/^s1\./, '')));
    return sanitize(JSON.parse(json));
  } catch {
    return null;
  }
}

export function sessionFromHash(hash) {
  const h = (hash || location.hash || '').replace(/^#/, '');
  if (!h.startsWith('s1.')) return null;
  return decodeSession(h);
}

export function serialize(session) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    /* private mode */
  }
}

export function deserialize() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? sanitize(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}


// ------------------------------------------------------------ generators
// Pattern generation follows the classic jungle re-sequencing grammar:
// snares anchored on 2 & 4, kicks displaced onto off-16ths, ghosts late
// and quiet between beats, reversed "suck-backs" landing on anchors,
// and density rushes into the downbeat.

function blankRow() {
  return new Array(16).fill('mute');
}

function maybeRev(rng, state, chaos) {
  return state === 'on' && rng() < chaos * 0.18 ? 'rev' : state;
}

/** One random 1-bar pattern for all four parts. rng() must return [0,1). */
export function randomPattern(rng, density = 0.6, chaos = 0.35) {
  const P = (p) => rng() < p;
  const out = {};

  // Snare: beats 2 & 4 anchors, ghost drags on e/a positions.
  const snare = blankRow();
  snare[4] = P(1 - chaos * 0.3) ? 'on' : 'mute';
  snare[12] = P(1 - chaos * 0.3) ? 'on' : 'mute';
  for (const s of [2, 3, 6, 7, 10, 11, 14, 15]) if (P(density * 0.45)) snare[s] = maybeRev(rng, 'on', chaos);
  if (snare[4] === 'on' && P(chaos * 0.7)) snare[3] = 'rev'; // suck-back into beat 2
  if (P(density * 0.5)) snare[15] = 'stut'; // rush into the downbeat
  out.snare = snare;

  // Kick: beat 1 anchor, displaced kicks on the "and" of beats.
  const kick = blankRow();
  kick[0] = 'on';
  for (const s of [2, 6, 10, 14]) if (P(density * 0.55)) kick[s] = maybeRev(rng, 'on', chaos);
  for (const s of [3, 7, 11, 15]) if (P(density * 0.3 * (0.4 + chaos))) kick[s] = 'on';
  if (P(density * 0.3)) kick[8] = 'on';
  if (P(chaos * 0.3)) kick[15] = 'rev';
  out.kick = kick;

  // Hat: the carrier — mostly continuous, density controls the gaps.
  const hat = blankRow();
  for (let s = 0; s < 16; s++) {
    if (P(0.5 + 0.5 * density)) hat[s] = P(chaos * 0.12) ? 'stut' : 'on';
  }
  out.hat = hat;

  // Ghost: sparse low snares, pickup into the downbeat.
  const ghost = blankRow();
  for (const s of [5, 7, 11, 13, 15]) if (P(density * 0.42)) ghost[s] = 'on';
  if (P(density * 0.35)) ghost[14] = P(chaos * 0.5) ? 'stut' : 'on';
  out.ghost = ghost;

  return out;
}

/** Randomize one part row only, keeping the others. */
export function randomPartRow(part, rng, density = 0.6, chaos = 0.35) {
  return randomPattern(rng, density, chaos)[part];
}

/** Small random edits to an existing pattern ("variation bar" moves). */
export function mutatePattern(pattern, rng, amount = 0.5) {
  const out = {};
  for (const p of PARTS) {
    const row = pattern[p].slice();
    const flips = 1 + Math.round(amount * 5);
    for (let i = 0; i < flips; i++) {
      const s = Math.floor(rng() * 16);
      const r = rng();
      row[s] = r < 0.55 ? (row[s] === 'on' ? 'mute' : 'on') : r < 0.75 ? 'rev' : r < 0.9 ? 'stut' : 'mute';
    }
    out[p] = row;
  }
  return out;
}

/** Snare rush into the downbeat + pickup ghosts + carrier drop-out. */
export function applyRush(pattern) {
  const out = {};
  for (const p of PARTS) out[p] = pattern[p].slice();
  const rush = ['on', 'on', 'on', 'on', 'on', 'stut', 'stut', 'stut'];
  for (let i = 0; i < 8; i++) out.snare[8 + i] = rush[i];
  out.ghost[7] = 'on';
  out.ghost[11] = 'on';
  out.ghost[15] = 'stut';
  for (const s of [12, 13, 14, 15]) out.hat[s] = 'mute';
  return out;
}

/** Random musical FX settings for one part (does not touch mute/solo/reverse). */
export function randomizePartFx(part, rng) {
  return {
    ...part,
    gainDb: Math.round((-4 + rng() * 12) * 2) / 2,
    pan: Math.round((rng() * 2 - 1) * 0.7 * 100) / 100,
    filterType: rng() < 0.75 ? 'lp' : 'hp',
    filter: Math.round((0.3 + rng() * 0.7) * 100) / 100,
    drive: Math.round(rng() * 60) / 100,
    bitcrush: Math.round(rng() * 50) / 100,
    stutter: Math.floor(rng() * 3),
  };
}


// ------------------------------------------------------------ slice order

export function identityOrder(n) {
  return Array.from({ length: n }, (_, i) => i);
}

export function orderPreset(name, n) {
  const id = identityOrder(n);
  switch (name) {
    case 'reverse':
      return id.reverse();
    case 'pairs': {
      const o = id.slice();
      for (let i = 0; i + 1 < n; i += 2) [o[i], o[i + 1]] = [o[i + 1], o[i]];
      return o;
    }
    case 'interleave':
      return [...id.filter((_, i) => i % 2 === 0), ...id.filter((_, i) => i % 2 === 1)];
    case 'rotate':
      return n > 1 ? [id[n - 1], ...id.slice(0, n - 1)] : id;
    default:
      return id;
  }
}

/** Musical shuffle: a bounded number of random swaps, scaled by chaos. */
export function randomOrder(rng, n, chaos = 0.5) {
  const o = identityOrder(n);
  const swaps = 1 + Math.round(chaos * n * 0.9);
  for (let i = 0; i < swaps; i++) {
    const a = Math.floor(rng() * n);
    const b = Math.floor(rng() * n);
    [o[a], o[b]] = [o[b], o[a]];
  }
  return o;
}

export function applyPatternPreset(session, name) {
  const p = PATTERN_PRESETS[name];
  if (!p) return session;
  session.pattern = structuredClone(p.pattern);
  session.patternPreset = name;
  return session;
}
