const test = require('node:test');
const assert = require('node:assert/strict');

const {
  normalizePrompt,
  buildAcknowledgement,
  createChatResponse,
  buildSparkEmail,
  handleBridgeRequest,
} = require('./bridge');

test('normalizePrompt removes wake words and trims whitespace', () => {
  assert.equal(normalizePrompt('Hey Even, summarize today\'s sales report'), 'summarize today\'s sales report');
  assert.equal(normalizePrompt('  エージェント、今週の進捗をまとめて  '), '今週の進捗をまとめて');
});

test('buildAcknowledgement creates a short HUD-safe message', () => {
  assert.equal(buildAcknowledgement('Please summarize todays report'), '受付完了: 「Please summarize…」を開始しました。完了時に通知します。');
  assert.equal(buildAcknowledgement('短い依頼'), '受付完了: 「短い依頼」を開始しました。完了時に通知します。');
});

test('createChatResponse returns OpenAI compatible JSON', () => {
  const response = createChatResponse('hello');
  assert.equal(response.object, 'chat.completion');
  assert.equal(response.choices[0].message.content, 'hello');
  assert.equal(response.model, 'gas-spark-bridge');
});

test('buildSparkEmail includes subject prefix and task instructions', () => {
  const email = buildSparkEmail('会議の議事録を作って');
  assert.match(email.subject, /^\[Spark-Task\]/);
  assert.match(email.body, /会議の議事録を作って/);
  assert.match(email.body, /Google Docs/);
});

test('handleBridgeRequest creates a valid bridge result', () => {
  const result = handleBridgeRequest({
    messages: [{ role: 'user', content: 'Hey Even, 週次レポートを作成して' }],
  });

  assert.equal(result.ackText.startsWith('受付完了:'), true);
  assert.equal(result.email.subject.startsWith('[Spark-Task]'), true);
  assert.equal(result.response.object, 'chat.completion');
});
