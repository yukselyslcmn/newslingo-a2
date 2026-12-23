import { NextRequest, NextResponse } from 'next/server';
import { cleanHtmlText, generateArticleId } from '@/lib/rss';
import { RawNewsItem } from '@/types';

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().trim();
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }

  // Özel IPv4 aralıklarını engelle (SSRF koruması)
  if (/^127\./.test(lower)) return true;
  if (/^10\./.test(lower)) return true;
  if (/^192\.168\./.test(lower)) return true;
  if (/^169\.254\./.test(lower)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(lower)) return true;

  return false;
}

function extractMetaContent(html: string, attrValues: string[]): string {
  for (const val of attrValues) {
    const escaped = val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex1 = new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["'][^>]*>`,
      'i'
    );
    const m1 = html.match(regex1);
    if (m1?.[1]) return cleanHtmlText(m1[1]);

    const regex2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
      'i'
    );
    const m2 = html.match(regex2);
    if (m2?.[1]) return cleanHtmlText(m2[1]);
  }
  return '';
}

function extractReadableBody(html: string): string {
  // Script, style, nav, footer, header, aside gibi gürültü bloklarını temizle
  const stripped = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(
      /<(script|style|noscript|svg|nav|footer|header|aside|form|iframe)[\s\S]*?>[\s\S]*?<\/\1>/gi,
      ' '
    );

  // Varsa <article> veya <main> bloğuna odaklan
  const articleMatch =
    stripped.match(/<article[\s\S]*?>([\s\S]*?)<\/article>/i) ||
    stripped.match(/<main[\s\S]*?>([\s\S]*?)<\/main>/i);

  const scope = articleMatch?.[1] || stripped;

  const paragraphRegex = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  const paragraphs: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = paragraphRegex.exec(scope)) !== null) {
    const text = cleanHtmlText(match[1]);
    if (text.length >= 40 && !/^(cookie|privacy|all rights reserved|sign up)/i.test(text)) {
      paragraphs.push(text);
    }
    if (paragraphs.join(' ').length >= 4200) break;
  }

  if (paragraphs.length >= 2) {
    return paragraphs.join('\n\n').slice(0, 4200);
  }

  return cleanHtmlText(scope).slice(0, 3500);
}

export const maxDuration = 30;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';

    if (!rawUrl) {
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

    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      return NextResponse.json(
        { error: 'Yalnızca http veya https bağlantıları desteklenir.' },
        { status: 400 }
      );
    }

    if (isBlockedHostname(parsedUrl.hostname)) {
      return NextResponse.json(
        { error: 'Yerel veya özel ağ adreslerine erişilemez.' },
        { status: 400 }
      );
    }

    const res = await fetch(parsedUrl.toString(), {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      return NextResponse.json(
        {
          error: `Sayfa içeriği çekilemedi (HTTP ${res.status}). Bazı siteler bot erişimini kısıtlayabilir; bunun yerine haber metnini kopyalayıp "Metin Yapıştır" sekmesinden ekleyebilirsiniz.`,
        },
        { status: 422 }
      );
    }

    const html = await res.text();

    const metaTitle = extractMetaContent(html, ['og:title', 'twitter:title']);
    const titleTagMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title =
      metaTitle ||
      cleanHtmlText(titleTagMatch?.[1]) ||
      parsedUrl.hostname.replace(/^www\./, '');

    const source =
      extractMetaContent(html, ['og:site_name']) ||
      parsedUrl.hostname.replace(/^www\./, '');

    const rawImage = extractMetaContent(html, ['og:image', 'twitter:image']);
    let imageUrl: string | undefined;
    if (rawImage) {
      try {
        imageUrl = new URL(rawImage, parsedUrl.origin).toString();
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
            'Bu sayfadan yeterli İngilizce metin çıkarılamadı. Lütfen metni kopyalayıp "Metin Yapıştır" sekmesinden doğrudan yapıştırın.',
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
      id: `custom_${generateArticleId(parsedUrl.toString())}`,
      title,
      link: parsedUrl.toString(),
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
          'Bağlantıdan içerik alınırken zaman aşımı veya erişim engeli oluştu. Metni kopyalayıp "Metin Yapıştır" sekmesini kullanabilirsiniz.',
      },
      { status: 500 }
    );
  }
}
