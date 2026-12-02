# P8 実験場と公開先の照合

以下は登録前の調査記録。2026年12月2日以降の接続先、集計条件と運用は[実験場との接続](../integration/lab-activation.md)を参照。

調査時点 2026-11-30 UTC / 2026-12-01 JST。実験場は `603fe80d4d5e4879bc83e8286c68f9725fbd7c7f`、ハーネスは `774da55c3378addf6550ea7311938b58d7524b6f`（registry 2.15.0）。本番には読み取りのみ。プレイヤーやスコアの実データは取得していない。

## 確認結果

- Supabase `chameleonJP-Lab` の `public.games` で slug とURLの elevator/lifter、およびタイトルの「エレベーター」を検索し該当0件。実験場 HEAD に elevator_jump がない。ノーマルとハードの登録済みID、正式URLとも得られていない。
- GitHubリポジトリの公開メタデータは `has_pages: true`、既定ブランチ `docs/bootstrap`、`homepage: null`。Pages専用設定の取得は接続先が拒否。公開元ブランチ・フォルダ・公開成功は未確認。Cloudflare接続済みアカウントのPages一覧は0件。実験場READMEで新作は原則GitHub Pages。候補 `https://chameleonjp-lab.github.io/elevator_jump/` は正式公開URLとして未確認。
- 現行の参加者識別は名前の前後にある半角空白を除く `normalize_player_name` と各ゲームID。大文字と小文字や全角、名前の内側の連続空白を同一化しない。完全同名の別人の区別や改名後の成績継続は未解決（共通仕様第17章）。JSONやHTMLへの表示は文字列として扱う。匿名は公開成績を作らず、正式モード開始の回数だけ対象。

## 本番で定義と公開権限を確認した呼び出し

| 関数 | 入力と応答 | 適用条件 |
| --- | --- | --- |
| `lab_record_play_start_v1` | `p_play_id` UUIDv4、`p_game_slug`。boolean。以前と同じID・同じモードなら true、別モードへの同ID、未許可、無効は false | 有効かつ `private.lab_counted_start_modes_v1` にあるモード限定。名前・得点は渡さない |
| `lab_ranking_page_v1` | `p_game_slug, p_tab:'best', p_offset:0, p_limit:30`。行は `rank_no, display_name, first_score, best_score, play_count` | activeの単一slugで、参加者を集約済み。同点は同順位。実験場の詳細は limit 501で500件表示、次ページはoffset +500 |
| `start_game_play_v1` | `p_start_id` UUID、`p_display_name,p_game_slug,p_client_version`。オブジェクト `accepted,play_id` または `accepted:false,reason` | active shared。開始時の名前等は固定。play_idはサーバー発行で開始UUIDと別 |
| `finish_game_play_v1` | `p_play_id,p_display_name,p_game_slug,p_result_type,p_reached_wave,p_score,p_client_version,p_ranking_score`。オブジェクト `accepted,play_id,reached_wave` 等 | active shared。終了種別 clear/game_over/retire。wave 1〜30が必須。0段階や最高階数103を正しく扱えない |
| `submit_score_idempotent_v1` | `p_play_id,p_submission_id,p_display_name,p_game_slug,p_score,p_client_version`。行 `accepted,result_submission_id,result_play_id,result_first_score,result_best_score,result_play_count,was_duplicate` ほか | active shared。名前つき開始・終了が受理されている前提。共通版は送信点と終了点を一致させないため、本作の検証済み契約としては不足 |

共通仕様の `submit_score_once_shared_v1` は実験場コードにSQLがあるが、今回の本番メタデータでは存在しない。`submit_score_once` は存在するが匿名ロールから実行不可。`submit_score` は匿名ロールから実行可能だが冪等性がないため代用しない。名前を持つ過去の開始受付の数と、匿名含む開始回数を自前で足し合わせない。Labの開始集計は有効化したモードでは開始台帳を参照し、個人ページは別に既存の集約を使う。

## 実装の暫定動作と有効化案

