import {
  SpeechEvaluationResult,
  VoiceAccent,
  VoiceGender,
  WordComparisonItem,
} from '@/types';
import { integerToEnglishWords } from '@/lib/textUtils';

export type { VoiceAccent, VoiceGender };

export interface SpeakOptions {
  rate?: number;
  accent?: VoiceAccent;
  gender?: VoiceGender;
  lang?: string;
  onLoading?: (loading: boolean) => void;
  onStart?: () => void;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onEnd?: () => void;
  onError?: () => void;
}

const ACCENT_STORAGE_KEY = 'newslingo_voice_accent';
const GENDER_STORAGE_KEY = 'newslingo_voice_gender';
const VOLUME_STORAGE_KEY = 'newslingo_voice_volume';
const MUTED_STORAGE_KEY = 'newslingo_voice_muted';

export function getPreferredAccent(): VoiceAccent {
  if (typeof window === 'undefined') return 'us';
  try {
    return window.localStorage.getItem(ACCENT_STORAGE_KEY) === 'uk'
      ? 'uk'
      : 'us';
  } catch {
    return 'us';
  }
}

export function setPreferredAccent(accent: VoiceAccent): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACCENT_STORAGE_KEY, accent);
  } catch {
    // sessizce geç
  }
}

export function getPreferredGender(): VoiceGender {
  if (typeof window === 'undefined') return 'male';
  try {
    return window.localStorage.getItem(GENDER_STORAGE_KEY) === 'female'
      ? 'female'
      : 'male';
  } catch {
    return 'male';
  }
}

export function setPreferredGender(gender: VoiceGender): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GENDER_STORAGE_KEY, gender);
  } catch {
    // sessizce geç
  }
}

export function getPreferredVolume(): number {
  if (typeof window === 'undefined') return 1;
  try {
    const raw = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    if (raw === null) return 1;
    const num = Number(raw);
    if (!Number.isFinite(num)) return 1;
    return Math.min(1, Math.max(0, num));
  } catch {
    return 1;
  }
}

export function setPreferredVolume(volume: number): void {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : 1));
  if (activeAudio) {
    activeAudio.volume = clamped;
    if (clamped > 0 && activeAudio.muted) {
      activeAudio.muted = false;
    }
  }
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
    if (clamped > 0) {
      window.localStorage.setItem(MUTED_STORAGE_KEY, '0');
    }
  } catch {
    // sessizce geç
  }
}

export function isPreferredMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUTED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setPreferredMuted(muted: boolean): void {
  if (activeAudio) {
    activeAudio.muted = muted;
  }
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MUTED_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // sessizce geç
  }
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && typeof Audio !== 'undefined';
}

export function isMediaRecorderSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

/* ---------------- Neural İngilizce Ses Oynatıcı (Erkek/Kadın, US/UK) ---------------- */

const MAX_CLIENT_AUDIO_CACHE = 60;
const clientAudioUrlCache = new Map<string, Promise<string>>();
let activeAudio: HTMLAudioElement | null = null;
let activePlaybackToken = 0;

function evictOldestClientAudioIfNeeded(): void {
  if (clientAudioUrlCache.size < MAX_CLIENT_AUDIO_CACHE) return;
  const oldestKey = clientAudioUrlCache.keys().next().value;
  if (!oldestKey) return;
  const oldestPromise = clientAudioUrlCache.get(oldestKey);
  clientAudioUrlCache.delete(oldestKey);
  oldestPromise
    ?.then((blobUrl) => {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // sessizce geç
      }
    })
    .catch(() => {});
}

async function fetchNeuralAudioBlobUrl(
  text: string,
  accent: VoiceAccent,
  gender: VoiceGender
): Promise<string> {
  const normalized = text.replace(/\s+/g, ' ').trim();
  const cacheKey = `v2:${gender}:${accent}:${normalized}`;
  const existing = clientAudioUrlCache.get(cacheKey);
  if (existing) {
    return existing;
  }

  const promise = (async () => {
    let lastErr: unknown;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (attempt > 0) {
        await new Promise((r) => setTimeout(r, 250));
      }
      try {
        const response = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: normalized, accent, gender }),
        });

        if (!response.ok) {
          throw new Error(`TTS HTTP ${response.status}`);
        }

        const blob = await response.blob();
        return URL.createObjectURL(blob);
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('TTS alınamadı');
  })().catch((err) => {
    clientAudioUrlCache.delete(cacheKey);
    throw err;
  });

  evictOldestClientAudioIfNeeded();
  clientAudioUrlCache.set(cacheKey, promise);
  return promise;
}

