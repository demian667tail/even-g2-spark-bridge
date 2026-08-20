import { NextRequest, NextResponse } from 'next/server';

const DEFAULT_AUTH_TOKEN = 'demo-token';
const AUTH_TOKEN = process.env.EVEN_G2_AUTH_TOKEN ?? DEFAULT_AUTH_TOKEN;
const GAS_WEB_APP_URL = process.env.GAS_WEB_APP_URL;

function normalizePrompt(rawText: string) {
  return String(rawText ?? '')
    .replace(/^(hey\s+even|even|エージェント)[,\s、]*/i, '')
    .trim();
}

function buildAcknowledgement(prompt: string) {
  const cleanPrompt = normalizePrompt(prompt);
  const summary = cleanPrompt.length > 16 ? `${cleanPrompt.slice(0, 16)}…` : cleanPrompt;
  return `受付完了: 「${summary}」を開始しました。完了時に通知します。`;
}

function buildSparkEmail(prompt: string) {
  const cleanPrompt = normalizePrompt(prompt);
  return {
    subject: `[Spark-Task] ${cleanPrompt.slice(0, 30)}`,
    body: [
      '以下のタスク要求を自律実行してください。\n',
      '【ユーザーからの音声指示】',
      cleanPrompt,
      '\n【実行および出力要件】',
      '1. 指示に基づき、Web検索、リサーチ、Google Workspace操作（カレンダー登録、Docs作成等）を実行してください。',
      '2. 詳細なレポートや調査データは、Google Docs に新規作成して保存してください。',
      '3. 作業完了後、Even G2 の HUD ディスプレイ通知用に「35文字以内の結論要約」を作成し、Google Tasks にタスク登録するか、件名に要約を入れてメール送信してください。',
    ].join('\n'),
  };
}

function buildOpenAiCompatibleResponse(content: string) {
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

function requireValidToken(request: NextRequest) {
  const hasEnvToken = Boolean(process.env.EVEN_G2_AUTH_TOKEN && process.env.EVEN_G2_AUTH_TOKEN !== DEFAULT_AUTH_TOKEN);
  if (!hasEnvToken) {
    return true;
  }

  const headerToken = request.headers.get('x-auth-token');
  const queryToken = request.nextUrl.searchParams.get('token');
  const authHeader = request.headers.get('authorization');
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;

  return headerToken === AUTH_TOKEN || queryToken === AUTH_TOKEN || bearerToken === AUTH_TOKEN;
}

async function forwardToGas(body: unknown) {
  if (!GAS_WEB_APP_URL) {
    return null;
  }

  const gasResponse = await fetch(GAS_WEB_APP_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'follow',
    cache: 'no-store',
  });

  const responseText = await gasResponse.text();
  let responseBody: Record<string, unknown>;

  try {
    responseBody = JSON.parse(responseText) as Record<string, unknown>;
  } catch {
    throw new Error(`GAS returned non-JSON response (${gasResponse.status})`);
  }

  if (!gasResponse.ok) {
    throw new Error(`GAS returned HTTP ${gasResponse.status}`);
  }

  return responseBody;
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: 'even-g2-spark-bridge',
    authRequired: Boolean(process.env.EVEN_G2_AUTH_TOKEN && process.env.EVEN_G2_AUTH_TOKEN !== DEFAULT_AUTH_TOKEN),
  });
}

export async function POST(request: NextRequest) {
  try {
    if (!requireValidToken(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const messages = Array.isArray(body?.messages) ? body.messages : [];
    const userMessage = messages.length > 0 ? String(messages[messages.length - 1]?.content ?? '') : '';
    const cleanPrompt = normalizePrompt(userMessage || String(body?.input ?? ''));

    if (!cleanPrompt) {
      const content = '指示内容が聞き取れませんでした。もう一度お話しください。';
      return NextResponse.json(buildOpenAiCompatibleResponse(content));
    }

    const gasResult = await forwardToGas(body);
    if (gasResult) {
      return NextResponse.json({
        ...gasResult,
        emailSubject: `[Spark-Task] ${cleanPrompt.slice(0, 30)}`,
        prompt: cleanPrompt,
      });
    }

    const { subject } = buildSparkEmail(cleanPrompt);
    const content = buildAcknowledgement(cleanPrompt);

    return NextResponse.json({
      ...buildOpenAiCompatibleResponse(content),
      emailSubject: subject,
      prompt: cleanPrompt,
    });
  } catch (error) {
    const content = `エラーが発生しました: ${error instanceof Error ? error.message : 'unknown error'}`;
    return NextResponse.json(buildOpenAiCompatibleResponse(content), { status: 500 });
  }
}
