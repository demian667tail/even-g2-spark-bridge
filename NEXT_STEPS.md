# Even G2 × Gemini Spark Bridge の次の作業リスト

## 1. 今回の作業で完了したこと
- Next.js のローカルアプリとして、Even G2 連携のデモ UI を作成した
- OpenAI 互換 JSON の受信形式を想定した API を作成した
- wake word 除去と受付完了メッセージの生成を実装した
- Spark 実行用メール件名・本文の生成ロジックを実装した
- テストとビルドを実行して、ローカルでは正常動作を確認した

## 2. ここから先にやること（この環境で可能な作業）

### 2-1. GAS へ移植
- [even-g2-spark-bridge/Code.gs](even-g2-spark-bridge/Code.gs) を Google Apps Script の本番用コードとして整える
- `doPost(e)` の event 形式に合わせて、JSON 解析と認証確認を定義する
- `GmailApp.sendEmail()` を使って、`[Spark-Task]` メールを自分宛てに送る
- `createChatResponse()` を GAS に合わせて最適化する

### 2-2. 公開設定
- script.google.com で GAS プロジェクトを作成する
- Web App としてデプロイする
- Web App URL を取得する
- 秘密トークンを設定する（`AUTH_TOKEN`）

### 2-3. 実運用テスト
- Even Hub の Add Agent に GAS の URL を登録する
- `token` または `Authorization` ヘッダーが通るか確認する
- 送られてくる JSON の `messages` 形式を確認する
- 返却される OpenAI 互換 JSON が正しいか確認する

### 2-4. 本番の連携確認
- Gmail の受信トリガーが動くか確認する
- Spark 側でメール本文から指示を拾えるか確認する
- 処理完了後の要約文を生成できるか確認する
- Google Tasks もしくはメール通知の仕組みを定義する

## 3. こちら側で調べるべきこと

### 3-1. Even Hub 側
- Even Hub アプリの Add Agent で何が POST されるかの実測値
- どのキー名で `messages` が飛ぶのか
- `Authorization` ヘッダーの扱い
- response の JSON 形式が本当に OpenAI 互換か

### 3-2. GAS 側
- `Session.getActiveUser().getEmail()` が正しく動くか
- `GmailApp.sendEmail()` の権限許可が必要か
- Web App のアクセス権限が「全員」に設定されているか
- 実際の `e.postData.contents` の中身をログ出力して確認する

### 3-3. Gemini Spark 側
- Gmail の件名 `subject:"[Spark-Task]"` でトリガーできるか
- メール本文から指示を抽出できるか
- 実際に Web検索、Docs作成、スプレッドシート更新まで自律実行できるか
- 35文字以内の要約を生成できるか

### 3-4. Even G2 側
- HUD に出す通知文の文字数制限
- push 通知の最適な受け取り方法
- BLE 通知連携の仕様
- どこで即時応答と通知の分離を行うべきか

## 4. 実行順の推奨順序
1. Google Apps Script のプロジェクトを作成する
2. [even-g2-spark-bridge/Code.gs](even-g2-spark-bridge/Code.gs) を貼り付ける
3. `GmailApp.sendEmail()` が動くか確認する
4. Web App URL を Even Hub に登録する
5. Even Hub からの POST をログで確認する
6. Gmail 受信トリガーを Gemini Spark に設定する
7. 返答の要約文を Tasks / 通知メールへ送る
8. 最後に Even G2 HUD の通知表示を確認する

## 5. ここで止まるべき理由
- 実機や外部サービスがないと最終確認ができない
- 変数名や JSON 形式は実際の Even Hub の出力に依存する
- Google/Gmailの権限承認とアカウント設定が必要になる
- Spark の自律実行も Google 側の実運用設定が必要になる

## 6. 次にやるなら
- Google Apps Script のプロジェクト作成
- Web App のテスト用デプロイ
- Even Hub の Add Agent 設定
- 実デバイスの環境がある場合のみ、実機確認フェーズへ進む

このリストを基に、次に実際に着手する人が「何を、どこで、どの順番で」進めるかが明確になります。
