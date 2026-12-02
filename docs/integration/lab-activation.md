# 実験場との接続
公開ゲームは `https://chameleonjp-lab.github.io/elevator_jump/`。ゲームの採点版は `ej-6/lift-5`。ノーマルとハードに別々の自己ベストを保存し、実験場には1作品として掲載する。

| 難易度 | 保存先 | 実験場の詳細ページ |
| --- | --- | --- |
| ノーマル | `elevator_jump_normal_ej6_lift5` | [ノーマルの順位表](https://chameleonjp-lab.github.io/chameleonjp_lab/ranking.html?game=elevator_jump&difficulty=normal) |
| ハード | `elevator_jump_hard_ej6_lift5` | [ハードの順位表](https://chameleonjp-lab.github.io/chameleonjp_lab/ranking.html?game=elevator_jump&difficulty=hard) |

正式プレイを開始した時点で、名前の有無を問わず1回を記録する。初回の練習から本番に進んだ場合は、その時点で記録する。実験モードは対象外。開始時に名前が入っていた場合は、クリア・ゲームオーバー・リタイア時に結果を自動送信する。両難易度とも9回無傷・失敗なしで6,300点。各回の怪我と失敗はゲーム本体で減点する。

ゲームは `lab_record_play_start_v1` で開始を記録し、同じ識別子で `elevator_jump_finish_v1` に結果を送る。受付は開始・難易度・採点版・得点・終了理由を照合する。同じプレイの再送は1回として扱う。通信の中断後は同じ内容を再送する。端末内にだけ残っていた連携前のプレイは送らない。結果画面と実験場は同じ `lab_ranking_page_v1` から順位を読む。

`.env.production` のキーはブラウザ配布用。ローカルとプレビューのURLでは送信を停止する。本番を停止する場合はこの作品の2行だけを `is_active=false` にして、開始と終了の受付を閉じる。過去の記録は保管する。採点版を変更する場合は、既存の自己ベストと混ざらないよう、新しい保存先を登録してから接続先を切り替える。
