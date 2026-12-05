# AMEN — UI Design Specification

- Version: 0.1
- Date: 2026-12-04
- Status: **Superseded (2026-12-06)** — the implementation deliberately departs from this direction. The shipped UI is a dark vector-oscilloscope instrument (see `src/styles.css`); this document remains as the historical "White Label / Side A" exploration.
- Previous status: Direction locked (White Label / Side A)
- Mockup: `design/mockup.html` / `design/mockup.png`
- Related: `docs/SPEC.md`（プロダクト仕様）

![AMEN — White Label / Side A](../design/mockup.png)

---

## 1. コンセプト

**WHITE LABEL / SIDE A**

アプリは「ブートレッグ12インチの白ラベル・スリーブ」として振る舞う。ニュースプリントに印刷され、コピー機で増殖し、誰かが手でテープを貼り、スタンプを押し、パンチカードに穴を開けたようなUI。

アーメンブレイクの歴史（1969年のソウル → ヒップホップのサンプリング → ジャングル / ブレイクコアのフライヤー文化）を、**紙・インク・コピー機・スタンプ** の物質感で表現する。暗いネオンやガラスのダッシュボードではなく、**印刷物として成立する画面** を目指す。

### 1.1 一文で言うと

> A xeroxed white-label sleeve that behaves like a sampler.

### 1.2 ムード

- 1994年のジャングル / ブレイクコアのフライヤー
- 白ラベルのブートレッグ12インチ
- 図書館のカード目録 / パンチカード
- テスト印刷のレジストレーションマーク
- アカイ S950 の正面パネル
- コピー機のトナー汚れ、ホッチキス、黄色いテープ

### 1.3 キーワード

`paper` `ink` `xerox` `halftone` `staple` `tape` `stamp` `punch card` `razor blade` `liner notes` `catalog number` `registration mark`

### 1.4 アンチキーワード

`glass` `neon` `gradient` `dashboard` `card` `pill` `glow` `sparkle` `AI` `Inter` `emoji` `dark SaaS` `purple gradient`

---

## 2. デザイン原則

1. **Paper first.** ガラス、ブラー、グラデーションは使わない。背景は紙、要素は印刷物。
2. **Ink, not neon.** 色はインク。蛍光スポット1色 + 補助1色まで。
3. **Cut, not rounded.** 角丸は使わない。切れ端、テープ、パンチ穴、ミシン目。
4. **Stamp, not button.** 押すとインクの跡が残る。押している間だけ効くマクロ。
5. **Rigid grid underneath, controlled chaos on top.** 下地は12カラムの堅いグリッド。回転は装飾だけ、最大2°。
6. **Typography does the work.** アイコンセットは使わない。書体、グリフ、CSSシェイプで表現する。
7. **Motion is mechanical.** バネのような動きではなく、ステップ、スタンプ、紙送り。
8. **Printable.** どの画面も、そのまま印刷してフライヤーになりそうであること。

---

## 3. カラーパレット

| Token | Hex | 用途 |
|---|---|---|
| `--paper` | `#EDE6D6` | ベースの紙 |
| `--paper-2` | `#F4EEDF` | レーン / カードの少し明るい紙 |
| `--ink` | `#141414` | 本文、線、波形 |
| `--muted` | `#6F6A5E` | メタ情報、キャプション |
| `--orange` | `#FF4D00` | スポット1。REC、アクティブ、再生ヘッド |
| `--blue` | `#0047FF` | スポット2。REV / ゴースト系の状態のみ |
| `--tape` | `#F2D36B` | テープ、付箋 |

### 3.1 ルール

- ベースは **紙色**。ダークモードをデフォルトにしない。
- スポット色は **面積を絞る**。画面の5%以下。
- オレンジは大きな文字 / 図形 / 状態表示のみ。小さな本文には使わない。
- ブルーはリバース状態だけ。他の用途に広げない。
- グラデーション禁止。陰影はハーフトーン / ベタ / 線で表現する。
- コントラスト: ink on paper 約14.8:1、muted on paper 約4.3:1（ラベル/メタのみ）、orange on paper 約2.7:1（大文字/図形のみ）、blue on paper 約5.1:1。

