// AMEN — application shell: transport, vector scope, articulation grid,
// damage pads, channel strip, one-take recording, share links, MIDI.

import { Engine, LOOKAHEAD } from './engine.js';
import {
  PARTS, MACROS, CELL_STATES, STUTTER_RATES,
  PATTERN_PRESETS, MACRO_PRESETS,
  defaultSession, encodeSession, decodeSession, sessionFromHash,
  serialize, deserialize, applyPatternPreset,
  randomPattern, randomPartRow, mutatePattern, applyRush, randomizePartFx, orderPreset, randomOrder,
  clamp, mod,
} from './session.js';
import { encodeWav, download } from './wav.js';
import { t, applyI18n, setLang, getLang } from './i18n.js';

const $ = (id) => document.getElementById(id);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

const PART_META = {
  kick: { name: 'KICK', sub: 'LOW END', key: '1', color: '#ff5a1f', displayGain: 1.0 },
  snare: { name: 'SNARE', sub: 'ACCENT', key: '2', color: '#ffc400', displayGain: 1.1 },
  hat: { name: 'HAT', sub: 'CYMBAL', key: '3', color: '#37e0c8', displayGain: 2.2 },
  ghost: { name: 'GHOST', sub: 'VELOCITY', key: '4', color: '#7c8cff', displayGain: 1.4 },
};

const MACRO_META = [
  { id: 'roll', name: 'ROLL', sub: 'RETRIGGER ↑', key: 'R' },
  { id: 'reverseTail', name: 'REV TAIL', sub: 'BACKWARDS', key: 'T' },
  { id: 'stutter', name: 'STUTTER', sub: 'RETRIGGER', key: 'S' },
  { id: 'tapeStop', name: 'TAPE STOP', sub: 'SLOW DOWN', key: 'Y' },
  { id: 'bitcrush', name: 'BITCRUSH', sub: '8 BIT', key: 'B' },
  { id: 'gate', name: 'GATE', sub: 'CHOP', key: 'G' },
];

const CELL_GLYPH = { on: '●', mute: '✕', rev: '←', stut: '//' };
const BIN = 64;
const ENV_BINS = 8192;
const ENV_MASK = ENV_BINS - 1;

// ------------------------------------------------------------------ state

const session = sessionFromHash() || deserialize() || defaultSession();
const engine = new Engine(session);
window.__amen = { engine, session };

let selectedPart = session.focus && session.focus !== 'all' ? session.focus : 'kick';
let isPlaying = false;
let isRecording = false;
let take = null;
let takePlaying = false;
let saveTimer = null;
let toastTimer = null;
let lastPosStep = -1;
let lastBar = -1;
const displayLevel = Object.fromEntries(PARTS.map((p) => [p, 0]));

// MIDI map: notes/cc -> macro id, notes -> part mute. Persisted separately
// from the session so share links stay about the music.
let midiMap = { notes: {}, cc: {} };
try {
  const raw = localStorage.getItem('amen.midi.v1');
  if (raw) midiMap = Object.assign(midiMap, JSON.parse(raw));
} catch { /* ignore */ }
MACROS.forEach((m, i) => {
  if (!Object.values(midiMap.notes).includes(m)) midiMap.notes[40 + i] = m;
  if (!Object.values(midiMap.cc).includes(m)) midiMap.cc[1 + i] = m;
});
let learnTarget = null; // {kind:'macro', macro} | {kind:'partMute', part}

function saveMidiMap() {
  try { localStorage.setItem('amen.midi.v1', JSON.stringify(midiMap)); } catch { /* ignore */ }
}

// ---------------------------------------------------------------- helpers

function setStatus(text) {
  $('statusLine').textContent = text;
}

function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

function markDirty() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => serialize(session), 400);
}

function audible(p) {
  const s = session.parts;
  const anySolo = PARTS.some((q) => s[q].solo);
  return !s[p].mute && (!anySolo || s[p].solo);
}

function fmtDb(db) {
  if (db <= -59.5) return '-∞ dB';
  return (db > 0 ? '+' : '') + db.toFixed(1) + ' dB';
}

function fmtHz(hz) {
  if (hz >= 1000) return (hz / 1000).toFixed(1) + ' kHz';
  return Math.round(hz) + ' Hz';
}

function cutoffHz(part) {
  return part.filterType === 'hp' ? 20 * Math.pow(1000, 1 - part.filter) : 20 * Math.pow(1000, part.filter);
}

// ------------------------------------------------------------- lane heads

function buildLaneHeads() {
  const wrap = $('laneHeads');
  wrap.innerHTML = '';
  for (let i = 0; i < PARTS.length; i++) {
    const p = PARTS[i];
    const head = document.createElement('div');
    head.className = 'lane-head';
    head.dataset.part = p;
    head.style.top = i * 25 + '%';
    head.innerHTML =
      '<button type="button" class="lane-name" data-select="' + p + '" title="' + PART_META[p].name + ' — ' + t('partSub_' + p) + '">' + PART_META[p].name +
      '<span class="lane-key">[' + PART_META[p].key + ']</span></button>' +
      '<div class="lane-btns">' +
      '<button type="button" class="lane-btn" data-mute="' + p + '" title="' + t('wordMute') + ' ' + PART_META[p].name + '">M</button>' +
      '<button type="button" class="lane-btn" data-solo="' + p + '" title="' + t('wordSolo') + ' ' + PART_META[p].name + '">S</button>' +
      '<button type="button" class="lane-btn rev" data-rev="' + p + '" title="' + t('wordRev') + ' ' + PART_META[p].name + '">REV ←</button>' +
      '</div>';
    wrap.appendChild(head);
  }
  $$('[data-select]', wrap).forEach((b) => b.addEventListener('click', () => setFocus(b.dataset.select)));
  $$('[data-mute]', wrap).forEach((b) => b.addEventListener('click', () => togglePartFlag(b.dataset.mute, 'mute')));
  $$('[data-solo]', wrap).forEach((b) => b.addEventListener('click', () => togglePartFlag(b.dataset.solo, 'solo')));
  $$('[data-rev]', wrap).forEach((b) => b.addEventListener('click', () => togglePartFlag(b.dataset.rev, 'reverse')));

  const vuWrap = $('laneVus');
  if (vuWrap.dataset.built) return;
  vuWrap.dataset.built = '1';
  for (let i = 0; i < PARTS.length; i++) {
    const p = PARTS[i];
    const vu = document.createElement('div');
    vu.className = 'lane-vu';
    vu.dataset.part = p;
    vu.style.top = 'calc(' + i * 25 + '% + ' + (12.5 - 2) + '% - 7px)';
    let html = '';
    for (let s = 0; s < 8; s++) html += '<i></i>';
    vu.innerHTML = html;
    vuWrap.appendChild(vu);
  }
}

function togglePartFlag(p, key) {
  const s = session.parts[p];
  s[key] = !s[key];
  if (engine.ready) engine.setPart(p, key, s[key]);
  refreshLaneHeads();
  if (focusPart() === p) buildFxPanel();
  markDirty();
  setStatus(PART_META[p].name + ' ' + key.toUpperCase() + ' ' + (s[key] ? t('onWord') : t('offWord')));
}

function refreshLaneHeads() {
  $$('.lane-head').forEach((head) => {
    const p = head.dataset.part;
    const s = session.parts[p];
    head.classList.toggle('muted', !audible(p));
    head.classList.toggle('focused', session.focus === p);
    const bm = head.querySelector('[data-mute]');
    const bs = head.querySelector('[data-solo]');
    const br = head.querySelector('[data-rev]');
    if (bm) bm.classList.toggle('active-mute', s.mute);
    if (bs) bs.classList.toggle('active-solo', s.solo);
    if (br) br.classList.toggle('active-rev', s.reverse);
  });
}

// -------------------------------------------------------------------- grid

const gridCells = {}; // part -> [16 cells]
let paintState = null;
let painting = false;

function buildGrid() {
  const grid = $('stepGrid');
  for (const p of PARTS) {
    const row = document.createElement('div');
    row.className = 'step-row';
    row.dataset.part = p;
    const label = document.createElement('button');
    label.type = 'button';
    label.className = 'step-row-label';
    label.dataset.select = p;
    label.innerHTML = '<span class="swatch"></span><span class="lbl-text">' + PART_META[p].name + ' · ' + PART_META[p].key + '</span><span class="dice-btn" data-dice="' + p + '" title="' + t('dicePart', { part: PART_META[p].name }) + '">\u2684</span>';
    label.addEventListener('click', (e) => {
      const dice = e.target.closest && e.target.closest('[data-dice]');
      if (dice) { randomizePart(dice.dataset.dice); return; }
      setFocus(p);
    });
    row.appendChild(label);
    gridCells[p] = [];
    for (let s = 0; s < 16; s++) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'step-cell' + (s % 4 === 0 ? ' beat' : '');
      cell.dataset.part = p;
      cell.dataset.step = String(s);
      cell.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const cur = session.pattern[p][s];
        const next = CELL_STATES[(CELL_STATES.indexOf(cur) + 1) % CELL_STATES.length];
        painting = true;
        paintState = next;
        applyCell(p, s, next);
      });
      cell.addEventListener('pointerenter', () => {
        if (painting && paintState) applyCell(p, s, paintState);
      });
      cell.addEventListener('contextmenu', (e) => e.preventDefault());
      row.appendChild(cell);
      gridCells[p].push(cell);
    }
    grid.appendChild(row);
  }
  // Pointer capture (explicit on desktop, implicit on touch) retargets
  // pointerenter away from neighbouring cells, so painting is tracked by
  // hit-testing the pointer position instead.
  window.addEventListener('pointermove', (e) => {
    if (!painting || !paintState) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const cell = el && el.closest ? el.closest('.step-cell') : null;
    if (cell) applyCell(cell.dataset.part, Number(cell.dataset.step), paintState);
  });
  window.addEventListener('pointerup', () => { painting = false; paintState = null; });
  window.addEventListener('pointercancel', () => { painting = false; paintState = null; });
  refreshGrid();
}

function tryCapture(el, e) {
  try { el.setPointerCapture(e.pointerId); } catch { /* capture is best-effort; pointerenter still paints */ }
}