export function prefetchSpeech(
  text?: string,
  accent?: VoiceAccent,
  gender?: VoiceGender
): void {
  if (typeof window === 'undefined' || !text || !text.trim()) return;
  const resolvedAccent = accent || getPreferredAccent();
  const resolvedGender = gender || getPreferredGender();
  fetchNeuralAudioBlobUrl(text, resolvedAccent, resolvedGender).catch(() => {
    // Ön yükleme hatalarını sessizce geç
  });
}

export function setActiveSpeechRate(rate: number): void {
  if (activeAudio) {
    activeAudio.playbackRate = rate;
  }
}

export function getActiveSpeechPosition(): {
  currentTime: number;
  duration: number;
} {
  if (!activeAudio) return { currentTime: 0, duration: 0 };
  const duration = Number.isFinite(activeAudio.duration)
    ? activeAudio.duration
    : 0;
  return {
    currentTime: activeAudio.currentTime || 0,
    duration,
  };
}

/**
 * Aktif çalan ses içinde belirli saniye ileri/geri sarar.
 * Cümle sınırına ulaşıldığında 'prev' veya 'next' sinyali döner.
 */
export function seekActiveSpeechBy(
  deltaSeconds: number
): 'seeked' | 'prev' | 'next' | 'none' {
  if (!activeAudio) return 'none';
  const duration = Number.isFinite(activeAudio.duration)
    ? activeAudio.duration
    : 0;
  const current = activeAudio.currentTime || 0;

  if (deltaSeconds < 0) {
    if (current <= 1.8) {
      return 'prev';
    }
    activeAudio.currentTime = Math.max(0, current + deltaSeconds);
    return 'seeked';
  }

  if (duration > 0 && current + deltaSeconds >= duration - 0.35) {
    return 'next';
  }
  if (duration > 0) {
    activeAudio.currentTime = Math.min(duration - 0.1, current + deltaSeconds);
    return 'seeked';
  }
  return 'next';
}

export function seekActiveSpeechToFraction(fraction: number): boolean {
  if (!activeAudio) return false;
  const duration = Number.isFinite(activeAudio.duration)
    ? activeAudio.duration
    : 0;
  if (duration <= 0) return false;
  const clamped = Math.min(0.98, Math.max(0, fraction));
  activeAudio.currentTime = clamped * duration;
  return true;
}