### 3.2 ダーク variant（任意）

必要な場合のみ **B-SIDE / NIGHT PRESS** として用意する。

- Paper: `#0E0E0C`
- Ink: `#EDE6D6`
- Spot: `#FF4D00`（同じ）
- ネオンのダークテーマにはしない。あくまで「黒い紙に印刷した」見え方。

---

## 4. タイポグラフィ

| Role | Face | Size / Weight | 備考 |
|---|---|---|---|
| Wordmark | **Archivo Black** | 88px / 400 | tracking -7.5%、オレンジの2.5pxオフセット |
| Section | **Archivo Black** | 29px / 400 | パート名、カード見出し |
| Subhead | **Archivo Black** | 17px / 400 | グリッド見出し、スタンプ |
| Data / Label | **IBM Plex Mono** | 10px / 500 | uppercase、tracking +15% |
| Micro | **IBM Plex Mono** | 8–9px / 400 | メタ、タイム、キーヒント |
| BPM | **IBM Plex Mono** | 30px / 600 | tabular nums |
| Liner notes | **Instrument Serif** | 15px / 400 | 本文、イタリック可 |
| Credits | **IBM Plex Mono** | 8px / 400 | uppercase、muted |

### 4.1 ルール

- **Inter / Roboto / Poppins / Montserrat は使わない。**
- グラデーション文字、ネオン、ドロップシャドウの多用は禁止。
- オーバープリント（オレンジのオフセット）は **wordmark とスタンプの押印** だけ。
- 本文は Instrument Serif、データは IBM Plex Mono。このコントラストで「印刷物」感を出す。
- 最小サイズは 8px（装飾メタのみ）。本文は 13–15px。

---

## 5. レイアウト

### 5.1 デスクトップ（1440×1000）

```text
┌──────────────────────────────────────────────────────────────────────┐
│ AMEN                         NO. 004              [▶] [■] [●]  180  │
│ WHITE LABEL / SIDE A         33 ⅓ RPM                    BPM/SWING 0│
├───────────────────────────────────────────────┬──────────────────────┤
│ KICK   ~~~~~~~  [M][S][REV] [meter] [fader]   │              (REC)   │
│ SNARE  ~~~~~~~  [M][S][REV] [meter] [fader]   │  [ROLL] [REV TAIL]   │
│ HAT    ~~~~~~~  [M][S][REV] [meter] [fader]   │  [STUT] [TAPE STOP]  │
│ GHOST  ~~~~~~~  [M][S][REV] [meter] [fader]   │  [BITCRUSH] [GATE]   │
│                                               │                      │
│ PATTERN / 16 STEPS                            │  LINER NOTES         │
│ ● KICK   ○ SNARE   · HAT   × GHOST            │  ...                 │
│ [4 × 16 punch card]                           │                      │
│                                               │  SHARE THIS TAKE     │
│                                               │  amen.fm/s/004       │
├───────────────────────────────────────────────┴──────────────────────┤
│ AMEN / A BROWSER BREAKCORE INSTRUMENT   HOLD TO DAMAGE   NO. 004     │
└──────────────────────────────────────────────────────────────────────┘
```

- ページ: 1440×1000、余白 44px。
- ヘッダー: 約150px。左にwordmark、中央にカタログ情報、右にトランスポート / BPM。
- メイン: 左 966px（4レーン + パンチカード）、右 1fr（スタンプ / ライナーノーツ / チケット）。
- レーン: 高さ91px。`132px label / 1fr waveform / 190px controls`。
- パンチカード: `66px label + 16 columns`、セルは円形、4×16。
- 右カラム: RECステッカー、2×3スタンプ、ライナーノーツ、下部に共有チケット。
- フッター: 8px mono、3カラム、最下部に "CUT HERE" のミシン目。

