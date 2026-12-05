// AMEN — internationalization. Flat dictionaries, {param} interpolation,
// [data-i18n] binding for static markup. The instrument's proper nouns
// (part names, macro pad names, preset names) stay in English in both
// languages, the way hardware labels do.

export const SUPPORTED = ['en', 'ja'];
const STORAGE_KEY = 'amen.lang';
const DEFAULT_LANG = 'en';

const STRINGS = {
  en: {
    docTitle: 'AMEN — Vector Break Instrument',
    language: 'Language',
    overlaySub: 'VECTOR BREAK INSTRUMENT · NO. 004',
    overlayLine: 'One break. Four parts. No undo.',
    loadingStems: 'LOADING STEMS…',
    loadingStem: 'DECODING STEM {n} / 4',
    readyLoaded: 'READY — 4 STEMS LOADED',
    startEngine: 'START ENGINE',
    reload: 'RELOAD',
    headphones: 'HEADPHONES RECOMMENDED · AUDIO STARTS ON YOUR CLICK',
    loadError: 'ERROR — {msg} · SERVE OVER HTTP (npm start)',

    tempo: 'TEMPO',
    swing: 'SWING',
    loop: 'LOOP',
    loop1: '1 BAR',
    loop2: '2 BARS',
    loop4: '4 BARS',
    loopSet: 'LOOP {n} BAR{S}',
    master: 'MASTER',
    tapTempo: 'TAP TEMPO → {bpm} BPM',
    playStopTitle: 'Play / Stop (Space)',
    stopTitle: 'Stop',
    tapTitle: 'Tap tempo',
    recTitle: 'Record a one-take (audio is captured from the master output)',
    shareTitle: 'Copy a share link with this session',
    saveTitle: 'Save session in this browser',
    midiTitle: 'Connect a MIDI controller',
    helpTitle: 'Keyboard help',

    share: 'SHARE',
    save: 'SAVE',
    midi: 'MIDI',
    midiDisconnected: 'MIDI NOT CONNECTED',
    midiUnsupported: 'WEB MIDI UNSUPPORTED',
    statusIdle: 'ENGINE IDLE',

    articulation: 'ARTICULATION',
    gridSub: '16 STEPS · 1 BAR · CLICK CYCLES · DRAG PAINTS',
    legendOn: '● ON',
    legendMute: '✕ MUTE',
    legendRev: '← REV',
    legendStut: '// STUT',
    barTitle: 'Current bar',

    damageHold: 'DAMAGE — HOLD TO APPLY',
    macroNote: 'Macros hit the focused part. Pads 1–4 focus a part, 0 focuses all.',
    macroSub_roll: 'RETRIGGER ↑',
    macroSub_reverseTail: 'BACKWARDS',
    macroSub_stutter: 'RETRIGGER',
    macroSub_tapeStop: 'SLOW DOWN',
    macroSub_bitcrush: '8 BIT',
    macroSub_gate: 'CHOP',

    channel: 'CHANNEL',
    allParts: 'ALL PARTS',
    masterCrush: 'MASTER CRUSH',
    fxAllNote: 'Macros hit every part. Focus one part (keys 1–4, or click a lane name) to edit its channel.',
    learn: 'LEARN',
    wordMute: 'MUTE',
    wordSolo: 'SOLO',
    wordRev: 'REV ←',
    gain: 'GAIN',
    pan: 'PAN',
    filterLp: 'FILTER · LOW PASS',
    filterHp: 'FILTER · HIGH PASS',
    filterType: 'TYPE',
    cutoff: 'CUTOFF',
    drive: 'DRIVE',
    bitcrush: 'BITCRUSH',
    fxFilter: 'FILTER',
    fxDelay: 'DELAY',
    fxReverb: 'REVERB',
    fxChorus: 'CHORUS',
    fxPhaser: 'PHASER',
    delayTime: 'TIME',
    feedback: 'FEEDBACK',
    mix: 'MIX',
    size: 'SIZE',
    rate: 'RATE',
    midiLearnTitle: 'MIDI LEARN',
    randomize: '\u2684 RANDOMIZE',
    mutate: 'MUTATE',
    rush: 'RUSH',
    randFx: 'FX DICE',
    density: 'DENSITY',
    chaos: 'CHAOS',
    throws: 'AUTO-THROWS',
    phraseVar: 'PHRASE 3+1',
    dicePart: 'Randomize {part}',
    randomizedAll: 'PATTERN RANDOMIZED',
    randomizedPart: '{part} RANDOMIZED',
    mutated: 'PATTERN MUTATED',
    rushApplied: 'RUSH APPLIED',
    fxRandomized: 'FX RANDOMIZED',
    stutterRate: 'STUTTER RATE',
    perStep: '1/{n} PER STEP',
    midiNoteMute: 'MIDI NOTE → MUTE',
    learnArmedStatus: 'MIDI LEARN — PLAY A NOTE OR MOVE A CC',
    learnArmedToast: 'MIDI LEARN ARMED — TOUCH THE CONTROLLER',
    midiAssigned: 'MIDI ASSIGNED',

    presets: 'PRESETS',
    pattern: 'PATTERN',
    damage: 'DAMAGE',
    patternPresetSet: 'PATTERN — {name}',
    damagePresetSet: 'DAMAGE PRESET — {name}',
    take: 'TAKE',
    length: 'LENGTH',
    rec30: '30 SEC',
    rec60: '60 SEC',
    recFree: 'FREE (STOP MANUALLY)',
    noTake: 'NO TAKE YET — PRESS REC AND PLAY.',
    playTake: '▶ TAKE',
    stopTake: '■ TAKE',
    session: 'SESSION',
    export: 'EXPORT',
    import: 'IMPORT',

    partSub_kick: 'LOW END',
    partSub_snare: 'ACCENT',
    partSub_hat: 'CYMBAL',
    partSub_ghost: 'VELOCITY',
    onWord: 'ON',
    offWord: 'OFF',
    state_on: 'on',
    state_mute: 'mute',
    state_rev: 'reverse',
    state_stut: 'stutter',
    cellAria: '{part} step {step}, {state}',

    focusIs: 'FOCUS {label}',
    posReadout: 'BAR {bar} · BEAT {beat} · STEP {step}',
    tapeDown: 'TAPE STOP',
    tapeUp: 'REWINDING',

    rolling: 'ROLLING · {bpm} BPM',
    stopped: 'STOPPED',
    engineReady: 'ENGINE READY — PRESS START',
    recordingStatus: 'RECORDING — PLAY THE DAMAGE',
    takeReady: 'TAKE {n} READY',
    takeCaptured: 'TAKE {n} CAPTURED',
    takeInfo: '<b>TAKE {n}</b> · {dur}s · {sr} KHZ · PEAK {peak}%FS',
    takeInfoBlob: '<b>TAKE {n}</b> · {dur}s · SPOOL FORMAT',
    engineNotReady: 'ENGINE NOT READY',
    takeBrowserPreview: 'TAKE PREVIEWS IN YOUR BROWSER — DOWNLOAD FOR AUDIO',
    takeSaved: 'TAKE SAVED',
    wavEncoding: 'ENCODING WAV…',
    wavSavedToast: 'WAV SAVED · PEAK {peak}%FS',
    wavReady: 'WAV READY — {mb} MB',
    wavFailed: 'WAV ENCODE FAILED IN THIS BROWSER',

    shareCopied: 'SHARE LINK COPIED — SESSION IS IN THE URL',
    shareInBar: 'LINK IS IN THE ADDRESS BAR',
    sessionEncoded: 'SESSION ENCODED IN URL HASH',
    savedToast: 'SESSION SAVED IN THIS BROWSER',
    savedAt: 'SAVED · {time}',
    exportedToast: 'SESSION JSON DOWNLOADED',
    importedToast: 'SESSION IMPORTED',
    importedStatus: 'SESSION IMPORTED',
    importFailed: 'IMPORT FAILED — NOT AN AMEN SESSION',

    midiAlready: 'MIDI ALREADY CONNECTED',
    midiUnsupportedToast: 'WEB MIDI IS NOT AVAILABLE IN THIS BROWSER',
    midiDenied: 'MIDI ACCESS DENIED',
    midiConnected: 'MIDI CONNECTED{name}',
    midiNone: 'NO DEVICES',

    languageToast: 'LANGUAGE — ENGLISH',

    footLine1: 'AMEN / A BROWSER BREAKCORE INSTRUMENT',
    footLine2: 'SNAPSHOT 160 BPM · LOOP RAISED TO YOUR TEMPO',
    footCredit: 'CC0: “DAYVMEN WITH HIHAT” — APOPEXIA.MUSIC (FREESOUND #82508) · STEMS: DRUMSEP (MIT)',

    helpKeyboard: 'KEYBOARD',
    close: 'CLOSE',
    helpPlay: 'Play / stop',
    helpFocus: 'Focus kick / snare / hat / ghost / all parts',
    helpFlags: 'Mute · solo · reverse the focused part',
    helpArrows: 'Step the beat focus · ALT+←/→ tempo ±1',
    helpMacros: 'Hold: roll · reverse tail · stutter · tape stop · bitcrush · gate',
    helpClickDt: 'CLICK / DRAG CELLS',
    helpClick: 'Cycle ON → MUTE → REV → STUT and paint',
    helpFoot: 'MIDI: pads or notes 36–39 toggle part mutes, notes 40–45 are the six damage pads, CC 1–6 hold them too. Use MIDI LEARN in the FX panel to reassign.',
  },
  ja: {
    docTitle: 'AMEN — ベクター・ブレイク・インストゥルメント',
    language: '言語',
    overlaySub: 'ベクター・ブレイク・インストゥルメント · NO. 004',
    overlayLine: '1つのブレイク、4パート、やり直し不可。',
    loadingStems: 'ステム読込中…',
    loadingStem: 'ステムをデコード中 {n} / 4',
    readyLoaded: '準備完了 — 4ステム読込済み',
    startEngine: 'エンジン起動',
    reload: '再読込',
    headphones: 'ヘッドフォン推奨 · 音声はクリックで開始します',
    loadError: 'エラー — {msg} · HTTPサーバー経由で起動してください (npm start)',

    tempo: 'テンポ',
    swing: 'スウィング',
    loop: 'ループ',
    loop1: '1小節',
    loop2: '2小節',
    loop4: '4小節',
    loopSet: 'ループ {n}小節',
    master: 'マスター',
    tapTempo: 'タップテンポ → {bpm} BPM',
    playStopTitle: '再生 / 停止 (Space)',
    stopTitle: '停止',
    tapTitle: 'タップテンポ',
    recTitle: 'ワンテイク録音（マスター出力をキャプチャ）',
    shareTitle: 'このセッションの共有リンクをコピー',
    saveTitle: 'このセッションをブラウザに保存',
    midiTitle: 'MIDIコントローラを接続',
    helpTitle: 'キーボード・ヘルプ',

    share: '共有',
    save: '保存',
    midi: 'MIDI',
    midiDisconnected: 'MIDI未接続',
    midiUnsupported: 'WEB MIDI未対応',
    statusIdle: 'エンジン待機中',

    articulation: 'アーティキュレーション',
    gridSub: '16ステップ · 1小節 · クリックで循環 · ドラッグで塗布',
    legendOn: '● オン',
    legendMute: '✕ ミュート',
    legendRev: '← リバース',
    legendStut: '// スタッター',
    barTitle: '現在の小節',

    damageHold: 'ダメージ — 長押しで適用',
    macroNote: 'マクロはフォーカス中のパートに効きます。1–4でパート選択、0で全パート。',
    macroSub_roll: 'リトリガー ↑',
    macroSub_reverseTail: '逆再生',
    macroSub_stutter: 'リトリガー',
    macroSub_tapeStop: 'スローダウン',
    macroSub_bitcrush: '8ビット',
    macroSub_gate: 'チョップ',

    channel: 'チャンネル',
    allParts: '全パート',
    masterCrush: 'マスター・クラッシュ',
    fxAllNote: 'マクロは全パートに効きます。1–4キーかレーン名クリックでパートをフォーカスするとチャンネルを編集できます。',
    learn: '学習',
    wordMute: 'ミュート',
    wordSolo: 'ソロ',
    wordRev: 'リバース ←',
    gain: 'ゲイン',
    pan: 'パン',
    filterLp: 'フィルター · ローパス',
    filterHp: 'フィルター · ハイパス',
    filterType: 'タイプ',
    cutoff: 'カットオフ',
    drive: 'ドライブ',
    bitcrush: 'ビットクラッシュ',
    fxFilter: 'フィルター',
    fxDelay: 'ディレイ',
    fxReverb: 'リバーブ',
    fxChorus: 'コーラス',
    fxPhaser: 'フェイザー',
    delayTime: 'タイム',
    feedback: 'フィードバック',
    mix: 'ミックス',
    size: 'サイズ',
    rate: 'レート',
    midiLearnTitle: 'MIDI学習',
    randomize: '\u2684 ランダム生成',
    mutate: '変異',
    rush: 'ラッシュ',
    randFx: 'FXダイス',
    density: '密度',
    chaos: '混沌',
    throws: '自動スロー',
    phraseVar: 'フレーズ3+1',
    dicePart: '{part}をランダム化',
    randomizedAll: 'パターンをランダム化',
    randomizedPart: '{part}をランダム化',
    mutated: 'パターンを変異',
    rushApplied: 'ラッシュを適用',
    fxRandomized: 'FXをランダム化',
    stutterRate: 'スタッター・レート',
    perStep: '1ステップあたり 1/{n}',
    midiNoteMute: 'MIDIノート → ミュート',
    learnArmedStatus: 'MIDI学習 — ノートを弾くかCCを動かしてください',
    learnArmedToast: 'MIDI学習中 — コントローラを操作してください',
    midiAssigned: 'MIDIを割り当てました',

    presets: 'プリセット',
    pattern: 'パターン',
    damage: 'ダメージ',
    patternPresetSet: 'パターン — {name}',
    damagePresetSet: 'ダメージプリセット — {name}',
    take: 'テイク',
    length: '長さ',
    rec30: '30秒',
    rec60: '60秒',
    recFree: 'フリー（手動停止）',
    noTake: 'テイクはまだありません — RECを押して演奏してください。',
    playTake: '▶ テイク',
    stopTake: '■ テイク',
    session: 'セッション',
    export: 'エクスポート',
    import: 'インポート',

    partSub_kick: 'ロウエンド',
    partSub_snare: 'アクセント',
    partSub_hat: 'シンバル',
    partSub_ghost: 'ベロシティ',
    onWord: 'オン',
    offWord: 'オフ',
    state_on: 'オン',
    state_mute: 'ミュート',
    state_rev: 'リバース',
    state_stut: 'スタッター',
    cellAria: '{part} ステップ{step}、{state}',

    focusIs: 'フォーカス: {label}',
    posReadout: '小節 {bar} · 拍 {beat} · ステップ {step}',
    tapeDown: 'テープストップ',
    tapeUp: '巻戻し中',

    rolling: '再生中 · {bpm} BPM',
    stopped: '停止',
    engineReady: 'エンジン準備完了 — STARTを押してください',
    recordingStatus: '録音中 — ダメージを演奏してください',
    takeReady: 'テイク{n} 準備完了',
    takeCaptured: 'テイク{n} をキャプチャ',
    takeInfo: '<b>TAKE {n}</b> · {dur}秒 · {sr} KHZ · PEAK {peak}%FS',
    takeInfoBlob: '<b>TAKE {n}</b> · {dur}秒 · スプール形式',
    engineNotReady: 'エンジン未準備',
    takeBrowserPreview: 'テイクはブラウザでプレビューします — 音声はダウンロードで',
    takeSaved: 'テイクを保存しました',
    wavEncoding: 'WAVエンコード中…',
    wavSavedToast: 'WAVを保存 · PEAK {peak}%FS',
    wavReady: 'WAV準備完了 — {mb} MB',
    wavFailed: 'このブラウザではWAVエンコードに失敗しました',

    shareCopied: '共有リンクをコピーしました — セッションはURL内にあります',
    shareInBar: 'リンクはアドレスバーにあります',
    sessionEncoded: 'セッションをURLハッシュに埋め込みました',
    savedToast: 'セッションをブラウザに保存しました',
    savedAt: '保存済み · {time}',
    exportedToast: 'セッションJSONをダウンロードしました',
    importedToast: 'セッションをインポートしました',
    importedStatus: 'セッションをインポート',
    importFailed: 'インポート失敗 — AMENのセッションではありません',

    midiAlready: 'MIDIは接続済みです',
    midiUnsupportedToast: 'このブラウザではWeb MIDIが使えません',
    midiDenied: 'MIDIアクセスが拒否されました',
    midiConnected: 'MIDI接続済み{name}',
    midiNone: 'デバイスなし',

    languageToast: '言語 — 日本語',

    footLine1: 'AMEN / ブラウザ・ブレイクコア・インストゥルメント',
    footLine2: '原音160 BPM · ループはテンポに追従',
    footCredit: 'CC0: “DAYVMEN WITH HIHAT” — APOPEXIA.MUSIC (FREESOUND #82508) · ステム分離: DRUMSEP (MIT)',

    helpKeyboard: 'キーボード',
    close: '閉じる',
    helpPlay: '再生 / 停止',
    helpFocus: 'キック / スネア / ハット / ゴースト / 全パートにフォーカス',
    helpFlags: 'フォーカス中のパートをミュート · ソロ · リバース',
    helpArrows: 'フォーカスを移動 · ALT+←/→ テンポ±1',
    helpMacros: '長押し: ロール · リバーステイル · スタッター · テープストップ · ビットクラッシュ · ゲート',
    helpClickDt: 'セルをクリック / ドラッグ',
    helpClick: 'ON → MUTE → REV → STUT を循環、ドラッグで塗布',
    helpFoot: 'MIDI: ノート36–39でパートのミュート切替、ノート40–45とCC1–6で6種のダメージ（長押し）。FXパネルのMIDI学習で再割り当てできます。',
  },
};

function browserLang() {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (saved && SUPPORTED.includes(saved)) return saved;
  } catch { /* private mode */ }
  const nav = typeof navigator !== 'undefined' && navigator.language ? navigator.language.toLowerCase() : '';
  return nav.startsWith('ja') ? 'ja' : DEFAULT_LANG;
}

let current = browserLang();

export function getLang() {
  return current;
}

export function setLang(lang) {
  if (!SUPPORTED.includes(lang)) return current;
  current = lang;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, lang);
  } catch { /* ignore */ }
  if (typeof document !== 'undefined') document.documentElement.lang = lang === 'ja' ? 'ja' : 'en';
  return current;
}

export function t(key, params) {
  let s = (STRINGS[current] && STRINGS[current][key]) ?? STRINGS[DEFAULT_LANG][key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) s = s.replaceAll('{' + k + '}', String(v));
  }
  return s;
}

/** Apply the dictionary to static markup: [data-i18n], plus -title/-aria variants. */
export function applyI18n(root) {
  if (typeof document === 'undefined') return;
  const scope = root || document;
  scope.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  scope.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
  scope.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  document.title = t('docTitle');
}

export { STRINGS };