- 正式設定が揃うまではオンライン通信を無効にする。ノーマル・ハードのローカル自己ベストはルール版ごとも分ける。実験は対象外。オンラインの「未接続」と順位表の「0件」は別表示にし、実験場リンクの付け先を推測しない。オフラインで遊んだ古い結果を有効化後に勝手に公開しない。
- 作品・採点版・競技モードの2つの登録IDを実験場のレビューで決める。各行は既存登録とぶつからない display_order、同じ確認済みゲームURL、別タイトル、top_ranking_type=best、score_order=desc、score_unit=点、score_scale=1、score_decimals=0、score_min=0、両モードともscore_max=6300。先に隔離環境でレシートと表示を試し、承認後の本番登録はまず inactive。2行だけに対するフラグ変更を公開後の有効化・緊急停止に使い、記録ができた行を削除しない。
- 既存の開始台帳を使う場合は、正式モードごとに有効な公開設定にした時点で専用有効化を行う。完了はサーバー側で同じUUID・モードの開始を確認し、名前は開始時点の値だけを使う。固定した終了種別・成功した段階数0〜9・点数（両モードとも0〜6300）・版を検査し、同じUUIDと同じ内容の再送で同じ受付結果を返す。別内容は拒否。受付と個人ベスト更新を一つのトランザクションで処理する。既存の共通レシート案を利用するなら、まず本番未適用と開始台帳への紐付け・データ検証不足を解決する。クライアント申告から実際のプレイを証明することはできない。
- 詳細の既存ページは登録済み単一slugに `ranking.html?game=<登録済みslug>` で解決できるコード。共通カードでタブをまとめる場合は実験場側のグループ定義を用意し、実際のカードURLと `difficulty` キーを確認する。結果の上位30もそのモード・その版の同じslugを使用。ルール版は別のIDへ切り替える手順を作り、clientVersionだけで分離されたと思わない。

## ハーネスとモバイル

ハーネスのランキング旧本文に「名前必須・10人」があるが、作品仕様と実験場共通仕様第17章を適用する。匿名で開始・閲覧可、名前を入れたプレイのみ公開、上位30。現行原則の試験項目は開始再送と途中離脱、古い応答、ベスト単調性、モード・版境界。iPhone 17 Pro Safariの縦・横と402×700の模擬画面を別々に扱う。実機で切欠きとブラウザ帯、ポーズ、ジャンプ、画面回転、背景復帰、連続プレイを確認。模擬WebKitの結果を実機測定扱いにしない。

- [ランキング規約](https://github.com/chameleonjp-lab/chameleonjp-browser-game-harness/blob/774da55c3378addf6550ea7311938b58d7524b6f/domains/ranking.md)
- [互換性](https://github.com/chameleonjp-lab/chameleonjp-browser-game-harness/blob/774da55c3378addf6550ea7311938b58d7524b6f/domains/compatibility.md)
- [性能](https://github.com/chameleonjp-lab/chameleonjp-browser-game-harness/blob/774da55c3378addf6550ea7311938b58d7524b6f/domains/performance.md)
- [実験場共通仕様](https://github.com/chameleonjp-lab/chameleonjp_lab/blob/603fe80d4d5e4879bc83e8286c68f9725fbd7c7f/docs/chameleonjp-lab/17_browser_game_common_spec.md)

## 実装で使う接続設定

`ranking-manifest.json` は未公開の設定案。未確認欄は null で、実験場の公開用検査に合格した定義として扱わない。有効化の変更には正式URL、公開日、代表slugと各モードのslug・詳細URL、承認済みの終了受付関数名を記入し、両方のモードの読み戻しを確認する。両方のモードでslugを共用すると接続を無効にする。接続用の公開キーはビルド時の `VITE_LAB_PUBLISHABLE_KEY` から読み込む。キーを設定ファイルやテスト記録へ書き込まない。

結果の受付関数に渡す項目は `p_play_id`、`p_display_name`、`p_game_slug`、`p_client_version`、`p_score`、`p_cleared_stages`、`p_result_type`。同じプレイのUUIDを開始の識別子と結果の再送の識別子に使う。受付成功の期待値はオブジェクト `{accepted:true,play_id:<入力と同じUUID>}`。確定拒否は `{accepted:false}` または該当するHTTPの4xx。408・425・429・5xx、通信断、予期しない応答は再送待ち。開始の確認前に結果を送らない。送信完了が証明できるまではローカルの結果に影響させない。

開始時の参加名を端末内で固定する。匿名の開始要求には名前が含まれないので、サーバーはクライアント側の名前変更を単独では証明できない。得点や終了理由もブラウザからの申告になる。この範囲と、許容する対策を実験場の公開判断に含める。

模擬試験は `npm run test:integration`。未接続からの古い記録、匿名からの改名、名前つきからの消去、試験モード、0点の終了、全突破、リタイア、異なる2タブの再送、確定拒否、取り違えた受付、同点と空の順位表を確認する。
