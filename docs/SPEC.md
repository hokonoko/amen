# AMEN — ブラウザ・ブレイクコア・インストゥルメント 仕様書

- Version: 0.1
- Date: 2026-12-04
- Status: Implemented v0.1（2026-12-06）— Phase 1〜3をブラウザ実装済み。`npm start` で起動、`npm test` で検証（セッション・コーデック単体テスト＋OfflineAudioContext描画テスト：パート位相±数ms、リバース／ロール／テープストップ／スウィングの動作、NaNなし、フレーム数一致）。
- 実装上の決定: ループは原音の4小節（160 BPMネイティブ）を切り出し、BPMは `playbackRate` で追従。16ステップは1小節側のパターンを各小節で繰り返し再生。UIは当初のWhite Label案から離れ、ベクター・オシロスコープ型ダークUIを採用（`docs/UI_SPEC.md` は履歴として保持）。
- 既知の制限: 入力はプレビューMP3由来（要・元WAV差し替え再分離）。スウィング時は全ステップがスライス再生になる。自動再生制限のため起動は初回クリックから。
- Working title: AMEN
- 対象: ブラウザでアーメンブレイクを4パートに分解し、ループを演奏しながら即興ブレイクコアを作るツール

---

## 1. 概要

アーメンブレイクを **キック / スネア / ハット / ゴースト** の4パートに分解し、再生中のループに対してパート単位のミュート、リバース、エフェクト、リトリガーを即興で叩き込めるブラウザ楽器。

一般的なアーメン・スライサーは「16個のスライスをグリッドに並べる」ものが多い。本作はそこをあえて外し、**「アーメンを切って並べる」のではなく「アーメンをパートごとに演奏する」** ことにフォーカスする。

### 1.1 一文で言うと

> アーメンを切るんじゃない。アーメンを分解して、鳴らす。

### 1.2 体験の核

1. ページを開くと、アーメン系のブレイクが4パートで鳴っている。
2. キック / スネア / ハット / ゴーストのミュートを指で抜き差しする。
3. スネアだけリバース、ゴーストだけスタッター、ハットだけビットクラッシュ、などをリアルタイムにかける。
4. Roll / Reverse Tail / Stutter / Tape Stop のマクロを押して壊す。
5. 30〜60秒のワンテイクを録音し、WAVで書き出すか共有リンクをコピーする。

### 1.3 既存ツールとの差別化

| 既存 | 強み | 本作との違い |
|---|---|---|
| Jungle Tool | 30+ブレイク、16x16グリッド | 本作は1ブレイクを4パートに分解し、パート単位で演奏する |
| Amen Splicer | 16スライス×16ステップ、Mutate | 本作はスライスではなくパートのミュート / リバース / FX |
| breakcore.io | タイムライン型アレンジャー | 本作はタイムラインではなく演奏楽器 |
| KAOSBRK | 生成レシピ、ライブMIDI | 本作は手で壊す操作感 |
| Strudel | ライブコーディング | 本作はコード不要、パッド / キーボード / MIDI |

**ポジショニング:** 「Amen Splicerの上位互換」ではなく、「アーメンのパート・インストゥルメント」。

---

## 2. ターゲットとユースケース

### 2.1 ターゲット

- ブレイクコア / ジャングル / DnB / IDM の制作・ライブ勢
- アーメン好きの hobbyist、配信者、SNSで短い音ネタを作る人
- コードを書かずに、手でグリッチを演奏したい人
- MIDIコントローラ / キーボードでパッド演奏したい人

### 2.2 ユースケース

- **30秒ドリル:** 開いて、適当にミュートとマクロを叩いて、録って、共有。
- **ライブ:** 4パートをキーボードにマップし、トラックの上で即興。
- **制作の種:** 気に入ったパターンをWAVで書き出してDAWに持ち込む。
- **配信:** 画面を見せながら、パートを抜き差しするパフォーマンス。

---

## 3. 音源アセット（分離済み）

### 3.1 収録場所

