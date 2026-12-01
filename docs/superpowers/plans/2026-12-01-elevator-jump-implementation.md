# エレベータージャンプ 実装計画書

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 今回のPRは文書作成までであり、以下の実装を実施済みと扱わない。

**Goal:** 脚力設定と一度のジャンプで生還を目指し、リアルな人体の成功・失敗演出を楽しめるブラウザゲームを作る。

**Architecture:** ルール・物理・描画・画面・外部記録を分ける。固定刻みで進む物理結果を唯一の結果とし、描画、スキップ、リプレイ、ランキング送信からゲーム結果を変更させない。Three.jsで表示し、関節・衝突はRapierを第一候補として試作する。

**Tech Stack:** Three.jsは確定。TypeScript、Vite、Rapier、Vitest、Playwrightは今回の採用案。GLBを人体素材の第一候補とする。版は実装開始時に公式資料と配布物の互換性を確認して固定し、依存関係の固定ファイルを保存する。

**Spec:** [要件仕様書](../specs/2026-12-01-elevator-jump-requirements.md)

版: 1.1 敵対的検証後の修正版 / 作成日・更新日: 2026-12-01（日本時間）

検証履歴: [敵対的検証・修正記録](../../reviews/2026-12-01-adversarial-review.md)

## Global Constraints — 全工程で守る条件

| 項目 | 条件 |
| --- | --- |
| ゲーム | ノーマル/ハードは全体で3回失敗。本人の生存でクリア。両モードとも負傷を得点から引き、次の階・再挑戦は無傷で始める。実験は指定完了回数で終了 |
| ステージ | ノーマルは各段階の範囲から抽選。7〜12階から始まり、最後は110〜125階。ハードは15階から20〜25階ずつ上がる |
| 人体・環境 | リアルな固定体格のプレイヤー。ハード最大3人。天井以外は変形・破壊しない |
| 操作・記録 | 事前の物理単位脚力設定。失敗後は再設定とヒント。スキップで結果を変えない |
| 対象端末 | iPhone 17 Pro Safariの縦横・402×700。自動検証と実機検証を区別する |
| 共通仕様 | 15言語、名前任意、開始計測、結果上位30・詳細500件、X共有、初回音ON |
| 作業 | main直接更新禁止。PR単位。マージは本人。費用がかかる外部機能を無断で使わない |
| 境界 | 今回は文書のみ。公開・本番DB変更・ゲーム素材制作はこのPRでは行わない |

## Review Focus — 特に確認する5条件

| 条件 | 期待する動作 | 担当する確認 |
| --- | --- | --- |
| 天井を抜けた後、スキップ中に死亡 | 追跡した場合と同じ怪我・死亡・得点・失敗数になる | P3・P6: `skip-secondary-impact` |
| 2回失敗してから生還し、その後また失敗 | 3回目で終了。各ステージへチャンスを補充しない | P0・P4: `third-failure-across-stages` |
| ハードで背骨や脚を損傷し、次の段階で死亡 | 生存中は次を開始でき、再挑戦で段階開始時の怪我へ戻る | P4・P5: `restore-stage-entry-injury` |
| 縦横切替、アプリ切替、遅い描画 | 入力を重複させず、一時停止し、復帰で時間を飛ばさない | P7・P9: `visibility-input-reset` |
| 通信の再送と名前なし開始 | 1開始・1結果を二重登録せず、匿名の成績を後から公開しない | P8: `idempotent-guest-start` |

---

## 1. 現在のリポジトリと今回の成果物

2026-12-01の取得時点で、`chameleonjp-lab/elevator_jump`にはコミット、ファイル、実在するブランチ、既存PRがなかった。GitHub上の既定ブランチ名は`main`だが、参照先はまだ存在しなかった。継承すべき実装やリポジトリ内のAGENTS.mdはなかった。

このため、タイトル1行のREADMEだけを含む初期コミットを`docs/bootstrap`に置き、文書用ブランチ`docs/elevator-jump-spec-plan`との比較でPRを作る。mainへは直接書かない。実装開始時には、利用者による文書PRの取り込み後のコミットを基準として、正式な開発ブランチと公開対象を確認する。文書PRを取り込むだけでゲームが公開されるとは扱わない。

今回の履歴は「初版作成 → 独立した敵対的検証 → 修正版」とする。初版はコミット履歴で参照できるようにし、最終版と別に全文コピーを増やさない。修正点・未検証事項・検証結果はレビュー記録に残す。

## 2. 実装方針と工程の順序

Three.jsだけで人体の形と衝突まで独自実装する案、Three.jsに関節物理を組み合わせる案を比較する。今回は、表面の見た目と衝突計算の役割を分けやすい後者を第一候補にする。GLBの読み込みだけで人体の物理や怪我判定まで完成するわけではない。

