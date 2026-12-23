import { NextRequest, NextResponse } from 'next/server';
import { evaluateWritingWithGemini } from '@/lib/gemini';
import { checkRateLimit } from '@/lib/rateLimit';
import { CefrLevel } from '@/types';

export const maxDuration = 30;

export async function POST(request: NextRequest) {
  const rate = checkRateLimit(request, 'feedback', 15, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Çok fazla yazma değerlendirmesi gönderildi. Lütfen ${rate.retryAfterSec} saniye bekleyin.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const articleTitle =
      typeof body?.articleTitle === 'string' ? body.articleTitle.trim() : '';
    const articleSummary =
      typeof body?.articleSummary === 'string'
        ? body.articleSummary.trim()
        : '';
    const userText =
      typeof body?.userText === 'string' ? body.userText.trim() : '';
    const level: CefrLevel = body?.level === 'B1' ? 'B1' : 'A2';

    if (!userText || userText.length < 5) {
      return NextResponse.json(
        {
          error:
            'Lütfen değerlendirme için en az bir kısa İngilizce cümle yazın.',
        },
        { status: 400 }
      );
    }

    if (userText.length > 1500) {
      return NextResponse.json(
        {
          error:
            'Özet metni çok uzun. Lütfen 2–5 kısa cümleyle (en fazla 1500 karakter) özetleyin.',
        },
        { status: 400 }
      );
    }

    const feedback = await evaluateWritingWithGemini({
      articleTitle,
      articleSummary: articleSummary || articleTitle,
      userText,
      level,
    });

    return NextResponse.json(feedback);
  } catch (error) {
    console.error('[/api/feedback] Hata:', error);
    const message =
      error instanceof Error
        ? error.message
        : 'Yazma geri bildirimi oluşturulamadı.';
    return NextResponse.json(
      {
        error: `Değerlendirme sırasında bir hata oluştu: ${message}`,
      },
      { status: 500 }
    );
  }
}