function applyCell(p, s, state) {
  if (session.pattern[p][s] === state) return;
  session.pattern[p][s] = state;
  paintCell(p, s, state);
  if (engine.ready && isPlaying) engine.patternChanged(p);
  markDirty();
}

function paintCell(p, s, state) {
  const cell = gridCells[p][s];
  if (!cell) return;
  cell.dataset.state = state;
  cell.textContent = CELL_GLYPH[state];
  cell.setAttribute('aria-label', t('cellAria', { part: PART_META[p].name, step: s + 1, state: t('state_' + state) }));
}

function refreshGrid() {
  for (const p of PARTS) for (let s = 0; s < 16; s++) paintCell(p, s, session.pattern[p][s]);
  $$('.step-row-label').forEach((l) => l.classList.toggle('focused', l.dataset.select === session.focus));
}

// ------------------------------------------------------------------ macros

function buildMacros() {
  const wrap = $('macroPads');
  for (const m of MACRO_META) {
    const pad = document.createElement('button');
    pad.type = 'button';
    pad.className = 'macro-pad';
    pad.dataset.macro = m.id;
    pad.innerHTML =
      '<span class="pad-name">' + m.name + '</span>' +
      '<span class="pad-sub">' + t('macroSub_' + m.id) + '</span>' +
      '<span class="pad-key">' + m.key + '</span>';
    const down = (e) => {
      e.preventDefault();
      tryCapture(pad, e);
      macroSet(m.id, true);
    };
    const up = (e) => {
      e.preventDefault();
      macroSet(m.id, false);
    };
    pad.addEventListener('pointerdown', down);
    pad.addEventListener('pointerup', up);
    pad.addEventListener('pointercancel', up);
    pad.addEventListener('contextmenu', (e) => e.preventDefault());
    wrap.appendChild(pad);
  }
}

function macroSet(type, down) {
  const pad = document.querySelector('.macro-pad[data-macro="' + type + '"]');
  if (down) {
    if (pad) pad.classList.add('held');
    if (session.mode === 'slices' && (type === 'roll' || type === 'stutter')) startSliceRetrig(type);
    else engine.macroDown(type);
    const meta = MACRO_META.find((m) => m.id === type);
    setStatus((meta ? meta.name : type) + (type === 'tapeStop' ? '' : ' — ' + (type === 'bitcrush' && session.focus === 'all' ? t('master') : focusLabel())));
  } else {
    if (pad) pad.classList.remove('held');
    if (session.mode === 'slices' && (type === 'roll' || type === 'stutter')) stopSliceRetrig();
    else engine.macroUp(type);
  }
}

function refreshMacroPads() {
  MACROS.forEach((m) => {
    const pad = document.querySelector('.macro-pad[data-macro="' + m + '"]');
    if (pad) pad.classList.toggle('held', !!engine.macroHeld[m]);
  });
}

function focusPart() {
  return session.focus === 'all' ? null : session.focus;
}

function focusLabel() {
  return session.focus === 'all' ? t('allParts') : PART_META[session.focus].name;
}

function setFocus(f) {
  session.focus = f;
  if (f !== 'all') selectedPart = f;
  document.body.dataset.partHighlight = f === 'all' ? selectedPart : f;
  if (engine.ready) engine.setFocus(f);
  $('focusTag').textContent = focusLabel();
  $('focusReadout').textContent = t('focusIs', { label: focusLabel() });
  refreshLaneHeads();
  refreshGridLabels();
  buildFxPanel();
  markDirty();
}

function refreshGridLabels() {
  $$('.step-row-label').forEach((l) => l.classList.toggle('focused', l.dataset.select === session.focus));
}

// --------------------------------------------------------------- fx panel

function sliderRow(parent, label, min, max, step, get, set, format, wide) {
  const row = document.createElement('div');
  row.className = 'fx-row' + (wide ? ' wide' : '');
  const lab = document.createElement('div');
  lab.className = 'fx-label';
  const name = document.createElement('span');
  name.textContent = label;
  const val = document.createElement('span');
  val.className = 'fx-val';
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(get());
  input.setAttribute('aria-label', label);
  const update = () => { val.textContent = format(get()); };
  input.addEventListener('input', () => {
    set(parseFloat(input.value));
    update();
    markDirty();
  });
  update();
  lab.appendChild(name);
  lab.appendChild(val);
  row.appendChild(lab);
  row.appendChild(input);
  parent.appendChild(row);
  return { input, val, update };
}

function mfBlock(panel, title, isOn, onToggle, fill) {
  const block = document.createElement('div');
  block.className = 'fx-row wide mf-block';
  const head = document.createElement('div');
  head.className = 'fx-label mf-head';
  const name = document.createElement('span');
  name.textContent = title;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'fx-toggle mf-toggle';
  const sync = () => {
    const on = isOn();
    btn.classList.toggle('on', on);
    btn.textContent = on ? t('onWord') : t('offWord');
  };
  btn.addEventListener('click', () => {
    onToggle();
    sync();
    markDirty();
  });
  sync();
  head.appendChild(name);
  head.appendChild(btn);
  block.appendChild(head);
  if (fill) fill(block);
  panel.appendChild(block);
}

function applyMfx() {
  if (engine.ready) engine.applyMasterFx();
}

function buildMasterFx(panel) {
  const fx = session.masterFx;
  const pct = (v) => Math.round(v * 100) + '%';

  mfBlock(panel, t('fxFilter'), () => fx.filterOn, () => { fx.filterOn = !fx.filterOn; applyMfx(); }, (block) => {
    const typeBtn = document.createElement('button');
    typeBtn.type = 'button';
    typeBtn.className = 'fx-toggle';
    const syncT = () => { typeBtn.textContent = t('filterType') + ': ' + (fx.filterType === 'hp' ? 'HP' : 'LP'); };
    typeBtn.addEventListener('click', () => {
      fx.filterType = fx.filterType === 'hp' ? 'lp' : 'hp';
      syncT();
      applyMfx();
      markDirty();
    });
    syncT();
    block.appendChild(typeBtn);
    sliderRow(block, t('cutoff'), 0, 1, 0.005, () => fx.filter, (v) => { fx.filter = v; applyMfx(); }, () => fmtHz(cutoffHz(fx)));
  });

  mfBlock(panel, t('drive'), () => fx.driveOn, () => { fx.driveOn = !fx.driveOn; applyMfx(); }, (block) => {
    sliderRow(block, t('drive'), 0, 1, 0.01, () => fx.drive, (v) => { fx.drive = v; applyMfx(); }, pct);
  });

  mfBlock(panel, t('bitcrush'), () => fx.crushOn, () => { fx.crushOn = !fx.crushOn; applyMfx(); }, (block) => {
    sliderRow(block, t('bitcrush'), 0, 1, 0.01, () => fx.crush, (v) => { fx.crush = v; applyMfx(); }, pct);
  });

  mfBlock(panel, t('fxDelay'), () => fx.delay.on, () => { fx.delay.on = !fx.delay.on; applyMfx(); }, (block) => {
    const row = document.createElement('div');
    row.className = 'fx-row';
    const lab = document.createElement('div');
    lab.className = 'fx-label';
    lab.innerHTML = '<span>' + t('delayTime') + '</span><span class="fx-val">' + ['1/8', '3/16·', '1/4', '1/4·', '1/2'][fx.delay.div] + '</span>';
    const sel = document.createElement('select');
    sel.className = 'sel sel-wide';
    ['1/8', '3/16·', '1/4', '1/4·', '1/2'].forEach((label, i) => {
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = label;
      sel.appendChild(o);
    });
    sel.value = String(fx.delay.div);
    sel.addEventListener('change', () => {
      fx.delay.div = parseInt(sel.value, 10);
      lab.querySelector('.fx-val').textContent = ['1/8', '3/16·', '1/4', '1/4·', '1/2'][fx.delay.div];
      applyMfx();
      markDirty();
    });
    row.appendChild(lab);
    row.appendChild(sel);
    block.appendChild(row);
    sliderRow(block, t('feedback'), 0, 0.85, 0.01, () => fx.delay.fb, (v) => { fx.delay.fb = v; applyMfx(); }, pct);
    sliderRow(block, t('mix'), 0, 1, 0.01, () => fx.delay.mix, (v) => { fx.delay.mix = v; applyMfx(); }, pct);
  });

  mfBlock(panel, t('fxReverb'), () => fx.reverb.on, () => { fx.reverb.on = !fx.reverb.on; applyMfx(); }, (block) => {
    sliderRow(block, t('size'), 0.3, 5, 0.1, () => fx.reverb.size, (v) => { fx.reverb.size = v; applyMfx(); }, (v) => v.toFixed(1) + 's');
    sliderRow(block, t('mix'), 0, 1, 0.01, () => fx.reverb.mix, (v) => { fx.reverb.mix = v; applyMfx(); }, pct);
  });

  mfBlock(panel, t('fxChorus'), () => fx.chorus.on, () => { fx.chorus.on = !fx.chorus.on; applyMfx(); }, (block) => {
    sliderRow(block, t('rate'), 0.05, 8, 0.05, () => fx.chorus.rate, (v) => { fx.chorus.rate = v; applyMfx(); }, (v) => v.toFixed(2) + ' Hz');
    sliderRow(block, t('mix'), 0, 1, 0.01, () => fx.chorus.mix, (v) => { fx.chorus.mix = v; applyMfx(); }, pct);
  });

  mfBlock(panel, t('fxPhaser'), () => fx.phaser.on, () => { fx.phaser.on = !fx.phaser.on; applyMfx(); }, (block) => {
    sliderRow(block, t('rate'), 0.02, 4, 0.02, () => fx.phaser.rate, (v) => { fx.phaser.rate = v; applyMfx(); }, (v) => v.toFixed(2) + ' Hz');
    sliderRow(block, t('mix'), 0, 1, 0.01, () => fx.phaser.mix, (v) => { fx.phaser.mix = v; applyMfx(); }, pct);
  });

  mfBlock(panel, t('fxEq'), () => fx.eq.on, () => { fx.eq.on = !fx.eq.on; applyMfx(); }, (block) => {
    const db = (v) => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB';
    sliderRow(block, t('eqLow'), -12, 12, 0.5, () => fx.eq.low, (v) => { fx.eq.low = v; applyMfx(); }, db);
    sliderRow(block, t('eqMid'), -12, 12, 0.5, () => fx.eq.mid, (v) => { fx.eq.mid = v; applyMfx(); }, db);
    sliderRow(block, t('eqHigh'), -12, 12, 0.5, () => fx.eq.high, (v) => { fx.eq.high = v; applyMfx(); }, db);
  });

  mfBlock(panel, t('fxFlanger'), () => fx.flanger.on, () => { fx.flanger.on = !fx.flanger.on; applyMfx(); }, (block) => {
    sliderRow(block, t('rate'), 0.02, 5, 0.02, () => fx.flanger.rate, (v) => { fx.flanger.rate = v; applyMfx(); }, (v) => v.toFixed(2) + ' Hz');
    sliderRow(block, t('feedback'), 0, 0.85, 0.01, () => fx.flanger.fb, (v) => { fx.flanger.fb = v; applyMfx(); }, pct);
    sliderRow(block, t('mix'), 0, 1, 0.01, () => fx.flanger.mix, (v) => { fx.flanger.mix = v; applyMfx(); }, pct);
  });

  mfBlock(panel, t('fxTremolo'), () => fx.tremolo.on, () => { fx.tremolo.on = !fx.tremolo.on; applyMfx(); }, (block) => {
    sliderRow(block, t('rate'), 0.1, 12, 0.1, () => fx.tremolo.rate, (v) => { fx.tremolo.rate = v; applyMfx(); }, (v) => v.toFixed(1) + ' Hz');
    sliderRow(block, t('depth'), 0, 1, 0.01, () => fx.tremolo.depth, (v) => { fx.tremolo.depth = v; applyMfx(); }, pct);
  });

  mfBlock(panel, t('fxDuck'), () => fx.duck.on, () => { fx.duck.on = !fx.duck.on; applyMfx(); }, (block) => {
    const row = document.createElement('div');
    row.className = 'fx-row';
    const lab = document.createElement('div');
    lab.className = 'fx-label';
    lab.innerHTML = '<span>' + t('delayTime') + '</span><span class="fx-val">' + ['1/4', '1/8', '1/2'][fx.duck.div] + '</span>';
    const sel = document.createElement('select');
    sel.className = 'sel sel-wide';
    ['1/4', '1/8', '1/2'].forEach((label, i) => {
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = label;
      sel.appendChild(o);
    });
    sel.value = String(fx.duck.div);
    sel.addEventListener('change', () => {
      fx.duck.div = parseInt(sel.value, 10);
      lab.querySelector('.fx-val').textContent = ['1/4', '1/8', '1/2'][fx.duck.div];
      applyMfx();
      markDirty();
    });
    row.appendChild(lab);
    row.appendChild(sel);
    block.appendChild(row);
    sliderRow(block, t('depth'), 0, 1, 0.01, () => fx.duck.depth, (v) => { fx.duck.depth = v; applyMfx(); }, pct);
  });

  mfBlock(panel, t('fxWidener'), () => fx.widener.on, () => { fx.widener.on = !fx.widener.on; applyMfx(); }, (block) => {
    sliderRow(block, t('width'), 0, 2, 0.02, () => fx.widener.width, (v) => { fx.widener.width = v; applyMfx(); }, (v) => Math.round(v * 100) + '%');
  });
}