### 5.2 回転 / ずれ

- レーン: `-0.22° 〜 +0.24°` の微細な回転。
- スタンプ: `±1.4°`。
- REC: `-8°`。
- **操作要素は2°以上回転させない。** 読みやすさを優先する。
- テープ: 86×20px、`--tape`、75% opacity、`mix-blend-mode: multiply`、ギザギザの `clip-path`。

### 5.3 レスポンシブ

- **Desktop ≥1200px:** 上記。
- **Tablet 768–1199px:** レーンを2×2に。パンチカードは全幅。スタンプは3×2。右カラムは下へ。
- **Mobile <768px:** 縦積み。レーンは横いっぱい、波形は120px高。コントロールはレーン下の行。グリッドは4×8 + A/Bバンク。スタンプは2×3。RECは下部固定。共有チケットは折りたたみ。
- タッチターゲットは44px以上。ホバー依存の操作は作らない。

---

## 6. コンポーネント

### 6.1 Wordmark

- "AMEN" / Archivo Black 88px / tracking -7.5%。
- オレンジの2.5pxオフセット（`text-shadow: 2.5px 2.5px 0 var(--orange)`）。
- 下に "WHITE LABEL / SIDE A / 4 TRACK" を 10px mono / tracking +21%。
- ロゴにグラデーションやアイコンを足さない。

### 6.2 トランスポート

- 44×44pxの正方形。ボーダー1.6px。
- PLAY: 黒地に紙色の三角。
- STOP: 黒の正方形。
- REC: オレンジの円（白いリング不要）。
- BPM: 30px mono / tabular。下に "BPM / SWING 0" 9px。
- ボタンは押すと1px沈む。光らない。

### 6.3 レーン

- 紙の帯。1.5pxの黒枠、`3px 4px 0 rgba(20,20,20,.12)` のオフセットシャドウ。
- 左: パート名 29px Archivo Black、下にメタ（LOW END / ACCENT / CYMBAL / VELOCITY）と番号。
- 中央: 波形。インク黒、透明背景。パートごとに表示ゲインを変える:
  - Kick 1.0 / Snare 0.85 / Hat 0.46 / Ghost 0.62
- 再生ヘッド: 2pxオレンジ、上に小さな三角。タイムは右下に8px。
- 右: M / S / REV（29px角）、6段のVUメーター、66×9pxのフェーダー。
- Mute / Soloのアクティブは黒地に紙色。REVはブルーの枠。
- レーンにテープを1枚。回転は最大2°。

### 6.4 パンチカード

- 4×16。1.5px枠、紙色のカード、`4px 5px` のオフセットシャドウ。
- パートごとのグリフ:
  - Kick: ●（ベタ円）
  - Snare: ◉（太いリング）
  - Hat: ·（小さなドット）
  - Ghost: ×（プラス / クロス）
- 状態:
  - ON: グリフ
  - MUTE: ×（斜線）
  - REV: ←（ブルー）
  - STUT: //（オレンジ）
- 色だけで区別しない。形とパターンで区別する。
- 下に小さな凡例: `● KICK　◉ SNARE　· HAT　× GHOST` / `MUTE ×　REV ←　STUT //`。

### 6.5 スタンプ

- 2×3。1.8pxの二重枠、最低72px高、`±1.4°` 回転。
- ラベル 13px Archivo Black、下に 8px mono の説明、右下にキーヒント（オレンジ）。
- 押している間だけ効果。押すと "DAMAGE" の押印 / インクの飛沫が出る。
- ホバーで1px浮く。光らない。
- キーボード: R / T / S / Y / B / G。

### 6.6 RECステッカー