export function pauseSpeaking(): boolean {
  if (activeAudio && !activeAudio.paused) {
    try {
      activeAudio.pause();
      return true;
    } catch {
      return false;
    }
  }
  if (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    window.speechSynthesis.speaking &&
    !window.speechSynthesis.paused
  ) {
    try {
      window.speechSynthesis.pause();
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function resumeSpeaking(): boolean {
  if (activeAudio && activeAudio.paused) {
    try {
      void activeAudio.play();
      return true;
    } catch {
      return false;
    }
  }
  if (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    window.speechSynthesis.paused
  ) {
    try {
      window.speechSynthesis.resume();
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function stopSpeaking(): void {
  activePlaybackToken += 1;

  if (activeAudio) {
    try {
      activeAudio.onended = null;
      activeAudio.onerror = null;
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // sessizce geç
    }
    activeAudio = null;
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // sessizce geç
    }
  }
}

function tryOfflineBrowserVoice(
  text: string,
  options: SpeakOptions,
  token: number
): boolean {
  if (
    typeof window === 'undefined' ||
    !('speechSynthesis' in window) ||
    typeof SpeechSynthesisUtterance === 'undefined'
  ) {
    return false;
  }

  const voices = window.speechSynthesis.getVoices() || [];
  const englishVoices = voices.filter((v) =>
    v.lang.toLowerCase().startsWith('en')
  );
  if (englishVoices.length === 0) {
    return false;
  }

  const gender = options.gender || getPreferredGender();
  const keywords =
    gender === 'female'
      ? ['ava', 'jenny', 'sonia', 'samantha', 'zira', 'hazel', 'female']
      : ['andrew', 'guy', 'ryan', 'david', 'mark', 'daniel', 'george', 'male'];
  const preferred =
    englishVoices.find((v) =>
      keywords.some((k) => v.name.toLowerCase().includes(k))
    ) || englishVoices[0];

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = preferred;
  utterance.lang = preferred.lang;
  utterance.rate = options.rate ?? 1.0;
  utterance.volume = isPreferredMuted() ? 0 : getPreferredVolume();

  utterance.onstart = () => {
    if (token !== activePlaybackToken) return;
    options.onLoading?.(false);
    options.onStart?.();
  };
  utterance.onend = () => {
    if (token !== activePlaybackToken) return;
    options.onEnd?.();
  };
  utterance.onerror = () => {
    if (token !== activePlaybackToken) return;
    options.onLoading?.(false);
    options.onError?.();
  };

  window.speechSynthesis.speak(utterance);
  return true;
}

export function speakText(text: string, options: SpeakOptions = {}): void {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!isSpeechSynthesisSupported() || !cleaned) {
    options.onError?.();
    return;
  }

  stopSpeaking();
  const currentToken = activePlaybackToken;
  const resolvedAccent = options.accent || getPreferredAccent();
  const resolvedGender = options.gender || getPreferredGender();

  options.onLoading?.(true);

  fetchNeuralAudioBlobUrl(cleaned, resolvedAccent, resolvedGender)
    .then(async (blobUrl) => {
      if (currentToken !== activePlaybackToken) {
        options.onLoading?.(false);
        return;
      }

      const audio = new Audio(blobUrl);
      const rate = options.rate ?? 1.0;
      audio.playbackRate = rate;
      audio.volume = getPreferredVolume();
      audio.muted = isPreferredMuted();

      const pitchSafeAudio = audio as HTMLAudioElement & {
        preservesPitch?: boolean;
        webkitPreservesPitch?: boolean;
      };
      pitchSafeAudio.preservesPitch = true;
      pitchSafeAudio.webkitPreservesPitch = true;

      activeAudio = audio;

      audio.onplay = () => {
        if (currentToken !== activePlaybackToken) return;
        options.onLoading?.(false);
        options.onStart?.();
      };

      audio.ontimeupdate = () => {
        if (currentToken !== activePlaybackToken) return;
        const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
        options.onTimeUpdate?.(audio.currentTime || 0, dur);
      };

      audio.onended = () => {
        if (currentToken !== activePlaybackToken) return;
        activeAudio = null;
        options.onEnd?.();
      };

      audio.onerror = () => {
        if (currentToken !== activePlaybackToken) return;
        activeAudio = null;
        options.onLoading?.(false);
        options.onError?.();
      };

      await audio.play();
    })
    .catch(() => {
      if (currentToken !== activePlaybackToken) return;
      const usedOfflineFallback = tryOfflineBrowserVoice(
        cleaned,
        options,
        currentToken
      );
      if (!usedOfflineFallback) {
        options.onLoading?.(false);
        options.onError?.();
      }
    });
}

/* ---------------- Web Speech API: SpeechRecognition (STT) ---------------- */

interface BrowserSpeechRecognitionResultItem {
  transcript: string;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  0: BrowserSpeechRecognitionResultItem;
  length: number;
}

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: BrowserSpeechRecognitionResult;
  };
}

interface BrowserSpeechRecognitionErrorEvent {
  error: string;
}

interface BrowserSpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognitionInstance;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

export interface RecognitionCallbacks {
  lang?: string;
  onInterim?: (transcript: string) => void;
  onFinal: (transcript: string) => void;
  onError: (messageTr: string) => void;
  onEnd?: () => void;
}

export function startSpeechRecognition(callbacks: RecognitionCallbacks): {
  stop: () => void;
} {
  const Ctor = getSpeechRecognitionConstructor();
  if (!Ctor) {
    callbacks.onError(
      'Tarayıcınız hızlı konuşma tanıma (SpeechRecognition) özelliğini desteklemiyor. AI Telaffuz Koçu modunu kullanabilirsiniz.'
    );
    return { stop: () => {} };
  }

  stopSpeaking();

  const recognition = new Ctor();
  recognition.lang = callbacks.lang || 'en-US';
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let finalTranscript = '';
  let latestInterim = '';
  let settled = false;

  recognition.onresult = (event: BrowserSpeechRecognitionEvent) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const res = event.results[i];
      const text = res?.[0]?.transcript || '';
      if (res.isFinal) {
        finalTranscript += ` ${text}`;
      } else {
        interim += ` ${text}`;
      }
    }
    latestInterim = `${finalTranscript} ${interim}`.trim();
    callbacks.onInterim?.(latestInterim);
  };

  recognition.onerror = (event: BrowserSpeechRecognitionErrorEvent) => {
    if (event.error === 'aborted') return;
    settled = true;

    const errorMap: Record<string, string> = {
      'not-allowed':
        'Mikrofon izni verilmedi. Tarayıcı adres çubuğundaki kilit/mikrofon simgesinden mikrofon iznini etkinleştirin.',
      'service-not-allowed':
        'Bu tarayıcıda konuşma tanıma servisine erişilemiyor.',
      'audio-capture':
        'Mikrofon bulunamadı. Cihazınıza bağlı bir mikrofon olduğundan emin olun.',
      'no-speech':
        'Ses algılanamadı. Lütfen mikrofona biraz daha yakın ve net konuşarak tekrar deneyin.',
      network:
        'Konuşma tanıma için ağ bağlantısı kurulamadı. İnternet bağlantınızı kontrol edin.',
    };

    callbacks.onError(
      errorMap[event.error] ||
        `Konuşma algılanırken bir sorun oluştu (${event.error}). Lütfen tekrar deneyin.`
    );
  };

  recognition.onend = () => {
    const output = (finalTranscript || latestInterim).trim();
    if (!settled && output) {
      settled = true;
      callbacks.onFinal(output);
    }
    callbacks.onEnd?.();
  };

  try {
    recognition.start();
  } catch {
    callbacks.onError('Mikrofon başlatılamadı. Lütfen tekrar deneyin.');
  }

  return {
    stop: () => {
      try {
        recognition.stop();
      } catch {
        // sessizce geç
      }
    },
  };
}