function buildMidiLearn() {
  const wrap = $('midiLearn');
  if (!wrap) return;
  wrap.innerHTML = '';
  for (const m of MACRO_META) {
    const cell = document.createElement('div');
    cell.className = 'learn-cell';
    const noteNum = Object.keys(midiMap.notes).find((k) => midiMap.notes[k] === m.id);
    const ccNum = Object.keys(midiMap.cc).find((k) => midiMap.cc[k] === m.id);
    const lab = document.createElement('span');
    lab.textContent = m.name + ' · N' + (noteNum || '—') + ' CC' + (ccNum || '—');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fx-toggle fx-learn learn-btn';
    btn.textContent = t('learn');
    btn.addEventListener('click', () => armLearn({ kind: 'macro', macro: m.id }, btn));
    cell.appendChild(lab);
    cell.appendChild(btn);
    wrap.appendChild(cell);
  }
}

function buildFxPanel() {
  const panel = $('fxPanel');
  panel.innerHTML = '';
  if (session.mode === 'slices') {
    $('fxPartName').textContent = t('masterBus');
    buildMasterFx(panel);
    return;
  }
  const focus = focusPart();
  if (!focus) {
    $('fxPartName').textContent = t('allParts');
    buildMasterFx(panel);
    return;
  }
  const p = focus;
  const s = session.parts[p];
  $('fxPartName').textContent = PART_META[p].name;
  $('fxPartName').style.color = PART_META[p].color;

  const btns = document.createElement('div');
  btns.className = 'fx-row wide';
  const bwrap = document.createElement('div');
  bwrap.className = 'fx-btns';
  const mkToggle = (label, key, cls) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'fx-toggle ' + (cls || '');
    b.textContent = label;
    const sync = () => {
      const on = !!s[key];
      b.classList.toggle('on', on && key !== 'reverse');
      b.classList.toggle('on-rev', on && key === 'reverse');
    };
    b.addEventListener('click', () => {
      s[key] = !s[key];
      sync();
      if (engine.ready) engine.setPart(p, key, s[key]);
      refreshLaneHeads();
      markDirty();
    });
    sync();
    return b;
  };
  bwrap.appendChild(mkToggle(t('wordMute'), 'mute'));
  bwrap.appendChild(mkToggle(t('wordSolo'), 'solo'));
  bwrap.appendChild(mkToggle(t('wordRev'), 'reverse', 'on-rev'));
  btns.appendChild(bwrap);
  panel.appendChild(btns);

  sliderRow(panel, t('gain'), -60, 18, 0.5,
    () => s.gainDb,
    (v) => { s.gainDb = v; if (engine.ready) engine.applyPart(p); },
    fmtDb);
  sliderRow(panel, t('pan'), -1, 1, 0.01,
    () => s.pan,
    (v) => { s.pan = v; if (engine.ready) engine.applyPart(p); },
    (v) => (Math.abs(v) < 0.02 ? 'C' : v < 0 ? 'L' + Math.round(-v * 100) : 'R' + Math.round(v * 100)));

  const filterRow = document.createElement('div');
  filterRow.className = 'fx-row wide';
  const flab = document.createElement('div');
  flab.className = 'fx-label';
  flab.innerHTML = '<span>' + (s.filterType === 'hp' ? t('filterHp') : t('filterLp')) + '</span><span class="fx-val">' + fmtHz(cutoffHz(s)) + '</span>';
  const fbtn = document.createElement('button');
  fbtn.type = 'button';
  fbtn.className = 'fx-toggle';
  fbtn.textContent = t('filterType') + ': ' + (s.filterType === 'hp' ? 'HP' : 'LP');
  fbtn.addEventListener('click', () => {
    s.filterType = s.filterType === 'hp' ? 'lp' : 'hp';
    fbtn.textContent = t('filterType') + ': ' + (s.filterType === 'hp' ? 'HP' : 'LP');
    flab.querySelector('span').textContent = s.filterType === 'hp' ? t('filterHp') : t('filterLp');
    if (engine.ready) engine.applyPart(p);
    markDirty();
    buildFxPanel();
  });
  filterRow.appendChild(flab);
  filterRow.appendChild(fbtn);
  panel.appendChild(filterRow);
  sliderRow(panel, t('cutoff'), 0, 1, 0.005,
    () => s.filter,
    (v) => { s.filter = v; if (engine.ready) engine.applyPart(p); },
    () => fmtHz(cutoffHz(s)), true);

  sliderRow(panel, t('drive'), 0, 1, 0.01,
    () => s.drive,
    (v) => { s.drive = v; if (engine.ready) engine.applyPart(p); },
    (v) => Math.round(v * 100) + '%');
  sliderRow(panel, t('bitcrush'), 0, 1, 0.01,
    () => s.bitcrush,
    (v) => { s.bitcrush = v; if (engine.ready) engine.applyPart(p); },
    (v) => Math.round(v * 100) + '%');

  const stRow = document.createElement('div');
  stRow.className = 'fx-row wide';
  const slab = document.createElement('div');
  slab.className = 'fx-label';
  slab.innerHTML = '<span>' + t('stutterRate') + '</span><span class="fx-val">' + t('perStep', { n: STUTTER_RATES[s.stutter] }) + '</span>';
  const swrap = document.createElement('div');
  swrap.className = 'fx-btns';
  STUTTER_RATES.forEach((rate, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'fx-toggle' + (s.stutter === i ? ' on' : '');
    b.textContent = '×' + rate;
    b.addEventListener('click', () => {
      s.stutter = i;
      slab.querySelector('.fx-val').textContent = t('perStep', { n: rate });
      $$('.fx-toggle', swrap).forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      markDirty();
    });
    swrap.appendChild(b);
  });
  stRow.appendChild(slab);
  stRow.appendChild(swrap);
  panel.appendChild(stRow);

  const learnRow = document.createElement('div');
  learnRow.className = 'fx-row wide';
  const llab = document.createElement('div');
  llab.className = 'fx-label';
  const lnote = Object.keys(midiMap.notes).find((k) => midiMap.notes[k] === 'partMute:' + p);
  llab.innerHTML = '<span>' + t('midiNoteMute') + '</span><span class="fx-val">' + (lnote ? 'NOTE ' + lnote : '—') + '</span>';
  const lbtn = document.createElement('button');
  lbtn.type = 'button';
  lbtn.className = 'fx-toggle fx-learn';
  lbtn.textContent = t('learn');
  lbtn.addEventListener('click', () => armLearn({ kind: 'partMute', part: p }, lbtn));
  learnRow.appendChild(llab);
  learnRow.appendChild(lbtn);
  panel.appendChild(learnRow);
}

