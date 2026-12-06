import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  defaultSession, encodeSession, decodeSession,
  PATTERN_PRESETS, MACRO_PRESETS, PARTS, CELL_STATES,
  randomPattern, randomPartRow, mutatePattern, applyRush, randomizePartFx,
} from '../src/session.js';

test('share codec round-trips a session', () => {
  const s = defaultSession();
  s.bpm = 174;
  s.pattern.kick[3] = 'rev';
  s.parts.ghost.gainDb = 15;
  const decoded = decodeSession(encodeSession(s));
  assert.equal(decoded.bpm, 174);
  assert.equal(decoded.pattern.kick[3], 'rev');
  assert.equal(decoded.parts.ghost.gainDb, 15);
});

test('decode clamps hostile input', () => {
  const decoded = decodeSession(encodeSession({
    bpm: 9999,
    swing: -50,
    loopBars: 7,
    pattern: { kick: ['bogus', 'mute'] },
    parts: { hat: { gainDb: 400, filter: 3 } },
  }));
  assert.equal(decoded.bpm, 300);
  assert.equal(decoded.swing, 0);
  assert.equal(decoded.loopBars, 4);
  assert.equal(decoded.pattern.kick[0], 'on');
  assert.equal(decoded.pattern.kick[1], 'mute');
  assert.equal(decoded.parts.hat.gainDb, 18);
  assert.equal(decoded.parts.hat.filter, 1);
});

test('defaults lift hat and ghost over the source balance', () => {
  const s = defaultSession();
  assert.equal(s.parts.hat.gainDb, 3);
  assert.equal(s.parts.ghost.gainDb, 6);
});

test('every pattern preset is a valid 4x16 grid', () => {
  for (const [name, preset] of Object.entries(PATTERN_PRESETS)) {
    for (const p of PARTS) {
      assert.equal(preset.pattern[p].length, 16, name + '/' + p);
      for (const cell of preset.pattern[p]) assert.ok(CELL_STATES.includes(cell), name + '/' + p + ' ' + cell);
    }
  }
});

test('every macro preset stays in range', () => {
  for (const preset of Object.values(MACRO_PRESETS)) {
    const m = preset.macro;
    assert.ok(m.roll.every((v) => v >= 1 && v <= 64));
    assert.ok(m.gateDuty >= 0.1 && m.gateDuty <= 0.95);
    assert.ok(m.bitcrush >= 0 && m.bitcrush <= 1);
    assert.ok(m.tapeStop >= 0.2 && m.tapeStop <= 0.8);
  }
});

test('masterFx defaults, migration and clamping', () => {
  const d = defaultSession();
  assert.equal(d.masterFx.delay.on, false);
  assert.equal(d.masterFx.reverb.size, 1.8);
  const migrated = decodeSession(encodeSession({ masterCrush: 0.6 }));
  assert.equal(migrated.masterFx.crushOn, true);
  assert.equal(migrated.masterFx.crush, 0.6);
  const clamped = decodeSession(encodeSession({ masterFx: { delay: { fb: 5, div: 9 }, chorus: { rate: 99 } } }));
  assert.equal(clamped.masterFx.delay.fb, 0.85);
  assert.equal(clamped.masterFx.delay.div, 1);
  assert.equal(clamped.masterFx.chorus.rate, 8);
});

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('randomPattern keeps snare anchors and stays valid at extremes', () => {
  for (const [density, chaos] of [[0, 0], [1, 1], [0.6, 0.35]]) {
    const pat = randomPattern(mulberry32(42), density, chaos);
    for (const p of PARTS) {
      assert.equal(pat[p].length, 16);
      for (const c of pat[p]) assert.ok(CELL_STATES.includes(c), p + ':' + c);
    }
    assert.equal(pat.kick[0], 'on');
    if (chaos === 0) {
      assert.equal(pat.snare[4], 'on');
      assert.equal(pat.snare[12], 'on');
    }
  }
  const row = randomPartRow('hat', mulberry32(7), 0.5, 0.5);
  assert.equal(row.length, 16);
});

test('mutatePattern flips are bounded and valid', () => {
  const base = defaultSession().pattern;
  const out = mutatePattern(base, mulberry32(3), 0);
  for (const p of PARTS) {
    const diffs = out[p].filter((c, i) => c !== base[p][i]).length;
    assert.ok(diffs <= 1, p + ' diffs ' + diffs);
    for (const c of out[p]) assert.ok(CELL_STATES.includes(c));
  }
  assert.notDeepEqual(base, mutatePattern(base, mulberry32(3), 1));
});

test('applyRush builds the downbeat rush shape', () => {
  const out = applyRush(defaultSession().pattern);
  assert.equal(out.snare[15], 'stut');
  assert.equal(out.snare[8], 'on');
  assert.equal(out.hat[12], 'mute');
  assert.equal(out.ghost[15], 'stut');
});

test('randomizePartFx stays in musical ranges', () => {
  const base = defaultSession().parts.kick;
  for (let i = 0; i < 20; i++) {
    const fx = randomizePartFx(base, mulberry32(i + 1));
    assert.ok(fx.gainDb >= -4 && fx.gainDb <= 8);
    assert.ok(fx.pan >= -0.7 && fx.pan <= 0.7);
    assert.ok(fx.filter >= 0.3 && fx.filter <= 1);
    assert.ok(fx.drive >= 0 && fx.drive <= 0.6);
    assert.ok(fx.bitcrush >= 0 && fx.bitcrush <= 0.5);
    assert.ok([0, 1, 2].includes(fx.stutter));
  }
});

test('slices sanitize, order/mutes/fx and legacy pad migration', () => {
  const d = defaultSession();
  assert.equal(d.mode, 'parts');
  assert.equal(d.slices.fx.length, 64);
  assert.equal(d.slices.mutes.length, 64);
  assert.equal(d.slices.order, null);
  const decoded = decodeSession(encodeSession({
    mode: 'slices',
    slices: {
      bank: 9,
      regions: [{ s: 0, e: 0.5 }, { s: 2, e: 1 }],
      order: [3, 1, 99, 3],
      mutes: [true],
      fx: [{ p: 99, v: 1 }],
    },
  }));
  assert.equal(decoded.mode, 'slices');
  assert.equal(decoded.slices.bank, 0);
  assert.equal(decoded.slices.regions.length, 1);
  assert.deepEqual(decoded.slices.order, [3, 1, 63, 3]);
  assert.equal(decoded.slices.mutes[0], true);
  assert.equal(decoded.slices.fx[0].p, 12);
  assert.equal(decoded.slices.fx[0].v, true);
  const legacy = decodeSession(encodeSession({ slices: { pads: [{ g: 5, p: -3, v: true }] } }));
  assert.equal(legacy.slices.fx[5].p, -3);
  assert.equal(legacy.slices.fx[5].v, true);
});

test('engine and app modules parse', () => {
  for (const f of ['src/engine.js', 'src/app.js', 'src/session.js', 'src/wav.js', 'sw.js']) {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  }
});
