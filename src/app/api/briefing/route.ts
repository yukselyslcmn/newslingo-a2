import { NextRequest, NextResponse } from 'next/server';
import {
  generateDailyBriefingWithGemini,
  normalizeCefrLevel,
} from '@/lib/gemini';
import { fetchNewsByCategory } from '@/lib/rss';
import { checkRateLimit } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET(request: NextRequest) {
  const rate = checkRateLimit(request, 'briefing', 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Çok fazla bülten isteği. Lütfen ${rate.retryAfterSec} sn bekleyin.` },
      { status: 429 }
    );
  }

  try {
    const level = normalizeCefrLevel(request.nextUrl.searchParams.get('level'));
    const dateKey = new Date().toISOString().slice(0, 10);

    const items = await fetchNewsByCategory('general', 10);
    const headlines = items.slice(0, 4).map((item) => ({
      source: item.source,
      title: item.title,
      snippet: item.snippet || item.title,
    }));

    const briefing = await generateDailyBriefingWithGemini({
      dateKey,
      level,
      headlines,
    });

    return NextResponse.json(briefing, {
      headers: {
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=7200',
      },
    });
  } catch (error) {
    console.error('[/api/briefing] Hata:', error);
    return NextResponse.json(
      { error: 'Günlük sesli haber bülteni hazırlanamadı.' },
      { status: 500 }
    );
  }
}