function armLearn(target, btn) {
  learnTarget = target;
  $$('.fx-learn').forEach((b) => b.classList.remove('armed'));
  if (btn) btn.classList.add('armed');
  setStatus(t('learnArmedStatus'));
  toast(t('learnArmedToast'));
}

// ------------------------------------------------------------- transport ui

function syncTransportUi() {
  $('bpmNum').value = String(session.bpm);
  $('bpmRange').value = String(session.bpm);
  $('swingRange').value = String(session.swing);
  $('swingVal').textContent = session.swing + '%';
  $('loopSel').value = String(session.loopBars);
  $('masterRange').value = String(Math.round(session.master * 100));
  $('masterVal').textContent = Math.round(session.master * 100) + '%';
  $('recDurSel').value = String(session.recording.duration);
}


// ------------------------------------------------------------- generators

function afterPatternOp(status) {
  refreshGrid();
  $('presetSel').selectedIndex = -1;
  if (engine.ready && isPlaying) for (const p of PARTS) engine.patternChanged(p);
  markDirty();
  setStatus(status);
}

function randomizePart(part) {
  session.pattern[part] = randomPartRow(part, Math.random, session.gen.density, session.gen.chaos);
  afterPatternOp(t('randomizedPart', { part: PART_META[part].name }));
}

function syncGenToggles() {
  $('tglThrows').classList.toggle('on', !!session.gen.throws);
  $('tglPhrase').classList.toggle('on', !!session.gen.phrase);
}

function wireGen() {
  $('genDensity').value = String(session.gen.density);
  $('genChaos').value = String(session.gen.chaos);
  $('genDensity').addEventListener('input', (e) => { session.gen.density = parseFloat(e.target.value); markDirty(); });
  $('genChaos').addEventListener('input', (e) => { session.gen.chaos = parseFloat(e.target.value); markDirty(); });
  $('btnRandom').addEventListener('click', () => {
    session.pattern = randomPattern(Math.random, session.gen.density, session.gen.chaos);
    afterPatternOp(t('randomizedAll'));
  });
  $('btnMutate').addEventListener('click', () => {
    session.pattern = mutatePattern(session.pattern, Math.random, session.gen.chaos);
    afterPatternOp(t('mutated'));
  });
  $('btnRush').addEventListener('click', () => {
    session.pattern = applyRush(session.pattern);
    afterPatternOp(t('rushApplied'));
  });
  $('btnRandFx').addEventListener('click', () => {
    const targets = session.focus === 'all' ? PARTS : [session.focus];
    for (const p of targets) {
      session.parts[p] = randomizePartFx(session.parts[p], Math.random);
      if (engine.ready) engine.applyPart(p);
    }
    buildFxPanel();
    markDirty();
    setStatus(t('fxRandomized'));
  });
  $('tglThrows').addEventListener('click', () => {
    session.gen.throws = !session.gen.throws;
    syncGenToggles();
    markDirty();
  });
  $('tglPhrase').addEventListener('click', () => {
    session.gen.phrase = !session.gen.phrase;
    syncGenToggles();
    markDirty();
  });
  syncGenToggles();
}

// Auto-throws: random damage bursts on bar lines (the performed equivalent
// of automating Beat Repeat chance for single bars).
let lastThrowBar = -1;
function startThrows() {
  setInterval(() => {
    if (!session.gen.throws || !isPlaying || engine.tape) return;
    if (MACROS.some((m) => engine.macroHeld[m])) return;
    if (!engine.stepBuf) return;
    const absBar = Math.floor(engine.position() / engine.stepBuf / 16);
    if (absBar === lastThrowBar) return;
    lastThrowBar = absBar;
    if (Math.random() > session.gen.throwAmount * 0.7) return;
    const macro = ['roll', 'stutter', 'gate', 'bitcrush', 'reverseTail'][Math.floor(Math.random() * 5)];
    const prevFocus = engine.focus;
    if (prevFocus === 'all' && Math.random() < 0.6) engine.setFocus(PARTS[Math.floor(Math.random() * 4)]);
    engine.macroDown(macro);
    const steps = 1 + Math.floor(Math.random() * 2);
    setTimeout(() => {
      engine.macroUp(macro);
      if (engine.focus !== prevFocus) engine.setFocus(prevFocus);
    }, engine.stepDurReal * steps * 1000);
  }, 50);
}


// ------------------------------------------------------------ slice editor

const PAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'q', 'w', 'e', 'u', 'i', 'o'];
let selRegion = 0;
let selSet = new Set();
let editorDirty = true;
let flashRegion = -1;
let flashT0 = 0;
const FLASH_MS = 240;
let waveDrag = null;
const histUndo = [];
const histRedo = [];

function padNo(i) {
  return String(i + 1).padStart(2, '0');
}

function snapSlices() {
  return JSON.stringify({ o: session.slices.order, on: session.slices.orderN, m: session.slices.mutes, f: session.slices.fx, r: session.slices.regions });
}

function pushHist() {
  histUndo.push(snapSlices());
  if (histUndo.length > 60) histUndo.shift();
  histRedo.length = 0;
}

function applySnap(s) {
  const o = JSON.parse(s);
  session.slices.order = o.o;
  session.slices.orderN = o.on;
  session.slices.mutes = o.m;
  session.slices.fx = o.f;
  session.slices.regions = o.r;
  if (engine.sliceBuf === engine.mixBuf) engine.initEditorSource();
  engine.revCache.clear();
  selRegion = clamp(selRegion, 0, Math.max(0, engine.regions.length - 1));
  syncRegionControls();
  editorDirty = true;
  markDirty();
}

function undoSlices() {
  if (!histUndo.length) return;
  histRedo.push(snapSlices());
  applySnap(histUndo.pop());
}

function redoSlices() {
  if (!histRedo.length) return;
  histUndo.push(snapSlices());
  applySnap(histRedo.pop());
}

function seqLayout(W) {
  const order = engine.currentOrder();
  const regions = engine.regions;
  let total = 0;
  for (const r of regions) total += (r.e - r.s);
  total = total || 1;
  const blocks = [];
  let x = 0;
  order.forEach((rIdx, pos) => {
    const reg = regions[rIdx];
    const w = ((reg.e - reg.s) / total) * W;
    blocks.push({ rIdx, pos, x, w, reg });
    x += w;
  });
  return { blocks, total, order };
}

function updateSliceReadout() {
  const buf = engine.sliceBuf;
  const regions = engine.regions || [];
  const reg = regions[selRegion];
  const order = engine.currentOrder();
  const pos = order.indexOf(selRegion);
  $('sliceInfo').innerHTML = '<b>' + t('sliceWord') + ' ' + (selRegion + 1) + '/' + regions.length + '</b>' + (selSet.size > 1 ? ' ×' + selSet.size : '');
  if (reg && buf) {
    const sr = buf.sampleRate;
    $('sliceStart').textContent = 'START ' + Math.round(reg.s * sr);
    $('sliceEnd').textContent = 'END ' + Math.round(reg.e * sr);
    $('sliceLen').textContent = Math.round((reg.e - reg.s) * sr) + ' smp · ' + (reg.e - reg.s).toFixed(2) + 's';
  }
  $('sliceSeq').textContent = t('seqPos') + ' ' + (pos >= 0 ? pos + 1 : '—') + '/' + order.length + (session.slices.mutes[selRegion] ? ' · ×' : '');
}

function drawEditor() {
  const canvas = $('sliceWave');
  const buf = engine.sliceBuf;
  if (!canvas || !buf || !engine.ready) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssW = canvas.clientWidth || 600;
  const cssH = canvas.clientHeight || 176;
  const W = Math.max(50, Math.round(cssW * dpr));
  const H = Math.round(cssH * dpr);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const g = canvas.getContext('2d');
  g.fillStyle = '#12161a';
  g.fillRect(0, 0, W, H);
  const { blocks } = seqLayout(W);
  const numH = H * 0.16;
  const waveTop = numH + H * 0.05;
  const waveBot = H * 0.97;
  const mid = (waveTop + waveBot) / 2;
  const amp = (waveBot - waveTop) / 2;
  for (const b of blocks) {
    const anchor = b.rIdx === selRegion;
    const inSel = selSet.has(b.rIdx);
    const muted = !!session.slices.mutes[b.rIdx];
    g.fillStyle = anchor ? 'rgba(255,90,31,0.20)' : inSel ? 'rgba(55,224,200,0.10)' : (b.pos % 2 ? '#14181d' : '#101317');
    g.fillRect(b.x, 0, Math.max(1, b.w), H);
    const cols = Math.max(1, Math.floor(b.w / (2 * dpr)));
    const { mins, maxs, n } = engine.peaksOf(buf, b.reg.s, b.reg.e - b.reg.s, cols);
    g.fillStyle = muted ? '#39414a' : anchor ? '#ffc9a8' : inSel ? '#bfe8df' : '#9aa5ae';
    const wpx = b.w / n;
    for (let k = 0; k < n; k++) {
      const y1 = mid - maxs[k] * amp * 0.95;
      const y2 = mid - mins[k] * amp * 0.95;
      g.fillRect(b.x + k * wpx, y1, Math.max(1, wpx - 0.4), Math.max(1, y2 - y1));
    }
    if (muted) {
      g.strokeStyle = 'rgba(233,230,221,0.16)';
      g.lineWidth = 1;
      g.beginPath();
      for (let hx = b.x - (waveBot - waveTop); hx < b.x + b.w; hx += 7 * dpr) {
        g.moveTo(hx, waveBot);
        g.lineTo(hx + (waveBot - waveTop), waveTop);
      }
      g.stroke();
    }
    g.font = Math.max(9, Math.round(H * 0.085)) + 'px "IBM Plex Mono", monospace';
    if (b.w > 20 * dpr) {
      g.fillStyle = anchor ? '#ff5a1f' : inSel ? '#37e0c8' : '#7d868f';
      g.fillText(String(b.rIdx + 1), b.x + 3 * dpr, numH * 0.72);
      g.fillStyle = muted ? '#ff5a1f' : 'rgba(141,151,161,0.55)';
      g.fillText('×', b.x + b.w - 13 * dpr, numH * 0.72);
    }
    g.strokeStyle = anchor ? '#ff5a1f' : inSel ? '#37e0c8' : 'rgba(233,230,221,0.20)';
    g.lineWidth = anchor || inSel ? 2 : 1;
    g.strokeRect(b.x + 0.5, 0.5, Math.max(1, b.w - 1), H - 1);
  }
  if (waveDrag && waveDrag.mode === 'move' && waveDrag.dragging) {
    const ip = clamp(waveDrag.insertPos, 0, blocks.length);
    const x = ip >= blocks.length ? W : blocks[ip].x;
    g.fillStyle = '#ff5a1f';
    g.fillRect(x - 1, 0, 2, H);
  }
  const now = performance.now();
  if (engine.seqPlaying && engine.seqCur) {
    const b = blocks[engine.seqCur.orderPos];
    if (b) {
      const p = clamp((engine.ctx.currentTime - engine.seqCur.t0) / Math.max(0.001, engine.seqCur.t1 - engine.seqCur.t0), 0, 1);
      g.fillStyle = 'rgba(255,255,255,0.95)';
      g.fillRect(b.x + p * b.w - 1, 0, 2, H);
    }
  } else if (flashRegion >= 0) {
    const p = (now - flashT0) / FLASH_MS;
    if (p >= 1) {
      flashRegion = -1;
    } else {
      const b = blocks.find((v) => v.rIdx === flashRegion);
      if (b) {
        const x = b.x + p * b.w;
        g.fillStyle = 'rgba(255,90,31,' + (0.20 * (1 - p)).toFixed(3) + ')';
        g.fillRect(b.x, 0, Math.max(1, x - b.x), H);
        g.fillStyle = 'rgba(255,255,255,0.9)';
        g.fillRect(x - 1, 0, 2, H);
      }
    }
    editorDirty = true;
  }
  updateSliceReadout();
}

