import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { getGeminiApiKey } from '@/lib/gemini';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

interface CachedAudio {
  buffer: Buffer;
  contentType: string;
}

const MAX_CACHE_ITEMS = 80;
const ttsMemoryCache = new Map<string, CachedAudio>();

function getFromCache(key: string): CachedAudio | undefined {
  const hit = ttsMemoryCache.get(key);
  if (hit) {
    // LRU yenileme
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
 * Ham 16-bit PCM (L16) verisini tarayıcıların doğrudan çalabileceği RIFF WAV formatına dönüştürür.
 */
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
  header.writeUInt32LE(16, 16); // PCM chunk boyutu
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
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
 * Uzun metinleri doğal cümle/kelime sınırlarından <= 180 karakterlik parçalara böler.
 */
function splitTextForGoogleTts(text: string, maxLen = 180): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return [normalized];

  const sentences = normalized.split(/(?<=[.!?;,:])\s+/);
  const chunks: string[] = [];
  let current = '';

  for (const part of sentences) {
    if (!part) continue;
    if (part.length > maxLen) {
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      const words = part.split(' ');
      let wordChunk = '';
      for (const w of words) {
        if ((wordChunk + ' ' + w).trim().length <= maxLen) {
          wordChunk = (wordChunk + ' ' + w).trim();
        } else {
          if (wordChunk) chunks.push(wordChunk);
          wordChunk = w;
        }
      }
      if (wordChunk) current = wordChunk;
    } else if ((current + ' ' + part).trim().length <= maxLen) {
      current = (current + ' ' + part).trim();
    } else {
      if (current) chunks.push(current);
      current = part;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

/**
 * Hızlı ve doğal Google en-US Neural ses motoru (tek kelimeler ve yedek akış için ~300ms).
 */
async function synthesizeWithGoogleNeuralEn(
  text: string
): Promise<CachedAudio> {
  const chunks = splitTextForGoogleTts(text, 180);

  const buffers = await Promise.all(
    chunks.map(async (chunk) => {
      const url = `https://translate.googleapis.com/translate_tts?client=gtx&ie=UTF-8&tl=en-US&q=${encodeURIComponent(
        chunk
      )}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
      });
      if (!res.ok) {
        throw new Error(`Google Neural TTS HTTP ${res.status}`);
      }
      const arr = await res.arrayBuffer();
      return Buffer.from(arr);
    })
  );

  return {
    buffer: Buffer.concat(buffers),
    contentType: 'audio/mpeg',
  };
}

const GEMINI_TTS_MODELS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
  'gemini-2.5-flash-preview-tts',
];

/**
 * Gemini Native Audio TTS (doğal ana dili İngilizce haber spikeri tonlaması).
 */
async function synthesizeWithGeminiTts(
  text: string,
  apiKey: string
): Promise<CachedAudio> {
  const ai = new GoogleGenAI({ apiKey });
  let lastErr: unknown;

  for (const model of GEMINI_TTS_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{ parts: [{ text }] }],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: 'Kore',
              },
            },
          },
        },
      });

      const inlineData =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      if (!inlineData?.data) {
        throw new Error('Gemini TTS boş ses verisi döndürdü.');
      }

      const rawBuffer = Buffer.from(inlineData.data, 'base64');
      const magic = rawBuffer.subarray(0, 4).toString('ascii');

      if (magic === 'RIFF') {
        return {
          buffer: rawBuffer,
          contentType: 'audio/wav',
        };
      }

      // L16 ham PCM döndüyse 24kHz WAV başlığı ekle
      const rateMatch = inlineData.mimeType?.match(/rate=(\d+)/i);
      const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
      return {
        buffer: wrapPcm16AsWav(rawBuffer, sampleRate, 1),
        contentType: 'audio/wav',
      };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes('404') ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('NOT_FOUND')
      ) {
        continue;
      }
      break;
    }
  }

  throw lastErr || new Error('Gemini TTS başarısız oldu.');
}

async function generateEnglishAudio(text: string): Promise<CachedAudio> {
  const normalizedKey = text.replace(/\s+/g, ' ').trim();
  const cached = getFromCache(normalizedKey);
  if (cached) return cached;

  const wordCount = normalizedKey.split(/\s+/).filter(Boolean).length;
  const apiKey = getGeminiApiKey();

  // Tek kelime veya 2 kelimelik kısa sözlük telaffuzlarında anında (~300ms) yanıt için Google Neural en-US,
  // cümle ve paragraflarda doğal vurgu ve tonlama için öncelikle Gemini Neural TTS kullanılır.
  if (apiKey && wordCount >= 3) {
    try {
      const geminiAudio = await synthesizeWithGeminiTts(normalizedKey, apiKey);
      setInCache(normalizedKey, geminiAudio);
      return geminiAudio;
    } catch (err) {
      console.warn(
        '[/api/tts] Gemini TTS yedek motora (Google Neural en-US) geçiyor:',
        err instanceof Error ? err.message : err
      );
    }
  }

  const googleAudio = await synthesizeWithGoogleNeuralEn(normalizedKey);
  setInCache(normalizedKey, googleAudio);
  return googleAudio;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const text = typeof body?.text === 'string' ? body.text.trim() : '';

    if (!text) {
      return NextResponse.json(
        { error: 'Seslendirilecek metin (text) zorunludur.' },
        { status: 400 }
      );
    }

    const clipped = text.slice(0, 1500);
    const audio = await generateEnglishAudio(clipped);

    return new NextResponse(new Uint8Array(audio.buffer), {
      status: 200,
      headers: {
        'Content-Type': audio.contentType,
        'Cache-Control': 'public, max-age=86400',
      },
    });
  } catch (error) {
    console.error('[/api/tts] Hata:', error);
    return NextResponse.json(
      { error: 'İngilizce seslendirme oluşturulamadı.' },
      { status: 500 }
    );
  }
}