`assets/audio/amen_dayvmen_hihat/`

```text
assets/audio/amen_dayvmen_hihat/
  source/
    dayvmen_hihat_preview.mp3   # Freesound HQ preview (~192 kbps)
  raw_drumsep/
    bombo.wav                   # DrumSep kick
    redoblante.wav              # DrumSep snare
    platillos.wav               # DrumSep cymbals
    toms.wav                    # DrumSep toms
  stems/
    kick.wav                    # 4-part performance stem
    snare.wav                   # accented snares
    hat.wav                     # high-passed cymbals / hats
    ghost.wav                   # low-velocity snares
    toms.wav                    # optional extra
    stems.json                  # metadata
```

### 3.2 ライセンス / 出典

- **Title:** Dayvmen with Hihat
- **Artist:** apoplexia.music
- **Source:** Freesound #82508
- **URL:** https://freesound.org/people/apoplexia.music/sounds/82508/
- **License:** CC0 1.0（パブリックドメイン献呈）
- **CC0 quote:** "You can copy, modify, distribute and perform the sound, even for commercial purposes, all without the need of asking permission to the author."
- **Original:** 44.1 kHz / 16-bit / stereo / 7.875 s / 約1.3 MB WAV（Freesoundの無料アカウントでDL）
- **現在の入力:** FreesoundのHQプレビューMP3（約192 kbps）。**リリース前に必ずWAVへ差し替えて再実行すること。**

クレジット表記（任意だが推奨）:

```text
Amen break: "Dayvmen with Hihat" by apoplexia.music (Freesound #82508), CC0.
Stem separation: DrumSep by Iñaki Goyeneche (MIT).
```

### 3.3 分離モデル

- **Model:** DrumSep v1（signature `49469ca8`）
- **Author:** Iñaki Goyeneche
- **Repo:** https://github.com/inagoy/drumsep
- **License:** MIT
- **Raw output:** bombo / redoblante / platillos / toms
- **Alignment:** -1105 samples（約25.06 ms）をステム先頭からトリム
- **Reconstruction residual:** -30.36 dB（元音源との差分）
- **Sample rate:** 44.1 kHz / stereo / 24-bit WAV
- **Duration:** 7.875011 s / 347,288 samples

### 3.4 最終4ステム

| Part | File | 役割 | Peak | RMS |
|---|---|---|---|---|
| Kick | `kick.wav` | アーメンのキック | -0.09 dBFS | -20.09 dBFS |
| Snare | `snare.wav` | アクセントのあるスネア | -0.09 dBFS | -27.31 dBFS |
| Hat | `hat.wav` | ハイハット / シンバル（200 Hz HPF） | -13.39 dBFS | -33.62 dBFS |
| Ghost | `ghost.wav` | ゴーストスネア（低ベロシティ） | -16.03 dBFS | -42.57 dBFS |
| Toms | `toms.wav` | おまけ / ほぼブリード | -32.49 dBFS | -56.53 dBFS |

**注意:** レベルは元ミックスのバランスを維持している。ゴーストはかなり小さいので、ソロ時はアプリ側で+12〜18 dB程度（リミッター前提）のソロ・ゲインをかけると聴きやすい。

### 3.5 ゴースト分離の仕様

- **Method:** スネアステムのオンセット検出 → オンセット前の谷（valley）から次の谷までを1ヒットの領域とする → 領域のピークで accent / ghost を分類。
- **Threshold:** -16.0 dBFS
- **Floor:** -40.0 dBFS（それ以下はノイズとして無視）
- **Mask smoothing:** 2 ms
- **Result:** 10 accents / 12 ghosts
- **Why valley-to-valley:** 固定ウィンドウだと次のアクセントのアタックがゴースト側に漏れ、ゴーストに大きなクリックが入るため。
- **Metadata:** `stems.json` の `snare_split.events` に全オンセットの時刻 / ピーク / 分類を記録。

### 3.6 既知の制限

