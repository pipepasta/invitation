# 素材の出典

ゲストの画面で使う画像の出典です。デザイン確認用のモックから持ち込みました。封蝋の画像はここに置かず、非公開の文面ファイルの隣に置きます（リポジトリ直下の `content.example.seal.webp` は、開発用とリンクのプレビュー画像用の、イニシャルのない封蝋です）。

## CC0（著作権放棄）の素材

| ファイル       | 元素材        | 出典                                                                           | ライセンス | 加工                           |
| -------------- | ------------- | ------------------------------------------------------------------------------ | ---------- | ------------------------------ |
| paper-card.jpg | Paper texture | https://www.rawpixel.com/image/5921315/photo-image-paper-texture-public-domain | CC0        | 継ぎ目のないタイル化、色の調整 |

## 生成素材（ChatGPT の画像生成）

| ファイル                                                               | 内容                                                               | 加工                                                                                                                           |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| ai/card.webp                                                           | 招待状カード：金の珠の縁と、枝にとまる小鳥・花・唐草の浅いレリーフ | 900×1347 に縮小                                                                                                                |
| env-pocket.webp / env-flap.webp / env-flap-back.webp / env-shadow.webp | 泉とユニコーンのレリーフの封筒の裏面、手漉き紙の紙目               | レリーフの陰影と紙目に分けて珊瑚色で合成し、本体・フラップ・フラップの影に切り分け、フラップの裏に bosch/liner.webp の柄を合成 |
| ../../../content.example.seal.webp                                     | 文字のない金の封蝋（オリーブ）                                     | 余白を詰め、右下に柔らかい影を付けた                                                                                           |
| ../../../content.example.portrait-1〜3.webp                            | お二人の写真のダミー                                               | 下の bosch/ の背景と動物を組み合わせた                                                                                         |

生成画像の利用条件は OpenAI の利用規約に従います。

## 『快楽の園』モチーフの生成素材（ChatGPT の画像生成、bosch/）

ヒエロニムス・ボス『快楽の園』の色使いと、かわいい動物・果物に着想を得て生成しました（人物・裸体・地獄の描写は含めない指定）。

| ファイル                                                                                   | 内容                                                                                                               |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| bosch/garden-blue.webp                                                                     | 背景：楽園パネルの色使いの風景に、青い建物（球体と尖塔）を加えたもの（人物なし）                                   |
| bosch/liner.webp                                                                           | 封筒の内張りの柄（イチゴ・サクランボ・小鳥・ピンクの泉）                                                           |
| bosch/venue.webp                                                                           | 会場カードの挿絵（イメージ）                                                                                       |
| bosch/venue-base.webp、venue-boat.webp、venue-bird-1〜3.webp、venue-light.webp             | bosch/venue.webp を `uv run scripts/venue.py` で切り分けた、動かすための部品（舟と鳥を消した絵、舟、鳥、窓の灯り） |
| bosch/unicorn.webp、giraffe.webp、elephant.webp、owl.webp、goldfinch.webp、kingfisher.webp | 動物と鳥のステッカー                                                                                               |
| bosch/strawberry.webp、cherries.webp、blackberry.webp、hoopoe.webp                         | 果物と小鳥のステッカー                                                                                             |
| bosch/orange.webp、pomegranate.webp、grapes.webp、fig.webp、pear.webp、peach.webp          | 当日のご案内の蔓に実る果物                                                                                         |
| bosch/kingfisher-flight.webp                                                               | 飛ぶカワセミの羽ばたき3コマ（上げる・中ほど・下げる）。くちばしの先をそろえて横1列に並べた                         |
| bosch/orb-rabbits.webp                                                                     | 透明な球体。中に寄り添う2匹の白いウサギ（絵の中の恋人たちの代わり）                                                |
| bosch/triptych-closed.webp                                                                 | トップと404の、閉じた三連祭壇画の外側：灰色の単色で描いた玻璃球の中の世界（神の姿は含めない指定）                  |
| bosch/wing-left.webp                                                                       | 扉の内側・左：楽園の泉、キリン、ゾウ、ユニコーン                                                                   |
| bosch/wing-right.webp                                                                      | 扉の内側・右：地獄の代わりに夕暮れの庭（三日月、塔のフクロウ、ヤツガシラ、カワセミ、イチゴ）                       |
| bosch/frame.webp                                                                           | 金箔の額縁。CSS の border-image で、角を保ったまま辺だけ伸ばして使う                                               |

## サイトのアイコン（icons/）

bosch/strawberry.webp から `uv run scripts/icons.py` で作ります。
