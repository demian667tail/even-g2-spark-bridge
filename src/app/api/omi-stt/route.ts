import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
const MIN_AUDIO_BYTES = 1024;
const DEFAULT_AUTH_TOKEN = 'demo-token';

function unauthorized(request: NextRequest) {
  const configuredToken = process.env.EVEN_G2_AUTH_TOKEN;
  if (!configuredToken || configuredToken === DEFAULT_AUTH_TOKEN) {
    return false;
  }

  const authHeader = request.headers.get('authorization');
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  return request.headers.get('x-auth-token') !== configuredToken && bearerToken !== configuredToken;
}

function extractAudioFromMultipart(rawBuffer: Buffer, contentType: string) {
  const match = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  const boundaryValue = match?.[1] ?? match?.[2]?.trim();
  if (!boundaryValue) {
    return rawBuffer;
  }

  const boundary = Buffer.from(`--${boundaryValue}`);
  const headerEndMarker = Buffer.from('\r\n\r\n');
  const partEndMarker = Buffer.from(`\r\n--${boundaryValue}`);
  const boundaryStart = rawBuffer.indexOf(boundary);
  if (boundaryStart === -1) {
    return rawBuffer;
  }

  const headerStart = boundaryStart + boundary.length + 2;
  const headerEnd = rawBuffer.indexOf(headerEndMarker, headerStart);
  if (headerEnd === -1) {
    return rawBuffer;
  }

  const bodyStart = headerEnd + headerEndMarker.length;
  const bodyEnd = rawBuffer.indexOf(partEndMarker, bodyStart);
  return bodyEnd === -1 ? rawBuffer.subarray(bodyStart) : rawBuffer.subarray(bodyStart, bodyEnd);
}

function createWavBuffer(pcmBuffer: Buffer, sampleRate: number) {
  if (
    pcmBuffer.length >= 44 &&
    pcmBuffer.toString('ascii', 0, 4) === 'RIFF' &&
    pcmBuffer.toString('ascii', 8, 12) === 'WAVE'
  ) {
    return pcmBuffer;
  }

  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuffer.length, 40);

  return Buffer.concat([header, pcmBuffer]);
}

const TRANSCRIPTION_PROMPT = `
添付された音声を正確な日本語で文字起こしし、以下のJSONスキーマで出力してください。
- 無音や環境ノイズのみで有意な発話がない場合は {"segments": []} を返してください。
- 「えー」「あのー」等のフィラーは除去し、自然な漢字・仮名表記に整えてください。
- 声質から話者を分離し、装着者本人の発話は "is_user": true と判定してください。

出力JSON形式:
{
  "segments": [
    {
      "speaker": "SPEAKER_00",
      "speaker_id": 0,
      "is_user": true,
      "text": "文字起こしテキスト",
      "start": 0.0,
      "end": 5.0
    }
  ]
}`.trim();

function emptySegments() {
  return NextResponse.json({ segments: [] });
}

export async function POST(request: NextRequest) {
  if (unauthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized', segments: [] }, { status: 401 });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('[Omi-STT] GEMINI_API_KEY is not configured.');
    return NextResponse.json({ error: 'Server configuration error', segments: [] }, { status: 500 });
  }

  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > MAX_AUDIO_BYTES) {
    return NextResponse.json({ error: 'Audio payload is too large', segments: [] }, { status: 413 });
  }

  try {
    const rawBytes = Buffer.from(await request.arrayBuffer());
    if (rawBytes.length > MAX_AUDIO_BYTES) {
      return NextResponse.json({ error: 'Audio payload is too large', segments: [] }, { status: 413 });
    }
    if (rawBytes.length < MIN_AUDIO_BYTES) {
      return emptySegments();
    }

    const contentType = request.headers.get('content-type') ?? '';
    const audioBuffer = contentType.toLowerCase().includes('multipart/form-data')
      ? extractAudioFromMultipart(rawBytes, contentType)
      : rawBytes;
    if (audioBuffer.length < MIN_AUDIO_BYTES) {
      return emptySegments();
    }

    const requestedSampleRate = Number(request.nextUrl.searchParams.get('sample_rate') ?? '16000');
    if (!Number.isInteger(requestedSampleRate) || requestedSampleRate < 8000 || requestedSampleRate > 96000) {
      return NextResponse.json({ error: 'Invalid sample_rate', segments: [] }, { status: 400 });
    }

    const wavBuffer = createWavBuffer(audioBuffer, requestedSampleRate);
    const endpoint = new URL(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    );
    endpoint.searchParams.set('key', apiKey);

    const geminiResponse = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { inlineData: { mimeType: 'audio/wav', data: wavBuffer.toString('base64') } },
            { text: TRANSCRIPTION_PROMPT },
          ],
        }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    });

    if (!geminiResponse.ok) {
      const errorText = await geminiResponse.text();
      console.error(`[Omi-STT] Gemini API Error (${geminiResponse.status}): ${errorText}`);
      return emptySegments();
    }

    const geminiJson = await geminiResponse.json();
    const rawText = geminiJson?.candidates?.[0]?.content?.parts
      ?.find((part: { text?: unknown }) => typeof part.text === 'string')?.text ?? '{"segments":[]}';
    const parsed = JSON.parse(rawText);

    return NextResponse.json({ segments: Array.isArray(parsed.segments) ? parsed.segments : [] });
  } catch (error) {
    console.error('[Omi-STT] Unexpected error:', error);
    return emptySegments();
  }
}