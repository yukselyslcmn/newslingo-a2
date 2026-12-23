import { NextRequest, NextResponse } from 'next/server';
import { cleanHtmlText, generateArticleId } from '@/lib/rss';
import { checkRateLimit } from '@/lib/rateLimit';
import {
  extractMetaContent,
  extractReadableBody,
  fetchWithSafeRedirects,
  readLimitedText,
} from '@/lib/articleExtractor';
import { RawNewsItem } from '@/types';

export const maxDuration = 30;

export async function POST(request: NextRequest) {
  const rate = checkRateLimit(request, 'extract', 15, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Çok fazla istek gönderildi. Lütfen ${rate.retryAfterSec} saniye sonra tekrar deneyin.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';

    if (!rawUrl || rawUrl.length > 2048) {
      return NextResponse.json(
        { error: 'Lütfen geçerli bir haber veya makale linki girin.' },
        { status: 400 }
      );
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(
        /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`
      );
    } catch {
      return NextResponse.json(
        { error: 'Geçersiz URL formatı. Örn: https://www.bbc.com/news/...' },
        { status: 400 }
      );
    }

    let fetchResult: { response: Response; finalUrl: URL };
    try {
      fetchResult = await fetchWithSafeRedirects(parsedUrl, 4, 10000);
    } catch (secErr) {
      return NextResponse.json(
        {
          error:
            secErr instanceof Error
              ? secErr.message
              : 'Bağlantı güvenlik doğrulamasından geçemedi.',
        },
        { status: 400 }
      );
    }

    const { response: res, finalUrl } = fetchResult;

    if (!res.ok) {
      return NextResponse.json(
        {
          error: `Sayfa içeriği çekilemedi (HTTP ${res.status}). Bazı siteler bot erişimini kısıtlayabilir; bunun yerine haber metnini kopyalayıp "İngilizce Metin Yapıştır" sekmesinden ekleyebilirsiniz.`,
        },
        { status: 422 }
      );
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (
      contentType &&
      !contentType.includes('text/html') &&
      !contentType.includes('application/xhtml') &&
      !contentType.includes('text/plain')
    ) {
      return NextResponse.json(
        {
          error:
            'Yalnızca metin veya web makalesi (HTML) sayfaları desteklenir.',
        },
        { status: 415 }
      );
    }

    const html = await readLimitedText(res, 600_000);

    const metaTitle = extractMetaContent(html, ['og:title', 'twitter:title']);
    const titleTagMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title =
      metaTitle ||
      cleanHtmlText(titleTagMatch?.[1]) ||
      finalUrl.hostname.replace(/^www\./, '');

    const source =
      extractMetaContent(html, ['og:site_name']) ||
      finalUrl.hostname.replace(/^www\./, '');

    const rawImage = extractMetaContent(html, ['og:image', 'twitter:image']);
    let imageUrl: string | undefined;
    if (rawImage) {
      try {
        const resolvedImg = new URL(rawImage, finalUrl.origin);
        if (
          resolvedImg.protocol === 'https:' ||
          resolvedImg.protocol === 'http:'
        ) {
          imageUrl = resolvedImg.toString();
        }
      } catch {
        imageUrl = undefined;
      }
    }

    const metaDesc = extractMetaContent(html, [
      'og:description',
      'description',
      'twitter:description',
    ]);
    const extractedContent = extractReadableBody(html);
    const content =
      extractedContent.length >= 80 ? extractedContent : metaDesc || title;

    if (!content || content.length < 40) {
      return NextResponse.json(
        {
          error:
            'Bu sayfadan yeterli İngilizce metin çıkarılamadı. Lütfen metni kopyalayıp "İngilizce Metin Yapıştır" sekmesinden doğrudan yapıştırın.',
        },
        { status: 422 }
      );
    }

    const snippetBase = metaDesc || content;
    const snippet =
      snippetBase.length > 210
        ? `${snippetBase.slice(0, 207).trimEnd()}...`
        : snippetBase;

    const item: RawNewsItem = {
      id: `custom_${generateArticleId(finalUrl.toString())}`,
      title,
      link: finalUrl.toString(),
      pubDate: new Date().toISOString(),
      source,
      category: 'custom',
      snippet,
      content,
      imageUrl,
      isCustom: true,
    };

    return NextResponse.json({ item });
  } catch (error) {
    console.error('[/api/extract] Hata:', error);
    return NextResponse.json(
      {
        error:
          'Bağlantıdan içerik alınırken zaman aşımı veya erişim engeli oluştu. Metni kopyalayıp "İngilizce Metin Yapıştır" sekmesini kullanabilirsiniz.',
      },
      { status: 500 }
    );
  }
}
