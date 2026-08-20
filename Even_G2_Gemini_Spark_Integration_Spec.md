# **Even Realities G2 × Gemini Spark 連携ブリッジ 実装仕様書 (完全無料・GAS版)**

本書は、スマートグラス「Even Realities G2」から「Gemini Spark」を呼び出して自律タスクを実行させ、その結果をグラスのHUDディスプレイへ非同期に通知・表示させる連携システムの実装仕様書です。  
外部サーバーの契約や追加コスト（0円）、外部メール送信APIキー等を一切使わず、Googleアカウントのみ（Google Apps Script）で完結する設計となっています。  
VS Codeの GitHub Copilot Chat 等にプロンプトとして渡して開発・カスタマイズを行うことも可能です。  
\---

## **1\. システム全体概要**

### **1.1 背景と目的**

\- 課題: Even Realities G2 から Google Workspace の操作や長時間の自律エージェント処理を直接呼び出す公式APIが存在しない。また、外部サーバー費用や追加コストをかけずに構築したい。  
\- 目的: G2の音声入力を契機に Google Apps Script (GAS) の Web App で受け取り、Gemini Spark をトリガー。バックグラウンドで調査やWorkspace操作を自律実行させ、完了時にHUDへ結果要約をPush通知する完全無料のエンドツーエンドブリッジを構築する。

### **1.2 全体アーキテクチャ**

\`\`\`text  
\[Even G2 (音声入力)\]  
       │ (BLE)  
\[Even Hub アプリ (Add Agent)\]  
       │ (HTTP POST: /chat/completions 形式)  
\[Google Apps Script (Web App)\] ────► (1) 【即時応答: 200 OK】 ────► Even G2 HUD「受付完了: 〇〇を開始」  
       │  
       │ (2) 【Google内部で即時送信 (無料・APIキー不要)】  
       ▼  
\[Gmail 受信: \[Spark-Task\] ...\]  
       │ (メール受信イベント検知)  
\[Gemini Spark (自律実行)\]  
  ├─ Web検索 / ニュース収集 / データ分析  
  ├─ 成果物の保存 (Google Docs / Sheets / Drive)  
  └─ HUD用要約 (30〜50文字) を Google Tasks / 通知メールへ出力  
       │  
\[OS Push通知 (スマホ)\]  
       │ (BLE通知転送)  
\[Even G2 HUD\] (作業完了要約がポップアップ)  
\`\`\`  
\---

## **2\. コンポーネント設計と特徴**

### **2.1 コストと要件**

\- 実行環境: Google Apps Script (Web Apps) \- 完全無料（0円）  
\- メール送信: \`GmailApp.sendEmail()\` を利用（SendGridやResend等の外部APIキー・クレカ登録一切不要）  
\- 認証・セキュリティ: URLクエリパラメータまたは簡易トークンによる簡易保護  
\- レスポンス時間: GAS処理は約1〜2秒で即座にG2へ200 OKを返却（G2のタイムアウト25秒を余裕でクリア）  
\---

## **3\. Google Apps Script 実装コード (\`Code.gs\`)**

以下をそのまま Google Apps Script のエディタに貼り付けて使用できます。

```javascript
/**
 * Even Realities G2 × Gemini Spark 連携ブリッジ (GAS版)
 */