function syncRegionControls() {
  const fx = session.slices.fx[selRegion] || { p: 0, v: false };
  $('padPitch').value = String(fx.p);
  $('pitchVal').textContent = (fx.p >= 0 ? '+' : '') + fx.p.toFixed(1) + ' st';
  $('btnPadRev').classList.toggle('on-rev', !!fx.v);
  const nm = engine.sliceBuf === engine.mixBuf ? 'AMEN ' + padNo(selRegion) : (engine.editorName || '');
  $('sliceName').textContent = t('sliceWord') + ' ' + padNo(selRegion) + ' · ' + nm;
}

function scrollToRegion(rIdx) {
  const sc = $('sliceScroll');
  const canvas = $('sliceWave');
  if (!sc || !canvas || sc.clientWidth >= canvas.clientWidth) return;
  const { blocks } = seqLayout(canvas.clientWidth);
  const b = blocks.find((v) => v.rIdx === rIdx);
  if (b) sc.scrollLeft = Math.max(0, b.x - 24);
}

function selectRegion(rIdx, vel = 1) {
  selRegion = clamp(rIdx, 0, Math.max(0, engine.regions.length - 1));
  syncRegionControls();
  if (vel > 0) {
    engine.triggerRegion(selRegion, vel);
    flashRegion = selRegion;
    flashT0 = performance.now();
  }
  scrollToRegion(selRegion);
  editorDirty = true;
}

function selectByPos(pos) {
  const o = engine.currentOrder();
  if (!o.length) return;
  selectRegion(o[clamp(pos, 0, o.length - 1)]);
}

function stepRegion(dir) {
  const o = engine.currentOrder();
  const pos = o.indexOf(selRegion);
  selectByPos((pos < 0 ? 0 : pos) + dir);
}

function selectionTargets(rIdx) {
  return selSet.has(rIdx) && selSet.size > 0 ? [...selSet] : [rIdx];
}

function toggleMuteAt(rIdx) {
  pushHist();
  const target = !session.slices.mutes[rIdx];
  for (const i of selectionTargets(rIdx)) session.slices.mutes[i] = target;
  editorDirty = true;
  markDirty();
  if (!target) {
    engine.triggerRegion(rIdx);
    flashRegion = rIdx;
    flashT0 = performance.now();
  }
}

function setMode(m) {
  session.mode = m === 'slices' ? 'slices' : 'parts';
  if (session.mode === 'parts' && engine.seqPlaying) engine.stopSeq();
  if (session.mode === 'slices') engine.stop();
  $('modeParts').classList.toggle('on', session.mode === 'parts');
  $('modeSlices').classList.toggle('on', session.mode === 'slices');
  $('stepGrid').hidden = session.mode !== 'parts';
  $('genRow').hidden = session.mode !== 'parts';
  $('slicePanel').hidden = session.mode !== 'slices';
  if (session.mode === 'slices') {
    selRegion = clamp(selRegion, 0, Math.max(0, engine.regions.length - 1));
    if (!selSet.size) selSet = new Set([selRegion]);
    syncRegionControls();
    editorDirty = true;
  }
  buildFxPanel();
  updatePlayBtn();
  markDirty();
}

function updatePlayBtn() {
  const on = session.mode === 'slices' ? engine.seqPlaying : isPlaying;
  $('btnPlay').classList.toggle('playing', on);
  $('btnPlay').setAttribute('aria-label', on ? t('stopTitle') : t('playStopTitle'));
}

// Roll/stutter macros retrigger the selected slice(s) in slice mode.
let sliceRetrig = null;
function startSliceRetrig(type) {
  stopSliceRetrig();
  const t0 = performance.now();
  const stages = type === 'roll' ? session.macro.roll : [STUTTER_RATES[session.parts.snare.stutter | 0]];
  const tick = () => {
    engine.triggerRegion(selRegion);
    flashRegion = selRegion;
    flashT0 = performance.now();
    editorDirty = true;
    const stageDur = Math.max(30, session.macro.rollBeats * 4 * engine.stepDurReal * 1000);
    const si = Math.min(stages.length - 1, Math.floor((performance.now() - t0) / stageDur));
    const ms = Math.max(12, (engine.stepDurReal * 1000) / stages[si]);
    sliceRetrig = setTimeout(tick, ms);
  };
  tick();
}
function stopSliceRetrig() {
  if (sliceRetrig !== null) {
    clearTimeout(sliceRetrig);
    sliceRetrig = null;
  }
}

function wireWave() {
  const canvas = $('sliceWave');
  const numZone = (c) => c.clientHeight * 0.16 + 6;
  const hitAt = (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const { blocks, total } = seqLayout(rect.width);
    for (const b of blocks) {
      if (x >= b.x && x < b.x + b.w) return { ...b, xIn: x - b.x, y, rect, total };
    }
    return null;
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (!engine.ready || !engine.sliceBuf) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* best effort */ }
    const hit = hitAt(e);
    if (!hit) return;
    if (e.shiftKey) {
      if (selSet.has(hit.rIdx)) selSet.delete(hit.rIdx);
      else selSet.add(hit.rIdx);
      selRegion = hit.rIdx;
      syncRegionControls();
      engine.triggerRegion(selRegion);
      flashRegion = selRegion;
      flashT0 = performance.now();
      editorDirty = true;
      return;
    }
    if (!selSet.has(hit.rIdx)) selSet = new Set([hit.rIdx]);
    selRegion = hit.rIdx;
    syncRegionControls();
    const muteZone = hit.w >= 20 && hit.xIn > hit.w - 20 && hit.y < numZone(canvas);
    if (muteZone) {
      toggleMuteAt(hit.rIdx);
      return;
    }
    const edge = Math.min(7, hit.w * 0.3);
    if (hit.w >= 28 && hit.xIn <= edge) {
      waveDrag = { mode: 'trim', rIdx: hit.rIdx, which: 's', startX: e.clientX, origS: hit.reg.s, origE: hit.reg.e, rectW: hit.rect.width, total: hit.total, pushed: false };
    } else if (hit.w >= 28 && hit.xIn >= hit.w - edge) {
      waveDrag = { mode: 'trim', rIdx: hit.rIdx, which: 'e', startX: e.clientX, origS: hit.reg.s, origE: hit.reg.e, rectW: hit.rect.width, total: hit.total, pushed: false };
    } else {
      const order = engine.currentOrder();
      const positions = order.map((r, i) => (selSet.has(r) ? i : -1)).filter((i) => i >= 0);
      waveDrag = { mode: 'move', fromPos: hit.pos, positions, startX: e.clientX, dragging: false, insertPos: hit.pos, pushed: false };
      engine.triggerRegion(hit.rIdx);
      flashRegion = hit.rIdx;
      flashT0 = performance.now();
    }
    editorDirty = true;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!waveDrag) return;
    const rect = canvas.getBoundingClientRect();
    if (waveDrag.mode === 'trim') {
      const dSec = ((e.clientX - waveDrag.startX) / waveDrag.rectW) * waveDrag.total;
      if (!waveDrag.pushed) { pushHist(); waveDrag.pushed = true; }
      engine.setRegionBoundary(waveDrag.rIdx, waveDrag.which, (waveDrag.which === 's' ? waveDrag.origS : waveDrag.origE) + dSec);
    } else {
      if (Math.abs(e.clientX - waveDrag.startX) > 6) {
        waveDrag.dragging = true;
        if (!waveDrag.pushed) { pushHist(); waveDrag.pushed = true; }
      }
      if (waveDrag.dragging) {
        const { blocks } = seqLayout(rect.width);
        let ip = blocks.length;
        for (let i = 0; i < blocks.length; i++) {
          if (e.clientX - rect.left < blocks[i].x + blocks[i].w / 2) { ip = i; break; }
        }
        waveDrag.insertPos = ip;
      }
    }
    editorDirty = true;
  });
  const endDrag = () => {
    if (!waveDrag) return;
    if (waveDrag.mode === 'move' && waveDrag.dragging) {
      engine.moveOrderGroup(waveDrag.positions, waveDrag.insertPos);
      markDirty();
    } else if (waveDrag.mode === 'trim' && waveDrag.pushed) {
      markDirty();
    }
    waveDrag = null;
    editorDirty = true;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const hit = hitAt(e);
    if (hit) {
      if (!selSet.has(hit.rIdx)) selSet = new Set([hit.rIdx]);
      selRegion = hit.rIdx;
      syncRegionControls();
      toggleMuteAt(hit.rIdx);
    }
  });
}

