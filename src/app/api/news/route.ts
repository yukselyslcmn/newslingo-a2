import { NextRequest, NextResponse } from 'next/server';
import {
  fetchNewsWithMeta,
  findNewsItemById,
  isValidCategory,
  NEWS_REFRESH_INTERVAL_MINUTES,
  NEWS_STALE_TTL_MINUTES,
  TOP_ENGLISH_NEWS_SOURCES,
} from '@/lib/rss';
import { checkRateLimit } from '@/lib/rateLimit';
import { NewsCategory } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const forceRefresh = searchParams.get('refresh') === '1';

  const rate = checkRateLimit(
    request,
    forceRefresh ? 'news-refresh' : 'news',
    forceRefresh ? 10 : 60,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Çok fazla haber isteği gönderildi. Lütfen ${rate.retryAfterSec} saniye bekleyin.`,
      },
      { status: 429 }
    );
  }

  try {
    const idParam = searchParams.get('id');

    if (idParam) {
      const item = await findNewsItemById(idParam.trim());
      if (!item) {
        return NextResponse.json(
          { error: 'Aranan haber bulunamadı.' },
          { status: 404 }
        );
      }
      return NextResponse.json({ item });
    }

    const rawCategory = searchParams.get('category');
    const category: NewsCategory = isValidCategory(rawCategory)
      ? rawCategory
      : 'general';

    const rawLimit = Number(searchParams.get('limit') || 30);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(40, Math.max(5, Math.floor(rawLimit)))
      : 30;

    const result = await fetchNewsWithMeta(category, limit, { forceRefresh });

    const sMaxAge = NEWS_REFRESH_INTERVAL_MINUTES * 60;
    const swrSeconds = NEWS_STALE_TTL_MINUTES * 60;

    return NextResponse.json(
      {
        category,
        count: result.items.length,
        updatedAt: result.updatedAt,
        cached: result.cached,
        refreshIntervalMinutes: result.refreshIntervalMinutes,
        activeSources: result.activeSources,
        allSources: TOP_ENGLISH_NEWS_SOURCES,
        items: result.items,
      },
      {
        headers: {
          'Cache-Control': forceRefresh
            ? 'no-store'
            : `public, s-maxage=${sMaxAge}, stale-while-revalidate=${swrSeconds}`,
        },
      }
    );
  } catch (error) {
    console.error('[/api/news] Hata:', error);
    return NextResponse.json(
      { error: 'Haberler yüklenirken bir hata oluştu.' },
      { status: 500 }
    );
  }
}