- 入力が**プレビューMP3**なので、高域の情報とダイナミクスはWAVより劣る。製品版はWAVで再分離する。
- 元ブレイクは末尾にテール / フェードがある。ループ用にトリム / クロスフェードが必要。
- `toms.wav` はほぼブリード（-56 dBFS）。4パートUIでは使わない。
- ゴースト分離はヒューリスティック。キットを変えたらしきい値の再調整が必要。
- CC0は**録音物**に対するもの。アーメンのパターン（作曲）の権利は別に残る可能性がある。商用リリース時は法務確認と、必要なら録り下ろしを検討する。

---

## 4. 機能要件

### 4.1 トランスポート

- Play / Stop（Space）
- BPM: 120〜300（初期値 180）
- Swing: 0〜60%
- Loop: 4小節 / 2小節 / 1小節
- Tap tempo
- マスターゲイン / リミッター
- 再生位置の表示（小節 / 拍 / ステップ）

### 4.2 パート・ミキサー

4パート（Kick / Snare / Hat / Ghost）それぞれに:

- Mute / Solo
- Gain（-inf〜+12 dB）
- Pan（L/R）
- Reverse（プリ計算した逆再生バッファに切り替え）
- Filter（LP/HP、カットオフ）
- Drive（Waveshaper）
- Bitcrush（ビット深度 / サンプルレート削減）
- Stutter（1/16, 1/32, 1/64 のゲート / リトリガー）
- Send（任意: リバーブ / ディレイ。MVPでは省略可）

**UI:** 各パートの波形レーンに M / S / Rev ボタンを置く。波形はステムごとに色分け。

### 4.3 16ステップ・アーティキュレーション・グリッド

- 4パート × 16ステップ。
- 各セルは「どのスライスを鳴らすか」ではなく、**そのパートをどう鳴らすか** を選ぶ。
- セル状態: `ON → MUTE → REV → STUT → ON` の4状態をクリックで循環。
- ベロシティ / プロバビリティはMVPでは固定。Phase 2以降で追加。
- グリッドOFF時は「フリーモード」: ループが鳴り続け、ミュート / マクロだけで演奏。

**差別化:** 既存のスライス・シーケンサーではなく、**パート・アーティキュレーション・シーケンサー**。

### 4.4 パフォーマンス・マクロ

キーボード / MIDI / タッチで押している間だけ効くマクロ。

| Macro | 動作 | 既定キー |
|---|---|---|
| Roll | 現在のパートを加速リトリガー（1/16 → 1/32 → 1/64） | R |
| Reverse Tail | 現在のパートの末尾を逆再生で差し込む | T |
| Stutter | 現在のパートをゲート / リトリガー | S |
| Tape Stop | マスターの再生速度を0まで落とす | Y |
| Bitcrush | マスター / 選択パートをビットクラッシュ | B |
| Gate | 選択パートを16分 / 32分でゲート | G |

- 押している間だけ適用、離すと元に戻る（Tape Stopは除く）。
- マクロはパート選択と組み合わせる（例: Snare + Reverse Tail）。
- MIDI CC / Noteにマップ可能。

### 4.5 録音 / 書き出し / 共有

- ワンテイク録音（30秒 / 60秒 / 手動Stop）
- WAV書き出し（44.1 kHz / 16-bit or 24-bit / stereo）
- 共有リンク: セッション状態（BPM、パターン、マクロ、パート設定）をURLに圧縮して埋め込む。音源は同梱アセットなのでアップロード不要。
- プロジェクト保存 / 読み込み（JSON / localStorage / IndexedDB）
- 録音中のレベルメーター / クリップ表示

### 4.6 入力

- キーボード（Space, M, S, R, T, Y, B, G, 1-4でパート選択）
- Web MIDI（Note / CC）
- タッチ（パッド / レーン）
- マウス（波形のドラッグでミュート / リバース）

### 4.7 プリセット

- パターン・プリセット: Straight / Chop / Roll-out / Ghosts / Stutter / Half-time / Breakcore
- キット・プリセット: Dayvmen Hihat（収録済み）、DayvFunk（将来）、JapanYoshi（将来）
- マクロ・プリセット: Subtle / Warehouse / Gabber / IDM
- ユーザー保存

