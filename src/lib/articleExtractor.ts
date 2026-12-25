import dns from 'dns/promises';
import net from 'net';
import { cleanHtmlText } from '@/lib/rss';

function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower.startsWith('::ffff:')) {
      const mapped = lower.slice(7);
      if (net.isIPv4(mapped)) {
        return isPrivateOrReservedIp(mapped);
      }
      // Hex IPv4-mapped IPv6 form (e.g. ::ffff:7f00:1) — deny by default
      return true;
    }
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe8') ||
      lower.startsWith('fe9') ||
      lower.startsWith('fea') ||
      lower.startsWith('feb')
    ) {
      return true;
    }
    return false;
  }

  return true;
}

export async function assertPublicUrlSafe(parsedUrl: URL): Promise<void> {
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

export async function readLimitedText(
  response: Response,
  maxBytes = 600_000
): Promise<string> {
  const contentLength = Number(response.headers.get('content-length') || 0);
  if (contentLength > maxBytes * 4) {
    throw new Error('Sayfa boyutu güvenlik sınırını aşıyor.');
  }

  if (!response.body) {
    return (await response.text()).slice(0, maxBytes);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let totalBytes = 0;
  let result = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      const remaining = maxBytes - totalBytes;
      if (value.byteLength >= remaining) {
        result += decoder.decode(value.subarray(0, remaining), { stream: false });
        await reader.cancel().catch(() => {});
        break;
      }

      totalBytes += value.byteLength;
      result += decoder.decode(value, { stream: true });
    }
    result += decoder.decode();
    return result;
  } finally {
    reader.releaseLock();
  }
}

export async function fetchWithSafeRedirects(
  initialUrl: URL,
  maxRedirects = 4,
  timeoutMs = 8000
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
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(timeoutMs),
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

export function extractMetaContent(html: string, attrValues: string[]): string {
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

const BOILERPLATE_PATTERNS = [
  /^(cookie|privacy|all rights reserved|sign up|subscribe|log in|follow us|advertisement|share this|terms of use|enable javascript|we use cookies)/i,
  /(subscribe to continue reading|already a subscriber|create a free account|please enable cookies|verify you are a human)/i,
];

export function extractReadableBody(html: string): string {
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
      text.length >= 45 &&
      !BOILERPLATE_PATTERNS.some((pattern) => pattern.test(text))
    ) {
      paragraphs.push(text);
    }
    if (paragraphs.join(' ').length >= 4200) break;
  }

  if (paragraphs.length >= 2) {
    return paragraphs.join('\n\n').slice(0, 4200);
  }

  return cleanHtmlText(scope).slice(0, 3200);
}

/**
 * Haber linkinden arka planda güvenli ve hızlı tam metin çıkarmayı dener.
 * Paywall, bot koruması veya zaman aşımı durumunda sessizce null döner (RSS özetine düşülür).
 */
export async function tryAutoExtractFullArticleText(
  articleUrl?: string
): Promise<string | null> {
  if (!articleUrl || !/^https?:\/\//i.test(articleUrl)) return null;

  try {
    const parsedUrl = new URL(articleUrl);
    // Google News redirect wrapper HTML'leri genelde JS yönlendirmesi içerdiği için
    // hızlıca deneyip anlamlı metin çıkmazsa sessizce vazgeçiyoruz
    const { response, finalUrl } = await fetchWithSafeRedirects(
      parsedUrl,
      4,
      5500
    );

    if (!response.ok) return null;

    const host = finalUrl.hostname.toLowerCase();
    if (host === 'news.google.com' || host.endsWith('.google.com')) {
      return null;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (
      contentType &&
      !contentType.includes('text/html') &&
      !contentType.includes('application/xhtml')
    ) {
      return null;
    }

    const html = await readLimitedText(response, 500_000);
    const extracted = extractReadableBody(html);

    if (
      extracted.length < 240 ||
      BOILERPLATE_PATTERNS.some((p) => p.test(extracted.slice(0, 260)))
    ) {
      return null;
    }

    return extracted;
  } catch {
    return null;
  }
}
