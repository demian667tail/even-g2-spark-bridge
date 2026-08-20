# Even G2 Spark Bridge

Google Apps Script で動作する Even Realities G2 と Gemini Spark をつなぐ橋渡し実装です。

## 使い方
1. `script.google.com` で新しい Apps Script プロジェクトを作成
2. `Code.gs` を貼り付けて保存
3. `デプロイ > 新しいデプロイ > ウェブアプリ` から公開
4. Even Hub の Add Agent に Web App URL を設定
5. 必要に応じて `AUTH_TOKEN` を変更

## 重要
- `Session.getActiveUser().getEmail()` で送信先メールを決定します
- `GmailApp.sendEmail()` の権限が必要です
- `AUTH_TOKEN` を設定している場合は Even Hub 側から `?token=...` または `Authorization: Bearer ...` で照合されます
- この段階では実機確認はできないため、GAS でのデプロイとログ確認が次の本番前ステップです

## テスト関数
- `test_doPost_basic()`
- `test_normalizePrompt()`
- `test_buildAcknowledgement()`

上記を GAS エディタの「実行」から呼び出して確認できます。
