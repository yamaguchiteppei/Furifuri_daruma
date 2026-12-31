# ふりふりダルマ (Furifuri Daruma)

*A Japanese New Year sports party game for 1-4 players. Swing your phone, and your PC's webcam tracks its screen. The game is playable in Japanese and English.*

スマホを振って遊ぶ、1〜4人用のお正月スポーツゲームです。PCのカメラがスマホの画面を画像認識して、位置・傾き・振り・ボタンを読み取ります。スマホにアプリは要りません。

## GitHub Pagesで公開する

1. このフォルダの中身を、すべてリポジトリの直下に置きます（`index.html` が一番上に来るように）。
2. リポジトリの **Settings → Pages** で、Source を **Deploy from a branch**、Branch を **main / (root)** にして保存します。
3. 1〜2分後に `https://ユーザー名.github.io/リポジトリ名/` で開けます。

参加用のQRコードは、公開先のURLから自動で作られます。書きかえる場所はありません。

## 遊び方

1. カメラのついたPCのChromeかEdgeで開き、「カメラをつけて始める」を押します。
2. スマホで1P〜4PのQRを読みます。画面いっぱいに色つきのマーカーが光ります。
3. 光っている面をカメラに向けて持ちます。カメラから1〜2.5mが目安です。
4. 画面をタップするとボタンになります。足りない人数はCPUが入ります。

| 種目 | 操作 |
| --- | --- |
| 羽根つき | 輪が重なる瞬間に振る。押しながら振るとスマッシュ |
| もちつき | 返し手が引っこんだら振りおろす |
| たこあげ | 動かして小判を集める。タップで突風 |

Escキーでメニューにもどります。カメラがないときは「マウスでためす」で動きを確認できます。

## 日本語と英語の切りかえ

ブラウザの言語が日本語なら日本語、それ以外なら英語で開きます。タイトル画面の右上のボタンで切りかえられ、スマホの画面もQRコードを通じて同じ言語になります。`?lang=ja` や `?lang=en` をURLに付けて指定することもできます。

## うまく認識しないとき

- スマホの明るさを最大にし、自動で暗くなる設定や画面の保護フィルター（のぞき見防止）を外す
- 部屋を明るくする。暗いとカメラの映像がブレやすくなります
- 窓や照明を背にしない
- 指でマーカー（白黒の四角）を隠さない

周りの人や物にぶつからないよう間をあけ、スマホはしっかり握って遊んでください。

## 手もとで動かす

```
python3 -m http.server 8000
```

`http://localhost:8000` を開きます。この場合、スマホからは `localhost` のQRを開けないので、参加画面の「QRが使えないとき」にあるカードを写真にとって使います。

## ファイル

| ファイル | 中身 |
| --- | --- |
| `index.html` | ゲームの画面 |
| `controller.html` | スマホ用コントローラー |
| `vision.js` | 画像認識（二値化 → 輪郭 → 四角形 → 模様の読み取り、ブレたときの色追跡） |
| `input.js` | 認識結果を操作に変換、効果音と音楽 |
| `world.js` | 3Dの会場とだるま |
| `games.js` | 3種目のルール |
| `main.js` | 画面の流れ |
| `lang.js` | 日本語と英語の切りかえ |
| `three.min.js` | [three.js](https://threejs.org/) r128（MIT License） |
| `qrcode.js` | [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator)（MIT License） |

映像はPCのブラウザの中だけで処理し、外部には送りません。
