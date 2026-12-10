# JEWEL NEBULA（仮）— オンラインスロット風 Web ゲーム プロトタイプ

6×5 の盤面で、そろった絵柄が消えて上から補充される「タンブル（連鎖）」型のスロットゲームです。
ブラウザだけで動き、スマホ（縦・横）と PC の両方に対応しています。

- **架空のコインのみ**で動作します。実際のお金を賭けることはできず、換金・景品交換もできません。
- 抽選結果は**サーバー（いまはモック）が決め**、画面はそれをそのまま再生します。画面側では当たりを計算しません。
- 画像は ChatGPT で作ったもの（仮の素材）です。作り直す・差し替えるときの手順とプロンプトは [docs/image-prompts.md](docs/image-prompts.md) にあります。

---

## できること

| 項目 | 内容 |
|---|---|
| 盤面とスピン | 6×5、そろった絵柄が消えて上から落ちてくる連鎖（タンブル） |
| 配当 | 盤面のどこでも同じ絵柄が 8 個以上で配当（スキャッターペイ） |
| 倍率オーブ | ×2〜×100。連鎖が終わったあとに合計して、獲得額に掛ける（1 ラウンドの上限はベットの 5,000 倍） |
| フリースピン | スキャッター 4 個以上で 10 回。フリースピン中に 3 個以上で +5 回 |
| 当たり演出 | BIG WIN（15 倍）／MEGA WIN（40 倍）／SUPER WIN（100 倍）。全画面の映像 → 金額のカウントアップ |
| 映像 | フリースピン突入・BIG WIN などで、支給映像（MP4）を全画面で再生。いまはサンプル映像 |
| 操作 | ベット額の変更、アンティ（ベット 1.25 倍でフリースピンに入りやすく）、フリースピン購入（100 倍）、オートプレイ、ターボ、効果音のオン／オフ、スペースキーでスピン |
| 画面 | PC 横画面・スマホ縦画面・スマホ横画面・タブレット |
| 演出確認 | 右上の「演出確認」から、BIG WIN やフリースピンなどを狙って出せる（下で説明） |

---

## 動かし方

Node.js 20 以上が必要です。

```bash
npm install
npm run dev
```

ブラウザで http://localhost:3000 を開きます。

本番と同じ状態で確認するときは次を実行します。

```bash
npm run build
npm run start
```

### コマンド一覧

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバーを起動 |
| `npm run build` | 本番用にビルド |
| `npm run start` | ビルドしたものを起動 |
| `npm run lint` | ESLint でチェック |
| `npm run assets:optimize` | 差し替えた画像を縮小・圧縮・余白カット（[docs/image-prompts.md](docs/image-prompts.md)） |
| `npm run assets:placeholders` | 消えている画像を、図形で描いた仮のサンプルで作り直す（`-- --force` は差し替え済みの画像も上書きするので注意） |
| `npm run simulate` | モックの抽選を大量に回して、還元率やフリースピンの出やすさを確認 |

---

## Vercel への公開

1. このフォルダを GitHub のリポジトリに push します。
2. Vercel で「Add New → Project」から、そのリポジトリを選んで Import します。
3. 設定は変えずに Deploy します（Next.js として自動で認識されます）。
4. 発行された URL をスマホと PC で開いて確認します。

環境変数は、なくても動きます。必要なときだけ Vercel の「Settings → Environment Variables」で設定し、再デプロイしてください。

| 変数 | 既定値 | 内容 |
|---|---|---|
| `NEXT_PUBLIC_SHOW_DEVTOOLS` | （未設定＝表示） | `false` にすると「演出確認」ボタンを隠す |
| `NEXT_PUBLIC_SLOT_ADAPTER` | `http` | `http`：API に問い合わせる／`local`：通信せずブラウザ内で抽選する |
| `NEXT_PUBLIC_SLOT_API_BASE` | `/api/mock` | API の場所。本番のサーバーができたら、その URL に変える |

- 検索エンジンには載らない設定（`noindex`）にしてあります。
- モック API の残高は、ブラウザの Cookie に保存されます（端末ごとに 100,000 コインから始まります）。

---

## 演出確認（開発ツール）

右上の「演出確認」ボタンで開きます。クライアント確認用に、サーバーを用意しなくても演出を一通り見られるようにしています。

| タブ | できること |
|---|---|
| 演出確認 | 「ハズレ」「小当たり」「連鎖（3段以上）」「倍率オーブ」「BIG WIN」「MEGA WIN」「SUPER WIN」「フリースピン突入」「フリースピン再突入」を指定して 1 回まわす。映像が未設定の演出に目印を出す |
| 通信 | API／ブラウザ内モックの切り替え、応答の遅延（なし／0.8 秒／2.5 秒）、「次の応答を失う」（通信が切れたときの再送の確認）、残高のリセット |
| 盤面 | 盤面サイズの切り替え（6×5／5×5／7×6）。サイズ違いでも画面が崩れないかの確認用 |
| 結果データ | 直前のスピンでサーバーから届いたデータ（連鎖・倍率・フリースピンの全工程）と、表示残高とサーバー残高が一致したかの確認 |
| ログ | 通信と演出の記録 |

本番では `NEXT_PUBLIC_SHOW_DEVTOOLS=false` にしてボタンを隠します。

---

## フォルダ構成