### 4.8 ビジュアル

- 4本の波形レーン（Kick / Snare / Hat / Ghost）
- 再生ヘッドが全レーンを横切る
- ミュート中はレーンが暗くなる / 波形がグレーになる
- リバース中は波形が左右反転、またはインジケータ表示
- ステップグリッドは4×16、状態を色で区別（ON=白、MUTE=暗、REV=シアン、STUT=マゼンタ）
- マクロパッドは押下状態が光る
- レベルメーター / 録音タイマー

---

## 5. 非機能要件

- **レイテンシ:** 体感20 ms以下。スケジューラのルックアヘッドは100 ms、interval 25 ms。
- **同期:** 4ステムは同一トランスポートから `AudioBufferSourceNode.start(when)` でサンプル精度起動。±1 ms以内。
- **クリックノイズ:** ミュート / ソロ / リバース切替は5 msのゲインランプ。ステム末尾は2 msフェード。
- **CPU:** 4ステム + 軽量FXで、2020年以降のノートPCの30%以下。
- **UI:** 60 fps。波形はCanvas / OffscreenCanvas。
- **対応ブラウザ:** Chrome / Edge（主）、Safari（副）、Firefox（ベストエフォート）。
- **モバイル:** iOSは最初のタップでAudioContextをunlock。タッチターゲット44px以上。
- **オフライン:** Service Workerで音源とアプリをキャッシュ。外部通信なしで動作。
- **アクセシビリティ:** キーボード操作、`prefers-reduced-motion`、十分なコントラスト。
- **ファイルサイズ:** 4ステムで約8.3 MB、toms込みで約10.4 MB。アプリ込みで12 MB以下を目標（WAV 24-bit / 44.1 kHz）。

---

## 6. 画面構成

> UIの詳細（色、書体、テクスチャ、コンポーネント、モーション、アクセシビリティ）は `docs/UI_SPEC.md` を参照。モックアップは `design/mockup.html` / `design/mockup.png`。

```text
┌──────────────────────────────────────────────────────────────┐
│ AMEN   [▶] 180 BPM  Swing 0%  Loop 4 bars   [● REC] [Share] │
├──────────────────────────────────────────────────────────────┤
│ KICK   ▓▓▓▓░░▓▓▓▓░░▓▓▓▓░░▓▓▓▓░░   [M] [S] [Rev] [FX]        │
│ SNARE  ░░▓▓░░▓▓░░▓▓░░▓▓░░▓▓░░▓▓   [M] [S] [Rev] [FX]        │
│ HAT    ░░░░░░░░░░░░░░░░░░░░░░░░   [M] [S] [Rev] [FX]        │
│ GHOST  ░░░▓░░░░░▓░░░░▓░░░░░▓░░░   [M] [S] [Rev] [FX]        │
├──────────────────────────────────────────────────────────────┤
│ STEP   [ON][ON][MU][ON][ON][RV][ON][ST] ... (4 x 16)         │
├──────────────────────────────────────────────────────────────┤
│ MACRO  [ROLL] [REV TAIL] [STUTTER] [TAPE STOP] [BITCRUSH]    │
└──────────────────────────────────────────────────────────────┘
```

### 6.1 操作フロー

1. 画面を開く → 自動でループ開始（ブラウザの自動再生制限に注意。初回タップで開始）。
2. パートのM / Sをクリック、またはキーボード1-4でパート選択 → M / S。
3. ステップセルをクリックして `ON / MUTE / REV / STUT` を循環。
4. マクロパッドを押している間だけ効果。離すと戻る。
5. REC → 演奏 → STOP → WAV / 共有リンク。

---

## 7. データモデル