function wireSlices() {
  $('modeParts').addEventListener('click', () => setMode('parts'));
  $('modeSlices').addEventListener('click', () => setMode('slices'));
  $('btnPrevSlice').addEventListener('click', () => stepRegion(-1));
  $('btnNextSlice').addEventListener('click', () => stepRegion(1));
  $('btnAutoSlice').addEventListener('click', () => {
    pushHist();
    engine.autoSlice(parseFloat($('sliceThr').value));
    selRegion = clamp(selRegion, 0, Math.max(0, engine.regions.length - 1));
    syncRegionControls();
    editorDirty = true;
    markDirty();
  });
  $('sliceThr').addEventListener('input', (e) => {
    $('thrVal').textContent = e.target.value + ' dB';
  });
  $('btnResetRegions').addEventListener('click', () => {
    pushHist();
    engine.resetRegions();
    selRegion = clamp(selRegion, 0, Math.max(0, engine.regions.length - 1));
    syncRegionControls();
    editorDirty = true;
    markDirty();
  });
  $('tglSnap').classList.toggle('on', !!session.slices.snap);
  $('tglSnap').addEventListener('click', () => {
    session.slices.snap = !session.slices.snap;
    $('tglSnap').classList.toggle('on', session.slices.snap);
    markDirty();
  });
  $('sliceZoom').addEventListener('input', (e) => {
    const z = parseFloat(e.target.value);
    $('sliceWave').style.width = (z * 100) + '%';
    $('zoomVal').textContent = Math.round(z * 100) + '%';
    editorDirty = true;
  });
  $('orderPresetSel').addEventListener('change', (e) => {
    pushHist();
    engine.setOrder(orderPreset(e.target.value, engine.regions.length));
    editorDirty = true;
    markDirty();
  });
  $('btnRandOrder').addEventListener('click', () => {
    pushHist();
    engine.setOrder(randomOrder(Math.random, engine.regions.length, session.gen.chaos));
    editorDirty = true;
    markDirty();
    setStatus(t('orderRandomized'));
  });
  $('btnMutateOrder').addEventListener('click', () => {
    pushHist();
    const o = engine.currentOrder();
    const swaps = 1 + Math.round(session.gen.chaos * 6);
    for (let i = 0; i < swaps && o.length > 1; i++) {
      const a = Math.floor(Math.random() * o.length);
      const b = Math.floor(Math.random() * o.length);
      [o[a], o[b]] = [o[b], o[a]];
    }
    engine.setOrder(o);
    editorDirty = true;
    markDirty();
    setStatus(t('orderMutated'));
  });
  $('btnRandMutes').addEventListener('click', () => {
    pushHist();
    for (let i = 0; i < engine.regions.length; i++) session.slices.mutes[i] = Math.random() < session.gen.density * 0.35;
    editorDirty = true;
    markDirty();
    setStatus(t('mutesRandomized'));
  });
  $('btnUnmuteAll').addEventListener('click', () => {
    pushHist();
    session.slices.mutes.fill(false);
    editorDirty = true;
    markDirty();
  });
  $('btnDupSlice').addEventListener('click', () => {
    pushHist();
    const o = engine.currentOrder();
    const positions = o.map((r, i) => (selSet.has(r) ? i : -1)).filter((i) => i >= 0).sort((a, b) => a - b);
    if (!positions.length) return;
    const items = positions.map((p) => o[p]);
    const after = positions[positions.length - 1] + 1;
    engine.setOrder([...o.slice(0, after), ...items, ...o.slice(after)]);
    editorDirty = true;
    markDirty();
  });
  $('btnDelSlice').addEventListener('click', () => {
    pushHist();
    const o = engine.currentOrder();
    const positions = o.map((r, i) => (selSet.has(r) ? i : -1)).filter((i) => i >= 0).sort((a, b) => b - a);
    const targets = positions.length ? positions : [o.indexOf(selRegion)];
    for (const p of targets) if (p >= 0) engine.removeOrderPos(p);
    editorDirty = true;
    markDirty();
  });
  $('btnUndo').addEventListener('click', undoSlices);
  $('btnRedo').addEventListener('click', redoSlices);
  $('padPitch').addEventListener('input', (e) => {
    for (const i of selectionTargets(selRegion)) engine.setRegionPitch(i, parseFloat(e.target.value));
    syncRegionControls();
    markDirty();
  });
  $('padPitch').addEventListener('change', () => pushHist());
  $('btnPadRev').addEventListener('click', () => {
    pushHist();
    const cur = session.slices.fx[selRegion] && session.slices.fx[selRegion].v;
    for (const i of selectionTargets(selRegion)) engine.setRegionRev(i, !cur);
    syncRegionControls();
    markDirty();
  });
  $('btnResetSlice').addEventListener('click', () => {
    pushHist();
    for (const i of selectionTargets(selRegion)) engine.resetRegion(i);
    syncRegionControls();
    editorDirty = true;
    markDirty();
    setStatus(t('sliceReset', { n: selRegion + 1 }));
  });
}

function stopEverything() {
  stopSliceRetrig();
  engine.stopSeq();
  engine.stop();
}

async function toggleTransport() {
  await engine.ctx.resume();
  if (session.mode === 'slices') {
    if (engine.seqPlaying) {
      engine.stopSeq();
      stopSliceRetrig();
    } else {
      engine.startSeq();
    }
  } else if (isPlaying) {
    engine.stop();
    stopSliceRetrig();
  } else {
    engine.play();
  }
  updatePlayBtn();
}

function wireTransport() {
  $('btnPlay').addEventListener('click', () => toggleTransport());
  $('btnStop').addEventListener('click', () => stopEverything());

  const setBpm = (v) => {
    engine.setBpm(v);
    $('bpmNum').value = String(session.bpm);
    $('bpmRange').value = String(session.bpm);
    markDirty();
  };
  $('bpmRange').addEventListener('input', (e) => setBpm(parseFloat(e.target.value)));
  $('bpmNum').addEventListener('change', (e) => setBpm(parseFloat(e.target.value)));
  $('bpmNum').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });

  let taps = [];
  $('btnTap').addEventListener('click', () => {
    const now = performance.now();
    taps = taps.filter((t) => now - t < 2200);
    taps.push(now);
    if (taps.length >= 2) {
      const iv = [];
      for (let i = 1; i < taps.length; i++) iv.push(taps[i] - taps[i - 1]);
      iv.sort((a, b) => a - b);
      const med = iv[Math.floor(iv.length / 2)];
      setBpm(clamp(Math.round(60000 / med), 120, 300));
      setStatus(t('tapTempo', { bpm: session.bpm }));
    }
  });

  $('swingRange').addEventListener('input', (e) => {
    engine.setSwing(parseFloat(e.target.value));
    $('swingVal').textContent = session.swing + '%';
    markDirty();
  });
  $('loopSel').addEventListener('change', (e) => {
    engine.setLoopBars(parseInt(e.target.value, 10));
    markDirty();
    setStatus(t('loopSet', { n: session.loopBars, S: session.loopBars > 1 ? 'S' : '' }));
  });
  $('masterRange').addEventListener('input', (e) => {
    engine.setMaster(parseFloat(e.target.value) / 100);
    $('masterVal').textContent = Math.round(session.master * 100) + '%';
    markDirty();
  });

  $('recDurSel').addEventListener('change', (e) => {
    session.recording.duration = parseInt(e.target.value, 10);
    markDirty();
  });
}

// --------------------------------------------------------------- recording

function wireRecording() {
  $('btnRec').addEventListener('click', async () => {
    if (isRecording) {
      engine.recordStop();
      return;
    }
    await engine.ctx.resume();
    const ok = engine.recordStart(session.recording.duration || null);
    if (!ok) toast(t('engineNotReady'));
  });

  $('btnPlayTake').addEventListener('click', () => {
    if (!take) return;
    if (take.blob) {
      toast(t('takeBrowserPreview'));
      return;
    }
    engine.playTake();
  });

  $('btnDownload').addEventListener('click', async () => {
    if (!take) return;
    const name = 'amen-take-' + take.number + '.wav';
    if (take.blob) {
      download(take.blob, name.replace('.wav', take.blob.type.includes('mp4') ? '.m4a' : '.webm'));
      toast(t('takeSaved'));
      return;
    }
    setStatus(t('wavEncoding'));
    try {
      const { blob, peak } = await encodeWav(take);
      download(blob, name);
      toast(t('wavSavedToast', { peak: Math.round(peak * 100) }));
      setStatus(t('wavReady', { mb: (blob.size / 1048576).toFixed(1) }));
    } catch {
      toast(t('wavFailed'));
    }
  });
}

function renderTakeInfo() {
  if (!take) return;
  if (take.blob) {
    $('takeInfo').innerHTML = t('takeInfoBlob', { n: take.number, dur: take.duration.toFixed(1) });
  } else {
    const peak = Math.max(peakOf(take.L), peakOf(take.R));
    $('takeInfo').innerHTML = t('takeInfo', {
      n: take.number,
      dur: take.duration.toFixed(1),
      sr: (take.sr / 1000).toFixed(1),
      peak: Math.round(peak * 100),
    });
  }
}

function peakOf(ch) {
  let peak = 0;
  for (let i = 0; i < ch.length; i++) {
    const a = ch[i] < 0 ? -ch[i] : ch[i];
    if (a > peak) peak = a;
  }
  return peak;
}

// ------------------------------------------------------------------ presets

function fillPresets() {
  const ps = $('presetSel');
  for (const [key, preset] of Object.entries(PATTERN_PRESETS)) {
    const o = document.createElement('option');
    o.value = key;
    o.textContent = preset.label.toUpperCase();
    ps.appendChild(o);
  }
  ps.value = 'straight';
  ps.addEventListener('change', () => {
    applyPatternPreset(session, ps.value);
    refreshGrid();
    if (engine.ready && isPlaying) for (const p of PARTS) engine.patternChanged(p);
    markDirty();
    setStatus(t('patternPresetSet', { name: PATTERN_PRESETS[ps.value].label.toUpperCase() }));
  });

  const ms = $('macroPresetSel');
  for (const [key, preset] of Object.entries(MACRO_PRESETS)) {
    const o = document.createElement('option');
    o.value = key;
    o.textContent = preset.label.toUpperCase();
    ms.appendChild(o);
  }
  ms.value = 'warehouse';
  ms.addEventListener('change', () => {
    session.macro = Object.assign({}, MACRO_PRESETS[ms.value].macro);
    markDirty();
    setStatus(t('damagePresetSet', { name: MACRO_PRESETS[ms.value].label.toUpperCase() }));
  });
}

