import { NextRequest, NextResponse } from 'next/server';
import {
  chatAboutArticleWithGemini,
  normalizeCefrLevel,
} from '@/lib/gemini';
import { checkRateLimit } from '@/lib/rateLimit';

export const maxDuration = 30;

export async function POST(request: NextRequest) {
  const rate = checkRateLimit(request, 'chat', 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Çok hızlı sohbet mesajı gönderildi. Lütfen ${rate.retryAfterSec} saniye bekleyin.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const articleTitle =
      typeof body?.articleTitle === 'string' ? body.articleTitle.trim() : '';
    const articleText =
      typeof body?.articleText === 'string' ? body.articleText.trim() : '';
    const userMessage =
      typeof body?.userMessage === 'string' ? body.userMessage.trim() : '';
    const level = normalizeCefrLevel(body?.level);

    const rawHistory = Array.isArray(body?.history) ? body.history : [];
    const history = rawHistory
      .filter(
        (m: unknown): m is { role: 'user' | 'assistant'; textEn: string } =>
          Boolean(m) &&
          typeof m === 'object' &&
          ((m as { role?: string }).role === 'user' ||
            (m as { role?: string }).role === 'assistant') &&
          typeof (m as { textEn?: string }).textEn === 'string'
      )
      .slice(-8);

    if (!userMessage || userMessage.length < 2) {
      return NextResponse.json(
        { error: 'Lütfen kısa bir İngilizce mesaj yazın.' },
        { status: 400 }
      );
    }

    const reply = await chatAboutArticleWithGemini({
      articleTitle: articleTitle || 'News Article',
      articleText: articleText || articleTitle,
      level,
      history,
      userMessage: userMessage.slice(0, 600),
    });

    return NextResponse.json(reply);
  } catch (error) {
    console.error('[/api/chat] Hata:', error);
    const message =
      error instanceof Error ? error.message : 'AI sohbet yanıtı oluşturulamadı.';
    const isQuota =
      message.includes('429') || message.includes('RESOURCE_EXHAUSTED');
    if (isQuota) {
      return NextResponse.json(
        {
          error:
            'Gemini API günlük/dakikalık kullanım kotası doldu. Lütfen biraz bekleyip tekrar deneyin.',
        },
        { status: 429 }
      );
    }
    return NextResponse.json(
      { error: 'Sohbet yanıtı alınırken geçici bir sorun oluştu. Lütfen tekrar deneyin.' },
      { status: 500 }
    );
  }
}
