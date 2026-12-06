# OLYMPUS — 低コスト。高品質。必要なときはローカルで。

<img src="public/header.svg" alt="OLYMPUS" width="100%">

<p align="center">
  <a href="README.md"><img src="public/diagrams/lang-en.svg" alt="English" height="26"></a>
  <a href="README.pt-BR.md"><img src="public/diagrams/lang-pt-BR.svg" alt="Português" height="26"></a>
  <a href="README.es.md"><img src="public/diagrams/lang-es.svg" alt="Español" height="26"></a>
  <a href="README.fr.md"><img src="public/diagrams/lang-fr.svg" alt="Français" height="26"></a>
  <a href="README.de.md"><img src="public/diagrams/lang-de.svg" alt="Deutsch" height="26"></a>
  <a href="README.ja.md"><img src="public/diagrams/lang-ja.svg" alt="日本語" height="26"></a>
  <a href="README.zh.md"><img src="public/diagrams/lang-zh.svg" alt="中文" height="26"></a>
  <a href="README.ar.md"><img src="public/diagrams/lang-ar.svg" alt="العربية" height="26"></a>
</p>

<sub>OLYMPUS v0.1.25 · README.ja.md</sub>

> ****プロジェクトタブ:** プロジェクトごとに1つのターミナルをマウントし、それぞれ独自の OpenCode 会話・トランスクリプト・キューを持ちます。タブは永続化され、Alt+1…9 で切替、バックグラウンド実行はストリーミングを続けます。識別子はフォルダ名（`aime`、`AIME` エイリアスではない）で、パルテノンの Atlas ヘッダーはライトテーマに従います。 **v0.1.25 — 最適化、Brain v2、i18n ロングテール。** パルテノンとスマホは、有効な戦略 + Smart Burn から Atlas の**実効**モデルを表示します（固定の HY3 ではありません）。Settings/Provider Settings はポリシー、モデル源、Atlas のレーンを公開します。Burn は**品質で計画し、安く実行**します。新しい5時間サイクルは daily/top レーンで開き、5時間/週の窓が埋まったときだけ下がります。Apollo と Atlas は計画レーンを維持します。**最適化:** 永続化された hop バリアント切替（`standard`/`low`。実測 B5 プローブで思考トークン約83%削減）を次の hop 境界から適用し、`OLYMPUS_HOP_VARIANT` が優先されます。**Brain v2:** 決定論的でモデル不要のスコアカード（`npm run brain:v2`、`reports/brain-v2.json`）: **218 アクティブ · 187 プロジェクト · 0 クイック · 51 知識 · 約95k コンテキストトークン · 信頼度平均 0.669 · retrieval P@5 73% / MRR 0.733** を Settings に表示。**i18n:** Craft、MCP、参照、Logs、Live Preview、Vault、Benchmarks、フレーム、タスクシート、Patch notes のクローム、Parthenon/ステータス/Settings/通知/provider settings を**8言語**で。正直な限界: Patch notes のリリース項目は英語のソースデータのままです。Runtime **60/60**。**

## クイックスタート

**クリーンな clone からデスクトップアプリまで 5 コマンド。**

```bash
git clone https://github.com/texugo7badger/olympus.git
cd olympus
npm install
npm run build:app
npm start
```

<p align="center"><img src="public/diagrams/guide-ja.svg" alt="OLYMPUS クイックスタートガイド" width="100%"></p>

`npm start` は OLYMPUS を専用のデスクトップウィンドウで開きます。最初のターミナルメッセージが warm セッションを起動し、以降のメッセージは同じコンテキストを再利用します。