// ------------------------------------------------------------ share / save

function replaceSession(next) {
  for (const k of Object.keys(session)) delete session[k];
  Object.assign(session, next);
  if (engine.ready) engine.syncFromSession();
  syncTransportUi();
  refreshLaneHeads();
  refreshGrid();
  setFocus(session.focus);
  refreshMacroPads();
}

function wireSession() {
  $('btnShare').addEventListener('click', async () => {
    const token = encodeSession(session);
    const url = location.origin + location.pathname + '#' + token;
    history.replaceState(null, '', '#' + token);
    try {
      await navigator.clipboard.writeText(url);
      toast(t('shareCopied'));
    } catch {
      toast(t('shareInBar'));
    }
    setStatus(t('sessionEncoded'));
  });

  $('btnSave').addEventListener('click', () => {
    serialize(session);
    toast(t('savedToast'));
    setStatus(t('savedAt', { time: new Date().toLocaleTimeString() }));
  });

  $('btnExport').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(session, null, 2)], { type: 'application/json' });
    download(blob, 'amen-session.json');
    toast(t('exportedToast'));
  });

  $('btnImport').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const clean = decodeSession(encodeSession(JSON.parse(text)));
      if (!clean) throw new Error('bad session');
      replaceSession(clean);
      serialize(session);
      toast(t('importedToast'));
      setStatus(t('importedStatus'));
    } catch {
      toast(t('importFailed'));
    }
    e.target.value = '';
  });

  $('btnHelp').addEventListener('click', () => { $('helpOverlay').hidden = false; });
  $('btnHelpClose').addEventListener('click', () => { $('helpOverlay').hidden = true; });
  $('helpOverlay').addEventListener('click', (e) => {
    if (e.target === $('helpOverlay')) $('helpOverlay').hidden = true;
  });
}

// --------------------------------------------------------------------- midi

let midiAccess = null;

async function wireMidi() {
  $('btnMidi').addEventListener('click', async () => {
    if (midiAccess) {
      toast(t('midiAlready'));
      return;
    }
    if (!navigator.requestMIDIAccess) {
      toast(t('midiUnsupportedToast'));
      $('midiStatus').textContent = t('midiUnsupported');
      return;
    }
    try {
      midiAccess = await navigator.requestMIDIAccess({ sysex: false });
      attachMidiInputs();
      midiAccess.onstatechange = attachMidiInputs;
      const names = [];
      midiAccess.inputs.forEach((inp) => names.push(inp.name || inp.id));
      $('btnMidi').textContent = 'MIDI ✓';
      $('midiStatus').textContent = 'MIDI · ' + (names.join(', ') || t('midiNone'));
      setStatus(t('midiConnected', { name: names.length ? ' — ' + names[0] : '' }));
    } catch {
      toast(t('midiDenied'));
    }
  });
}

function attachMidiInputs() {
  if (!midiAccess) return;
  const names = [];
  midiAccess.inputs.forEach((inp) => {
    names.push(inp.name || inp.id);
    inp.onmidimessage = onMidiMessage;
  });
  $('midiStatus').textContent = 'MIDI · ' + (names.join(', ') || t('midiNone'));
}

function onMidiMessage(e) {
  const [status, d1, d2] = e.data;
  const cmd = status & 0xf0;
  const isNoteOn = cmd === 0x90 && d2 > 0;
  const isNoteOff = cmd === 0x80 || (cmd === 0x90 && d2 === 0);
  const isCC = cmd === 0xb0;

  if (learnTarget && (isNoteOn || isCC)) {
    if (isNoteOn) {
      const note = d1;
      if (learnTarget.kind === 'macro') midiMap.notes[note] = learnTarget.macro;
      else midiMap.notes[note] = 'partMute:' + learnTarget.part;
    } else {
      if (learnTarget.kind === 'macro') midiMap.cc[d1] = learnTarget.macro;
    }
    saveMidiMap();
    learnTarget = null;
    $$('.fx-learn').forEach((b) => b.classList.remove('armed'));
    buildFxPanel();
    buildMidiLearn();
    toast(t('midiAssigned'));
    return;
  }

  if (session.mode === 'slices' && isNoteOn && d1 >= 36 && d1 <= 51) {
    const o = engine.currentOrder();
    const pi = d1 - 36;
    if (pi < o.length) selectRegion(o[pi], Math.max(0.2, d2 / 127));
    return;
  }
  if (isNoteOn || isNoteOff) {
    const target = midiMap.notes[d1];
    if (target === undefined) return;
    if (target.startsWith('partMute:')) {
      if (isNoteOn) togglePartFlag(target.slice('partMute:'.length), 'mute');
      return;
    }
    macroSet(target, isNoteOn);
  } else if (isCC) {
    const target = midiMap.cc[d1];
    if (target) macroSet(target, d2 >= 64);
  }
}

// --------------------------------------------------------------- keyboard

const MACRO_KEYS = { r: 'roll', t: 'reverseTail', s: 'stutter', y: 'tapeStop', b: 'bitcrush', g: 'gate' };

function wireKeyboard() {
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const k = e.key.toLowerCase();
    if (e.key === ' ') {
      e.preventDefault();
      if (engine.ready) void toggleTransport();
      return;
    }
    if (session.mode === 'slices') {
      const pi = PAD_KEYS.indexOf(k);
      if (pi >= 0) {
        const o = engine.currentOrder();
        if (pi < o.length) selectRegion(o[pi]);
        return;
      }
      if (k === 'm') { toggleMuteAt(selRegion); return; }
      if ((e.ctrlKey || e.metaKey) && k === 'd') { e.preventDefault(); $('btnDupSlice').click(); return; }
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (e.shiftKey) redoSlices(); else undoSlices(); return; }
      if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redoSlices(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); $('btnDelSlice').click(); return; }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        stepRegion(e.key === 'ArrowRight' ? 1 : -1);
        return;
      }
    }
    if (k >= '1' && k <= '4') { setFocus(PARTS[Number(k) - 1]); return; }
    if (k === '0') { setFocus('all'); return; }
    if (k === 'm' || k === 'o' || k === 'v') {
      const p = focusPart() || selectedPart;
      togglePartFlag(p, k === 'm' ? 'mute' : k === 'o' ? 'solo' : 'reverse');
      return;
    }
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      const d = e.key === 'ArrowRight' ? 1 : -1;
      engine.setBpm(session.bpm + d);
      syncTransportUi();
      markDirty();
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const order = ['all', ...PARTS];
      const i = order.indexOf(session.focus);
      const j = clamp(i + (e.key === 'ArrowRight' ? 1 : -1), 0, order.length - 1);
      setFocus(order[j]);
      return;
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      engine.setBpm(session.bpm + (e.key === 'ArrowUp' ? 1 : -1));
      syncTransportUi();
      markDirty();
      return;
    }
    if (e.key === 'Escape') { $('helpOverlay').hidden = true; return; }
    const macro = MACRO_KEYS[k];
    if (macro) macroSet(macro, true);
  });

  window.addEventListener('keyup', (e) => {
    const macro = MACRO_KEYS[e.key.toLowerCase()];
    if (macro) macroSet(macro, false);
  });

  window.addEventListener('blur', () => {
    engine.releaseAll();
    refreshMacroPads();
  });
}

// ------------------------------------------------------------------- scope

const scope = $('scope');
const sctx = scope.getContext('2d');
let scopeW = 0;
let scopeH = 0;

