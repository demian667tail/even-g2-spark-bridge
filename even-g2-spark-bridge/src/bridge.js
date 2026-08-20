function normalizePrompt(rawText = '') {
  const userMessage = String(rawText ?? '').trim();
  return userMessage
    .replace(/^(hey\s+even|even|エージェント)[,\s、]*/i, '')
    .trim();
}

function buildAcknowledgement(prompt) {
  const cleanPrompt = normalizePrompt(prompt);
  const shortSummary = cleanPrompt.length > 16 ? `${cleanPrompt.slice(0, 16)}…` : cleanPrompt;
  return `受付完了: 「${shortSummary}」を開始しました。完了時に通知します。`;
}

function buildSparkEmail(prompt) {
  const cleanPrompt = normalizePrompt(prompt);
  const subject = `[Spark-Task] ${cleanPrompt.slice(0, 30)}`;
  const body = [
    '以下のタスク要求を自律実行してください。\n',
    '【ユーザーからの音声指示】',
    cleanPrompt,
    '\n【実行および出力要件】',
    '1. 指示に基づき、Web検索、リサーチ、Google Workspace操作（カレンダー登録、Docs作成等）を実行してください。',
    '2. 詳細なレポートや調査データは、Google Docs に新規作成して保存してください。',
    '3. 作業完了後、Even G2 の HUD ディスプレイ通知用に「35文字以内の結論要約」を作成し、Google Tasks にタスク登録するか、件名に要約を入れてメール送信してください。',
  ].join('\n');

  return { subject, body };
}

function createChatResponse(content) {
  return {
    id: `chatcmpl-${Date.now()}`,
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: 'gas-spark-bridge',
    choices: [
      {
        index: 0,
        message: {
          role: 'assistant',
          content,
        },
        finish_reason: 'stop',
      },
    ],
  };
}

function handleBridgeRequest(event) {
  const messages = Array.isArray(event?.messages) ? event.messages : [];
  const userMessage = messages.length > 0 ? messages[messages.length - 1].content : '';
  const cleanPrompt = normalizePrompt(userMessage);

  if (!cleanPrompt) {
    return {
      ackText: '指示内容が聞き取れませんでした。もう一度お話しください。',
      email: null,
      response: createChatResponse('指示内容が聞き取れませんでした。もう一度お話しください。'),
    };
  }

  const email = buildSparkEmail(cleanPrompt);
  const ackText = buildAcknowledgement(cleanPrompt);

  return {
    ackText,
    email,
    response: createChatResponse(ackText),
  };
}

module.exports = {
  normalizePrompt,
  buildAcknowledgement,
  buildSparkEmail,
  createChatResponse,
  handleBridgeRequest,
};
