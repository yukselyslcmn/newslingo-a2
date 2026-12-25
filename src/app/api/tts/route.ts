import { NextRequest, NextResponse } from 'next/server';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { checkRateLimit } from '@/lib/rateLimit';
import { VoiceAccent, VoiceGender } from '@/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

type SentenceBoundaryPair = [number, number]; // [startSec, endSec]

interface CachedAudio {
  buffer: Buffer;
  contentType: string;
  voiceLabel: string;
  boundaries: SentenceBoundaryPair[];
}

const MAX_CACHE_ITEMS = 180;
const ttsMemoryCache = new Map<string, CachedAudio>();

function getFromCache(key: string): CachedAudio | undefined {
  const hit = ttsMemoryCache.get(key);
  if (hit) {
    ttsMemoryCache.delete(key);
    ttsMemoryCache.set(key, hit);
  }
  return hit;
}

function setInCache(key: string, value: CachedAudio): void {
  if (ttsMemoryCache.has(key)) {
    ttsMemoryCache.delete(key);
  } else if (ttsMemoryCache.size >= MAX_CACHE_ITEMS) {
    const oldestKey = ttsMemoryCache.keys().next().value;
    if (oldestKey) ttsMemoryCache.delete(oldestKey);
  }
  ttsMemoryCache.set(key, value);
}