```json
{
  "version": 1,
  "kit": "amen_dayvmen_hihat",
  "bpm": 180,
  "swing": 0.0,
  "loopBars": 4,
  "parts": {
    "kick":  { "mute": false, "solo": false, "gainDb": 0, "pan": 0, "reverse": false, "filter": 1.0, "drive": 0.0, "bitcrush": 0.0 },
    "snare": { "mute": false, "solo": false, "gainDb": 0, "pan": 0, "reverse": false, "filter": 1.0, "drive": 0.0, "bitcrush": 0.0 },
    "hat":   { "mute": false, "solo": false, "gainDb": 10, "pan": 0, "reverse": false, "filter": 1.0, "drive": 0.0, "bitcrush": 0.0 },
    "ghost": { "mute": false, "solo": false, "gainDb": 12, "pan": 0, "reverse": false, "filter": 1.0, "drive": 0.0, "bitcrush": 0.0 }
  },
  "pattern": {
    "kick":  ["on","on","mute","on","on","on","mute","on","on","on","mute","on","on","on","mute","on"],
    "snare": ["on","mute","on","mute","on","mute","on","mute","on","mute","on","mute","on","mute","on","mute"],
    "hat":   ["on","on","on","on","on","on","on","on","on","on","on","on","on","on","on","on"],
    "ghost": ["on","mute","on","on","mute","on","on","mute","on","on","mute","on","on","mute","on","on"]
  },
  "macro": {
    "roll": 0, "reverseTail": 0, "stutter": 0, "tapeStop": 0, "bitcrush": 0
  },
  "recording": { "duration": 30, "format": "wav" },
  "gen": { "density": 0.6, "chaos": 0.35, "throws": false, "throwAmount": 0.5, "phrase": false, "phraseAmt": 0.6 },
  "masterFx": { "filterOn": false, "filterType": "lp", "filter": 1.0, "driveOn": false, "drive": 0.5, "crushOn": false, "crush": 0.8,
                "delay": { "on": false, "div": 1, "fb": 0.35, "mix": 0.3 }, "reverb": { "on": false, "size": 1.8, "mix": 0.3 },
                "chorus": { "on": false, "rate": 0.4, "mix": 0.4 }, "phaser": { "on": false, "rate": 0.25, "mix": 0.5 } }
}
```

**注:** パターンのセル状態は `on / mute / rev / stut` の4状態。`ghost` パートはゴースト専用ステムを鳴らす。

---

## 8. オーディオ設計

### 8.1 グラフ

```text
AudioBufferSource (kick)   → Gain → Pan → Filter → Drive → Bitcrush → Bus ─┐
AudioBufferSource (snare)  → Gain → Pan → Filter → Drive → Bitcrush → Bus ─┤
AudioBufferSource (hat)    → Gain → Pan → Filter → Drive → Bitcrush → Bus ─┼→ Master Limiter → Destination
AudioBufferSource (ghost)  → Gain → Pan → Filter → Drive → Bitcrush → Bus ─┤                    └→ Recorder
                                                                             │
Macro / Scheduler ───────────────────────────────────────────────────────────┘
```

### 8.2 再生

- 4つの `AudioBuffer` をデコードして保持。
- 共有トランスポート: `audioContext.currentTime` を基準に、ループ先頭を `start(when)` でスケジュール。
- ループ長: 4小節。ソースは7.875秒（原音テンポ約122 BPM相当）。BPM変更時は `playbackRate` で追従し、4小節が現在のBPMの長さになるようにする。
- シーク / ループ切替時は、全パートを同じ `when` で再起動し、位相を揃える。
- **リバース:** 各ステムの逆再生バッファを事前生成。`reverse` 状態のステップでは逆再生バッファの該当区間を鳴らす。
- **スタッター:** 現在のパートの直近の音を 1/16 / 1/32 / 1/64 で再トリガー。ゲインエンベロープでクリックを防ぐ。
- **テープストップ:** マスターの `playbackRate` を 1 → 0 にランプ（200〜800 ms）。または `AudioBufferSourceNode.detune` でピッチを落とす。
- **ロール:** 現在のパートを加速リトリガー。レートは 1/8 → 1/16 → 1/32 → 1/64。