function resizeScope() {
  const wrap = $('scopeWrap');
  const rect = wrap.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  scopeW = rect.width;
  scopeH = rect.height;
  scope.width = Math.max(1, Math.round(rect.width * dpr));
  scope.height = Math.max(1, Math.round(rect.height * dpr));
  sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function drawScope() {
  if (!scopeW || !scopeH) return;
  const c = sctx;
  const W = scopeW;
  const H = scopeH;
  c.fillStyle = '#0b0d0f';
  c.fillRect(0, 0, W, H);

  const headEl = document.querySelector('.lane-head');
  const LW = headEl ? headEl.offsetWidth : 168;
  const vuEl = document.querySelector('.lane-vu');
  const VR = vuEl ? vuEl.offsetWidth + 18 : 108;
  const plotX0 = LW + 10;
  const plotX1 = Math.max(plotX0 + 40, W - VR);
  const playX = plotX0 + (plotX1 - plotX0) * 0.3;
  const laneH = H / 4;

  const ready = engine.ready;
  const rate = engine.rate || 1;
  const loopBuf = engine.loopBuf || 6;
  const stepBuf = engine.stepBuf || loopBuf / 64;
  const windowSec = loopBuf / rate;
  const pxPerSec = (plotX1 - plotX0) / windowSec;
  const stepsPerLoop = engine.stepsPerLoop || 64;

  const heardPos = ready && isPlaying ? engine.position() : 0;
  const sr = engine.sr || 44100;
  const heardFrame = ready && isPlaying ? Math.round(engine.heardTime() * sr) : 0;

  // Step gridlines.
  const stepFloat = (mod(heardPos, loopBuf)) / stepBuf;
  const stepPx = (stepBuf / rate) * pxPerSec;
  c.lineWidth = 1;
  const sStart = Math.floor(stepFloat) - 2;
  const sCount = Math.ceil((plotX1 - plotX0) / stepPx) + 4;
  for (let i = 0; i < sCount; i++) {
    const s = sStart + i;
    const x = playX + (s - stepFloat) * stepPx;
    if (x < plotX0 || x > plotX1) continue;
    const bar = ((s % stepsPerLoop) + stepsPerLoop) % stepsPerLoop;
    c.strokeStyle = bar % 16 === 0 ? 'rgba(233,230,221,0.28)' : bar % 4 === 0 ? 'rgba(233,230,221,0.12)' : 'rgba(233,230,221,0.05)';
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x, H);
    c.stroke();
  }

  for (let li = 0; li < PARTS.length; li++) {
    const p = PARTS[li];
    const y0 = li * laneH;
    const mid = y0 + laneH / 2;
    const amp = laneH * 0.42;
    c.strokeStyle = 'rgba(233,230,221,0.14)';
    c.beginPath();
    c.moveTo(plotX0, mid);
    c.lineTo(plotX1, mid);
    c.stroke();
    if (y0 > 0) {
      c.strokeStyle = 'rgba(36,44,51,0.8)';
      c.beginPath();
      c.moveTo(plotX0, y0);
      c.lineTo(plotX1, y0);
      c.stroke();
    }
    if (!ready) continue;

    const score = engine.score[p];
    const envMin = engine.envMin[p];
    const envMax = engine.envMax[p];
    const envStamp = engine.envStamp[p];
    const dispGain = PART_META[p].displayGain;
    const isRev = session.parts[p].reverse;
    const isAud = audible(p);
    c.fillStyle = PART_META[p].color;
    c.globalAlpha = isAud ? 0.92 : 0.16;

    const xStep = plotX1 - plotX0 > 1500 ? 2 : 1;
    for (let x = plotX0; x <= plotX1; x += xStep) {
      const dt = (x - playX) / pxPerSec; // real seconds from the playhead
      let lo;
      let hi;
      if (dt < 0) {
        const frame = heardFrame + dt * sr;
        const bin = Math.floor(frame / BIN);
        const idx = bin & ENV_MASK;
        if (isPlaying && envStamp[idx] === bin) {
          lo = envMin[idx];
          hi = envMax[idx];
        } else {
          const lt = mod(heardPos + dt * rate, loopBuf);
          const useLt = isRev ? loopBuf - lt : lt;
          const b = Math.min(score.bins - 1, Math.floor((useLt * score.sr) / BIN));
          lo = score.min[b] * dispGain;
          hi = score.max[b] * dispGain;
        }
      } else {
        const lt = mod(heardPos + dt * rate, loopBuf);
        const useLt = isRev ? loopBuf - lt : lt;
        const b = Math.min(score.bins - 1, Math.floor((useLt * score.sr) / BIN));
        lo = score.min[b] * dispGain;
        hi = score.max[b] * dispGain;
      }
      if (hi < lo) { const t = lo; lo = hi; hi = t; }
      const yHi = mid - hi * amp;
      const yLo = mid - lo * amp;
      c.fillRect(x, yHi, xStep, Math.max(1, yLo - yHi));
    }
    c.globalAlpha = 1;

    // Level for the lane VU (consumed once per frame).
    let lvl = 0;
    if (ready && isPlaying) lvl = engine.takeLevel(p);
    displayLevel[p] = Math.max(lvl, displayLevel[p] * 0.86);
  }

  // Playhead.
  c.fillStyle = '#e9e6dd';
  c.fillRect(playX - 1, 0, 2, H);
  c.beginPath();
  c.moveTo(playX - 5, 0);
  c.lineTo(playX + 5, 0);
  c.lineTo(playX, 8);
  c.closePath();
  c.fill();

  // Grid highlight + readouts (DOM writes throttled by change).
  if (ready && isPlaying) {
    const loc = engine.locate(heardPos);
    if (loc.step !== lastPosStep) {
      if (lastPosStep >= 0) for (const p of PARTS) gridCells[p] && gridCells[p][lastPosStep] && gridCells[p][lastPosStep].classList.remove('now');
      for (const p of PARTS) gridCells[p] && gridCells[p][loc.step] && gridCells[p][loc.step].classList.add('now');
      lastPosStep = loc.step;
      $('posReadout').textContent =
        t('posReadout', { bar: loc.bar + 1, beat: loc.beat + 1, step: String(loc.step + 1).padStart(2, '0') }) +
        (engine.tape ? ' · ' + (engine.tape.phase === 'down' ? t('tapeDown') : t('tapeUp')) : '');
    }
    if (loc.bar !== lastBar) {
      lastBar = loc.bar;
      $$('.bar-dot').forEach((d, i) => d.classList.toggle('on', i === loc.bar || (session.loopBars < 4 && i === 0)));
    }
  }

  // VU segments.
  $$('.lane-vu').forEach((vu) => {
    const p = vu.dataset.part;
    const lit = Math.round(clamp(displayLevel[p] * 1.5, 0, 1) * 8);
    const segs = vu.children;
    for (let i = 0; i < segs.length; i++) {
      segs[i].className = i < lit ? 'lit-' + p : '';
    }
  });
}

function frame() {
  drawScope();
  if (session.mode === 'slices' && engine.ready) {
    const now = performance.now();
    if (editorDirty || engine.seqPlaying || (flashRegion >= 0 && now - flashT0 < FLASH_MS)) {
      drawEditor();
      editorDirty = false;
    }
  }
  if (isRecording && engine.rec.active) {
    const el = engine.ctx.currentTime - engine.rec.start;
    $('recTime').textContent = el.toFixed(1) + 's';
  }
  requestAnimationFrame(frame);
}

// -------------------------------------------------------------------- boot

function refreshAll() {
  syncTransportUi();
  refreshLaneHeads();
  refreshGrid();
  $('focusTag').textContent = focusLabel();
  $('focusReadout').textContent = t('focusIs', { label: focusLabel() });
  buildFxPanel();
  setMode(session.mode);
}

function wireEngineEvents() {
  engine.on('transport', ({ playing }) => {
    isPlaying = playing;
    updatePlayBtn();
    setStatus(playing ? t('rolling', { bpm: session.bpm }) : t('stopped'));
    if (!playing) {
      lastPosStep = -1;
      lastBar = -1;
      for (const p of PARTS) gridCells[p] && gridCells[p].forEach((c) => c.classList.remove('now'));
      $('posReadout').textContent = t('posReadout', { bar: 1, beat: 1, step: '01' });
      refreshMacroPads();
    }
  });
  engine.on('tape', ({ phase }) => {
    if (phase === 'down') setStatus(t('tapeDown') + ' — ' + t('tapeUp'));
    else if (phase === 'up') setStatus(t('tapeUp') + '…');
    else setStatus(t('rolling', { bpm: session.bpm }));
  });
  engine.on('macro', ({ type, down }) => {
    const pad = document.querySelector('.macro-pad[data-macro="' + type + '"]');
    if (pad) pad.classList.toggle('held', down);
  });
  engine.on('record', (d) => {
    if (d.phase === 'start') {
      isRecording = true;
      $('btnRec').classList.add('recording');
      $('recTime').classList.add('on');
      $('recTime').textContent = '0.0s';
      setStatus(t('recordingStatus'));
    } else if (d.phase === 'done') {
      isRecording = false;
      take = d.take;
      $('btnRec').classList.remove('recording');
      $('recTime').classList.remove('on');
      $('btnPlayTake').disabled = false;
      $('btnDownload').disabled = false;
      renderTakeInfo();
      setStatus(t('takeCaptured', { n: take.number }));
      toast(t('takeReady', { n: take.number }));
    }
  });
  engine.on('take', ({ playing }) => {
    takePlaying = playing;
    $('btnPlayTake').textContent = playing ? t('stopTake') : t('playTake');
  });
  engine.on('focus', refreshMacroPads);
  engine.on('seq', ({ playing }) => {
    updatePlayBtn();
    editorDirty = true;
  });
}

function setLangUi(lang) {
  setLang(lang);
  applyI18n();
  buildLaneHeads();
  refreshLaneHeads();
  refreshGrid();
  buildFxPanel();
  MACRO_META.forEach((m) => {
    const s = document.querySelector('.macro-pad[data-macro="' + m.id + '"] .pad-sub');
    if (s) s.textContent = t('macroSub_' + m.id);
  });
  $('focusTag').textContent = focusLabel();
  $('focusReadout').textContent = t('focusIs', { label: focusLabel() });
  buildMidiLearn();
  updatePlayBtn();
  editorDirty = true;
  if (take) renderTakeInfo();
  $('posReadout').textContent = t('posReadout', { bar: 1, beat: 1, step: '01' });
  setStatus(t('languageToast'));
}

async function boot() {
  buildLaneHeads();
  buildGrid();
  buildMacros();
  buildMidiLearn();
  fillPresets();
  wireTransport();
  wireRecording();
  wireSession();
  wireKeyboard();
  wireMidi();
  wireGen();
  wireSlices();
  wireWave();
  startThrows();
  wireEngineEvents();
  setLang(getLang());
  $('langSel').value = getLang();
  $('langSel').addEventListener('change', (e) => setLangUi(e.target.value));
  applyI18n();
  refreshAll();

  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('button');
    if (b) b.blur();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && engine.playing) engine.tick();
  });

  resizeScope();
  new ResizeObserver(resizeScope).observe($('scopeWrap'));
  requestAnimationFrame(frame);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline cache is progressive */ });
  }

  try {
    await engine.init((f) => {
      $('loadBar').style.width = Math.round(f * 100) + '%';
      $('loadMsg').textContent = t('loadingStem', { n: Math.round(f * 4) });
    });
    engine.syncFromSession();
    $('loadMsg').textContent = t('readyLoaded');
    $('btnStart').disabled = false;
    $('btnStart').textContent = t('startEngine');
    setStatus(t('engineReady'));
  } catch (err) {
    console.error(err);
    $('loadMsg').textContent = t('loadError', { msg: err && err.message ? err.message : err });
    console.error('[amen] init failed', err);
    $('btnStart').textContent = t('reload');
    $('btnStart').disabled = false;
    $('btnStart').onclick = () => location.reload();
  }
  wireStartOverlayRefresh();
}

function wireStartOverlayRefresh() {
  // keep lane segmentation honest while stems load
  refreshLaneHeads();
}

$('btnStart').addEventListener('click', async () => {
  try {
    await engine.ctx.resume();
  } catch { /* play() will surface errors */ }
  engine.setOutputMuted(false);
  $('startOverlay').classList.add('gone');
  engine.play();
});

boot();
