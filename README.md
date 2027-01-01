# レトロゲーム集

ブラウザですぐ遊べる、レトロゲーム風の小さなゲームを集めたリポジトリです。どのゲームも HTML5（Canvas など）と素の JavaScript だけで動きます（ビルド不要）。パソコンでもスマホでも遊べます。

- 公開版（トップページ）：https://mo-kazuya.github.io/MyGame/

## ゲーム一覧

| フォルダ | ゲーム | ジャンル |
| --- | --- | --- |
| [`underground-dragon/`](underground-dragon/) | [地底の竜](underground-dragon/README.md) | アクションRPG（ザナドゥ風） |
| [`airport-controller/`](airport-controller/) | [エアポート管制官](airport-controller/README.md) | 管制官ゲーム（ライン描画） |
| [`tank-defense/`](tank-defense/) | [鉄壁の砲台](tank-defense/README.md) | タワーディフェンス |
| [`snake/`](snake/) | [くねくねスネーク](snake/README.md) | スネークゲーム |
| [`brain-calc/`](brain-calc/) | [計算道場](brain-calc/README.md) | 脳トレ（計算） |
| [`brain-memory/`](brain-memory/) | [記憶道場](brain-memory/README.md) | 脳トレ（記憶） |
| [`ashen-depths/`](ashen-depths/) | [灰の迷宮](ashen-depths/README.md) | ローグライク（ローグ風） |
| [`mahjong/`](mahjong/) | [月夜の雀荘](mahjong/README.md) | 麻雀（4人打ちリーチ麻雀） |
| [`golf/`](golf/) | [ひだまりゴルフ](golf/README.md) | ゴルフ（9ホール） |
| [`racing/`](racing/) | [夕凪グランプリ](racing/README.md) | カーレース（3コース） |

## 構成

```
index.html           トップページ（ゲーム一覧。games.js からカードを作る）
portal.css           トップページの見た目
games.js             トップページに並べるゲームの一覧
underground-dragon/  地底の竜
airport-controller/  エアポート管制官
tank-defense/        鉄壁の砲台
snake/               くねくねスネーク
brain-calc/          計算道場
brain-memory/        記憶道場
ashen-depths/        灰の迷宮
mahjong/             月夜の雀荘
golf/                ひだまりゴルフ
racing/              夕凪グランプリ
```

各ゲームはフォルダの中だけで完結していて、ほかのフォルダのファイルは使いません。

## 1ファイル版（公開・配布用）

各ゲームを CSS・JS ごと 1 つの HTML ファイルにまとめたものを `dist/` に置いています（例：`dist/mahjong.html`）。ファイル1つをそのまま配ったり、どこかに置いたりするだけで遊べます（字体は Google Fonts から読み込むので、オフラインでは代わりの字体になります）。

ゲームを直したら、ルートで次を実行して作り直します（ゲーム名を付けるとそのゲームだけ）。

```sh
node tools/bundle.js
node tools/bundle.js mahjong
```

## 手元で遊ぶ

リポジトリのルートでローカルサーバーを立ち上げます。

```sh
python3 -m http.server 8000
# → http://localhost:8000/ を開く
```

各ゲームの `index.html` を直接ブラウザで開いても遊べます。

## 新しいゲームを追加する

1. ルートに新しいフォルダを作り、その中に `index.html` を置く（例：`shooter/index.html`）。CSS や JavaScript もそのフォルダの中に置き、パスは相対パスで書く
2. タイトル画面などに、トップページへ戻るリンク `<a href="../index.html">← ゲーム一覧へ</a>` を置く
3. トップページ用のサムネイル `thumb.png`（480×312 くらい）をフォルダに置く
4. ルートの `games.js` の `GAMES` に 1 件追加する
5. フォルダに `README.md`（遊び方・構成）を置き、このファイルの「ゲーム一覧」の表に 1 行足す

### 注意

- **ブラウザの保存領域（`localStorage`）は全ゲームで共有**です（同じサイトのため）。キー名には `xanaduLike.save.v2` や `airportline.stage` のように、ゲームごとの接頭辞を付けてください
- **スマホのキャッシュ対策**：`index.html` から読み込む CSS・JavaScript に `?v=1.0` のような版番号を付け、ファイルを変えたら番号を上げてください。上げないと、スマホで古いファイルが使われ続けることがあります
- テストで撮ったスクリーンショットをリポジトリのルートに置かないよう、`.gitignore` でルートの `*.png` を除外しています
