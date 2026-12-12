# プロジェクト：片付けゲーム（仮）

猫と鳥が散らかし続ける家の部屋（リビング・子ども部屋・書斎・キッチン・寝室）と庭を、のんびり片付け続けるゲーム。

> 2026-12-05 にコンセプトを変えた。以前の「1部屋を片付けて、並べ方を評価する本棚パズル」のコードと仕様は git の履歴にある。

## 資料の場所

このファイルは毎回の作業で読み込まれるので、概要だけにする。くわしいことは次のファイルにあって、必要なときに読む。

| ファイル | 中身 | いつ読む |
|---|---|---|
| `docs/SPEC.md` | 仕様（コンセプト、部屋と物、散らかす動物、マイルストーン） | 何を作るか考えるとき |
| `docs/decisions.md` | 決まったこと（オーナーとのやりとりの記録。日付つき） | その機能をさわる前に、関係する節を読む |
| `docs/game-flow.md` | ゲームの中の流れのくわしい版、テストで確かめていること、調整できる数値、ファイルごとのくわしい役割、これまでに作ったもの | その仕組みをさわる前に、関係する所を読む |

このファイルを太らせないためのルール：

- 新しく決まったことは `docs/decisions.md` の下に日付つきで足す。このファイルには書かない
- 仕組みのくわしい説明は `docs/game-flow.md` に書く。このファイルの図は、プロセスの形が変わったときだけ直す
- 部屋の数・家具・物の数などの数字は、このファイルに書かない（正しいのは `data/rooms/*.json`・`data/shapes.json`・`src/config.ts`）

## いまの到達点

`docs/SPEC.md` のマイルストーン1〜3・5・6 に書いた項目まで（2026-12-10）。4「演出」は SPEC に予定として残っている。

- 6部屋（リビング・子ども部屋・書斎・キッチン・寝室・庭）。どれも 7×7 マス。部屋ボタンで移る。見ていない部屋も散らかる
- 猫・鳥・風（庭）が散らかす。来ている猫・鳥はタップで帰らせられる。猫はほかの部屋の物を持ってくる
- しまう・重ねる・かける・たたむ・布団を整える・こぼれた水をなぞって拭く
- 進み具合はブラウザに保存。きれいにしたあとは、猫がへそ天でくつろぐ
- 何を作ってきたかの一覧は `docs/game-flow.md` の「これまでに作ったもの」

## 全体の流れ

| # | プロセス | いつ | だれが | 何ができるか |
|---|---|---|---|---|
| 1 | 開発・テスト | マイルストーンごと | Claude（作業ブランチ）＋ 自動（CI） | コード・部屋のデータと、テストの結果が PR に ✅/❌ で出る（何を確かめているかは `docs/game-flow.md`） |
| 2 | 公開 | main にマージしたとき | 自動（GitHub Actions） | PC とスマホから GitHub Pages の URL で遊べる |
| 3 | 試しに遊ぶ・手触り調整 | 公開したあと | オーナー | 触ってみて `src/config.ts`・`data/rooms/*.json`・`data/shapes.json` の数値を変える → 1 に戻る。音はスマホの実機で確かめる（iPhone はマナーモードを切って）。`data/rooms/*.json` を変えた部屋は保存が最初からになる（`data/shapes.json` を変えたら全部の部屋）。変えられる数値の一覧は `docs/game-flow.md` |

## 1. 開発・テスト

```
[入力]                                [処理]                                   [出力]
SPEC.md・config・data/ ──────────→ 作業ブランチで実装 ──→ コミット・push
                                        │
                                   npm test（Vitest）
                                        │
                                   GitHub Actions：ci.yml（PR ごとに test と build）──→ PR に ✅/❌
                                        │
                                   オーナーがマージ（人）──→ main
```

## 2. 公開

```
[入力]                 [処理]                                         [出力]
main へのマージ ──→ GitHub Actions：pages.yml（test → vite build）──→ GitHub Pages ──→ URL（PC・スマホ）
                     ※ Settings → Pages → Source を「GitHub Actions」にしておく必要あり
```

## 3. 試しに遊ぶ・手触り調整（ゲームの中身）

短い版。くわしい版（どの関数で何をしているか、例外のあつかい）は `docs/game-flow.md`。