- 92pxのオレンジ円、2px黒枠、`-8°` 回転、`3px 4px` の影。
- "REC" 18px Archivo Black、"30 SEC" 7px mono。
- 録音中は **光らせない**。代わりにテープリールが回る / 赤い線が紙を横切る / スタンプが増える。

### 6.7 ライナーノーツ

- 見出し 13px Archivo Black。
- 本文 15px Instrument Serif。
- クレジット 8px mono / muted / uppercase。
- コピーは「説明」ではなく「ライナーノーツ」の文体。

### 6.8 共有チケット

- ミシン目（dashed border）+ パンチ穴の背景。
- "SHARE THIS TAKE" + URL + バーコード。
- クリックでチケットが千切れるアニメーション（300–600ms）→ URLをコピー。
- チケットは常に右カラムの下部に固定。余白を活かす。

---

## 7. テクスチャ

- **Paper grain:** SVG `feTurbulence` を全面に 7% opacity / multiply。
- **Halftone:** `radial-gradient(var(--ink) 0.55px, transparent 0.65px)` / 5px grid / 4.5% opacity。
- **Registration marks:** 18pxの十字を四隅に。70% opacity。
- **Tape:** 黄色、ギザギザの `clip-path`、75% opacity、multiply。
- **Torn edge:** レーンの端 / チケットにだけ。全部には使わない。
- **Overprint:** wordmark と押印だけ。1–2.5pxのオフセット。
- **Noise / grain は読みやすさを壊さない範囲で。** 画面の10%以上の面積を汚さない。

---

## 8. モーション

| Interaction | Duration | Easing | 内容 |
|---|---|---|---|
| Hover | 80ms | `cubic-bezier(.2,.8,.2,1)` | 1px浮く / 回転が0°に戻る |
| Press | 60ms | `steps(2, end)` | 0.98 scale + インクの飛沫 |
| Stamp mark | 180–300ms | `steps(3, end)` | 押印が出て、ゆっくり薄くなる |
| Ticket tear | 300–600ms | `ease-in` | ミシン目に沿って千切れる |
| Playhead | 30fps | linear | 1pxのインクの跡 |
| Loading | 800ms max | `steps(4, end)` | テスト印刷 / パンチ穴のプログレス |
| Error | 120ms | `steps(2, end)` | "PAPER JAM" スタンプ |

- バネ物理、グラスブラー、ネオンパルス、長いフェードは禁止。
- `prefers-reduced-motion` では、ジッター / 飛沫 / 千切れを無効化。状態変化は即時。

---

## 9. コピー / トーン

### 9.1 使う言葉

- `WHITE LABEL / SIDE A`
- `NO. 004`
- `33 ⅓ RPM`
- `MASTERED AT 180 BPM`
- `CUT HERE`
- `DO NOT FOLD`
- `HOLD TO DAMAGE / RELEASE TO RESTORE`
- `SIDE B IS BLANK`
- `PAPER JAM`
- `NO SIGNAL`
- `REWIND`

### 9.2 使わない言葉

- `Welcome`
- `Create`
- `Unleash`
- `Elevate`
- `Seamless`
- `AI-powered`
- `Your creative journey`
- `Get started`
- `Dashboard`

### 9.3 ボタンラベル

- `PLAY` / `STOP` / `REC`
- `M` / `S` / `REV`
- `SHARE THIS TAKE`
- `ROLL` / `REV TAIL` / `STUTTER` / `TAPE STOP` / `BITCRUSH` / `GATE`

---

## 10. アクセシビリティ

