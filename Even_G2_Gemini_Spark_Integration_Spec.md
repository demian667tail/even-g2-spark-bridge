# **Even Realities G2 × Gemini Spark 連携ブリッジ 実装仕様書**

本書は、スマートグラス「Even Realities G2」から受け取った指示を、Vercel上のNext.js APIとGoogle Apps Scriptを経由してGmailへ送信し、Gemini Spark側で後続処理する連携システムの現行仕様書です。  
現在の構成では、GASを直接Even RealitiesのAgent URLに登録せず、Vercelを公開HTTP中継として利用します。  
VS Codeの GitHub Copilot Chat 等にプロンプトとして渡して開発・カスタマイズを行うことも可能です。  
\---

## **1\. システム全体概要**

### **1.1 背景と目的**

\- 課題: Even Realities G2 から Google Workspace の操作や長時間の自律エージェント処理を直接呼び出す公式APIが存在しない。また、外部サーバー費用や追加コストをかけずに構築したい。  
\- 目的: G2の音声入力をVercelの公開APIで受け取り、GASへ中継してSpark実行用メールを送信する。Gemini Spark側で調査やWorkspace操作を実行し、完了通知をメールまたはTasks経由で受け取る。

### **1.2 全体アーキテクチャ**

\`\`\`text  
\[Even Realities G2 / Even Realities アプリ\]  
  │ 音声入力  
  ▼  
\[Vercel: Next.js /api/bridge\]  
  │ HTTP POST / OpenAI互換JSON  
  │ GASへのサーバー間fetch（リダイレクト処理）  
  ▼  
\[Google Apps Script Web App: doPost(e)\] ────► Gmail送信  
  │  
  └──────────────► VercelがEven向けJSONを返却 ────► Even Realities / G2 HUD  
  │  
  ▼  
\[Gmail: \[Spark-Task\] ...\]  
  │ Gemini Spark側のメール監視設定  
  ▼  
\[Gemini Spark (自律実行)\]  
  ├─ Web検索 / ニュース収集 / データ分析  
  ├─ 成果物の保存 (Google Docs / Sheets / Drive)  
  └─ HUD用要約 (30〜50文字) を Google Tasks / 通知メールへ出力  
       │  
\[完了通知メール / Google Tasks\]  
  │ Gemini Spark側の出力設定に依存  
\[Even Realitiesの通知 / G2 HUD\]  
\`\`\`  
\---

### **1.3 現在の実装・確認済み状態**

- GitHubリポジトリ: `https://github.com/demian667tail/even-g2-spark-bridge`
- Vercel公開URL: `https://even-g2-spark-bridge.vercel.app`
- Even Realitiesへ登録するAPI URL: `https://even-g2-spark-bridge.vercel.app/api/bridge`
- GASプロジェクト: `eveng2`（claspでCode.gsを同期）
- Gmail送信: `[Spark-Task]` 件名のメール送信まで確認済み
- Vercel APIのヘルスチェック: `{"ok":true,"service":"even-g2-spark-bridge"}` を確認済み
- 現在の認証: Vercelの `authRequired:false`、GASの `AUTH_TOKEN` は空欄
- Gemini Sparkのメール監視・自律実行・完了通知は外部サービス側の設定範囲

## **2\. コンポーネント設計と特徴**

### **2.1 コストと要件**

\- 公開HTTP: Vercel HobbyプランでNext.js APIを公開  
\- 中継API: `src/app/api/bridge/route.ts` がEven向けPOSTを受け、GASへ転送  
\- GAS実行環境: Google Apps Script Web App  
\- メール送信: `GmailApp.sendEmail()` を利用（外部メールAPIキー不要）  
\- 認証: 現在は通信確認のためVercel/GASとも無効  
\- ソース管理: GitHub `main` ブランチからVercelへデプロイ  
\---

## **3\. 実装ファイルと役割**

実装コードは設計書へ重複掲載せず、リポジトリ内のファイルを正とします。

