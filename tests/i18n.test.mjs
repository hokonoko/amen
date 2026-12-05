import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STRINGS, SUPPORTED, t, setLang, getLang } from '../src/i18n.js';

test('en and ja dictionaries have identical keys', () => {
  const en = Object.keys(STRINGS.en).sort();
  const ja = Object.keys(STRINGS.ja).sort();
  assert.deepEqual(ja, en);
  for (const lang of SUPPORTED) {
    for (const [key, value] of Object.entries(STRINGS[lang])) {
      assert.ok(typeof value === 'string' && value.length > 0, lang + '/' + key);
    }
  }
});

test('interpolation substitutes params in both languages', () => {
  setLang('en');
  assert.equal(t('tapTempo', { bpm: 180 }), 'TAP TEMPO → 180 BPM');
  setLang('ja');
  assert.equal(t('tapTempo', { bpm: 180 }), 'タップテンポ → 180 BPM');
  assert.equal(t('posReadout', { bar: 2, beat: 1, step: '03' }), '小節 2 · 拍 1 · ステップ 03');
});

test('unknown languages are rejected, missing keys fall back to en', () => {
  setLang('ja');
  assert.equal(setLang('xx'), 'ja');
  assert.equal(getLang(), 'ja');
  assert.equal(t('noSuchKey'), 'noSuchKey');
  setLang('en');
});
