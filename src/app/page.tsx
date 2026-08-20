"use client";

import { useState } from "react";

export default function Home() {
  const [prompt, setPrompt] = useState("Hey Even, 明日の会議の要点をまとめて");
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<{ ack: string; emailSubject: string } | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsLoading(true);
    setResult(null);

    const response = await fetch("/api/bridge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: prompt }],
      }),
    });

    const payload = await response.json();
    const ack = payload?.choices?.[0]?.message?.content ?? "受付しました。";

    setResult({
      ack,
      emailSubject: payload?.emailSubject ?? "[Spark-Task]",
    });
    setIsLoading(false);
  }

  return (
    <main className="page-shell">
      <section className="panel">
        <div className="eyebrow">Even G2 × Gemini Spark Bridge</div>
        <h1>G2の音声指示を Spark タスクへ中継</h1>
        <p className="subtitle">
          Even Hub からの OpenAI 互換 JSON を受け取り、即時応答と Spark 実行用メールを作成する
          橋渡しデモです。
        </p>

        <form onSubmit={handleSubmit} className="form">
          <label htmlFor="prompt">音声入力</label>
          <textarea
            id="prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            rows={5}
            placeholder="例: Hey Even, 今週の売上をまとめて"
          />

          <button type="submit" disabled={isLoading}>
            {isLoading ? "送信中..." : "G2リクエストを送信"}
          </button>
        </form>

        {result ? (
          <div className="result-box">
            <div className="result-label">受付完了応答</div>
            <p>{result.ack}</p>
            <div className="result-meta">Sparkメール件名: {result.emailSubject}</div>
          </div>
        ) : null}
      </section>
    </main>
  );
}
