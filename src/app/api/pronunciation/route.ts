import { NextRequest, NextResponse } from 'next/server';
import {
  evaluatePronunciationWithGemini,
  normalizeCefrLevel,
} from '@/lib/gemini';
import { checkRateLimit } from '@/lib/rateLimit';

export const maxDuration = 30;

const ALLOWED_AUDIO_MIME_PREFIXES = [
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'audio/aac',
];

const MAX_AUDIO_BYTES = 2 * 1024 * 1024; // 2 MB (~30-60 sn konuşma)

export async function POST(request: NextRequest) {
  const rate = checkRateLimit(request, 'pronunciation', 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Çok fazla ses analizi isteği gönderildi. Lütfen ${rate.retryAfterSec} saniye bekleyin.`,
      },
      { status: 429 }
    );
  }

  try {
    const formData = await request.formData();
    const audioFile = formData.get('audio');
    const targetSentence = String(formData.get('targetSentence') || '').trim();
    const level = normalizeCefrLevel(formData.get('level'));

    if (!targetSentence || targetSentence.length > 500) {
      return NextResponse.json(
        { error: 'Hedef İngilizce cümle geçersiz.' },
        { status: 400 }
      );
    }

    if (!(audioFile instanceof Blob)) {
      return NextResponse.json(
        { error: 'Ses kaydı bulunamadı. Lütfen mikrofonla kayıt yapın.' },
        { status: 400 }
      );
    }

    if (audioFile.size < 500) {
      return NextResponse.json(
        {
          error:
            'Ses kaydı çok kısa. Lütfen cümleyi net bir şekilde okuyup tekrar deneyin.',
        },
        { status: 400 }
      );
    }

    if (audioFile.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        {
          error:
            'Ses kaydı çok uzun (maksimum 2 MB). Lütfen tek cümleyi kısa şekilde okuyun.',
        },
        { status: 413 }
      );
    }

    const rawMime = (audioFile.type || 'audio/webm').split(';')[0].trim().toLowerCase();
    const mimeType = ALLOWED_AUDIO_MIME_PREFIXES.some((p) =>
      rawMime.startsWith(p)
    )
      ? rawMime
      : 'audio/webm';

    const buffer = Buffer.from(await audioFile.arrayBuffer());
    const audioBase64 = buffer.toString('base64');

    const evaluation = await evaluatePronunciationWithGemini({
      audioBase64,
      mimeType,
      targetSentence,
      level,
    });

    return NextResponse.json(evaluation);
  } catch (error) {
    console.error('[/api/pronunciation] Hata:', error);
    const message =
      error instanceof Error
        ? error.message
        : 'Sesli telaffuz analizi yapılamadı.';
    return NextResponse.json(
      { error: `Telaffuz analizi sırasında hata oluştu: ${message}` },
      { status: 500 }
    );
  }
}