### 8.3 録音

- **リアルタイム録音:** `MediaStreamAudioDestinationNode` + `MediaRecorder`（WebM/Opus）で即時録音。
- **WAV書き出し:** `AudioWorklet` でPCMをキャプチャし、WorkerでWAVヘッダを付与。または `OfflineAudioContext` でセッション状態を再レンダリング。
- **共有リンク:** セッションJSONを `lz-string` などで圧縮し、URLハッシュに埋め込む。音源は同梱なのでアップロード不要。

### 8.4 パフォーマンス

- スケジューラ: `setInterval` 25 ms、ルックアヘッド100 ms。
- UIと音声を分離。波形描画は `requestAnimationFrame` + OffscreenCanvas。
- 4ステム + 軽量FXでCPU 30%以下。重いFXはAudioWorkletに逃がす。

---

## 9. 実装フェーズ

### Phase 0 — 音源パイプライン（完了）
- Apoplexia Dayvmen のCC0音源を入手。
- DrumSep v1で4生ステムに分離。
- スネアを accent / ghost に分割。
- 4パート + toms を `assets/audio/amen_dayvmen_hihat/stems/` に出力。
- `stems.json` にメタデータを記録。

### Phase 1 — 4パート・ループプレイヤー（1〜2日）
- 4ステムの再生 / 停止。
- BPM / マスターゲイン。
- Mute / Solo / Reverse。
- 波形レーン + 再生ヘッド。
- クリックノイズのないゲインランプ。

### Phase 2 — ステップ / マクロ（3〜5日）
- 4×16アーティキュレーション・グリッド。
- Roll / Reverse Tail / Stutter / Tape Stop / Bitcrush。
- パート別 Filter / Drive / Bitcrush。
- キーボード / MIDIマッピング。

### Phase 3 — 録音 / 共有（2〜3日）
- ワンテイク録音。
- WAV書き出し。
- 共有リンク / プロジェクト保存。
- プリセット。

### Phase 4 — 拡張（3〜5日）
- タッチ / モバイル最適化。
- 追加キット（DayvFunk / JapanYoshi / 自作）。
- 変拍子 / ポリメーター。
- ビジュアル / シェア画像。

---

## 10. 受け入れ基準

- [ ] 4ステムがトランスポート開始から±1 ms以内に鳴る。
- [ ] Mute / Solo / Reverse の切替でクリックノイズが出ない。
- [ ] 再生中にリバースを切り替えてもトランスポートが止まらない。
- [ ] 16ステップが120〜300 BPMで同期する。
- [ ] WAV書き出しの長さがテイクと一致し、ドロップアウトがない。
- [ ] 2020年以降のノートPCで60 fps、CPU 30%以下。
- [ ] Chrome / Edge / Safariで動作。iOSは初回タップで音が出る。
- [ ] 共有リンクから同じセッションが復元できる。
- [ ] キーボードだけで一通り演奏できる。

---

## 11. リスク / 未決事項

| リスク | 対応 |
|---|---|
| 入力がプレビューMP3 | 製品版はFreesoundのWAVに差し替え、DrumSepを再実行 |
| アーメンの作曲権 | CC0は録音物のみ。商用は法務確認、DayvFunk / 録り下ろしを検討 |
| ゴースト分離の精度 | しきい値 -16 dB をキットごとに調整。必要なら手動ラベル |
| ブラウザ音声の遅延 / グリッチ | AudioWorklet、ルックアヘッド、Safariのunlock対応 |
| 名前 / ドメイン | `breakcore.io` は販売中。別名を検討 |
| 4ステムのレベル差 | ゴーストはソロ時に+12〜18 dB。マスターはリミッター |
| モバイルの画面サイズ | 4レーン + グリッド + マクロの縦スクロール / タブ切替 |

### 未決事項

