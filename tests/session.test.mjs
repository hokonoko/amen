import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  defaultSession, encodeSession, decodeSession,
  PATTERN_PRESETS, MACRO_PRESETS, PARTS, CELL_STATES,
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

test('defaults lift hat and ghost over the quiet source stems', () => {
  const s = defaultSession();
  assert.equal(s.parts.hat.gainDb, 10);
  assert.equal(s.parts.ghost.gainDb, 12);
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

test('engine and app modules parse', () => {
  for (const f of ['src/engine.js', 'src/app.js', 'src/session.js', 'src/wav.js', 'sw.js']) {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  }
});
