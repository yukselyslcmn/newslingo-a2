import dns from 'dns/promises';
import net from 'net';
import { NextRequest, NextResponse } from 'next/server';
import { cleanHtmlText, generateArticleId } from '@/lib/rss';
import { checkRateLimit } from '@/lib/rateLimit';
import { RawNewsItem } from '@/types';

export const maxDuration = 30;

function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80') ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:192.168.') ||
      lower.startsWith('::ffff:169.254.')
    ) {
      return true;
    }
    return false;
  }

  return true;
}

async function assertPublicUrlSafe(parsedUrl: URL): Promise<void> {
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('Yalnızca http veya https bağlantıları desteklenir.');
  }

  const lowerHost = parsedUrl.hostname.toLowerCase().trim();
  if (
    !lowerHost ||
    lowerHost === 'localhost' ||
    lowerHost.endsWith('.local') ||
    lowerHost.endsWith('.internal')
  ) {
    throw new Error('Yerel veya özel ağ adreslerine erişilemez.');
  }

  if (net.isIP(lowerHost)) {
    if (isPrivateOrReservedIp(lowerHost)) {
      throw new Error('Yerel veya özel ağ IP adreslerine erişilemez.');
    }
    return;
  }

  // DNS çözümlemesi yaparak DNS rebinding / metadata SSRF saldırılarını engelle
  const records = await dns.lookup(lowerHost, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Alan adı çözümlenemedi.');
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('Bu adres güvenlik nedeniyle engellendi.');
    }
  }
}

async function fetchWithSafeRedirects(
  initialUrl: URL,
  maxRedirects = 3
): Promise<{ response: Response; finalUrl: URL }> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    await assertPublicUrlSafe(currentUrl);

    const response = await fetch(currentUrl.toString(), {
      redirect: 'manual',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept:
          'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (
      response.status >= 300 &&
      response.status < 400 &&
      response.headers.get('location')
    ) {
      const nextLoc = response.headers.get('location')!;
      currentUrl = new URL(nextLoc, currentUrl);
      continue;
    }

    return { response, finalUrl: currentUrl };
  }

  throw new Error('Çok fazla yönlendirme (redirect) algılandı.');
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
  const stripped = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(
      /<(script|style|noscript|svg|nav|footer|header|aside|form|iframe)[\s\S]*?>[\s\S]*?<\/\1>/gi,
      ' '
    );

  const articleMatch =
    stripped.match(/<article[\s\S]*?>([\s\S]*?)<\/article>/i) ||
    stripped.match(/<main[\s\S]*?>([\s\S]*?)<\/main>/i);

  const scope = articleMatch?.[1] || stripped;

  const paragraphRegex = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  const paragraphs: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = paragraphRegex.exec(scope)) !== null) {
    const text = cleanHtmlText(match[1]);
    if (
      text.length >= 40 &&
      !/^(cookie|privacy|all rights reserved|sign up)/i.test(text)
    ) {
      paragraphs.push(text);
    }
    if (paragraphs.join(' ').length >= 4200) break;
  }

  if (paragraphs.length >= 2) {
    return paragraphs.join('\n\n').slice(0, 4200);
  }

  return cleanHtmlText(scope).slice(0, 3500);
}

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
      fetchResult = await fetchWithSafeRedirects(parsedUrl, 3);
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
        { error: 'Yalnızca metin veya web makalesi (HTML) sayfaları desteklenir.' },
        { status: 415 }
      );
    }

    const html = (await res.text()).slice(0, 600_000);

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
