# 実験場連携の調査記録

調査日: 2026-12-01（日本時間）

対象: `chameleonjp-lab/chameleonjp_lab`、参照コミット`b0a2947b898d825b1f785acca57ce265a6f71803`。

この資料はリポジトリの読み取り結果であり、Supabase本番の現況を確認したものではない。本番への接続・変更・ゲーム登録・試験スコア送信は行っていない。新ゲームの登録済み識別子や正式公開URLは未確認である。

## 1. 確認できた共通の方針

| 項目 | 既存資料で確認した内容 | このゲームでの扱い |
| --- | --- | --- |
| 名前 | 空欄でもゲーム・結果・閲覧・共有を使える。名前ありは公開参加 | 匿名のまま遊べる。名前を入力すると公開されることをホームで短く示す |
| 言語 | 15言語。既存共通文書の最終候補は英語 | 今回はユーザー指定の日本語を優先する |
| 結果の順位表 | 最大30参加者。30プレイから名前を間引く方式は使わない | 集約済みの参加者単位で取得する |
| 送信 | 一度のプレイを再表示・再送しても一度だけ登録する | runId・受付IDを保存し、接続先の重複防止と合わせる |
| 公開 | 本体PR→本人のマージ→公開URL確認→実験場導線 | 文書PRだけで公開や登録をしない |

根拠: [ブラウザゲーム共通仕様](https://github.com/chameleonjp-lab/chameleonjp_lab/blob/b0a2947b898d825b1f785acca57ce265a6f71803/docs/chameleonjp-lab/17_browser_game_common_spec.md)。古いハーネスの「名前必須」「上位10人」は今回採用しない。

## 2. 開始回数と成績の受付は分けて確認する

[名前に関係なくプレイ開始を記録する仕様](https://github.com/chameleonjp-lab/chameleonjp_lab/blob/b0a2947b898d825b1f785acca57ce265a6f71803/docs/chameleonjp-lab/20_count_all_play_starts.md)は、通常プレイの成立時に`recordPlayStart(gameSlug)`を一度呼ぶ。再開・練習・結果の再送は加算せず、同じ開始の再送には同じ識別子を使う。名前や得点はこの処理から送らない。

名前付き成績用の[受付契約](https://github.com/chameleonjp-lab/chameleonjp_lab/blob/b0a2947b898d825b1f785acca57ce265a6f71803/docs/chameleonjp-lab/12_ranking_submission_contract_v1.md)には、`start_game_play_v1`、`finish_game_play_v1`、`submit_score_idempotent_v1`がある。これを匿名開始数の仕組みと併用する場合、集計の二重加算と切替順を確認する必要がある。

| 既存の呼び出し | 確認できた役割 | 実装前に確かめること |
| --- | --- | --- |
| `lab_record_play_start_v1` | 名前に依存しない開始記録 | 対象モードの有効化・公開元・本番適用状態 |
| `start_game_play_v1` | 名前付きの開始受付 | 匿名開始数との分担、名前の固定時点 |
| `finish_game_play_v1` | `clear / game_over / retire`で終了 | 階数・段階・得点・終了理由の対応 |
| `submit_score_idempotent_v1` | 同一プレイの成績を一度だけ送る | 0点・自己ベスト・モード・ルール版の分離 |
| `lab_ranking_page_v1` | 順位表のページ読み取り | 本作の保存IDと自己ベスト表示の対応 |

収録されている[終了受付SQL](https://github.com/chameleonjp-lab/chameleonjp_lab/blob/b0a2947b898d825b1f785acca57ce265a6f71803/docs/chameleonjp-lab/sql/20260928083531_register_start_only_as_retire_v1.sql)では、`p_reached_wave`の範囲が1〜30、名前が1〜20文字である。最高103階をこの値にそのまま渡してはいけない。段階番号との対応を合意するか、本作向けの受け口を設計する。未突破の0段階を1へ丸めて生還と見せることもしない。

既存文書には一部のSQLを過去に適用済みとする記述があるが、この調査では本番状態を読み戻していない。新作の受付が使える証拠とはしない。

## 3. 参加者・モード・版を混同しない

既存共通資料では`normalized_name`で参加者をまとめる制約が示されている。同名の別人、名前変更後の継続は未解決とされている。名前だけを実在の人物の証明にはできない。新作だけで端末別IDへ置き換えたり、過去記録を名前で別IDへ移したりしない。

このゲームではモードごとの自己ベストを扱う。現在の参加名規則、同名の扱い、空白の除去、文字数の数え方をP8で照合する。ユーザーからの新しい同名扱いの指示と古い共通文書が食い違う場合は、指示と現行の保存方式を区別して記録する。

ルール版を受け付ける項目があることと、別のルール版のランキングを自動的に分離できることは同じではない。分離の実装がない場合は、採点変更を含む公開前に移行方法を決める。

## 4. 詳細順位表と連携定義

[詳細画面](https://github.com/chameleonjp-lab/chameleonjp_lab/blob/b0a2947b898d825b1f785acca57ce265a6f71803/ranking.html)では、500件の表示に対し、次ページの有無を確認するため1件多く取得する。順位は[読取SQL](https://github.com/chameleonjp-lab/chameleonjp_lab/blob/b0a2947b898d825b1f785acca57ce265a6f71803/docs/chameleonjp-lab/sql/lab-ranking-page-v1.sql)に沿って同点同順位にし、同順位内の表示順と順位そのものを分ける。

[ランキング連携共通規約](https://github.com/chameleonjp-lab/chameleonjp_lab/blob/b0a2947b898d825b1f785acca57ce265a6f71803/docs/chameleonjp-lab/11_ranking_integration_standard.md)は`ranking-manifest.json`に正式URL、作品ID、モードごとの識別子、得点の向き・単位、送信/読取関数をまとめる。リポジトリ名やURLから`game_slug`を推測することを禁じている。キーはこの定義ファイルへ入れない。

`elevator_jump`は今回の作品・リポジトリ名であり、送信可能な登録済み`game_slug`として確認した値ではない。予定のファイルだけを用意して接続済みとしない。

## 5. P8の終了時に残す証拠

| 確認 | 保存するもの |
| --- | --- |
| 接続の対応 | 読み取った登録値・関数・版・正式URLの対応表 |
| 一度だけの処理 | 匿名/名前付き、再送・再表示の通信試験結果 |
| 終了と得点 | 全突破・3失敗・リタイア・0点の入力と応答 |
| 公開後 | 本人の実プレイによる保存・読戻し・詳細表示の確認 |

試験は模擬応答または分離した環境で行う。本番を使った架空の大量記録、既存の順位表・ユーザー記録の初期化は行わない。
