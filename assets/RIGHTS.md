# 素材と利用条件

人物の土台、目、衣服の土台と顔の変形には MakeHuman の標準素材を使った。権利者が CC0 1.0 で公開している。入手先のコミットは `a8bc2d54ff0ac92e78ff71431b1023eda42bf482`。元ファイルの権利表示は圧縮ファイル内にも残している。

| ゲーム内の素材 | 編集できる元データ | 出典と加工 |
| --- | --- | --- |
| `public/models/subject.glb` の人体と衣服の基本形 | `source/base.obj.gz`、`source/asian-male-young.target.gz` | [MakeHuman 本体](https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data)。Data Collection AB、Joel Palmius、Jonas Hauquier。体格を合わせ、着衣の下の形を除いた。スーツを裁断、変形し、関節に割り当てた。 |
| 同ファイルの目と表情 | `source/low-poly.*.gz`、`source/brown-eye.jpg`、`source/*.target.gz` | 同リポジトリの eyes、targets/expression/units/asian。虹彩画像を縮小した。複数の変形を組み合わせて、恐怖、力み、苦痛、安堵を作った。 |
| `public/models/subject-low.glb` | 同じ人体と `build-models.py` | 低画質と同乗者用に面数を減らした。50関節と5つの顔の変形を保存した。 |
| 同ファイルの背広、シャツ、ネクタイ、革靴、髪と布の織り | `build-models.py` | このゲーム用に生成した。外部画像素材は使っていない。 |
| `public/models/cabin.glb`、`public/models/roof.glb` | `build-models.py` | このゲーム用に設計したかご、手すり、床、窓のない側面、天井。 |
| 壁面の表示、照明、カメラ | `src/render/scene.ts` | ゲーム用に描いた表示と照明。階数は現在の物理フレームから描画する。 |
| 確認画像、動画、共有画像 | `tests/assets/capture.mjs`、`share-card.py` | ゲームのモデルをブラウザーで描画した。共有画像の文字は環境の Noto Sans CJK JP を利用した。 |

ゲームのBGMは、制作者から提供された「エレベーターが落ちる.wav」をMP3に変換した。配信用ファイルは `src/audio/tracks/elevator-fall.mp3`。

元の許諾は [MakeHuman の説明](https://www.makehumancommunity.org/about/license.html) と [CC0 本文](source/CC0.md) で確認できる。モデルを再生成するにはリポジトリの先頭で `blender -b -P assets/build-models.py` を実行する。Blender 4.3.2 で書き出しを確認した。購入やネットワークからの追加ダウンロードは不要。