function sanitizeForSsml(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[‘’`´]/g, "'")
    .replace(/[“”"]/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/[<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Her (aksan, cinsiyet) çifti için TEK ve DEĞİŞMEZ Edge Neural spiker sesi.
 * Başka bir motora (Gemini / Google Translate / yerel ses) asla düşülmez.
 */
function resolveCanonicalEdgeVoice(
  accent: VoiceAccent,
  gender: VoiceGender
): string {
  if (gender === 'female') {
    return accent === 'uk' ? 'en-GB-SoniaNeural' : 'en-US-AvaNeural';
  }
  return accent === 'uk' ? 'en-GB-RyanNeural' : 'en-US-AndrewNeural';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function synthesizeEdgeOnce(
  voice: string,
  safeText: string,
  includeBoundaries: boolean
): Promise<{ buffer: Buffer; boundaries: SentenceBoundaryPair[] }> {
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 9000,
    synthesisTimeoutMs: 18000,
  });

  let hardTimeoutId: ReturnType<typeof setTimeout> | undefined;

  try {
    const run = (async () => {
      await tts.setMetadata(
        voice,
        OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3,
        {
          sentenceBoundaryEnabled: includeBoundaries,
          wordBoundaryEnabled: false,
        }
      );

      const { audioStream, metadataStream } = tts.toStream(safeText);
      const audioChunks: Buffer[] = [];
      const boundaries: SentenceBoundaryPair[] = [];

      if (metadataStream) {
        metadataStream.on('data', (chunk: Buffer | string) => {
          try {
            const parsed = JSON.parse(chunk.toString('utf8')) as {
              Metadata?: Array<{
                Type?: string;
                Data?: { Offset?: number; Duration?: number };
              }>;
            };
            for (const item of parsed.Metadata || []) {
              if (item.Type === 'SentenceBoundary' && item.Data) {
                const startSec = Number(
                  ((item.Data.Offset || 0) / 10_000_000).toFixed(3)
                );
                const durSec = (item.Data.Duration || 0) / 10_000_000;
                const endSec = Number((startSec + durSec).toFixed(3));
                boundaries.push([startSec, endSec]);
              }
            }
          } catch {
            // Parçalı metadata JSON hatalarını sessizce geç
          }
        });
        // MsEdgeTTS audioStream kapanırken metadataStream'i destroy() eder;
        // bu beklenen olayın unhandled error fırlatmasını engelle.
        metadataStream.on('error', () => {});
      }

      await new Promise<void>((resolve, reject) => {
        audioStream.on('data', (chunk: Buffer | Uint8Array) => {
          audioChunks.push(
            Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
          );
        });
        audioStream.once('end', () => resolve());
        audioStream.once('error', (err: Error) => reject(err));
      });

      return {
        buffer: Buffer.concat(audioChunks),
        boundaries,
      };
    })();

    const hardTimeout = new Promise<never>((_, reject) => {
      hardTimeoutId = setTimeout(() => {
        reject(new Error('Edge Neural TTS zaman aşımı (20s)'));
      }, 20000);
    });

    const result = await Promise.race([run, hardTimeout]);
    if (result.buffer.length <= 100) {
      throw new Error('Edge Neural TTS boş ses döndürdü.');
    }
    return result;
  } finally {
    if (hardTimeoutId) clearTimeout(hardTimeoutId);
    try {
      tts.close();
    } catch {
      // sessizce geç
    }
  }
}

async function generateLockedVoiceAudio(
  text: string,
  accent: VoiceAccent,
  gender: VoiceGender,
  includeBoundaries: boolean
): Promise<CachedAudio> {
  const normalized = text.replace(/\s+/g, ' ').trim();
  const voice = resolveCanonicalEdgeVoice(accent, gender);
  const cacheKey = `v3:${voice}:${includeBoundaries ? 'b1' : 'b0'}:${normalized}`;
  const cached = getFromCache(cacheKey);
  if (cached) return cached;

  const safeText = sanitizeForSsml(normalized);
  if (!safeText) {
    throw new Error('Seslendirilecek geçerli metin bulunamadı.');
  }

  // Aynı sabit sesle (voice) en fazla 3 temiz deneme; asla farklı bir sese geçiş yapılmaz.
  const retryDelays = [0, 350, 900];
  let lastError: unknown;

  for (let attempt = 0; attempt < retryDelays.length; attempt += 1) {
    if (retryDelays[attempt] > 0) {
      await sleep(retryDelays[attempt]);
    }
    try {
      const { buffer, boundaries } = await synthesizeEdgeOnce(
        voice,
        safeText,
        includeBoundaries
      );
      const entry: CachedAudio = {
        buffer,
        contentType: 'audio/mpeg',
        voiceLabel: voice,
        boundaries,
      };
      setInCache(cacheKey, entry);
      return entry;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error(`${voice} sesi oluşturulamadı.`);
}

export async function POST(request: NextRequest) {
  const rate = checkRateLimit(request, 'tts', 90, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Çok hızlı seslendirme isteği gönderildi. Lütfen ${rate.retryAfterSec} saniye bekleyin.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    const accent: VoiceAccent = body?.accent === 'uk' ? 'uk' : 'us';
    const gender: VoiceGender = body?.gender === 'female' ? 'female' : 'male';
    const includeBoundaries = Boolean(body?.includeBoundaries);

    if (!text) {
      return NextResponse.json(
        { error: 'Seslendirilecek metin (text) zorunludur.' },
        { status: 400 }
      );
    }

    const clipped = text.slice(0, 1800);
    const audio = await generateLockedVoiceAudio(
      clipped,
      accent,
      gender,
      includeBoundaries
    );

    const headers: Record<string, string> = {
      'Content-Type': audio.contentType,
      'X-TTS-Voice': audio.voiceLabel,
      'Cache-Control': 'public, max-age=86400',
      'Access-Control-Expose-Headers': 'X-TTS-Voice, X-TTS-Boundaries',
    };

    if (includeBoundaries && audio.boundaries.length > 0) {
      headers['X-TTS-Boundaries'] = JSON.stringify(audio.boundaries);
    }

    return new NextResponse(new Uint8Array(audio.buffer), {
      status: 200,
      headers,
    });
  } catch (error) {
    console.error('[/api/tts] Hata:', error);
    return NextResponse.json(
      {
        error:
          'Seçili İngilizce ses şu an oluşturulamadı. Lütfen birkaç saniye sonra tekrar deneyin.',
      },
      { status: 503 }
    );
  }
}