/* ---------------- Kelime Eşleştirme & Shadowing Doğruluk Analizi ---------------- */

function normalizeToken(word: string): string {
  const cleaned = word
    .toLowerCase()
    .replace(/^[^a-z0-9'-]+|[^a-z0-9'-]+$/g, '')
    .replace(/['-]/g, '');

  if (/^\d{1,3}$/.test(cleaned)) {
    const asWords = integerToEnglishWords(Number(cleaned));
    if (asWords) return asWords.replace(/\s+/g, '');
  }
  return cleaned;
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0)
  );

  for (let i = 0; i <= a.length; i += 1) dp[i][0] = i;
  for (let j = 0; j <= b.length; j += 1) dp[0][j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }

  return dp[a.length][b.length];
}

function wordSimilarity(normA: string, normB: string): number {
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  const maxLen = Math.max(normA.length, normB.length);
  if (maxLen === 0) return 1;
  const dist = levenshteinDistance(normA, normB);
  return 1 - dist / maxLen;
}

export function evaluateSpokenSentence(
  targetSentence: string,
  spokenTranscript: string
): SpeechEvaluationResult {
  const targetDisplayWords = targetSentence
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const targetNorm = targetDisplayWords.map(normalizeToken);

  const spokenRawWords = spokenTranscript
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const spokenNorm = spokenRawWords.map(normalizeToken).filter(Boolean);

  if (targetDisplayWords.length === 0) {
    return {
      accuracy: 0,
      items: [],
      transcript: spokenTranscript,
      engine: 'web-speech',
    };
  }

  if (spokenNorm.length === 0) {
    return {
      accuracy: 0,
      items: targetDisplayWords.map((w) => ({
        targetWord: w,
        status: 'missing',
      })),
      transcript: spokenTranscript,
      engine: 'web-speech',
    };
  }

  const n = targetNorm.length;
  const m = spokenNorm.length;

  const scoreMatrix: number[][] = Array.from({ length: n + 1 }, () =>
    new Array<number>(m + 1).fill(0)
  );

  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      const sim = wordSimilarity(targetNorm[i - 1], spokenNorm[j - 1]);
      const matchGain = sim === 1 ? 2 : sim >= 0.7 ? 1.3 : -0.5;
      scoreMatrix[i][j] = Math.max(
        scoreMatrix[i - 1][j - 1] + matchGain,
        scoreMatrix[i - 1][j],
        scoreMatrix[i][j - 1]
      );
    }
  }

  const matchedSpokenIndex = new Array<number>(n).fill(-1);
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    const sim = wordSimilarity(targetNorm[i - 1], spokenNorm[j - 1]);
    const matchGain = sim === 1 ? 2 : sim >= 0.7 ? 1.3 : -0.5;
    if (
      sim >= 0.7 &&
      Math.abs(
        scoreMatrix[i][j] - (scoreMatrix[i - 1][j - 1] + matchGain)
      ) < 1e-6
    ) {
      matchedSpokenIndex[i - 1] = j - 1;
      i -= 1;
      j -= 1;
    } else if (scoreMatrix[i - 1][j] >= scoreMatrix[i][j - 1]) {
      i -= 1;
    } else {
      j -= 1;
    }
  }

  let earnedPoints = 0;
  const items: WordComparisonItem[] = targetDisplayWords.map(
    (displayWord, idx) => {
      const sIdx = matchedSpokenIndex[idx];
      if (sIdx === -1) {
        return {
          targetWord: displayWord,
          status: 'missing',
        };
      }
      const sim = wordSimilarity(targetNorm[idx], spokenNorm[sIdx]);
      if (sim === 1) {
        earnedPoints += 1;
        return {
          targetWord: displayWord,
          spokenWord: spokenRawWords[sIdx],
          status: 'correct',
        };
      }
      earnedPoints += 0.75;
      return {
        targetWord: displayWord,
        spokenWord: spokenRawWords[sIdx],
        status: 'close',
      };
    }
  );

  const accuracy = Math.round((earnedPoints / targetDisplayWords.length) * 100);

  return {
    accuracy: Math.min(100, Math.max(0, accuracy)),
    overallScore: Math.min(100, Math.max(0, accuracy)),
    engine: 'web-speech',
    items,
    transcript: spokenTranscript.trim(),
  };
}