// セキュリティ用トークン（Even HubのURLパラメータやHeader等で照合する場合に使用。任意）
const AUTH_TOKEN = "your-secret-token"; 

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return createChatResponse("リクエストデータが空です。");
    }

    const data = JSON.parse(e.postData.contents);
    const messages = data.messages || [];
    const userMessage = messages.length > 0 ? messages[messages.length - 1].content : "";

    // 1. ウェイクワード（Hey Even 等）の除去とテキスト正規化
    const cleanPrompt = userMessage.replace(/^(hey\s+even|even|エージェント)[,\s、]*/i, '').trim();

    if (!cleanPrompt) {
      return createChatResponse("指示内容が聞き取れませんでした。もう一度お話しください。");
    }

    // 2. Gemini Spark 宛てトリガーメールの送信 (Google内部実行 / 0円)
    const recipientEmail = Session.getActiveUser().getEmail();
    const emailSubject = "[Spark-Task] " + cleanPrompt.slice(0, 30);
    const emailBody = [
      "以下のタスク要求を自律実行してください。\n",
      "【ユーザーからの音声指示】",
      cleanPrompt,
      "\n【実行および出力要件】",
      "1. 指示に基づき、Web検索、リサーチ、Google Workspace操作（カレンダー登録、Docs作成等）を実行してください。",
      "2. 詳細なレポートや調査データは、Google Docs に新規作成して保存してください。",
      "3. 作業完了後、Even G2 の HUD ディスプレイ通知用に「35文字以内の結論要約」を作成し、Google Tasks にタスク登録（即時リマインダー）するか、件名に要約を入れてメール送信してください。"
    ].join("\n");

    GmailApp.sendEmail(recipientEmail, emailSubject, emailBody);

    // 3. Even G2 HUD への即時応答（OpenAI互換フォーマット）
    const shortSummary = cleanPrompt.length > 16 ? cleanPrompt.slice(0, 16) + "…" : cleanPrompt;
    const ackText = "受付完了: 「" + shortSummary + "」を開始しました。完了時に通知します。";

    return createChatResponse(ackText);

  } catch (err) {
    return createChatResponse("エラーが発生しました: " + (err.message || err.toString()));
  }
}

/**
 * OpenAI / Even Hub 互換の JSON レスポンスを生成
 */
function createChatResponse(content) {
  const responsePayload = {
    id: "chatcmpl-" + new Date().getTime(),
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: "gas-spark-bridge",
    choices: [
      {
        index: 0,
        message: {
          role: "assistant",
          content: content
        },
        finish_reason: "stop"
      }
    ]
  };

  return ContentService.createTextOutput(JSON.stringify(responsePayload))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  return ContentService.createTextOutput("Even G2 Spark Bridge is running.");
}
```

\---

## **4\. デプロイ手順（完全無料・数分で完了）**

1\. GASプロジェクトの作成:  
   \* ブラウザで script.google.com を開くか、Googleドライブで「新規」➔「その他」➔「Google Apps Script」を選択。  
   \* プロジェクト名を \`Even-G2-Spark-Bridge\` などに変更。  
2\. コードの貼り付け:  
   \* 上記の \`Code.gs\` の内容をエディタに貼り付けて保存（Ctrl+S）。  
3\. ウェブアプリとしてデプロイ:  
   \* 画面右上の「デプロイ」➔「新しいデプロイ」をクリック。  
   \* 左上の歯車アイコンをクリックし、「ウェブアプリ」を選択。  
   \* 説明: \`v1\`  
   \* 次のユーザーとして実行: \`自分 (demian667@gmail.com)\`  
   \* アクセスできるユーザー: \`全員\`（※Even HubからのWebhookを受け取るため必須）  
   \* 「デプロイ」をクリックし、初回のみGoogleアカウントの権限承認（アクセスを許可）を行う。  
4\. URLの取得:  
   \* 表示された「ウェブアプリ URL」（\`https://script.google.com/macros/s/.../exec\`）をコピー。  
\---

## **5\. Even Hub アプリ側の設定手順**

1\. スマホの Even Hub アプリ を開く。  
2\. \`Settings\` ➔ \`Even AI\` ➔ \`Add Agent\` を選択。  
3\. 以下を設定して保存：  
   \* Name: \`Gemini Spark\`  
   \* URL: コピーした GAS の ウェブアプリ URL  
   \* Token: 任意の文字列（または空欄）  
4\. スマホ通知設定:  
   \* Even Hubアプリの通知設定で、「Google Tasks」および「Gmail」の通知を許可（ON）にする。  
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
Google Apps Script (GAS) を用いて、Even Realities G2 スマートグラスと Gemini Spark を中継する Webhook ブリッジを作成・テストしたいです。

以下の要件を満たす Code.gs を生成・確認してください：
1. Even Hub の「Add Agent」から送られる OpenAI 互換の JSON（`messages` 配列）を `doPost(e)` で受け取る。
2. ウェイクワード（Hey Even 等）を除去し、`GmailApp.sendEmail()` で自分宛てに `[Spark-Task]` プレフィックス付きのメールを送信する。
3. G2のHUDに収まるよう、30文字前後の「受付完了」メッセージを含む OpenAI 互換 JSON（`choices[0].message.content`）を即時返却する。
4. 単体テストやローカルシミュレーション用のテスト関数（モックの event オブジェクトを渡すテスト関数）も含めてください。
```