```
src/
├─ app/
│  ├─ page.tsx                  ゲーム画面（GameLoader を表示するだけ）
│  ├─ globals.css               画面のレイアウトとデザイン（横画面・縦画面）
│  └─ api/mock/                 モック API（本番ではクライアントのサーバーに置き換わる部分）
│     ├─ session/route.ts       GET：残高とベット額の一覧／POST {"reset":true}：残高を戻す
│     └─ spin/route.ts          POST：1 スピン分の結果を返す
├─ config/
│  ├─ game.config.ts            ゲームの設定（絵柄・配当・ベット額・フリースピン・演出・映像）
│  ├─ site.config.ts            導入先サイトの設定（通貨名・接続方式・API の場所）
│  └─ asset-manifest.json       画像の一覧（ファイル名・サイズ・透過）
├─ slot/
│  ├─ core/                     型定義（API の形）・共通処理
│  ├─ adapters/                 サーバーとの通信（ここを差し替えれば別サイトの API につながる）
│  │  ├─ http.ts                API に問い合わせる（既定）
│  │  └─ local-mock.ts          通信せずブラウザ内で抽選する
│  ├─ mock-server/              モックの抽選ロジック（本番では使わない）
│  ├─ engine/                   ゲーム本体（盤面の描画・演出の進行・効果音・画像の読み込み）
│  └─ store.ts                  画面の状態
└─ components/game/             画面の部品（ボタン・表示・演出・ダイアログ・演出確認）

public/
├─ assets/                      画像（symbols／bg／ui／fx）
└─ videos/                      演出の映像（MP4）

scripts/                        画像の最適化・仮画像の作成・抽選シミュレーション
docs/image-prompts.md           ChatGPT で画像を作るためのプロンプト集
```

### ゲームとサイト連携を分けている理由

導入先サイトが変わっても、ゲーム本体はそのまま使えるようにしています。

- **ゲーム本体**（`src/slot/engine`、`src/components/game`、`game.config.ts`）は、サーバーから届いた結果を再生するだけで、通信の方法を知りません。
- **サイト連携**（`src/slot/adapters`、`site.config.ts`）は、導入先の API の形に合わせて差し替える部分です。
  `SlotAdapter` の 3 つの関数（`init`／`spin`／`reset`）を実装すれば、別の API にもつながります。

---

## API の形（モック）

本番のサーバーも同じ形で返せば、画面側はそのまま動きます。形が違う場合は、`src/slot/adapters/http.ts` で変換します。
型の定義は `src/slot/core/types.ts` にあります。

### `GET /session`

```json
{ "sessionId": "…", "balance": 100000, "currency": "COIN", "betLevels": [20, 40, 60, 100, 200, 400, 600, 1000, 2000], "defaultBet": 100 }
```

### `POST /spin`

ヘッダー `Idempotency-Key` に `requestId` と同じ値を入れます。

```json
{ "requestId": "…", "bet": 100, "ante": false, "buy": false, "gridPreset": "6x5" }
```

返すもの（1 スピン分の全工程を 1 回で返します）：

| 項目 | 内容 |
|---|---|
| `roundId` | ラウンドの ID |
| `cost` | 実際に引いた額（アンティは 1.25 倍、購入は 100 倍） |
| `balanceBefore` / `balanceAfter` | スピン前と、獲得額を足したあとの残高 |
| `base` | 通常スピンの結果：最初の盤面 `grid`、連鎖の各段 `steps`（そろった組・消えたマス・補充された絵柄）、倍率 `multipliers`、スキャッター数、獲得額 |
| `freeSpins` | フリースピンに入った場合、全回分の結果（各回の内容は `base` と同じ形）。入らなければ `null` |
| `totalWin` | このラウンドの獲得額の合計 |
| `replayed` | 同じ `requestId` の再送に、前回の結果をそのまま返したとき `true` |

エラーは `{ "error": { "code": "…", "message": "…" } }` で返します。
`402`：コイン不足／`409`：同じ `requestId` で中身の違うリクエスト／`5xx`：サーバーエラー（同じ `requestId` で再送してよい）。

### 通信が切れたときの扱い

- 画面は `requestId` を付けてリクエストし、応答が来なければ**同じ `requestId` で再送**します。
- サーバーは、同じ `requestId` には**残高を動かさずに前回と同じ結果**を返します（二重に引かれない）。
- ラウンドの最後に、画面の残高とサーバーの `balanceAfter` を照らし合わせ、ずれていればサーバーの値に合わせます。

「演出確認」→「通信」→「次の応答を失う」で、この動きを確認できます（「結果データ」タブで `replayed: はい` と表示されます）。

---

## モックの抽選について

- モックの抽選は、**演出と画面を確認するための仮のもの**です。本番の確率や還元率は、クライアントのサーバー側で決めます。
- 確率の目安（6×5、`npm run simulate` の結果。回すたびに少し変わります）：還元率 約 91％、フリースピン 約 250 回に 1 回。
- 確率は 6×5 に合わせて調整しています。5×5／7×6 は画面の確認用で、還元率は調整していません。
- 配当表や確率の数字は `src/config/game.config.ts`（配当・ベット額）と `src/slot/mock-server/engine.ts`（出やすさ）にあります。

---

## 画像と映像の差し替え

- **画像**：[docs/image-prompts.md](docs/image-prompts.md) のプロンプトで作り、`public/assets/` の同じ名前のファイルに上書きして `npm run assets:optimize` を実行します。
- **映像**：`public/videos/` に MP4（H.264）を置き、`src/config/game.config.ts` の `videos` にパスを書きます。
  未設定の演出（MEGA WIN・SUPER WIN）は BIG WIN の映像で代用し、フリースピン終了は映像なしで進みます。
- **タイトル名**：「JEWEL NEBULA」は仮です。ロゴ画像（`ui/logo.png`）と `src/app/layout.tsx` のタイトルを差し替えます。

---

## 使っている技術

Next.js 16（App Router）／React 19／TypeScript／PixiJS 8（盤面の描画）／GSAP（アニメーション）／Zustand（状態管理）／Tailwind CSS 4／Web Audio（効果音）