- ゴーストを独立パートにするか、スネアのベロシティ層にするか。
- 16ステップを4小節のどの位置に割り当てるか（1ステップ=16分？）。
- ループ長を4小節固定にするか、1/2/4小節から選ぶか。
- 録音をリアルタイムWAVにするか、OfflineAudioContextで再レンダリングするか。
- 共有リンクに音源を含めるか（同梱アセット前提なら不要）。
- 追加キットをCC0で揃えるか、録り下ろしにするか。

---

## 12. 再現手順

### 12.1 元WAVを入手

1. https://freesound.org/people/apoplexia.music/sounds/82508/ を開く。
2. 無料アカウントでログインし、WAVをダウンロード。
3. `assets/audio/amen_dayvmen_hihat/source/` に置く。

### 12.2 DrumSepで再分離

```bash
python -m demucs \
  --repo model \
  -n 49469ca8 \
  -o out \
  -d cpu \
  --int24 \
  "assets/audio/amen_dayvmen_hihat/source/dayvmen_hihat.wav"
```

`model/49469ca8.th` は `gdown 1-Dm666ScPkg8Gt2-lK3Ua0xOudWHZBGC` で取得。

### 12.3 4ステムを構築

```bash
python scripts/build_stems.py \
  --source "assets/audio/amen_dayvmen_hihat/source/dayvmen_hihat.wav" \
  --raw "assets/audio/amen_dayvmen_hihat/raw_drumsep" \
  --out "assets/audio/amen_dayvmen_hihat/stems" \
  --title "Dayvmen with Hihat" \
  --artist "apoplexia.music" \
  --license "CC0" \
  --source-url "https://freesound.org/people/apoplexia.music/sounds/82508/" \
  --with-toms
```

### 12.4 確認

- `stems.json` の `alignment_lag_samples` / `reconstruction_residual_db` を確認。
- 4ステムの合計が元音源と概ね一致するか（残差 -30 dB以下）。
- ゴーストにアクセントのクリックが入っていないか（ピークが -16 dBFS以下）。
- ループ先頭 / 末尾のクリックがないか。

---

## 13. ファイル構成

```text
amen/
  assets/
    audio/
      amen_dayvmen_hihat/
        source/
          dayvmen_hihat_preview.mp3
        raw_drumsep/
          bombo.wav
          redoblante.wav
          platillos.wav
          toms.wav
        stems/
          kick.wav
          snare.wav
          hat.wav
          ghost.wav
          toms.wav
          stems.json
          *_wave.png
  design/
    mockup.html
    mockup.png
    waves/
      kick.png
      snare.png
      hat.png
      ghost.png
  docs/
    SPEC.md
    UI_SPEC.md
  scripts/
    build_stems.py
    render_waveforms.py
```

---

## 14. 参考リンク

- Apoplexia — Dayvmen with Hihat（CC0）: https://freesound.org/people/apoplexia.music/sounds/82508/
- Apoplexia — Dayvmen with Ride（CC0）: https://freesound.org/people/apoplexia.music/sounds/82509/
- Apoplexia — DayvFunk with Hihat（CC0）: https://freesound.org/people/apoplexia.music/sounds/82506/
- JapanYoshiTheGamer — Amen Break: No Copyright Remake（CC0）: https://freesound.org/people/JapanYoshiTheGamer/sounds/576561/
- DrumSep（MIT）: https://github.com/inagoy/drumsep
- DrumSep ONNX（MIT）: https://huggingface.co/gridshiftstudio/drumsep-onnx
- Lennartgreen（CC0 drums / Fiverr）: https://freesound.org/people/lennartgreen/ / https://www.fiverr.com/sellers/lennartgreen/
- breakcore.io（ドメイン販売中）: https://breakcore.io/studio

---

## 15. 付録: 用語

- **Part:** キック / スネア / ハット / ゴーストの4つ。
- **Accent:** 通常の強さで鳴るスネア。
- **Ghost:** ベロシティの低いスネア。グルーヴの「隙間」を作る。
- **Articulation:** `ON / MUTE / REV / STUT` のセル状態。
- **Macro:** 押している間だけ効く演奏効果。
- **One-take:** 録音を止めずに一発で録るテイク。