```
[入力]                       [処理]                                          [出力]
ブラウザの保存 ────────→ 保存を読む（src/save.ts）                       ──→ 続きから。データが変わった部屋だけ最初から
（localStorage）              閉じているあいだは時間が止まる
data/rooms/*.json・    ──→ 部屋を6つ作る（src/data/room.ts、              ──→ 散らかった6部屋
data/shapes.json・           src/state/room.ts、src/state/house.ts）
src/config.ts・シード         シードで最初の散らかり方（山）を決める
                                │
部屋ボタン・ピンチ・なぞる ─→ 見る部屋を変える・拡大と移動（src/main.ts、   ──→ 部屋の絵（SVG。斜め上から見た部屋）
                              src/view/camera.ts）。描く（src/view/render.ts、
                              items.ts、iso-svg.ts）。シール風に仕上げる（sticker.ts）
                                │
マウス・タッチ ──────────→ 来ている猫・鳥にさわったか（いちばん先）        ──→ 猫はなでられて、鳥はそのまま帰る
（ドラッグ／タップ2回）       つかむ物を決める（src/view/targets.ts）          ──→ 物を持ち上げる（山は、いちばん上から）
                              置き場を決める（targets.ts、src/iso/project.ts）──→ 合う所に吸い付く。合わなければ前の床に落ちて
                              （src/input/pointer.ts）                            「ここは本の段」などと出る
                              広げた服をたたむ・布団を整える・水たまりを拭く  ──→ たたんだ服・整った布団・乾いた床
                              よその部屋の物を、持ち主の部屋のボタンへ        ──→ 持ち主の部屋の空いている所にしまわれる
                                │
                         状態（src/state/room.ts）                         ──→ 部屋ボタンに、散らかっている数か ✓
                         音（src/sound.ts。Web Audio でその場で作る）     ──→ 「コトッ」「ポフ」「ファサッ」など
                                │
時間 ──────────────────→ 猫か鳥（庭は風も）が来る（src/state/visit.ts、    ──→ 物が床に落ちる・ゴミや落ち葉が増える・
                              cat.ts、bird.ts、wind.ts、spill.ts）              布団が乱れる・水がこぼれる・
                              きれいになったら、眺める時間のあと。               よその部屋の物を持ってくる
                              散らかっていても、ときどき来る（多すぎると来ない）
「散らかす」ボタン ────→ 見ている部屋に、すぐ1匹来る
                                │
状態が変わったとき・    ──→ 保存する（src/save.ts）                        ──→ ブラウザの保存
画面を離れたとき                ⚠️ iPhone の Safari は、7日くらい開かないサイトの保存を消す
                                  （ホーム画面に追加したものは対象外）
「最初から」ボタン ────→ 確かめてから、保存を消して、新しいシードで作り直す
                                │
オーナーが触る（人）────→ config・data/rooms/*.json・data/shapes.json の数値を変える ──→ 1 に戻る
```

## ファイル構成

ファイルごとのくわしい役割は `docs/game-flow.md` の「ファイル構成（くわしい版）」。

```
data/rooms/*.json        部屋ごとの定義（広さ・家具・物・最初の散らかり方）
data/shapes.json         物の形と大きさ（どの部屋も共通）
src/config.ts            調整用の数値（手触り・猫と鳥と風・水たまり・音など）
src/types.ts             型
src/data/room.ts         部屋のファイルの読み込みとチェック、置き場の計算
src/lib/rng.ts           乱数（シード付き）
src/iso/project.ts       斜め上から見た図の座標の変換
src/state/room.ts        部屋の状態と操作（しまう・重ねる・かける・たたむ・床の山）
src/state/visit.ts       いつ・だれが来るか
src/state/spill.ts       こぼれた水・しょうゆ（水たまり）
src/state/house.ts       家全体（見ていない部屋の時間、よその部屋の物、帰らせる）
src/state/cat.ts         猫のふるまい
src/state/bird.ts        鳥のふるまい
src/state/wind.ts        風のふるまい（庭だけ）
src/view/layout.ts       部屋全体が入る viewBox
src/view/camera.ts       部屋の拡大・移動
src/view/iso-svg.ts      立体の形を SVG で描く部品
src/view/items.ts        物とゴミの形
src/view/render.ts       部屋・家具・物・猫・鳥を描く
src/view/sticker.ts      シール風の仕上げ（パステルの色と白いふち）
src/view/targets.ts      つかむ物と、置こうとしている所の判定
src/input/pointer.ts     ドラッグ・タップ・なぞる・ピンチ
src/save.ts              進み具合の保存
src/sound.ts             音
src/main.ts              全体のつなぎ
tests/                   Vitest のテスト
reference/index.html     以前のコンセプトのときの試作品（参考）
docs/images/room-mock.png イメージ図
```

## 開発のしかた

```bash
npm install
npm run dev      # 開発サーバー（同じ Wi-Fi のスマホからも開ける）
npm test         # テスト
npm run build    # 型チェックとビルド（dist/）
```

URL につけられるもの：
- `?seed=数字`：同じ散らかり方を何度でも出せる（画面の右上に「部屋 No.◯◯」で表示。どの部屋もこのシードから決まる）
- `?room=living`・`kids`・`study`・`kitchen`・`bedroom`・`garden`：開く部屋（部屋ボタンで移ると、これも変わる）
- 進み具合の保存があるときは、`?seed=` と `?room=` は使わない（保存の続きから開く）。別のシードで試したいときは、「最初から」を押してから URL を変える（新しいブラウザのウィンドウ・プライベートブラウズでもいい）
- `?wait=秒`：部屋がきれいになってから猫か鳥が来るまでの時間をその秒数にする（確かめる用。ふだんは `src/config.ts` の値）。散らかっていても来る間隔（60〜90秒）は変わらない
- `?who=cat` か `?who=bird` か `?who=wind`：来る動物を決める（確かめる用。ふだんは半々（庭は風が半分）。wind は庭だけ）
