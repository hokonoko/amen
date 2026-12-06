# AMEN

> アーメンを切るんじゃない。アーメンを分解して、鳴らす。

ブラウザでアーメンブレイクを **キック / スネア / ハット / ゴースト** の4パートに分解し、ループを演奏しながらミュート・リバース・FX・リトリガーで即興ブレイクコアを作るブラウザ楽器。

![AMEN implementation — vector break instrument](design/implementation-1440.png)

## 起動

```bash
npm start        # http://localhost:4173/
```

依存パッケージなし（Node ≥18 のみ）。`file://` では動きません（音源 `fetch`、AudioWorklet、Service Worker のため）。任意の静的サーバーでも可。

## 使い方

1. **START ENGINE** をクリック（ブラウザの自動再生制限のため、AudioContext は初回クリックで起動）。
2. **Space** で再生/停止。**1–4** でパート選択、**0** で全パート。
3. 波形レーンの **M / S / REV** はパート単位のミュート・ソロ・リバース。
4. **16ステップ・グリッド**：セルをクリックで `ON → MUTE → REV → STUT` を循環、ドラッグでペイント。
5. **DAMAGE パッド**（R / T / S / Y / B / G、押している間だけ有効）：Roll / Reverse Tail / Stutter / Tape Stop / Bitcrush / Gate。フォーカス中のパートに効く。
6. パートを選ぶと **CHANNEL** パネルで Gain / Pan / Filter(LP/HP) / Drive / Bitcrush / Stutter レートを変更。
7. **REC** でワンテイク録音（30秒 / 60秒 / フリー）→ **WAV** で16-bit WAVを書き出し。
8. グリッド上の生成ボタン：**ランダム生成**（密度／混沌つまみ付き、パート別ダイス付き）、**変異**（小変更）、**ラッシュ**（小節末のスネアラッシュ）、**FXダイス**（パートFXをランダム化）、**自動スロー**（小節ごとにランダムなマクロ発動）、**フレーズ3+1**（4小節目だけ変形する8小節プログラム）。
9. **SLICES** モード（ブレイク製造エディタ）：波形ストリップがそのままシーケンスで、スライスをドラッグして並べ替え（複数選択時はグループ移動）、右上×／右クリック／Mキーでミュート、端をドラッグしてトリム（16分グリッドへスナップ、ズーム調整可）、クリックで試聴。上部バーの再生／停止（Space含む）で組み立てた順序をループ再生し、マスターFXとマクロ（Roll/Stutterは選択スライスをリトリガー）も共通で効きます。順序プリセット（ORIGINAL／REVERSE／PAIR SWAP／INTERLEAVE／ROTATE）、RANDOM ORDER、MUTATE ORDER、RANDOM MUTES、複製／削除、Undo/Redo（Ctrl+Z/Y）、しきい値ベースの AUTO SLICE（結果はグリッドにスナップ）、スライス別ピッチ（±12半音）／リバースが可能。キーボード（1–8,Q/W/E/U/I/O等＝順序位置、M=ミュート、Delete=削除、Ctrl+D=複製）／MIDIノート36–51でも演奏可。順序・ミュート・トリム・FXはすべて保存／共有されます。
10. **SHARE** でセッション（BPM・パターン・マクロ・パート設定）をURLに埋め込みコピー。**SAVE** でブラウザに自動保存。
9. MIDIコントローラは **MIDI** から接続（ノート36–39=パートミュート、40–45=CC1–6=ダメージパッド。LEARNで再割り当て可）。

テンポは120–300 BPM＋タップテンポ、Swing 0–60%（偶数ステップを遅らせ、全ステップをスライス再生に切替）、ループは1/2/4小節。原音（160 BPM）の4小節をループし、BPMは再生レートで追従します。

## Status

- [x] 音源選定（CC0）
- [x] DrumSep v1 で4生ステムに分離
- [x] スネアを accent / ghost に分割
- [x] 4パート + toms を 24-bit WAV で出力
- [x] 仕様書 `docs/SPEC.md`
- [x] UIデザイン（ベクター・オシロスコープ型。旧案 `docs/UI_SPEC.md` / `design/mockup.html` は履歴）
- [x] 4パート・ループプレイヤー（Mute/Solo/Reverse、5msランプでクリック回避）
- [x] 16ステップ / マクロ（Roll, Reverse Tail, Stutter, Tape Stop, Bitcrush, Gate）
- [x] パート別 Filter / Drive / Bitcrush / Pan / Gain
- [x] 録音 / WAV書き出し / 共有リンク / localStorage保存 / JSON入出力
- [x] キーボード / Web MIDI / タッチ操作、モバイルレイアウト
- [x] Service Worker によるオフラインキャッシュ
- [x] パターン生成（ランダム密度／混沌、変異、ラッシュ、パート別ダイス）＋スタイルプリセット（Roller 2-Step / Suck-Back / Snare Rush / Darkside 94）
- [x] 自動スロー（ランダムマクロ発動）とフレーズ3+1変形
- [x] マスターFXバス（Filter / Drive / Bitcrush / Delay / Reverb / Chorus / Phaser）
- [ ] 追加キット（DayvFunk / JapanYoshi 等）
- [ ] 元WAVでの再分離（現在はプレビューMP3由来）

## テスト

```bash
npm test             # セッション単体テスト + オフライン描画テスト
npm run test:offline # 描画テストのみ（要: Python + Playwright）
```

描画テストは `OfflineAudioContext` でセッションを再レンダリングし、4パートの位相一致（オンセット ±数ms）、リバース／ロール／テープストップ／スウィングの動作、NaN・クリッピング無し、フレーム数一致を検証します。

## 音源

`assets/audio/amen138/stems/`

| File | Role |
|---|---|
| `kick.wav` | キック |
| `snare.wav` | アクセント・スネア |
| `hat.wav` | ハイハット / シンバル |
| `ghost.wav` | ゴースト・スネア |
| `toms.wav` | おまけ（ほぼブリード） |

- Source: **Amen Break (Original, 138 BPM, E minor)** — ユーザー提供のWAV（6.967秒・44.1kHz/16bit/mono）。権利状態は未検証のため `assets/audio/amen138/SOURCE.md` を参照。
- Separation: **DrumSep v1** (`49469ca8`) by Iñaki Goyeneche, **MIT**（`scripts/build_stems.py` で再生成可）
- 44.1 kHz / stereo / 24-bit（ループ使用部は4小節 = 6.9565秒）

## 構成

```text
index.html               画面エントリ
src/
  app.js                 UI・スコープ描画・入力・録音/共有の結線
  engine.js              オーディオエンジン（トランスポート、ステップ、マクロ、テープ）
  session.js             セッションモデル、プリセット、共有リンク・コーデック
  wav.js                 WAVエンコーダ（Blob Worker）
  styles.css             デザイン
  worklets/              bitcrush / recorder / tap (AudioWorklet)
sw.js                    オフラインキャッシュ
scripts/serve.mjs        開発用静的サーバー（依存なし）
tests/                   テスト
```

## 仕様書

`docs/SPEC.md` — コンセプト、4パートの定義、16ステップ・アーティキュレーション、演奏マクロ、オーディオ設計、実装フェーズ、受け入れ基準、再現手順。

## License

- Audio: CC0 1.0 (see `SOURCE.md`)
- Code / spec: TBD
