import { NextRequest, NextResponse } from 'next/server';
import {
  normalizeCefrLevel,
  simplifyArticleWithGemini,
} from '@/lib/gemini';
import {
  findNewsItemById,
  generateArticleId,
  isValidCategory,
} from '@/lib/rss';
import { checkRateLimit } from '@/lib/rateLimit';
import { tryAutoExtractFullArticleText } from '@/lib/articleExtractor';
import { NewsCategory } from '@/types';

export const maxDuration = 30;

export async function POST(request: NextRequest) {
  const rate = checkRateLimit(request, 'simplify', 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Çok fazla haber dönüştürme isteği gönderildi. Lütfen ${rate.retryAfterSec} saniye bekleyin.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const level = normalizeCefrLevel(body?.level);
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const rawContentOrSnippet =
      typeof body?.contentOrSnippet === 'string'
        ? body.contentOrSnippet.trim()
        : '';
    const source =
      typeof body?.source === 'string' && body.source.trim()
        ? body.source.trim()
        : 'News Source';
    const link = typeof body?.link === 'string' ? body.link.trim() : undefined;
    const publishedAt =
      typeof body?.publishedAt === 'string' ? body.publishedAt : undefined;
    const imageUrl =
      typeof body?.imageUrl === 'string' ? body.imageUrl : undefined;
    const category: NewsCategory | undefined =
      body?.category === 'custom'
        ? 'custom'
        : isValidCategory(body?.category)
        ? body.category
        : undefined;
    const isCustom = Boolean(body?.isCustom) || category === 'custom';
    const forceRefresh = Boolean(body?.forceRefresh);

    if (!title) {
      return NextResponse.json(
        { error: 'Haber başlığı (title) zorunludur.' },
        { status: 400 }
      );
    }

    const id =
      typeof body?.id === 'string' && body.id.trim()
        ? body.id.trim()
        : generateArticleId(link || title);

    const safeLink =
      link && /^https?:\/\//i.test(link) ? link.slice(0, 2048) : undefined;

    // Cache poisoning önlemi: yalnızca sunucunun kendi RSS listesinde doğrulanmış haberler ortak önbelleğe yazılabilir
    const verifiedRssItem = !isCustom ? await findNewsItemById(id) : null;
    const verifiedTitle = verifiedRssItem?.title || title;
    const verifiedSource = verifiedRssItem?.source || source;
    const verifiedLink = verifiedRssItem?.link || safeLink;

    // RSS özeti kısaysa (< 550 karakter) arka planda tam haber metnini güvenli şekilde çekmeyi dene
    let effectiveContent =
      verifiedRssItem?.content || rawContentOrSnippet || verifiedTitle;
    let fullTextExtracted = false;

    if (!isCustom && verifiedLink && effectiveContent.length < 550) {
      const extracted = await tryAutoExtractFullArticleText(verifiedLink);
      if (extracted && extracted.length > effectiveContent.length + 100) {
        effectiveContent = extracted;
        fullTextExtracted = true;
      }
    }

    const simplified = await simplifyArticleWithGemini({
      id,
      level,
      title: verifiedTitle.slice(0, 300),
      contentOrSnippet: effectiveContent.slice(0, 5000),
      source: verifiedSource.slice(0, 120),
      link: verifiedLink,
      publishedAt: verifiedRssItem?.pubDate || publishedAt,
      imageUrl:
        verifiedRssItem?.imageUrl ||
        (imageUrl && /^https?:\/\//i.test(imageUrl)
          ? imageUrl.slice(0, 2048)
          : undefined),
      category: verifiedRssItem?.category || category,
      isCustom: isCustom || !verifiedRssItem,
      fullTextExtracted,
      forceRefresh,
    });

    return NextResponse.json(simplified);
  } catch (error) {
    console.error('[/api/simplify] Hata:', error);
    const message =
      error instanceof Error ? error.message : 'Bilinmeyen bir hata oluştu.';

    const isAuthError =
      message.includes('API_KEY_INVALID') ||
      message.includes('API key not valid') ||
      message.includes('PERMISSION_DENIED');

    const isQuotaError =
      message.includes('429') || message.includes('RESOURCE_EXHAUSTED');

    if (isAuthError) {
      return NextResponse.json(
        {
          error:
            'GEMINI_API_KEY geçersiz görünüyor. Lütfen .env.local dosyasındaki API anahtarınızı kontrol edin.',
        },
        { status: 401 }
      );
    }

    if (isQuotaError) {
      return NextResponse.json(
        {
          error:
            'Gemini API kullanım kotası sınırına ulaşıldı. Lütfen biraz bekleyip tekrar deneyin.',
        },
        { status: 429 }
      );
    }

    return NextResponse.json(
      {
        error: `Haber sadeleştirilirken hata oluştu: ${message}`,
      },
      { status: 500 }
    );
  }
}