- コントラスト: ink/paper 14.8:1、muted/paper 4.3:1（ラベル/メタのみ）、orange/paper 2.7:1（大文字/図形のみ）、blue/paper 5.1:1。
- 状態は **形 + パターン + 色** の3つで示す。色覚異常でも区別できる。
- フォーカス: 2pxの破線（黒）、2pxオフセット。青いグローは禁止。
- キーボード: Space（Play/Stop）、1–4（パート選択）、M / S / REV、R / T / S / Y / B / G（マクロ）。
- タブ順: Header → Lanes → Grid → Stamps → Share ticket。
- スクリーンリーダー: 各セルに `aria-label="Kick step 1, on"` など。
- `prefers-reduced-motion` / `prefers-contrast` に対応。
- 最小フォント: 8px（装飾メタ）、10px（ラベル）、13px（本文）。

---

## 11. 実装メモ

- **コンポーネントライブラリ禁止。** shadcn / MUI / Chakra / Bootstrap は使わない。すべて自前のCSS。
- CSS変数でトークン化する。
- 角丸は円（パンチ穴、REC、ノブ）だけ。カードに `border-radius` を使わない。
- アイコンは Lucide / Heroicons ではなく、CSSシェイプ / テキストグリフ / SVG。
- テクスチャはSVGフィルタ + CSSグラデーション。重い場合はPNGタイルにフォールバック。
- 波形はCanvasまたは事前レンダリングPNG。パートごとに表示ゲインを変える。
- `mix-blend-mode: multiply` はテープ / オーバープリントだけ。大きなアニメーション面には使わない。
- フォントはセルフホスト。`font-display: swap`。フォールバックは Georgia / ui-monospace。
- Safariで `clip-path` と `mix-blend-mode` をテスト。
- 画面は1440×1000でスクリーンショットして確認する。

### 11.1 デザイントークン

```css
:root {
  --paper: #EDE6D6;
  --paper-2: #F4EEDF;
  --ink: #141414;
  --muted: #6F6A5E;
  --orange: #FF4D00;
  --blue: #0047FF;
  --tape: #F2D36B;
  --border: 1.5px;
  --shadow: 3px 4px 0 rgba(20, 20, 20, .12);
  --font-display: 'Archivo Black', sans-serif;
  --font-mono: 'IBM Plex Mono', monospace;
  --font-serif: 'Instrument Serif', serif;
}
```

---

## 12. 参考 / アンチ参考

### 12.1 参考

- 1990s jungle / breakcore flyers（コピー機、切り貼り、蛍光紙）
- White label / bootleg 12" sleeves
- Library catalog cards / punch cards
- Test prints / registration marks
- Akai S950 / E-mu SP-1200 の正面パネル
- FastTracker II / Renoise のパターン画面
- Rave flyers / zine layout / staple & tape

### 12.2 アンチ参考

- 暗いネオンのSaaSダッシュボード
- ガラスモーフィズム / ブラー / グラデーション
- 角丸カード / ピル / グロー
- Inter / Roboto / Poppins
- 絵文字アイコン / AIスパークル
- バネ物理 / 長いフェード / パララックス
- 「Welcome to your creative journey」系のコピー

---

## 13. 未決事項

- スポット色はオレンジで確定か？ 代替: アシッドイエロー `#D6FF00` / コバルト `#0047FF`。
- デフォルトは紙色（ライト）。ダークの "B-SIDE / NIGHT PRESS" を本当に作るか。
- テクスチャの強度。印刷物っぽさ vs 読みやすさ。
- モバイルのグリッド: 4×8のA/Bバンクか、横スクロールか。
- 共有チケットの千切れアニメーションを実装するか、静的なコピーにするか。
- ロゴをカスタム書体にするか、Archivo Blackのままにするか。
- スタンプの押印をどのくらい残すか（録音に写り込むと汚い？）。

---

## 14. モックアップ

- `design/mockup.html` — 1440×1000の静的モックアップ。
- `design/mockup.png` — スクリーンショット。
- `design/waves/*.png` — 実際のステムから生成したインク波形。
- `scripts/render_waveforms.py` — 波形生成スクリプト。

モックアップは **完成UIではなく方向性の確認用**。実装時は、状態（Mute / Solo / Rev / Recording / Share）とレスポンシブを追加する。