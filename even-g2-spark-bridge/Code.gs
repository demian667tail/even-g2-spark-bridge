/**
 * Even Realities G2 × Gemini Spark 連携ブリッジ (GAS版)
 *
 * 目的:
 * - Even Hub の OpenAI互換 POST を受け取る
 * - ウェイクワード除去
 * - Spark 実行用メールを送信
 * - G2 HUD に即時応答を返す
 */

const AUTH_TOKEN = "";

function doPost(e) {
  try {
    console.log("Even G2 Bridge doPost received");
    saveBridgeStatus("POST received");
    const payload = parseRequestPayload(e);
    if (!payload) {
      saveBridgeStatus("Invalid payload");
      return createChatResponse("リクエストデータが空です。");
    }

    const messages = Array.isArray(payload.messages) ? payload.messages : [];
    const inputText = payload.input || (messages.length > 0 ? messages[messages.length - 1].content : "");
    const cleanPrompt = normalizePrompt(inputText);

    if (!cleanPrompt) {
      saveBridgeStatus("Empty prompt");
      return createChatResponse("指示内容が聞き取れませんでした。もう一度お話しください。");
    }

    if (isUnauthorizedRequest(e)) {
      saveBridgeStatus("Authentication failed");
      return createChatResponse("認証に失敗しました。");
    }

    const recipientEmail = getRecipientEmail();
    const emailSubject = "[Spark-Task] " + cleanPrompt.slice(0, 30);
    const emailBody = buildSparkEmailBody(cleanPrompt);

    Logger.log("実行アカウント: " + Session.getEffectiveUser().getEmail());
    Logger.log("送信先: " + recipientEmail);
    Logger.log("件名: " + emailSubject);
    saveBridgeStatus("Sending email");
    GmailApp.sendEmail(recipientEmail, emailSubject, emailBody);
    console.log("Spark task email sent");
    saveBridgeStatus("Email sent");

    const ackText = buildAcknowledgement(cleanPrompt);
    return createChatResponse(ackText);
  } catch (err) {
    const errorMessage = (err && err.message) ? err.message : String(err);
    saveBridgeStatus("Error: " + errorMessage);
    return createChatResponse("エラーが発生しました: " + errorMessage);
  }
}

function doGet(e) {
  const lastStatus = PropertiesService.getScriptProperties().getProperty("LAST_BRIDGE_STATUS") || "No POST received yet";
  return ContentService.createTextOutput("Even G2 Spark Bridge is running.\nLast status: " + lastStatus);
}

function saveBridgeStatus(status) {
  PropertiesService.getScriptProperties().setProperty(
    "LAST_BRIDGE_STATUS",
    new Date().toISOString() + " - " + status
  );
}

function parseRequestPayload(e) {
  if (!e) {
    return null;
  }

  if (e.postData && e.postData.contents) {
    try {
      return JSON.parse(e.postData.contents);
    } catch (err) {
      return null;
    }
  }

  if (e.parameter && e.parameter.payload) {
    try {
      return JSON.parse(e.parameter.payload);
    } catch (err) {
      return null;
    }
  }

  return null;
}

function isUnauthorizedRequest(e) {
  if (!AUTH_TOKEN || AUTH_TOKEN === "your-secret-token") {
    return false;
  }

  const authHeader = (e && e.headers && e.headers.Authorization) ? String(e.headers.Authorization) : "";
  const queryToken = (e && e.parameter && e.parameter.token) ? String(e.parameter.token) : "";

  return authHeader !== "Bearer " + AUTH_TOKEN && queryToken !== AUTH_TOKEN;
}

function getRecipientEmail() {
  const activeEmail = Session.getActiveUser().getEmail();
  const effectiveEmail = Session.getEffectiveUser().getEmail();
  const recipientEmail = activeEmail || effectiveEmail;

  if (!recipientEmail) {
    throw new Error("送信先メールアドレスを取得できませんでした。");
  }

  return recipientEmail;
}

function normalizePrompt(rawText) {
  const userMessage = String(rawText || "").trim();
  return userMessage
    .replace(/^(hey\s+even|even|エージェント)[,\s、]*/i, "")
    .trim();
}

function buildAcknowledgement(prompt) {
  const cleanPrompt = normalizePrompt(prompt);
  const shortSummary = cleanPrompt.length > 16 ? cleanPrompt.slice(0, 16) + "…" : cleanPrompt;
  return "受付完了: 「" + shortSummary + "」を開始しました。完了時に通知します。";
}

function buildSparkEmailBody(prompt) {
  const cleanPrompt = normalizePrompt(prompt);

  return [
    "以下のタスク要求を自律実行してください。\n",
    "【ユーザーからの音声指示】",
    cleanPrompt,
    "\n【実行および出力要件】",
    "1. 指示に基づき、Web検索、リサーチ、Google Workspace操作（カレンダー登録、Docs作成等）を完了させてください。",
    "2. 詳細なレポートや調査データは、Google Docs に新規作成して保存してください。",
    "3. 作業完了後、Even G2 の HUD ディスプレイ通知用に「35文字以内の結論要約」を作成し、Google Tasks にタスク登録（即時リマインダー）するか、件名に要約を入れてメール送信してください。"
  ].join("\n");
}

function createChatResponse(content) {
  const responsePayload = {
    id: "chatcmpl-" + new Date().getTime(),
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: "gas-spark-bridge",
    content: content,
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

/**
 * GAS エディタで実行して動作確認するためのシミュレーション
 */
function test_doPost_basic() {
  Logger.log("Even G2 Bridge test_doPost_basic v2026-08-20");
  const mockEvent = {
    parameter: {
      token: AUTH_TOKEN
    },
    postData: {
      contents: JSON.stringify({
        messages: [
          { role: "user", content: "Hey Even, 今週の売上をまとめて" }
        ]
      })
    }
  };

  const response = doPost(mockEvent);
  Logger.log(response.getContent());
}

function test_normalizePrompt() {
  Logger.log(normalizePrompt("Hey Even, 明日の会議を整理して"));
  Logger.log(normalizePrompt("エージェント、週次レポートを作って"));
}

function test_buildAcknowledgement() {
  Logger.log(buildAcknowledgement("Please summarize today's report"));
}

function test_authentication() {
  const mockEvent = {
    parameter: {
      token: AUTH_TOKEN
    }
  };

  Logger.log(JSON.stringify({
    bridgeVersion: "2026-08-20-auth-check-v1",
    tokenConfigured: AUTH_TOKEN !== "your-secret-token",
    tokenAccepted: !isUnauthorizedRequest(mockEvent)
  }));
}

/**
 * Deploy checklist:
 * 1. script.google.com で新規 GAS プロジェクトを作る
 * 2. この Code.gs を貼り付けて保存
 * 3. デプロイ > 新しいデプロイ > ウェブアプリ
 * 4. 次のユーザーとして実行: 自分
 * 5. アクセスできるユーザー: 全員
 * 6. URL を Even Hub の Add Agent に設定
 * 7. AUTH_TOKEN を必要に応じて変更
 */
