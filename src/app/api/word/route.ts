import { NextRequest, NextResponse } from 'next/server';
import { lookupWordWithGemini } from '@/lib/gemini';
import { checkRateLimit } from '@/lib/rateLimit';
import { CefrLevel } from '@/types';

export const maxDuration = 30;

export async function POST(request: NextRequest) {
  const rate = checkRateLimit(request, 'word', 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Çok hızlı kelime sorgulandı. Lütfen ${rate.retryAfterSec} saniye bekleyin.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const word = typeof body?.word === 'string' ? body.word.trim() : '';
    const contextSentence =
      typeof body?.contextSentence === 'string'
        ? body.contextSentence.trim()
        : '';
    const level: CefrLevel = body?.level === 'B1' ? 'B1' : 'A2';

    if (!word) {
      return NextResponse.json(
        { error: 'Çevrilecek kelime (word) zorunludur.' },
        { status: 400 }
      );
    }

    const result = await lookupWordWithGemini({
      word,
      contextSentence: contextSentence || word,
      level,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error('[/api/word] Hata:', error);
    const message =
      error instanceof Error ? error.message : 'Kelime çevrilemedi.';
    return NextResponse.json(
      { error: `Kelime anlamı alınırken hata oluştu: ${message}` },
      { status: 500 }
    );
  }
}