```text
src/app/api/bridge/route.ts
  Even RealitiesからPOSTを受け取る。
  GAS_WEB_APP_URLが設定されている場合、GASへサーバー間POSTする。
  GASのレスポンスをEven向けのJSONとして返す。

even-g2-spark-bridge/Code.gs
  doPost(e)でJSONを解析し、ウェイクワードを除去する。
  GmailApp.sendEmail()で自分宛てに[Spark-Task]メールを送る。
  doGet()で稼働確認と最後の処理状態を返す。

even-g2-spark-bridge/appsscript.json
  GASのV8実行環境とGmail送信・ユーザー情報の権限を定義する。

even-g2-spark-bridge/.clasp.json
  eveng2 GASプロジェクトのscriptIdを指定する。
```

### **3.1 API契約**

```text
POST /api/bridge または GAS /exec
Request: {"messages":[{"role":"user","content":"Hey Even, ..."}]}
Response: OpenAI互換 chat.completion JSON
副作用: [Spark-Task] 件名で自分宛てにGmail送信
GET /api/bridge
Response: 稼働状態JSON
GET GAS /exec
Response: 稼働状態とLAST_BRIDGE_STATUS
```

### **3.2 レスポンス形式**

```json
{
  "object": "chat.completion",
  "model": "gas-spark-bridge",
  "content": "受付完了...",
  "choices": [{
    "message": {"role": "assistant", "content": "受付完了..."}
  }]
}
```

\---

## **4\. デプロイ手順**

1\. GASプロジェクト `eveng2` に `even-g2-spark-bridge/Code.gs` と `appsscript.json` を同期する。  
2\. GAS Web Appを「自分として実行」「全員がアクセス可能」で公開する。  
3\. `/exec` URLをVercelの環境変数 `GAS_WEB_APP_URL` に設定する。  
4\. GitHubの `main` ブランチからVercelへデプロイする。  
5\. VercelのEnvironment Variablesに `GAS_WEB_APP_URL` を登録し、変更後はRedeployする。  
6\. 公開された `https://even-g2-spark-bridge.vercel.app/api/bridge` をEven RealitiesのAgent URLに登録する。  
\---

## **5\. Even Realities アプリ側の設定手順**

1\. Even RealitiesアプリのAgent設定を開く。  
2\. Name: `Gemini Spark`  
3\. URL: `https://even-g2-spark-bridge.vercel.app/api/bridge`  
4\. Token欄が必須の場合は、Vercel側の `EVEN_G2_AUTH_TOKEN` と同じ値を入力する。現在は `authRequired:false` で通信確認済み。  
5\. GASのURLを直接登録せず、VercelのAPI URLを登録する。  
\---

## **6\. Gemini Spark 側のトリガー（スケジュール）設定**

### **パラメータ**

\- タイトル: \`Even G2 音声タスク自律実行\`  
\- トリガー条件 (email\_query\_filter): \`subject:"\[Spark-Task\]"\`  
\- 実行プロンプト (query):  
\`\`\`text  
受信した \[Spark-Task\] メールの本文に記載されたユーザーの音声指示を解析し、以下の手順で自律実行してください：  
1\. 要求内容に応じて必要な調査（Web検索）やGoogle Workspace連携（Docs作成、カレンダー調整、スプレッドシート更新など）を完了させる。  
2\. 詳細な分析や作成ドキュメントは Google Drive / Docs に完全な形で保存する。  
3\. スマートグラス（Even G2）のHUD表示用として、35文字以内で「作業完了の結論・要約」を1行で作成する。  
4\. 作成した1行要約をタイトルにして Google Tasks に新規タスクを作成する（または完了通知メールの件名にして送信する）。  
\`\`\`  
\---

## **7\. GitHub Copilot Chat への開発・拡張依頼プロンプト（VS Code用）**

VS Code の Copilot Chat でコードを拡張・テストしたい場合は、以下を貼り付けて指示できます：

```
Vercel上のNext.js APIとGoogle Apps Script (GAS) を用いて、Even Realities G2 スマートグラスと Gemini Spark を中継するWebhookブリッジを作成・テストしたいです。

以下の要件を満たす Code.gs を生成・確認してください：
1. Even Realities Agentから送られるOpenAI互換JSON（`messages`配列）をVercelの`/api/bridge`で受け取る。
2. VercelからGAS Web Appへサーバー間POSTし、GASの`doPost(e)`で指示を処理する。
3. ウェイクワードを除去し、`GmailApp.sendEmail()`で自分宛てに`[Spark-Task]`メールを送信する。
4. G2のHUDに収まる受付完了メッセージをOpenAI互換JSONで返す。
```