まずルールと物理が成立するかを試し、リアルな人体1体で見た目と負荷を確認する。その後に天井、怪我、乗客、結果演出をつなげる。ホーム画面・ランキングの仕上げより、プレイの成立と演出の質を先に確かめる。

| 工程 | 成果物 | 開始に必要なもの | 次へ進む条件 |
| --- | --- | --- | --- |
| P0 | 進行・抽選・記録の基礎 | この文書 | 3失敗と9生還の境界が正しい |
| P1 | 簡易天井・外部・終了判定を含む1人の物理試作と仮係数表 | P0 | 低層〜高層で遊べる入力がある |
| P2 | リアルな人体1体・かご・基本動作 | P1の寸法・骨の接続 | 複数視点とiPhone負荷で品質確認 |
| P3 | 完成形の天井破壊・昇降路・再落下 | P1・P2 | 最後の接触まで結果が確定せず、形状変更後の再校正が合格 |
| P4 | 怪我持越し・得点・ヒント | P0・P1・P3 | 重複加算なし、進行不能なし、係数変更後の再校正が合格 |
| P5 | ハードの最大3人 | P2〜P4 | NPCの再現性・高負荷場面・再校正を確認 |
| P6 | 成功/失敗演出・音・記録再生 | P3〜P5 | 演出と結果が一致、スキップ一致 |
| P7 | 各画面・実験・端末・15言語 | P4〜P6 | 操作が欠けず全モードを通せる |
| P8 | 実験場・記録・ランキング・共有 | P4・P7、連携契約 | 試験環境で重複/匿名/終了を検証 |
| P9 | 通し検証と公開準備 | P0〜P8 | 主対象実機・公開条件の確認完了 |

独立して進められるのはP2の素材制作とP1の試験条件整理、P7の翻訳準備などに限る。人体の寸法、骨の名前、得点の型が変わる作業を別々に進める場合、接続する項目を先に固定する。

## 3. 予定ファイルと責任範囲

以下は今後作る予定のファイルであり、現時点では存在しない。実装開始時に既存コードが追加されていれば、この構成を押し付けず整合させる。

