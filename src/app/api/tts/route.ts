import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { getGeminiApiKey } from '@/lib/gemini';
import { checkRateLimit } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

type VoiceAccent = 'us' | 'uk';

interface CachedAudio {
  buffer: Buffer;
  contentType: string;
  voiceLabel: string;
}

const MAX_CACHE_ITEMS = 120;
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

/**
 * SSML XML özel karakterlerini güvenli şekilde kaçırır (örn. AT&T, S&P 500).
 */
function sanitizeForSsml(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/[<>]/g, ' ')
    .replace(/["]/g, '')
    .trim();
}

function wrapPcm16AsWav(
  pcmData: Buffer,
  sampleRate = 24000,
  numChannels = 1
): Buffer {
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmData.length;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmData]);
}

/**
 * Birincil Motor: Microsoft Edge Neural Erkek İngilizce Sesleri
 * - Kota sınırsız (Gemini 429 limitine takılmaz), doğal insan spiker kalitesinde erkek sesi
 * - US: en-US-AndrewNeural (yedek: en-US-GuyNeural)
 * - UK: en-GB-RyanNeural (yedek: en-US-AndrewNeural)
 */
async function synthesizeWithEdgeMaleNeural(
  text: string,
  accent: VoiceAccent
): Promise<CachedAudio> {
  const voices =
    accent === 'uk'
      ? ['en-GB-RyanNeural', 'en-US-AndrewNeural', 'en-US-GuyNeural']
      : ['en-US-AndrewNeural', 'en-US-GuyNeural', 'en-GB-RyanNeural'];

  const safeText = sanitizeForSsml(text);
  let lastError: unknown;

  for (const voice of voices) {
    const tts = new MsEdgeTTS();
    try {
      await tts.setMetadata(
        voice,
        OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
      );
      const { audioStream } = tts.toStream(safeText);
      const chunks: Buffer[] = [];
      for await (const chunk of audioStream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      tts.close();

      const buffer = Buffer.concat(chunks);
      if (buffer.length > 100) {
        return {
          buffer,
          contentType: 'audio/mpeg',
          voiceLabel: voice,
        };
      }
    } catch (err) {
      lastError = err;
      try {
        tts.close();
      } catch {
        // sessizce geç
      }
    }
  }

  throw lastError || new Error('Edge Neural TTS ses üretemedi.');
}

/**
 * Yedek Motor 1: Gemini Native Erkek Ses (Charon)
 */
async function synthesizeWithGeminiMaleTts(
  text: string,
  apiKey: string
): Promise<CachedAudio> {
  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [{ parts: [{ text }] }],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: 'Charon', // Erkek haber spikeri sesi
          },
        },
      },
    },
  });

  const inlineData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if (!inlineData?.data) {
    throw new Error('Gemini TTS boş ses verisi döndürdü.');
  }

  const rawBuffer = Buffer.from(inlineData.data, 'base64');
  const magic = rawBuffer.subarray(0, 4).toString('ascii');
  if (magic === 'RIFF') {
    return {
      buffer: rawBuffer,
      contentType: 'audio/wav',
      voiceLabel: 'gemini-Charon',
    };
  }

  const rateMatch = inlineData.mimeType?.match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
  return {
    buffer: wrapPcm16AsWav(rawBuffer, sampleRate, 1),
    contentType: 'audio/wav',
    voiceLabel: 'gemini-Charon',
  };
}

/**
 * Son Çare Yedek Motor: Google Translate en-US/en-GB MP3
 */
async function synthesizeWithGoogleFallback(
  text: string,
  accent: VoiceAccent
): Promise<CachedAudio> {
  const tl = accent === 'uk' ? 'en-GB' : 'en-US';
  const normalized = text.replace(/\s+/g, ' ').trim();
  const chunks: string[] = [];
  let rest = normalized;
  while (rest.length > 0) {
    if (rest.length <= 180) {
      chunks.push(rest);
      break;
    }
    let cut = rest.lastIndexOf(' ', 180);
    if (cut < 40) cut = 180;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }

  const buffers = await Promise.all(
    chunks.map(async (chunk) => {
      const url = `https://translate.googleapis.com/translate_tts?client=gtx&ie=UTF-8&tl=${tl}&q=${encodeURIComponent(
        chunk
      )}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
      });
      if (!res.ok) throw new Error(`Google TTS HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    })
  );

  return {
    buffer: Buffer.concat(buffers),
    contentType: 'audio/mpeg',
    voiceLabel: `google-${tl}`,
  };
}

async function generateMaleEnglishAudio(
  text: string,
  accent: VoiceAccent
): Promise<CachedAudio> {
  const normalized = text.replace(/\s+/g, ' ').trim();
  const cacheKey = `male:${accent}:${normalized}`;
  const cached = getFromCache(cacheKey);
  if (cached) return cached;

  // 1. Öncelik: Microsoft Edge Neural Erkek İngilizce Sesi (en-US-AndrewNeural / en-GB-RyanNeural)
  try {
    const edgeAudio = await synthesizeWithEdgeMaleNeural(normalized, accent);
    setInCache(cacheKey, edgeAudio);
    return edgeAudio;
  } catch (err) {
    console.warn(
      '[/api/tts] Edge Neural TTS yedeğe geçiyor:',
      err instanceof Error ? err.message : err
    );
  }

  // 2. Yedek: Gemini Erkek Ses (Charon)
  const apiKey = getGeminiApiKey();
  if (apiKey) {
    try {
      const geminiAudio = await synthesizeWithGeminiMaleTts(normalized, apiKey);
      setInCache(cacheKey, geminiAudio);
      return geminiAudio;
    } catch (err) {
      console.warn(
        '[/api/tts] Gemini TTS yedeğe geçiyor:',
        err instanceof Error ? err.message : err
      );
    }
  }

  // 3. Son Çare: Google TTS
  const googleAudio = await synthesizeWithGoogleFallback(normalized, accent);
  setInCache(cacheKey, googleAudio);
  return googleAudio;
}

export async function POST(request: NextRequest) {
  const rate = checkRateLimit(request, 'tts', 60, 60_000);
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

    if (!text) {
      return NextResponse.json(
        { error: 'Seslendirilecek metin (text) zorunludur.' },
        { status: 400 }
      );
    }

    const clipped = text.slice(0, 1500);
    const audio = await generateMaleEnglishAudio(clipped, accent);

    return new NextResponse(new Uint8Array(audio.buffer), {
      status: 200,
      headers: {
        'Content-Type': audio.contentType,
        'X-TTS-Voice': audio.voiceLabel,
        'Cache-Control': 'public, max-age=86400',
      },
    });
  } catch (error) {
    console.error('[/api/tts] Hata:', error);
    return NextResponse.json(
      { error: 'İngilizce erkek seslendirmesi oluşturulamadı.' },
      { status: 500 }
    );
  }
}