**AppImage がよいですか？** [Releases](https://github.com/texugo7badger/olympus/releases) から最新の `OLYMPUS-*.AppImage` をダウンロードして:

```bash
chmod +x OLYMPUS-*.AppImage
./OLYMPUS-*.AppImage
```

プロバイダーは OpenCode 内で一度だけ認証します（OLYMPUS に API key 欄はありません）: `olympus opencode` → `/connect` → OpenCode Go（プラン）または OpenCode Zen（従量課金）。ゼロコストの道は **Local** — Ollama、LM Studio、vLLM、llama.cpp、または OpenAI 互換エンドポイント（[LOCAL-LLM.md](LOCAL-LLM.md)）。

## スクリーン

動作中の OLYMPUS アプリのクリーンな画面。脳とチャット、モックアップはありません。

<div align="center">

<a href="screenshots/olympus.png"><img src="screenshots/olympus.png" width="100%" alt="OLYMPUS — 脳のアトラスとアポロンとのチャット" /></a>

<sub>**OLYMPUS** · 左に 3D の脳、右にアポロンとのチャット。</sub>

</div>

<p align="center"><img src="public/diagrams/screens-ja.svg" alt="脳のアトラスとアポロンとのチャット" width="100%"></p>

## OLYMPUS とは

OLYMPUS は OpenCode 上に構築されたマルチエージェント AI ワークスペースで、独立した Electron デスクトップアプリとしてパッケージされています。**アポロン**だけがあなたと話す神です。彼が DAG を計画し、実行を **アトラス** と専門の神々に渡します。キャンペーンはディスク上の小さな hop として走ります — セッションは lane、ディスクがキャンペーンを運ぶ — ので、アプリの再起動、プロバイダーの不調、ウィンドウを閉じても作業は消えません。

脳は完了した hop から学びます。経験的インスティンクトがサンプルと信頼を増やし、ゲートは両方の特定タグが一致したときだけショートサーキットします。

## 経済 — お金はどこへ行くのか

<img src="public/diagrams/economy-flow.svg" alt="経済フロー: プロンプト → 計画 → hop → モデル → キャッシュ/ショートサーキット → コスト" width="100%">

このマシンの 30 日間は、3 つの数字と 1 つの拒否です:

- **$40** — サブスクリプション;
- **$190** — ユーザーが報告した AI/モデル価値（市場/リスト参照）;
- **~$113–125** — 測定月の OLYMPUS 台帳の list value。

差額は割引クーポンではありません。キャッシュヒット、適切な lane へのルーティング、ボリューム向けの安価なワークホース、Free/Local 作業、コンテキスト全体を再送しない小さな hop によるものです。ラベルは厳格です: **step cost** はプロバイダーのステップ単価、**list value** は公開カタログ価格、**請求書は不明** — UI はそれらを偽の合計に足しません。

## 最新リリース

**プロジェクトタブ:** プロジェクトごとに1つのターミナルをマウントし、それぞれ独自の OpenCode 会話・トランスクリプト・キューを持ちます。タブは永続化され、Alt+1…9 で切替、バックグラウンド実行はストリーミングを続けます。識別子はフォルダ名（`aime`、`AIME` エイリアスではない）で、パルテノンの Atlas ヘッダーはライトテーマに従います。 **v0.1.25 — 最適化、Brain v2、i18n ロングテール。** パルテノンとスマホは、有効な戦略 + Smart Burn から Atlas の**実効**モデルを表示します（固定の HY3 ではありません）。Settings/Provider Settings はポリシー、モデル源、Atlas のレーンを公開します。Burn は**品質で計画し、安く実行**します。新しい5時間サイクルは daily/top レーンで開き、5時間/週の窓が埋まったときだけ下がります。Apollo と Atlas は計画レーンを維持します。**最適化:** 永続化された hop バリアント切替（`standard`/`low`。実測 B5 プローブで思考トークン約83%削減）を次の hop 境界から適用し、`OLYMPUS_HOP_VARIANT` が優先されます。**Brain v2:** 決定論的でモデル不要のスコアカード（`npm run brain:v2`、`reports/brain-v2.json`）: **218 アクティブ · 187 プロジェクト · 0 クイック · 51 知識 · 約95k コンテキストトークン · 信頼度平均 0.669 · retrieval P@5 73% / MRR 0.733** を Settings に表示。**i18n:** Craft、MCP、参照、Logs、Live Preview、Vault、Benchmarks、フレーム、タスクシート、Patch notes のクローム、Parthenon/ステータス/Settings/通知/provider settings を**8言語**で。正直な限界: Patch notes のリリース項目は英語のソースデータのままです。Runtime **60/60**。

## アーキテクチャ概観

![OLYMPUS architecture](public/diagrams/architecture.svg)

10 の神が **Symphony** を通じて計画・ディスパッチ・実行します。決定論的な背骨がディスク上の成果物を伴う小さな hop を歩み、Vault が脳を運びます。同じ Next サーバーがデスクトップと電話にサービスします。詳細: [ARCHITECTURE.md](ARCHITECTURE.md)。

## walk の流れ

![The hop runtime](public/diagrams/hop-runtime.svg)

計画は DAG になり、DAG はバランスされます（1 神あたり最大 40%）。walker は最大 3 hop を実行し、トランスポートは warm を優先して spawn にフォールバックし、**検証が決定します** — モデルの主張ではありません。予算: キャンペーン 60 分、hop 30 分、14 tool calls、16k 出力トークン。park は原因を名付け、ディスクから再開します。

## OLYMPUS — 1回の呼び出しを端から端まで

<img src="public/diagrams/core-flow-ja.svg" alt="OLYMPUS — 1回の呼び出しを端から端まで" width="100%">

## トークン経済

コンテキストは圧縮され引用されます。台帳は **step cost**、**list value**、**請求書**（GO では不明 — 決して捏造しない）を分離します。キャッシュヒットは測定され、推測されません。[TOKEN-ECONOMY.md](TOKEN-ECONOMY.md) を読んでください。

## テストと証拠

![Evidence](public/diagrams/testing.svg)

72 スイートで **72 PASS / 0 FAIL / 0 declared skip** が v0.1.17 の安定ゲートです（クリーンな clone では 37 公開、ローカルスイートはライブのアプリ/Vault が必要）。前回の v0.1.2 ゲートは 57/57。`npm run hygiene -- --battery` は 9 つのゲート（typescript、lint、docs、i18n、strategy-sync、privacy、suite-manifest、audit-high、extension-audit）を実行します。100-hop の決定論的認定は合格（100/100、p50/p95 189/225 ms）。8 時間 soak は**主張しません**。キャンペーンの経済は `npm run cost:audit`（tokens/hop、cache hit、list value、請求書不明）で測定され、ドキュメントは `npm run docs:check` でゲートされます。[TESTING.md](TESTING.md) と [HYGIENE.md](HYGIENE.md) を読んでください。

## レスポンシブ設計

電話、タブレット、デスクトップ、TV は 1 つのマシンです。`/m` はプレミアムな電話サーフェス、デスクトップシェルはリサイズ可能、ステータスバーは折りたたまれ、performance mode は低スペック向けの 1 スイッチです。ブレークポイント、ルール、キューは [RESPONSIVE.md](RESPONSIVE.md) にあります。

## 言語 — OLYMPUS はグローバル

![Languages](public/diagrams/languages.svg)

Settings のセレクターはアプリのクローム、ターミナル、ビルドキュー、プロジェクト、参照カタログ、Pattern Studio、神々の返答に即座に適用されます。チャットは言語をモデルに運び、声は同じ言語から選ばれます。アラビア語はファーストクラスの RTL で、デスクトップコアは 332/332 翻訳済みです。

| | | | | | | | |
|---|---|---|---|---|---|---|---|
| **English** | **Português** | **Español** | **Français** | **Deutsch** | **日本語** | **中文** | **العربية** |

神の名前と領域もローカライズされます — Português では *Apolo, Atena, Hefesto, Perséfone*、Français では *Apollon, Athéna, Héphaïstos*、日本語では *アポロン, アテナ*。欠けたキーは英語にフォールバックするので、部分辞書が空白を描くことはありません。完全な表と音声ロケールは [LANGUAGES.md](LANGUAGES.md) にあります。

## モバイルコンパニオン — walk は机を離れる

![Mobile companion](public/diagrams/mobile.svg)

**v0.0.71。** 電話で `/m` を開きます — 1 画面、ボイスファースト: プラズマリングが画面を満たし、**中央のマイクを押し続けて**話し、離します。サーバー STT が文字起こしし、リクエストはアクティブプロジェクトの lane でアポロンへ送られます。リング下の神の列で声/ペルソナを選び、詳細シートにキャンペーン、プロジェクト、ライブプレビュー、git、コスト、テーマ、言語があります。クリエイティブボタンは `/m/studio` を開きます。デスクトップのクリエイティブサーフェスを 320 px からタブレットまでレスポンシブにし、神ごとの進捗、開発フィード、プロンプトキュー、同じリングを備えます。ペアリングはステータスバーの QR で、トークンは URL フラグメントを移動し、クエリ文字列は使いません。外出先では **start remote tunnel** が電話用の HTTPS Cloudflare リンクを作ります（終わったら停止）。テーマは PC と双方向に追従し、クリエイティブな粒子フィールドも一緒に動きます。LAN モードへの切り替えは明示的で、再起動が必要だと表示します。トークンをローテーションすると、ペアリングした全電話を取り消せます。

プレビューはクライアントの推測ではなく、サーバーの回答になりました。`GET /api/olympus/projects/preview?slug=` がポートを検査し、到達可能な URL を返します。同じ Wi-Fi ならデスクトップの LAN IPv4、外出中ならポートごとの HTTPS `cloudflared` トンネルです（旧 `http://<location.hostname>:<port>` はトンネルでは絶対に動きません — ホストが違う、mixed content）。電話から dev server とトンネルを開始/停止できます。電話はデスクトップの言語を話し（共有の選択を読み、決して上書きしない）、`/m/studio` はクリエイティビティの表面です。同じ粒子、オーブ、神ごとの声を片手用に積み重ねます。各神は 8 言語すべてでギリシャの異名と口調（光のポイボス、二世界のコレー、先見者）を保ちます。

セキュリティモデルと正直な限界は [MOBILE.md](MOBILE.md) を読んでください。

**Talent Studio** はファーストクラスのルート（`/talent`）とステータスバーボタンです。神のアニメーションシンボル、10 のセクターチップ、5 つの温度ドット、速度、出力予算、品質 — 保存・エクスポート可能で、ビルドプロンプトに入ります。

## クリエイティブモード — 疑問を抱ける進捗

![Creative mode](public/diagrams/creative.svg)

クリエイティビティ画面（デスクトップと電話）は同じサーフェスです。ライブ開発フィード、進捗バー（完了 ÷ **現在の計画** — 新しいプロンプトで計画が大きくなれば下がることもあります）、神ごとのバー、ビルドクリスタル、プロンプトキュー、プラズマリング。**リング内のマイクを押し続けて**話し、離します。サーバー STT が文字起こしし、リクエストはプロジェクトの lane でアポロンへ。神のバーをタップすると、その神が数字をあなたの言語で音声で説明します。電話はデスクトップの神と声のスイッチをミラーします。

**ローダーはテーマのロゴです。** 星の球が峰の周りを漂い、起動時に光が満ちます。PC と電話で同じコンポーネント、60 FPS、stable mode では静的。

![The stardrift loader](public/diagrams/loader.svg)

**通知はあなたのパレットに従います。** アプリが見えているとき、トーストはテーマ化され（タイプアクセント + あなたの bg/panel/text）、隠れているときは OS が通知を所有しシステムテーマに従います — 隠さず明示します。

![Themed notifications](public/diagrams/notifications.svg)

## テーマ — 18 ファミリーとパレットラボ

各テーマはアプリ、ターミナル、脳、ローダー、トレイ、システムアイコン、スクロールバーを塗り替えます。完全なギャラリーは [screenshots/THEMES.md](screenshots/THEMES.md) にあり、カードをクリックで開けます。

| | | |
|---|---|---|
| [<img src="screenshots/themes/olympus.svg" width="360" alt="Olympus" />](screenshots/themes/olympus.svg) | [<img src="screenshots/themes/obsidian.svg" width="360" alt="Obsidian" />](screenshots/themes/obsidian.svg) | [<img src="screenshots/themes/ember.svg" width="360" alt="Ember" />](screenshots/themes/ember.svg) |
| [<img src="screenshots/themes/violet.svg" width="360" alt="Violet" />](screenshots/themes/violet.svg) | [<img src="screenshots/themes/forest.svg" width="360" alt="Forest" />](screenshots/themes/forest.svg) | [<img src="screenshots/themes/ice.svg" width="360" alt="Ice" />](screenshots/themes/ice.svg) |
| [<img src="screenshots/themes/parchment.svg" width="360" alt="Parchment" />](screenshots/themes/parchment.svg) | [<img src="screenshots/themes/eclipse.svg" width="360" alt="Eclipse" />](screenshots/themes/eclipse.svg) | [<img src="screenshots/themes/mist.svg" width="360" alt="Mist" />](screenshots/themes/mist.svg) |
| [<img src="screenshots/themes/blossom.svg" width="360" alt="Blossom" />](screenshots/themes/blossom.svg) | [<img src="screenshots/themes/sand.svg" width="360" alt="Sand" />](screenshots/themes/sand.svg) | [<img src="screenshots/themes/mint.svg" width="360" alt="Mint" />](screenshots/themes/mint.svg) |
| [<img src="screenshots/themes/vampire.svg" width="360" alt="Vampire" />](screenshots/themes/vampire.svg) | [<img src="screenshots/themes/celestial.svg" width="360" alt="Celestial" />](screenshots/themes/celestial.svg) | [<img src="screenshots/themes/abyss.svg" width="360" alt="Abyss" />](screenshots/themes/abyss.svg) |
| [<img src="screenshots/themes/rosewood.svg" width="360" alt="Rosewood" />](screenshots/themes/rosewood.svg) | [<img src="screenshots/themes/ivory.svg" width="360" alt="Ivory" />](screenshots/themes/ivory.svg) | [<img src="screenshots/themes/paper.svg" width="360" alt="Paper" />](screenshots/themes/paper.svg) |

プリセットに加え、**palette lab** は色相 + ハーモニーからファミリーの 14 色を生成し、コントラスト下限（テキスト ≥ 7:1、dim ≥ 4.5:1、アクセント ≥ 3:1）を守ります。適用するとすべてのサーフェス — OS アイコンまで — が従います。

## 声 — 神々は話し、聞く

**彼らは話します。** 無料のオープンソース [`edge-tts`](https://github.com/rany2/edge-tts) レーンが、選択した言語で 10 の神それぞれに個性的で落ち着いたニューラル音声を与えます — API key 不要。アポロンは温かく慎重、ヘパイストスは深くゆっくり、ヘルメスは速く軽やか。Pattern Studio のオーブは有機的なプラズマ球で、神が話す間に広がり、アクティブな神の色に染まります。ターミナルは最終返答を 1 回の run につき 1 度話します。

**彼らは聞きます。** studio でマシンの任意のオーディオ入力を選び、マイクを押して話します。クリップは [`faster-whisper`](https://github.com/SYSTRAN/faster-whisper) でローカルに文字起こしされ（Whisper base、ffmpeg 経由 → 16 kHz PCM）、そのテキストがあなたの質問として送られます。神はペルソナで答え、回答を話します。STT のために**音声がマシンの外に出ることはありません**。

声は**あなたが尋ねたことだけ**に答えます — walk をナレーションしません。ニューラルレーンがない場合、アプリはブラウザ音声にフォールバックし、そう告げます。`GET /api/olympus/voice/status` は TTS、STT、ffmpeg の正直な状態を報告します。

**要件:** `pip install --user --break-system-packages edge-tts faster-whisper` と PATH 上の `ffmpeg`。最初の文字起こしで Whisper base モデル（約 74 MB）をダウンロードし、faster-whisper がキャッシュします。

## 主な機能

![Key features](public/diagrams/features.svg)

| 機能 | 内容 |
|---------|--------------|
| **10 Gods** | Apollo (primary) + Atlas (orchestration) + 7 specialists + Callimachus (background vault curator). Each has a fixed domain and model. |
| **61 Demigods** | Unprefixed live specialists organized under `.opencode/prompts/agents/demigods/<god>/`; 61 never-used ids archived with a one-command restore. |
| **Symphony v1.0** | Latent God↔Demigod protocol. Every dispatch is a `VibrationalSignature` — no textual dispatch path. The old 70–90% transport claim was **refuted in CAL-1**; the protocol is real, the saving is measured per campaign. |
| **VaultBrain v3.0** | Self-curating brain at `~/OLYMPUS-VAULT/05_Auto_Learning/`. Seed + empirical + archive instincts, cross-god patterns, 7-stage maintenance loop. |
| **Cascading Compression** | 5 layers, wired. The percentages were **design math**, not measured; the measured economy today is the hop shape + an 89.7% cache hit (`npm run cost:audit`). |
| **Hot/Warm/Cold Tiers** | Loads mastered + stack-relevant skills. `[DESIGN]` — no A/B measurement yet; the instinct gate measured **0 short-circuits in 4,754 evaluations** and is retired (`GATE.md`). |
| **3D Brain Atlas** | Three.js / Canvas2D visualization of gods, instincts, knowledge, and Symphony vibrations. Brain view shows only Gods / Instincts / Knowledge (Skills, Evolved, and Projects removed for focus). Scope filters (Global / Stack / Project / Cross-stack) narrow the view. |
| **Editor Bridge** | No built-in code editor — OLYMPUS launches your preferred IDE (Zed, VSCode, VSCodium, Cursor) on the active project and shares the live terminal via a token-gated WebSocket bridge. Use `olympus terminal` in any editor to attach. See [EDITORS.md](EDITORS.md). |
| **Native Terminal** | Built-in `node-pty`/`xterm.js` terminal — shared live with your IDE via the Terminal Bridge (port 3740). |
| **Warm Session** | One persistent `opencode serve` per app run — the first terminal message cold-starts it, every following message reuses the running server + session (no cold start, context retained). Applies to all strategies. |
| **Vault Backup** | Auto-commit (every 5 min) + manual push to a private GitHub repo via `isomorphic-git`. |

## パンテオン

![The pantheon](public/diagrams/pantheon.svg)

| 神 | 領域 | モデル（go-balanced） |
|-----|--------|---------------------|
| **Apollo** | Planning & architecture | DeepSeek V4.1 Flash (1M ctx / 384k out) |
| **Atlas** | Orchestration & execution | Hy3 |
| **Artemis** | Security / auditing | DeepSeek V4.1 Flash |
| **Athena** | Frontend / design | DeepSeek V4.1 Flash |
| **Dionysus** | QA / testing | MiMo-V2.6-Flash |
| **Hephaestus** | Backend / infrastructure | DeepSeek V4.1 Flash |
| **Hermes** | Integrations / APIs / MCPs | MiMo-V2.6-Flash |
| **Persephone** | Database / persistence | DeepSeek V4.1 Flash |
| **Prometheus** | DevOps / CI-CD / deploy | MiMo-V2.6-Flash |
| **Callimachus** | Background vault curator | DeepSeek V4.1 Flash |

上の表は **go-balanced** ロスター（既定）です。DeepSeek V4.1 Flash（1017 ライン）は GO 戦略の優先レーン、DeepSeek V4 Pro は引退、プランナーはすべての GO 戦略で DeepSeek V4.1 Flash、旧 GLM-5.3 プランナールールは引退しました。

## アーキテクチャ（概要）

![The three layers](public/diagrams/architecture-brief.svg)

## 戦略

![Strategies](public/diagrams/strategies.svg)

**4 つの plan-aware GO ティア。** 各ティアは GO マップとより強い **GO Plus** マップを宣言し、`apply-strategy.js` が `~/.olympus/go-plan.json` を読んで正しい方を書き込みます。`go-max-quality` は隠れたレガシーエイリアスのままです。

| ティア | GO マップ | GO Plus マップ |
|------|--------|-------------|
| `go-ultra` | Apollo DeepSeek V4.1 Flash · Atlas Hy3 · Kimi K3.1 Pro (backend/frontend/security) · Hy4 Preview (QA) · MiMo V2.6 Pro (integrations) · GPT-5.6 Luna (data/DevOps) · Callimachus DeepSeek | the same top roster |
| `go-quality` | Apollo DeepSeek · Atlas Hy3 · Kimi K3.1 Pro (backend/security) · DeepSeek (frontend/QA/DB/vault) · MiMo Flash (integrations/DevOps) | Kimi on frontend too · Hy4 Preview QA · MiMo Pro integrations · GPT-5.6 Luna data/DevOps |
| `go-balanced` (default) | Apollo DeepSeek · Atlas Hy3 · DeepSeek specialists · MiMo Flash on the volume gods | Kimi backend/security · Hy4 Preview QA · MiMo Pro integrations · GPT-5.6 Luna DevOps |
| `go-budget` | Apollo DeepSeek · Atlas Hy3 · DeepSeek specialists · MiMo Flash on volume + vault | MiMo Pro on the volume gods · MiMo Flash on the vault |

**ZEN は明示的な上限付き PAYG。** `zen-max-quality`、`zen-balanced`、`zen-budget` は 5h/週/月の **USD + トークン上限**（月 $400 / $150 / $50、対応するトークン上限付き）を宣言します。支出ブレーキは戦略上限を `cost-caps.json` と env caps に統合し、より厳しい値が勝ちます。これは上限であり、請求書ではありません。

**カスタム戦略は編集可能。** Settings から作成、編集、複製、削除。固定数制限なし。任意の月次 USD/トークン上限。各モデルは OpenCode に実際に登録されたプロバイダーに対して検証されます。Builder は**現在の**戦略から始まるので、単純な Start がライブ設定を誤って切り替えることはありません。

**Local はあなたのハードウェアで動きます。** OLYMPUS は Ollama `:11434`、LM Studio `:1234`、vLLM `:8000`、llama.cpp `:8080`、または OpenAI 互換エンドポイントを検査し、何も応答しなければ probe テーブルとともに適用を拒否します。要件: tool calling + 32k 以上のコンテキスト。[LOCAL-LLM.md](LOCAL-LLM.md) を参照。

**レーンの真実（v0.1.24）。** OpenCode **2.4.5** は分離ゲート後に固定。実際の 1 トークン probe で DeepSeek V4.1 Flash、MiMo V2.6 Flash/Pro、Hy3、Kimi K3/K3.1 Pro、GLM-5.3-Flash、GPT-6/5.6 Luna、Hy4 Preview を確認。**Gemini 4 Argon はプロバイダーで HTTP 404**、qwen3.8-flash/max、qwen3.7-plus、minimax-m3 は「requires an API key」を返し、どれも役割を与えられません。Settings カードはアクティブなプランと実行されるマップを示し、Cost テーブルは `opencode.json` に実際に適用されたモデルを読みます。

神ごとの完全なマトリクス、caps、Strategy Builder は [MODEL-STRATEGIES.md](MODEL-STRATEGIES.md) を参照。

## アンインストール

Vault セーフ — 確認なしに Vault やプロジェクトフォルダーを削除しません。

```bash
bash scripts/install/uninstall.sh
```

## ドキュメント

| ドキュメント | 説明 |
|----------|-------------|
| [AGENTS.md](AGENTS.md) | The 10 gods, 61 demigods, dispatch protocol, instinct system, Symphony |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Layered architecture, plugin/MCP stacks, cache instrumentation, Symphony |
| [EDITORS.md](EDITORS.md) | Supported external editors (Zed, VSCode, VSCodium, Cursor), per-OS install commands, Terminal Bridge protocol |
| [MODEL-STRATEGIES.md](MODEL-STRATEGIES.md) | LLM strategy reference — GO plan strategies, Zen (private models), Local (your hardware), the Strategy Builder, demigod inheritance, switching strategies |
| [BENCHMARKS.md](BENCHMARKS.md) | Eval harness (CI golden tasks) + always-on opt-in benchmark recording (real-world metrics), vault pruning policy |
| [BRAIN-HEALTH.md](BRAIN-HEALTH.md) | The four brain pools, what Compact Brain vs the recycler does, the health score and the before/after benchmark |
| [VOICE.md](VOICE.md) | The voice ladder (Chatterbox / Kokoro / edge-tts), licenses, per-god profiles and setup |
| [LANGUAGES.md](LANGUAGES.md) | The eight locales, Arabic RTL coverage, speech locales and the honest mobile fallback |
| [MOBILE.md](MOBILE.md) | The phone companion (/m), pairing, the tunnel and the security model |
| [RESPONSIVE.md](RESPONSIVE.md) | Breakpoints, the phone/tablet/desktop/TV rules and performance mode |
| [MEDIA.md](MEDIA.md) | The honest media & growth matrix — image lanes, hardware tiers, Craft app maturity, games/marketing pilot, guardrails |
| [TOKEN-ECONOMY.md](TOKEN-ECONOMY.md) | Token cost flow — how OLYMPUS achieves quality at low cost |
| [TESTING.md](TESTING.md) | Test strategy, the stable gate numbers and the evidence trail |
| [LOCAL-LLM.md](LOCAL-LLM.md) | The local strategy and the honest hardware table |
| [STABILITY.md](STABILITY.md) | Stability history and the release truth |
| [HYGIENE.md](HYGIENE.md) · [KNOWN-ISSUES.md](KNOWN-ISSUES.md) | The zero-error gate of record and every declared limit / post-0.1.0 backlog |
| [WORKFLOW.md](WORKFLOW.md) | How a task flows end-to-end — standard dispatch + Symphony latent path |
| [SECURITY.md](SECURITY.md) | Security policy + vulnerability reporting |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to contribute (setup, demigods, skills, MCPs, code style) · [good first issues](https://github.com/texugo7badger/olympus/labels/good%20first%20issue) |
| [Discussions](https://github.com/texugo7badger/olympus/discussions) | Ideas and Q&A — the feedback channel after a launch post |
| [CREDITS.md](CREDITS.md) | Open-source projects that make OLYMPUS possible |
| [CLA.md](CLA.md) | Contributor License Agreement (required for all PRs) |

## ライセンス — AGPL-3.0-or-later

OLYMPUS は [GNU Affero General Public License v3 以降](LICENSE) の下でライセンスされています。これは強いコピーレフトライセンスで、次を保証します:

- 自由に使用、変更、配布、ホスト可能（個人、商業、SaaS — あらゆる目的）。
- **ネットワーク使用はソース開示を引き起こします** — OLYMPUS を変更しネットワーク経由でユーザーに公開する場合、変更版のソースコードをユーザーに提供しなければなりません（AGPL-3.0 §13）。
- **派生物も AGPL-3.0-or-later でなければなりません。** OLYMPUS をプロプライエタリまたは寛容ライセンスで再ライセンスすることはできません。

ベンダーコード（ECC、OpenDesign、superpowers、caveman、impeccable、context-cache、go-cache recipe）は上流ライセンス（MIT または Apache-2.0）を保持します。[CREDITS.md](CREDITS.md) を参照。

### 貢献

すべての貢献者は pull request がマージされる前に [Contributor License Agreement (CLA)](CLA.md) に同意する必要があります。CLA は [CLA Assistant 2.0](https://cla-assistant.io/) が自動管理し、最初の PR でボットがワンクリック承諾リンクをコメントします。

## サポート

- **Issues:** [github.com/texugo7badger/olympus/issues](https://github.com/texugo7badger/olympus/issues)
- **ディスカッション:** [github.com/texugo7badger/olympus/discussions](https://github.com/texugo7badger/olympus/discussions)

<div align="center">

  <h3>開発者を支援</h3>

  <table>
    <tr>
      <td><a href="https://ko-fi.com/G4H521S5GK"><img src="public/diagrams/support-kofi.svg" height="64" alt="Buy me a coffee at ko-fi.com/texugo7badger" /></a></td>
      <td width="16"></td>
      <td><a href="https://livepix.gg/texugo7badger"><img src="public/diagrams/support-pix.svg" height="64" alt="Doe via PIX at livepix.gg/texugo7badger" /></a></td>
    </tr>
  </table>

  <sub>制作: <a href="https://github.com/texugo7badger">@texugo7badger</a></sub>

</div>

<sub>OLYMPUS v0.1.25 · この README は日本語で完全です。正式な完全リファレンスは英語 README（`README.md`）です。</sub>