| 予定パス | 役割 |
| --- | --- |
| `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `index.html` | 依存・型・ビルド・起点。公開先のパスはP8/P9で実物に合わせる |
| `src/main.ts`, `src/app.ts` | 起動・各機能の接続と終了処理 |
| `src/game/types.ts`, `src/game/ruleset.ts`, `src/game/geometry.ts`, `src/game/calibration.ts` | 共通の型、調整値、寸法、有限の採点基準表、ルール版 |
| `src/game/run.ts`, `src/game/stages.ts`, `src/game/random.ts` | ゲーム進行、階数抽選、再現用乱数 |
| `src/game/injury.ts`, `src/game/score.ts`, `src/game/hints.ts`, `src/game/titles.ts` | 損傷、採点、助言、称号 |
| `src/physics/session.ts`, `src/physics/clock.ts`, `src/physics/jump.ts` | 固定刻み、入力、一回のジャンプ |
| `src/physics/elevator.ts`, `src/physics/human.ts`, `src/physics/contacts.ts`, `src/physics/ceiling.ts`, `src/physics/settlement.ts` | 箱、人体、接触記録、屋根、終了条件 |
| `src/passengers/generate.ts`, `src/passengers/controller.ts` | 乗客構成と予定された行動 |
| `src/render/scene.ts`, `src/render/human-view.ts`, `src/render/camera.ts`, `src/render/quality.ts` | 表示・骨への反映・視点・画質 |
| `src/replay/record.ts`, `src/replay/player.ts`, `src/audio/events.ts` | 状態記録、記録再生、音 |
| `src/ui/screens.ts`, `src/ui/input.ts`, `src/ui/styles.css`, `src/ui/lifecycle.ts` | 画面、タッチ/キー、レイアウト、中断復帰 |
| `src/i18n/index.ts`, `src/i18n/locales/*.json` | 15言語の文章と選択 |
| `src/storage/settings.ts`, `src/storage/results.ts`, `src/storage/outbox.ts` | 設定、結果、送信待ちの保存 |
| `src/integration/lab.ts`, `src/integration/share.ts`, `ranking-manifest.json` | 既存連携の変換、共有、登録情報 |
| `assets/source/`, `public/models/`, `public/audio/`, `public/images/`, `assets/manifest.json` | 編集元・配信素材・出典・利用条件 |
| `tests/unit/`, `tests/physics/`, `tests/integration/`, `tests/e2e/`, `tests/fixtures/` | 不具合の種類に応じた検証 |
| `tools/calibration/`, `tools/validate-assets.ts`, `docs/validation/`, `.github/workflows/ci.yml`, `.github/workflows/pages.yml` | 数値探索、素材検査、検証記録、PR検証、マージ後の配信 |

## 4. 機能間で渡す値

型はP0で`src/game/types.ts`へ定義する。物理エンジン固有の物体を画面やランキングへ直接渡さない。

| 型 | 最低限の項目 |
| --- | --- |
| `GameMode` | `normal / hard / experiment` |
| `ParticipationSnapshot` | `{ kind: 'guest' }`または`{ kind: 'public', displayName: string }`。開始後は不変 |
| `ExperimentConfig` | `floor`, `totalPassengers: 1 \| 2 \| 3`, `maxAttempts: number \| null`, `initialInjury`, `carryInjury`, `seed`。nullは無制限 |
| `RankedRunConfig` | `mode: 'normal' \| 'hard'`, `seed`, `rulesetVersion`, `physicsVersion`, `participation` |
| `RunConfig` | `RankedRunConfig`または`{ mode: 'experiment', experiment: ExperimentConfig, rulesetVersion, physicsVersion }` |
| `StageConfig` | `stageIndex`, `baseFloor`, `actualFloor`, `heightM`, `passengers: PassengerSpec[]` |
| `PassengerSpec` | `id`, `massKg`, `heightM`, `slotId`, `jumpTick: number \| null`, `forceN` |
| `InjuryState` | 18部位の値、全身値、生存状態。値の範囲と死亡条件はP1/P4で固定 |
| `AttemptKey` | `runId`, `stageIndex`, `attemptId`。新しい物理試行ごとに発行し、中断後は再利用しない |
| `AttemptInput` | `key: AttemptKey`, `stage`, `injuryAtEntry`, `forceN`, `effectiveForceN`, `jumpTick: number \| null`, `referenceKey` |
| `ContactSample` | `tick`, `sourceId`, `targetId`, `part`, `relativeSpeedMps`, `impulseNs`, `contactId`, `sourceKind: 'contact' \| 'grip' \| 'posture' \| 'ceiling_break'` |
| `CalibrationReference` | `key`, `rulesetVersion`, `physicsVersion`, `geometryVersion`, `injuryRulesVersion`, `actualFloor`, `forceBand`, `poseId`, `forceRangeN`, `referenceTick`, `objectiveDamage`, `survivalReachable`, `kind: 'ranked' \| 'experimental'` |
| `AttemptOutcome` | `key`, `inputSnapshot: AttemptInput`, `alive`, `newDamage`, `injuryAfter`, `timingErrorTicks`, `events`, `endTick` |
| `AttemptTerminal` | `{ kind: 'settled', outcome: AttemptOutcome }`または`{ kind: 'technical_abort', key: AttemptKey, reason: AbortReason }` |
| `AbortReason` | `non_finite / outside_world / simulated_deadline / renderer_lost`。生死とは別 |
| `StepReport` | `{ kind: 'running', contacts: ContactSample[], frame: ReplayFrame }`または`AttemptTerminal` |
| `AttemptResult` | 正常決着した`outcome`, `timingPoints`, `injuryPoints`, `attemptScore`, `hint`。技術的中断を含めない |
| `RunState` | `runId`, `config`, `participation`, `stages`, `stageIndex`, `failureCount`, `completedAttempts`, `stageEntryInjury`, `activeAttemptKey`, `settledAttemptIds`, `results`, `status` |
| `RunResult` | `runId`, `mode`, `participation`, `rulesetVersion`, `physicsVersion`, `seed`, `stageFloors`, `score`, `failures`, `clearedStages`, `endReason`, `finalInjury` |
| `ReplayFrame` | `tick`, 物体の位置・回転、骨/表情の状態、カメラ対象、天井イベント |
| `Receipt` | `accepted / pending_retry / rejected / ineligible`の区分、同一処理のID、表示用理由。成功と送信待ちを分ける |
| `ValidationError` | 入力項目名、翻訳用の理由キー。実験の範囲外値を黙って丸めない |

内部時刻は整数の物理更新回数（tick）で扱い、表示用の秒へ変換する。スキップや再生速度でtickを間引いて採点しない。`RunState`の変更は進行関数だけが行い、送信成功や画面表示は加算の契機にしない。

内部の`stageIndex`はノーマル/ハードで0〜8、画面表示は1を足す。実験では0を維持し、`completedAttempts`で試行回数を表示する。実験の同じ設定とseedを使う間は乗客条件を変えず、条件変更時だけ新しい条件記録を作る。`Hint`はタイミング/脚力/主因の翻訳キーと根拠、`RankingEntry`は順位・表示名・得点・モード・記録版を持つ。

結果反映は`activeAttemptKey`との完全一致を確認する。古いゲーム、前段階、技術的中断済みの通知は破棄し、確定済みIDの再通知では状態を変更しない。中断からの再試行では表示上の完了回数を増やさず、新しい`attemptId`で計算を始める。公開可否と名前は開始時に複写し、送信待ちにも同じ内容を保存する。

## 5. 工程ごとの作業

### P0. 進行・抽選・記録の土台

**作成:** `src/game/types.ts`, `ruleset.ts`, `run.ts`, `stages.ts`, `random.ts`、起動/ビルドの設定、`tests/unit/run.test.ts`, `stages.test.ts`。

**受け取るもの:** 確定要件R03〜R05とD01〜D04・D11〜D12。**渡すもの:** `createRun(config: RunConfig): RunState`、`generateStages(config: RankedRunConfig): StageConfig[]`、`createExperimentStage(config: ExperimentConfig, attemptNo: number): StageConfig`、`applyAttemptTerminal(run: RunState, terminal: AttemptTerminal): RunState`。最後の関数は正常決着を採点へ渡し、中断は別経路で復元する。

- [ ] **P0-1:** 必要なビルドとテスト実行の設定を用意し、ルール本体より先にテストを書く。全9生還、通算3死亡、2死亡→生還→死亡、最大11試行、実験10回中3死亡でも継続、無制限の1試行ずつ生成を確認する。
- [ ] **P0-2:** `npm run test:unit -- tests/unit/run.test.ts tests/unit/stages.test.ts`を実行して未実装で失敗することを確認し、指定範囲の抽選、下限候補からの均等抽選、同じseedで同じ条件を作る。
- [ ] **P0-3:** 同じコマンドを通し、全抽選範囲と下限の偏り、重複/別ゲーム/前段階/中断済み結果の拒否、死亡後のリタイアでも失敗が反映されることを確認する。公開可否の開始時固定も含め、`npm run typecheck`を通す。
- [ ] **P0-4:** `feat: add run progression and seeded stages`としてブランチへコミット。後工程のテスト用に匿名・通常・ハードの条件データを保存する。

**完了条件:** 画面や通信がなくても進行が決まる。抽選と失敗回数を描画コードから変更できない。

### P1. 物理の成立を先に調べる

**作成:** `src/physics/session.ts`, `clock.ts`, `jump.ts`, `human.ts`, `elevator.ts`, `contacts.ts`, `ceiling.ts`, `settlement.ts`の簡易版、`src/game/injury.ts`, `geometry.ts`, `calibration.ts`、`tools/calibration/sweep.ts`、`tests/physics/jump.test.ts`, `high-fall.test.ts`、`docs/validation/physics-calibration.md`。

**受け取るもの:** `StageConfig`, `InjuryState`, `ruleset`。**渡すもの:** `createSimulation(input: AttemptInput): SimulationSession`。`SimulationSession`は`step(): StepReport`, `queueJump(tick: number): 'accepted' | 'no_contact' | 'closed'`, `getFrame(): ReplayFrame`, `dispose(): void`を持つ。`step()`の終端で`AttemptTerminal`を一度返し、P0・P4・P6はそこから同じ確定結果を受け取る。

- [ ] **P1-1:** 力積の単位テストを書く。70kg、1,000N、0.12s、q=1ならJ=120N·s、速度変化は120/70m/s。部位への合計も120。0N、未入力、接地不足、二回目、非数値、締切直前/同時/直後を確認し、`npm run test:physics -- tests/physics/jump.test.ts`で未実装の失敗を確認する。
- [ ] **P1-2:** 単純な人体・箱・天井・昇降路・最終静止判定までを先に作る。握り補助は押下または底部接触前に外し、速度を上書きしない。補助の過剰荷重も記録する。内寸、床厚、天井下面、手すり位置をgeometryへ固定し、地面基準で計算する。
- [ ] **P1-3:** `npm run calibrate -- --floors=2,5,30,103 --seed=1`でNとtickを走査し、再着地込みの成功/失敗fixtureを保存する。階数/発揮率区分/姿勢をキーに有限の校正表を作り、仕様§10.1の比較順で基準を選ぶ。qへの写像・損傷/死亡条件・無傷域・形状と物理の版を仮rulesetへ記録する。
- [ ] **P1-4:** 生還入力幅16.67ms以上の初期目標、q=0.35、許可条件の最長飛行を確認する。物理時刻120秒の候補で正常試行を完走できなければ上限か入力範囲を修正し、再測定で合格してからP2以降へ進む。単独軌道の式だけで全体を保証せず、根拠を記録して`feat: establish calibrated elevator physics prototype`としてコミットする。

**完了条件:** 4代表階の成功/失敗が再現可能。次に全有効階2〜103と生存状態の境界を確認するための探索手段がある。実験上限300階・最大脚力の軌道と計算時間も記録する。

P1の校正は暫定である。P2で接触形状が変わったとき、P3/P4/P5完成時に`npm run calibrate -- --floors=2-103 --profiles=all`を再実行する。対象となる有限の発揮率/姿勢区分をすべて含め、物理版・形状版・損傷版・表の版の一致を検証する。不一致の表を公式採点に使わない。

### P2. 人体とエレベーターの見た目を確かめる

**作成:** `assets/source/player/`, `assets/source/elevator/`, `public/models/player.glb`, `public/models/elevator.glb`または対応する生成コード、`assets/manifest.json`、`src/render/human-view.ts`, `scene.ts`, `quality.ts`、`tools/validate-assets.ts`、`docs/validation/model-review.md`。

**受け取るもの:** P1の寸法・部位名・物理位置。**渡すもの:** `loadHumanView(url: string): Promise<HumanView>`、`HumanView.applyFrame(frame: ReplayFrame): void`、`HumanView.dispose(): void`。見た目用の骨と物理部位の対応表を併記する。

- [ ] **P2-1:** 利用条件が確認できる素材または自作素材を準備し、元データ・書き出し・出典を対応付ける。支払いが必要な素材は採用しない。
- [ ] **P2-2:** 正面・横・斜め・上方の確認画像、待機・踏み込み・握る・苦痛の短い動画を作る。骨・表情・服を確認し、棒人間を完成扱いにしない。
- [ ] **P2-3:** P1の物理姿勢をモデルへ反映し、手すりへの接触、床との足位置、天井との距離を確認する。`npm run test:assets`で欠損・骨名・メートル尺度・参照画像を確認する。
- [ ] **P2-4:** iPhone向け画質で読み込み量と描画時間を測り、測定条件と確認画像を記録する。確認できていない顔・端末品質を未確認と記し、`feat: add reviewed human and elevator assets`としてコミットする。

**完了条件:** 見た目の品質と動作の根拠画像がある。まだ実機がない場合はその確認を残し、品質確認済みとはしない。

### P3. 天井破壊・手すり・再落下をつなぐ

**変更:** P1の`src/physics/ceiling.ts`, `settlement.ts`。**作成:** `src/render/camera.ts`、`tests/physics/ceiling.test.ts`, `settlement.test.ts`。

**受け取るもの:** `ContactSample[]`, `SimulationSession`。**渡すもの:** `updateCeiling(contacts: ContactSample[]): CeilingEvent[]`、`checkSettlement(session: SimulationSession): 'running' | 'settled' | 'technical_abort'`。`CeilingEvent`はtick・パネルID・外れた姿勢/速度を記録する。

- [ ] **P3-1:** 天井突破→再落下→死亡、天井に引っかかる、動く天井との高速接触、足元だけ先に止まる場合のfixtureを作り、床/壁/手すりが壊れないテストを先に実行する。
- [ ] **P3-2:** 天井を分割パネルで作る。通常の硬い衝突で速度を失わせる前に破壊を判定し、破壊に費やす量・人体/板に残す速度・損傷を一度だけ記録する。通常判定と補助判定は同じcontactIdで重複排除する。誰が当たっても同じ条件を使う。
- [ ] **P3-3:** 昇降路、箱外面、上部、底部を完成させる。動く天井の高速移動区間を確認し、破壊後にも上向き速度が残るfixtureを通す。入力/行動予定の終了、損傷更新の終了、支持状態、0.75秒静穏、残る危険物で決着を判定する。
- [ ] **P3-4:** `npm run test:physics -- tests/physics/ceiling.test.ts tests/physics/settlement.test.ts`と再校正を通す。物理時刻の期限・非数値・不正な世界外は生死を持たない中断結果にする。頂点/継続圧迫の早期確定を防ぎ、`feat: resolve ceiling escape and final landing`としてコミットする。

**完了条件:** 天井貫通時に成功を先に表示しない。最後の接触まで結果と追跡を継続できる。

### P4. 怪我・得点・称号・ヒントを確定結果へまとめる

**作成:** `src/game/score.ts`, `hints.ts`, `titles.ts`、`tests/unit/injury.test.ts`, `score.test.ts`, `hints.test.ts`, `titles.test.ts`。**変更:** `injury.ts`, `run.ts`, `ruleset.ts`。

**受け取るもの:** 設定値を含む`AttemptOutcome`, P1の`CalibrationReference`, `RunState`。**渡すもの:** `scoreAttempt(outcome: AttemptOutcome, reference: CalibrationReference): AttemptResult`、`totalScore(results: AttemptResult[], failures: number): number`、`buildHint(outcome: AttemptOutcome, reference: CalibrationReference): Hint`、`getScoreTitle(score: number): string`。`Hint`は翻訳キーと根拠となる原因を保持する。中断結果はこれらへ渡さない。

- [ ] **P4-1:** PERFECTかつ無傷1,000点、MISSかつ無傷600点、900+750+1,000−500=2,150点、死亡0点、3回目も500減点、総合下限0、全生還最大9,000点を固定する。称号と3/9/18/36tickの境界前後を確認する。
- [ ] **P4-2:** 18部位・背骨の配分を実装し、胸と背骨で同じ接触を二重計上しない。通常の立位・姿勢保持の基準荷重では損傷を増やさず、静止中も挟まりや下敷きの過剰荷重は反映する。上限に達した部位への新しい衝突も今回点へ反映する。
- [ ] **P4-3:** ハード/実験の死亡時復元、生還後の持越し、ノーマルの回復をつなぐ。死亡演出中リタイアでも死亡と500減点を一度反映する。基準と選択Nを区別して助言し、対になるfixtureで逆方向の助言を防ぐ。
- [ ] **P4-4:** `npm run test:unit -- tests/unit/injury.test.ts tests/unit/score.test.ts tests/unit/hints.test.ts tests/unit/titles.test.ts`、P0の進行テスト、係数変更後の再校正を通し、`feat: add injury scoring and retry guidance`としてコミットする。

**完了条件:** 何回表示・再生しても同じ結果。ヒントが正解値を直接表示せず、原因が不確かな場合も正直に扱う。

### P5. ハードの最大3人と怪我による動作

**作成:** `src/passengers/generate.ts`, `controller.ts`、`tests/physics/passengers.test.ts`, `hard-carryover.test.ts`。

**受け取るもの:** seed、stageIndex、総人数、人体部位、手すり解除とジャンプ処理。**渡すもの:** `generatePassengers(seed: number, stageIndex: number, totalPassengers: 1 | 2 | 3): PassengerSpec[]`、`updatePassengers(tick: number, session: SimulationSession): void`。返す配列は追加の0〜2人。実験の指定人数にも同じ入口を使う。

- [ ] **P5-1:** 合計2〜3人、初期重なりなし、同じseedと再挑戦で同じ体格/配置/行動、本人だけ生きている場合の成功をテストへ書く。
- [ ] **P5-2:** 体格と質量を対応させ、待機・手すり・しゃがみ・ランダムジャンプを実装する。準備画面で確認後の人数/体格の再抽選を禁止する。
- [ ] **P5-3:** 脚/背骨の損傷状態を持ち込んで30階・103階を探索する。q=0.35を含め成功可能性と乗客への引っかかりを確認し、開始条件が常に失敗を強制する組合せを修正する。
- [ ] **P5-4:** `npm run test:physics -- tests/physics/passengers.test.ts tests/physics/hard-carryover.test.ts`と再校正を通す。締切後の未処理ジャンプ予定を破棄し、3人・同時ジャンプ・天井破片・期限内決着を測定して、`feat: add seeded hard-mode passengers`としてコミットする。

**完了条件:** ヒントを使う再挑戦が同じ条件でできる。NPCの結果でプレイヤーの生還表示が反転しない。

### P6. 成功・失敗の演出、スキップ、リプレイ

**作成:** `src/replay/record.ts`, `player.ts`, `src/audio/events.ts`、`tests/physics/skip.test.ts`, `tests/unit/replay.test.ts`、`docs/validation/effects-review.md`。

**受け取るもの:** 物理フレーム、接触と結果イベント。**渡すもの:** `recordFrame(frame: ReplayFrame): void`、`seekReplay(tick: number): ReplayFrame`、`fastForward(session: SimulationSession): Promise<AttemptTerminal>`。正常と技術的中断の両方を、そのままP0へ渡す。

- [ ] **P6-1:** 通常・遅い描画・一時停止を挟む・スキップで、同じfixtureの生死・18部位・得点・失敗数・endTickが一致する確認を書く。技術的中断も同じ物理tickで起こり、入力中のスキップは受理しない。
- [ ] **P6-2:** 無傷/軽傷/重傷/死亡/天井突破/巻き込まれの演出と音を実際のイベントへ結び付ける。目立つ効果が階数や操作を隠さないよう調整する。
- [ ] **P6-3:** 0.5倍・0.1倍・停止・時刻選択・視点変更を記録再生だけで行う。スキップは同じ物理刻みを処理し、一定時間ごとに画面へ制御を返す。記録を破棄するときにメモリと音を解放する。
- [ ] **P6-4:** `npm run test:physics -- tests/physics/skip.test.ts`、`npm run test:unit -- tests/unit/replay.test.ts`を通す。演出動画と試聴結果を残し、`feat: add outcome effects and deterministic replay`としてコミットする。

**完了条件:** 短時間の成功/失敗を見て違いがわかる。病院、救急、床の変形、流血を追加しない。

### P7. 画面・実験モード・言語・中断を仕上げる

**作成:** `src/ui/*`, `src/i18n/*`, `src/storage/settings.ts`, `results.ts`、`tests/e2e/game-flow.spec.ts`, `mobile-layout.spec.ts`, `experiment.spec.ts`、`tests/unit/locales.test.ts`。

**受け取るもの:** P0〜P6の進行・結果・描画。**渡すもの:** `renderScreen(state: RunState): void`、`validateExperiment(input: unknown): ExperimentConfig | ValidationError`、`pauseForVisibility(): void`、`resumeFromPause(): void`。

- [ ] **P7-1:** スマートフォンの開始→設定→落下→結果→再挑戦を先に通すテストを書く。スクロール領域とプレイ領域を分け、連打/押しっぱなし/複数指でジャンプが増えないことを確認する。
- [ ] **P7-2:** P0のExperimentConfigへ2〜300階・1〜3人・完了回数1〜99/無制限・怪我設定の画面をつなぐ。指定階のまま進行し、10回設定で3死亡しても継続、中断は回数へ含めず、死亡時の怪我を復元する。`npm run calibrate -- --floors=2-300 --profiles=all --experiment`で実験の参考表を用意し、生還候補の有無も表示する。
- [ ] **P7-3:** 15言語を全文に適用し、保存→対応ブラウザ言語→日本語を確認する。音ON/OFF/音量を保存し、手動再開時の音許可失敗を許容する。文字入力中のSpace・IME確定で開始やジャンプを起こさない。
- [ ] **P7-4:** `npm run test:e2e -- --project=webkit`と`npm run test:unit -- tests/unit/locales.test.ts`を実行する。縦横・402×700・非表示/復帰・保存禁止を確認して、`feat: complete mobile flow experiment and localization`としてコミットする。

**完了条件:** 実機確認に進める一通りのゲームがある。ブラウザ自動テストの結果をiPhone実機検証と呼ばない。

### P8. 実験場連携・送信・共有

**作成:** `src/integration/lab.ts`, `share.ts`, `src/storage/outbox.ts`, `ranking-manifest.json`、`tests/integration/lab.test.ts`, `tests/e2e/share-ranking.spec.ts`、`docs/validation/lab-contract.md`。

**受け取るもの:** 開始時の公開情報を含む`RunState/RunResult`、登録済みゲーム/モード識別子。**渡すもの:** `recordRunStart(run: Readonly<RunState>): Promise<Receipt>`、`submitRunResult(result: Readonly<RunResult>): Promise<Receipt>`、`fetchTop30(mode: 'normal' | 'hard'): Promise<RankingEntry[]>`。開始関数は呼出時のrunId/mode/participationを複写し、非同期中も固定する。現在の名前設定を追加引数で受け取らない。これらは内部窓口名であり、登録済み関数名ではない。

- [ ] **P8-1:** [連携調査資料](../../reference/lab-integration-evidence.md)を読んだうえで、正式URL・登録ID・保存先・参加者識別・読取/送信関数・本番適用状態を読み取りで照合し、`lab-contract.md`へ記録する。波数1〜30の関数へ階数をそのまま渡さない。
- [ ] **P8-2:** 模擬応答で名前なし/あり開始、開始後の改名/消去、同一ID再送、0点、全突破、3失敗、リタイア、切断、古い応答を検証する。Receiptの成功/再送待ち/拒否/対象外を分け、開始計測と成績受付で二重集計しない。
- [ ] **P8-3:** 現行契約に適合した変換と送信待ち保存を実装する。匿名開始後に名前を入力しても過去結果は公開しない。実験では送信しない。キー値を文書やfixtureへコピーせず、秘密キーを配信しない。
- [ ] **P8-4:** `npm run test:integration`と`npm run test:e2e -- tests/e2e/share-ranking.spec.ts`を通す。Xを開けない場合の本文/URLコピー、画像保存、最大30参加者、500件単位の詳細リンクを確認し、`feat: integrate lab records rankings and sharing`としてコミットする。

**完了条件:** 模擬通信と、可能な場合は分離した試験環境で契約を確認済み。本番に架空スコアを残さない。台帳登録やDB変更が必要なら、対象・変更・戻し方を別PR/資料にまとめる。

### P9. 通し検証・公開準備

**作成:** `.github/workflows/ci.yml`, `pages.yml`、`docs/validation/release-check.md`。**変更:** 正式URL・OGP・配信設定・README。

**受け取るもの:** P0〜P8の成果物・検証資料。**渡すもの:** 実装PR、同じコミットから作った配信成果物、実機チェック結果、公開後の確認手順。

- [ ] **P9-1:** `npm ci`、`npm run typecheck`、`npm run test:unit`、`npm run test:physics`、`npm run test:integration`、`npm run test:e2e`、`npm run build`を同じコミットで実行し、結果と環境を保存する。
- [ ] **P9-2:** iPhone 17 Pro Safariで縦横・402×700相当・3人・103階・最大脚力・天井突破・スキップ・10ゲーム連続・アプリ切替・音・X共有を確認する。実機が使えない項目は未実施とし、本人がiPhoneで確認できる画面と手順を用意する。
- [ ] **P9-3:** GitHub Pagesの対象ブランチ、出力先、権限を実物で確認し、PRでは検証のみ、本人のマージ後の対象コミットから配信する設定を作る。リポジトリ名から公開済みURLを推測して実験場へ登録しない。
- [ ] **P9-4:** 変更・実測・未確認・連携変更・戻し方をPRへ記載する。公開の指示とマージを確認した後に、公開URL、モデル/音の404、共有画像、実験場導線、記録の読戻しを確認する。

**完了条件:** A01〜A22を実施した証拠があり、未実施の項目は明示される。性能、翻訳自然さ、実機試聴、本番確認をコード検査だけで合格にしない。

## 6. コマンドと検証の約束

コマンドは今後P0で作る`package.json`へ登録する予定。今回の文書PRで未存在のコマンドを実行済みとは報告しない。

| コマンド | 期待する結果 |
| --- | --- |
| `npm run typecheck` | 型の不整合なし |
| `npm run test:unit` | 抽選、進行、得点、怪我、称号、言語の境界が合格 |
| `npm run test:physics` | 保存した入力と条件で同じ結果、高速すり抜けなし |
| `npm run test:integration` | 匿名/名前付き、再送、失敗、古い応答が正しく処理される |
| `npm run test:e2e` | 通常の画面遷移とモバイル操作が完了する |
| `npm run test:assets` | 素材参照、必要骨、尺度、出典一覧に欠損がない |
| `npm run calibrate` | 指定条件の探索と有限の基準表を出し、成功/失敗・形状/損傷/物理の版を保存する |
| `npm run build` | 公開用成果物を作り、不要な編集元・秘密値を含まない |

数式や履歴反映には自動テストを使い、顔の形・演出・音・実機操作は画像、動画、試聴、実操作で確認する。見た目だけの小変更に実装を写した無意味なテストを増やさない。不具合があれば再現する条件を一つ追加して直す。

## 7. 工程間の受け渡しと保留条件

| 判断点 | 必要な証拠 | 未達の場合 |
| --- | --- | --- |
| 物理を採用できるか | 代表階、全有効階、重傷の成功域と入力幅 | P1へ戻す。単位だけ整えて物理成立を宣言しない |
| モデルを採用できるか | 複数視点、関節、握り、主対象端末の表示 | 元モデルと材質を修正。生成済みという理由だけで採用しない |
| 3人を動かせるか | 最高階・同時ジャンプ・天井破片の測定 | 描画/物理構成を調整。確定の3人仕様を黙って削らない |
| 外部記録へつなげられるか | 現行関数・ID・名前・スコア範囲・重複防止の照合 | 通信部分だけ保留し、ゲームの検証を続ける |
| 公開できるか | 本人のマージ、実機記録、公開設定、正式URL | 未完了を明示。仮URLや未検証の記録を公開済みと扱わない |

ゲーム係数を変えたら`rulesetVersion`を変え、fixtureと称号境界を更新する。旧版と新版の公式記録を混ぜない方法が連携先にない場合、ランキングを有効化する前に対応を設計する。

## 8. 根拠と現在の検証範囲

物理・Three.js・ブラウザ制約の出典は要件仕様書のS01〜S08にまとめる。採用候補の作業道具は [Vite](https://vite.dev/guide/)、[Vitest](https://vitest.dev/guide/)、[Playwright](https://playwright.dev/docs/intro) の公式資料を実装開始時にも照合する。依存の最新版番号を未確認のまま書かない。

この文書PRの確認は、会話要件との対応、文書同士の矛盾、相対リンク、数式の例、Gitの差分、PRの作成状態まで。ゲーム本体のビルド・性能・実機・本番記録は今後の工程である。
