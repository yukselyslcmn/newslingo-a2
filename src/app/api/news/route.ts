import { NextRequest, NextResponse } from 'next/server';
import {
  fetchNewsByCategory,
  findNewsItemById,
  isValidCategory,
} from '@/lib/rss';
import { NewsCategory } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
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

    const items = await fetchNewsByCategory(category, 15);

    return NextResponse.json(
      {
        category,
        count: items.length,
        items,
      },
      {
        headers: {
          'Cache-Control':
            'public, s-maxage=1800, stale-while-revalidate=3600',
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
