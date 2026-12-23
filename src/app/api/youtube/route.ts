import { NextRequest, NextResponse } from 'next/server';
import { cleanHtmlText, generateArticleId } from '@/lib/rss';
import { checkRateLimit } from '@/lib/rateLimit';
import { readLimitedText } from '@/lib/articleExtractor';
import { RawNewsItem } from '@/types';

export const maxDuration = 30;

function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const normalized = /^https?:\/\//i.test(rawUrl)
      ? rawUrl
      : `https://${rawUrl}`;
    const u = new URL(normalized);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');

    if (host === 'youtu.be') {
      const id = u.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;

      const pathParts = u.pathname.split('/').filter(Boolean);
      if (
        (pathParts[0] === 'shorts' ||
          pathParts[0] === 'embed' ||
          pathParts[0] === 'live') &&
        pathParts[1] &&
        /^[a-zA-Z0-9_-]{11}$/.test(pathParts[1])
      ) {
        return pathParts[1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

function isSafeYouTubeCaptionUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'www.youtube.com' ||
      host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host.endsWith('.googlevideo.com')
    );
  } catch {
    return false;
  }
}

interface CaptionTrack {
  baseUrl?: string;
  languageCode?: string;
  kind?: string;
}

function parseCaptionXml(xml: string): string {
  const segments: string[] = [];
  const regex = /<text[^>]*>([\s\S]*?)<\/text>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    const cleaned = cleanHtmlText(match[1])
      .replace(/\[[^\]]+\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned) segments.push(cleaned);
  }
  return segments.join(' ').replace(/\s+/g, ' ').trim();
}

export async function POST(request: NextRequest) {
  const rate = checkRateLimit(request, 'youtube', 12, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Çok fazla YouTube isteği gönderildi. Lütfen ${rate.retryAfterSec} saniye bekleyin.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';

    const videoId = extractYouTubeVideoId(rawUrl);
    if (!videoId) {
      return NextResponse.json(
        {
          error:
            'Geçerli bir YouTube video bağlantısı girin (örn. https://www.youtube.com/watch?v=... veya https://youtu.be/...).',
        },
        { status: 400 }
      );
    }

    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const pageRes = await fetch(watchUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!pageRes.ok) {
      return NextResponse.json(
        {
          error:
            'YouTube sayfasına erişilemedi. Video altyazısını kopyalayıp "İngilizce Metin Yapıştır" sekmesinden ekleyebilirsiniz.',
        },
        { status: 422 }
      );
    }

    const html = await readLimitedText(pageRes, 1_200_000);

    const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
    const title =
      cleanHtmlText(titleMatch?.[1]?.replace(/\s*-\s*YouTube\s*$/i, '')) ||
      `YouTube English Video (${videoId})`;

    // captionTracks JSON bloğunu çıkar
    const tracksMatch = html.match(/"captionTracks":(\[[\s\S]*?\])/);
    let tracks: CaptionTrack[] = [];
    if (tracksMatch?.[1]) {
      try {
        tracks = JSON.parse(tracksMatch[1]) as CaptionTrack[];
      } catch {
        tracks = [];
      }
    }

    const englishTrack =
      tracks.find(
        (t) =>
          t.languageCode?.toLowerCase().startsWith('en') && t.kind !== 'asr'
      ) ||
      tracks.find((t) => t.languageCode?.toLowerCase().startsWith('en'));

    if (!englishTrack?.baseUrl || !isSafeYouTubeCaptionUrl(englishTrack.baseUrl)) {
      return NextResponse.json(
        {
          error:
            'Bu videoda açık İngilizce altyazı (CC) bulunamadı veya YouTube erişimi kısıtladı. İngilizce altyazılı bir video deneyebilir ya da metni "İngilizce Metin Yapıştır" sekmesinden ekleyebilirsiniz.',
        },
        { status: 422 }
      );
    }

    const captionRes = await fetch(englishTrack.baseUrl, {
      redirect: 'error',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
      signal: AbortSignal.timeout(9000),
    });

    if (!captionRes.ok) {
      return NextResponse.json(
        {
          error:
            'Video altyazı dosyası indirilemedi. Lütfen başka bir İngilizce video deneyin veya metni doğrudan yapıştırın.',
        },
        { status: 422 }
      );
    }

    const captionXml = await readLimitedText(captionRes, 500_000);
    const transcript = parseCaptionXml(captionXml);

    if (transcript.length < 80) {
      return NextResponse.json(
        {
          error:
            'Videodan yeterli İngilizce konuşma metni çıkarılamadı. Lütfen konuşma içeren bir İngilizce video seçin.',
        },
        { status: 422 }
      );
    }

    const clipped = transcript.slice(0, 4500);
    const snippet =
      clipped.length > 210 ? `${clipped.slice(0, 207).trimEnd()}...` : clipped;

    const item: RawNewsItem = {
      id: `custom_${generateArticleId(`yt_${videoId}`)}`,
      title,
      link: watchUrl,
      pubDate: new Date().toISOString(),
      source: 'YouTube',
      category: 'custom',
      snippet,
      content: clipped,
      imageUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      isCustom: true,
    };

    return NextResponse.json({ item });
  } catch (error) {
    console.error('[/api/youtube] Hata:', error);
    return NextResponse.json(
      {
        error:
          'YouTube altyazısı çekilirken zaman aşımı veya engel oluştu. Metni kopyalayıp "İngilizce Metin Yapıştır" sekmesini kullanabilirsiniz.',
      },
      { status: 500 }
    );
  }
}
