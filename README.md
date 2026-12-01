# エレベータージャンプ

落下前に脚力を設定し、階数表示を見ながら一度だけ跳ぶ、Three.jsのブラウザゲームです。生還すれば次の階へ進みます。ノーマルとハードは全9段階、通算3回失敗で終了します。ハードでは乗客が加わり、前の段階で負った怪我を引き継ぎます。最低は6階で、実験では6〜300階と人数を指定して同じ条件を何度でも試せます。実験には失敗回数の上限がなく、各回の結果から終了できます。

## 起動と操作

Node.js 24で `npm ci` → `npm run dev`。スマートフォンは「ジャンプ」をタップ、キーボードはSpaceで跳びます。ピンクは、その階の基準脚力で生還できる瞬間です。天井を抜けると、本人の足元から地上までの高さが画面上部に出ます。Escapeで一時停止します。画面を切り替えた後は「再開」を押してください。開始済みの落下は、スキップやリタイアを選んでも最後の衝突まで計算します。

## 配信と記録

`npm run build` で静的サイトを `dist/` に出力します。PRではゲームを一度ビルドし、同じファイルを使ってChromiumとWebKitで画面を検査します。通常操作と連続プレイを分け、4組を並行して実行します。取り込み先の `docs/bootstrap` はPR #1の取り込み後に確認した既定ブランチです。マージ後の検査がすべて通ると、そのとき検査したファイルをGitHub Pagesへ自動で公開します。

生還1回につき500点を獲得します。ノーマル・ハードの総合得点は失敗1回につき500点を引き、最低0点、9段階すべてを無失敗で終えると4,500点です。タイミングと怪我の評価は各回の結果に表示します。スコアと設定を端末に保存します。実験場の本番にはこの作品のモードが未登録のため、公開の順位表とプレイ数送信は停止しています。[登録に必要な変更](docs/integration/lab-activation.md)をまとめました。

## 仕様と確認結果

- [要件仕様書](docs/superpowers/specs/2026-12-01-elevator-jump-requirements.md)と[実装計画書](docs/superpowers/plans/2026-12-01-elevator-jump-implementation.md)
- [初版への指摘と修正](docs/reviews/2026-12-01-adversarial-review.md)
- [物理の測定](docs/validation/physics-calibration.md)、[モデルの確認画像](docs/validation/model-review.md)、[素材の出典](assets/manifest.json)
- [検証結果とiPhoneでの確認手順](docs/validation/release-check.md)、[実験場で確認した受付条件](docs/validation/lab-contract.md)
