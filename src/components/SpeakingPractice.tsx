'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Loader2,
  Mic,
  Repeat,
  Sparkles,
  Square,
  Volume2,
  Zap,
} from 'lucide-react';
import { SimplifiedArticle, SpeechEvaluationResult } from '@/types';
import {
  evaluateSpokenSentence,
  isMediaRecorderSupported,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  speakText,
  startSpeechRecognition,
  stopSpeaking,
} from '@/lib/speech';
import {
  addMistakeLogs,
  markRoutineStepCompleted,
  recordSpeakingScoreStat,
} from '@/lib/storage';

interface SpeakingPracticeProps {
  article: SimplifiedArticle;
  onStepCompleted?: () => void;
}

type SpeakingEngineMode = 'ai-coach' | 'browser-fast';

export default function SpeakingPractice({
  article,
  onStepCompleted,
}: SpeakingPracticeProps) {
  const sentences = useMemo(() => {
    if (article.speakingSentences && article.speakingSentences.length > 0) {
      return article.speakingSentences;
    }
    return article.paragraphs
      .slice(0, 4)
      .map((p) => (p.en.split(/(?<=[.!?])\s+/)[0] || p.en).trim())
      .filter(Boolean);
  }, [article]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [engineMode, setEngineMode] = useState<SpeakingEngineMode>('ai-coach');
  const [loopActive, setLoopActive] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [analyzingAudio, setAnalyzingAudio] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [sttError, setSttError] = useState<string | null>(null);
  const [resultsByIndex, setResultsByIndex] = useState<
    Record<number, SpeechEvaluationResult>
  >({});
  const [recordedUrlsByIndex, setRecordedUrlsByIndex] = useState<
    Record<number, string>
  >({});
  const [playingOwnVoice, setPlayingOwnVoice] = useState(false);
  const [sttSupported, setSttSupported] = useState(true);
  const [recorderSupported, setRecorderSupported] = useState(true);
  const [ttsSupported, setTtsSupported] = useState(true);
  const [manualCompleted, setManualCompleted] = useState(false);
  const [playingSpeed, setPlayingSpeed] = useState<0.8 | 1.0 | null>(null);
  const [loadingSpeed, setLoadingSpeed] = useState<0.8 | 1.0 | null>(null);

  const recognizerRef = useRef<{ stop: () => void } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const ownAudioRef = useRef<HTMLAudioElement | null>(null);
  const recordedUrlsRef = useRef<Record<number, string>>({});
  const loopTimerRef = useRef<number | null>(null);
  const loopActiveRef = useRef(false);

  const clearLoop = () => {
    loopActiveRef.current = false;
    setLoopActive(false);
    if (loopTimerRef.current !== null) {
      window.clearTimeout(loopTimerRef.current);
      loopTimerRef.current = null;
    }
  };

  useEffect(() => {
    const hasStt = isSpeechRecognitionSupported();
    const hasRec = isMediaRecorderSupported();
    setSttSupported(hasStt);
    setRecorderSupported(hasRec);
    setTtsSupported(isSpeechSynthesisSupported());
    if (!hasRec && hasStt) {
      setEngineMode('browser-fast');
    }
    setActiveIndex(0);
    setResultsByIndex({});
    setSttError(null);
    setInterimTranscript('');

    return () => {
      clearLoop();
      recognizerRef.current?.stop();
      if (mediaRecorderRef.current?.state === 'recording') {
        mediaRecorderRef.current.stop();
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      ownAudioRef.current?.pause();
      for (const u of Object.values(recordedUrlsRef.current)) {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // sessizce geç
        }
      }
      recordedUrlsRef.current = {};
      stopSpeaking();
    };
  }, [article.id]);

  const currentSentence = sentences[activeIndex] || '';
  const currentResult = resultsByIndex[activeIndex];
  const currentRecordedUrl = recordedUrlsByIndex[activeIndex];

  const stopAnyAudio = () => {
    clearLoop();
    stopSpeaking();
    setPlayingSpeed(null);
    setLoadingSpeed(null);
    if (ownAudioRef.current) {
      ownAudioRef.current.pause();
      ownAudioRef.current.currentTime = 0;
      setPlayingOwnVoice(false);
    }
  };

  const stopAnyRecording = () => {
    recognizerRef.current?.stop();
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
    setIsRecording(false);
  };

  const handleListenSentence = (rate: 0.8 | 1.0) => {
    if (!currentSentence) return;
    if (playingSpeed === rate && !loopActive) {
      stopAnyAudio();
      return;
    }
    stopAnyRecording();
    stopAnyAudio();
    setPlayingSpeed(rate);
    speakText(currentSentence, {
      rate,
      onLoading: (isLoading) => {
        setLoadingSpeed(isLoading ? rate : null);
      },
      onEnd: () => {
        setPlayingSpeed(null);
        setLoadingSpeed(null);
      },
      onError: () => {
        setPlayingSpeed(null);
        setLoadingSpeed(null);
      },
    });
  };

  /**
   * #9 A–B Cümle Döngüsü (Shadowing Loop):
   * Cümleyi 0.9x hızda okuyup 1.6 saniye tekrar boşluğu bırakarak otomatik döngüye alır.
   */
  const handleToggleLoop = () => {
    if (loopActive) {
      stopAnyAudio();
      return;
    }
    if (!currentSentence) return;

    stopAnyRecording();
    stopAnyAudio();
    loopActiveRef.current = true;
    setLoopActive(true);

    const runCycle = () => {
      if (!loopActiveRef.current) return;
      speakText(currentSentence, {
        rate: 0.9,
        onEnd: () => {
          if (!loopActiveRef.current) return;
          loopTimerRef.current = window.setTimeout(() => {
            runCycle();
          }, 1600);
        },
        onError: () => {
          clearLoop();
        },
      });
    };

    runCycle();
  };

  /**
   * #9 Kendi Sesini Dinleme: Kullanıcının son kaydettiği sesi oynatır
   */
  const handlePlayOwnVoice = () => {
    if (!currentRecordedUrl) return;
    if (playingOwnVoice && ownAudioRef.current) {
      ownAudioRef.current.pause();
      ownAudioRef.current.currentTime = 0;
      setPlayingOwnVoice(false);
      return;
    }

    stopAnyAudio();
    const audio = new Audio(currentRecordedUrl);
    ownAudioRef.current = audio;
    setPlayingOwnVoice(true);
    audio.onended = () => setPlayingOwnVoice(false);
    audio.onerror = () => setPlayingOwnVoice(false);
    void audio.play();
  };

  const logPronunciationMistakes = (evaluation: SpeechEvaluationResult) => {
    const itemsToLog = evaluation.items
      .filter((it) => it.status !== 'correct' && it.tipTr)
      .slice(0, 3)
      .map((it) => ({
        type: 'pronunciation' as const,
        original: it.spokenWord || it.targetWord,
        correction: it.targetWord,
        reasonTr: it.tipTr || 'Telaffuz pratiğinde tekrar edilmeli.',
        articleTitle: article.a2Title,
      }));
    if (itemsToLog.length > 0) {
      addMistakeLogs(itemsToLog);
    }
  };

  const startAiAudioCoachRecording = async () => {
    setSttError(null);
    stopAnyAudio();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      const targetAtStart = currentSentence;
      const indexAtStart = activeIndex;

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setIsRecording(false);

        const audioBlob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });

        if (audioBlob.size < 500) {
          setSttError(
            'Ses kaydı çok kısa. Lütfen cümleyi okuduktan sonra durdurun.'
          );
          return;
        }

        // #9 Kendi sesini geri dinlemek için blob URL sakla
        const blobUrl = URL.createObjectURL(audioBlob);
        setRecordedUrlsByIndex((prev) => {
          if (prev[indexAtStart]) {
            URL.revokeObjectURL(prev[indexAtStart]);
          }
          const next = { ...prev, [indexAtStart]: blobUrl };
          recordedUrlsRef.current = next;
          return next;
        });

        setAnalyzingAudio(true);
        try {
          const formData = new FormData();
          formData.append('audio', audioBlob, 'recording.webm');
          formData.append('targetSentence', targetAtStart);
          formData.append('level', article.level || 'A2');

          const res = await fetch('/api/pronunciation', {
            method: 'POST',
            body: formData,
          });
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data?.error || 'Telaffuz analizi yapılamadı.');
          }

          const evaluation = data as SpeechEvaluationResult;
          setResultsByIndex((prev) => ({
            ...prev,
            [indexAtStart]: evaluation,
          }));
          logPronunciationMistakes(evaluation);
          recordSpeakingScoreStat(
            evaluation.overallScore ?? evaluation.accuracy
          );
          markRoutineStepCompleted('speaking', article.id);
          onStepCompleted?.();
        } catch (err) {
          setSttError(
            err instanceof Error
              ? err.message
              : 'AI Telaffuz analizi sırasında bir hata oluştu.'
          );
        } finally {
          setAnalyzingAudio(false);
        }
      };

      recorder.start();
      setIsRecording(true);
    } catch {
      setSttError(
        'Mikrofon izni alınamadı. Tarayıcı adres çubuğundan mikrofon erişimine izin verin.'
      );
      setIsRecording(false);
    }
  };

  const handleToggleRecord = () => {
    if (isRecording) {
      if (engineMode === 'ai-coach') {
        if (mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      } else {
        recognizerRef.current?.stop();
        setIsRecording(false);
      }
      return;
    }

    if (engineMode === 'ai-coach' && recorderSupported) {
      void startAiAudioCoachRecording();
      return;
    }

    setSttError(null);
    setInterimTranscript('');
    stopAnyAudio();
    setIsRecording(true);

    recognizerRef.current = startSpeechRecognition({
      lang: 'en-US',
      onInterim: (text) => {
        setInterimTranscript(text);
      },
      onFinal: (finalText) => {
        const evaluation = evaluateSpokenSentence(currentSentence, finalText);
        setResultsByIndex((prev) => ({
          ...prev,
          [activeIndex]: evaluation,
        }));
        recordSpeakingScoreStat(evaluation.accuracy);
        setInterimTranscript('');
        markRoutineStepCompleted('speaking', article.id);
        onStepCompleted?.();
      },
      onError: (msg) => {
        setSttError(msg);
        setIsRecording(false);
      },
      onEnd: () => {
        setIsRecording(false);
      },
    });
  };

  const handleManualCompleteFallback = () => {
    setManualCompleted(true);
    markRoutineStepCompleted('speaking', article.id);
    onStepCompleted?.();
  };

  const switchSentence = (nextIdx: number) => {
    stopAnyAudio();
    stopAnyRecording();
    setSttError(null);
    setInterimTranscript('');
    setActiveIndex(nextIdx);
  };

  if (sentences.length === 0) return null;

  const canRecord =
    (engineMode === 'ai-coach' && recorderSupported) ||
    (engineMode === 'browser-fast' && sttSupported);

  return (
    <section
      id="speaking-practice"
      className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Üst Başlık ve Motor Seçici */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            <Mic className="h-3.5 w-3.5" />
            <span>Konuşma Pratiği & AI Telaffuz Koçu</span>
          </div>
          <h2 className="mt-2 text-lg font-extrabold text-slate-900 sm:text-xl dark:text-white">
            Dinle, Döngüye Al ve Sesli Tekrar Et
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm dark:text-slate-400">
            Cümleyi dinle, istersen döngüye al, kaydet ve kendi sesini spikerle
            kıyasla.
          </p>
        </div>

        <div className="flex flex-col items-end gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              disabled={!recorderSupported || isRecording || analyzingAudio}
              onClick={() => setEngineMode('ai-coach')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition-colors disabled:opacity-40 ${
                engineMode === 'ai-coach'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI Koç</span>
            </button>
            <button
              type="button"
              disabled={!sttSupported || isRecording || analyzingAudio}
              onClick={() => setEngineMode('browser-fast')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition-colors disabled:opacity-40 ${
                engineMode === 'browser-fast'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              <span>Hızlı Mod</span>
            </button>
          </div>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Cümle {activeIndex + 1} / {sentences.length}
          </span>
        </div>
      </div>

      {/* Cümle Seçici Haplar */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {sentences.map((_, idx) => {
          const res = resultsByIndex[idx];
          const isCurrent = idx === activeIndex;
          const displayScore = res ? res.overallScore ?? res.accuracy : null;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => switchSentence(idx)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                isCurrent
                  ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                  : res
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              <span>Cümle {idx + 1}</span>
              {displayScore !== null && (
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                    isCurrent
                      ? 'bg-white/20 text-white'
                      : 'bg-emerald-200/70 text-emerald-800 dark:bg-emerald-500/30 dark:text-emerald-200'
                  }`}
                >
                  %{displayScore}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Hedef Cümle Kartı */}
      <div className="mt-4 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-800/50">
        {currentResult ? (
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                {currentResult.engine === 'gemini-audio'
                  ? 'Gemini AI Ses Analizi (dinlemek için kelimeye dokun):'
                  : 'Telaffuz sonucu (dinlemek için kelimeye dokun):'}
              </span>

              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded-full px-2.5 py-0.5 font-extrabold ${
                    currentResult.accuracy >= 80
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                      : currentResult.accuracy >= 55
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                      : 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                  }`}
                >
                  Doğruluk: %{currentResult.accuracy}
                </span>
                {typeof currentResult.fluencyScore === 'number' && (
                  <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 font-extrabold text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300">
                    Akıcılık: %{currentResult.fluencyScore}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 text-base font-semibold leading-relaxed sm:text-xl">
              {currentResult.items.map((item, idx) => {
                const colorClass =
                  item.status === 'correct'
                    ? 'border-emerald-300 bg-emerald-100/90 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-200'
                    : item.status === 'close'
                    ? 'border-amber-300 bg-amber-100/90 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200'
                    : 'border-rose-300 bg-rose-100/90 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/20 dark:text-rose-200';

                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => speakText(item.targetWord, { rate: 0.85 })}
                    title={
                      item.tipTr
                        ? `${item.tipTr} (Dinlemek için dokun)`
                        : 'Doğru telaffuz (Dinlemek için dokun)'
                    }
                    className={`rounded-xl border px-2.5 py-1 transition-transform hover:scale-105 ${colorClass}`}
                  >
                    {item.targetWord}
                  </button>
                );
              })}
            </div>

            {currentResult.feedbackTr && (
              <div className="mt-3.5 rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 text-xs leading-relaxed text-emerald-950 sm:text-sm dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-100">
                <span className="mb-1 inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  <Sparkles className="h-3 w-3" />
                  AI Telaffuz Koçu Notu
                </span>
                <p>{currentResult.feedbackTr}</p>
              </div>
            )}

            {currentResult.items.some((i) => i.tipTr) && (
              <div className="mt-2.5 space-y-1.5">
                {currentResult.items
                  .filter((i) => i.tipTr)
                  .slice(0, 4)
                  .map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-2 rounded-xl bg-white px-3 py-2 text-xs text-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      <button
                        type="button"
                        onClick={() => speakText(item.targetWord, { rate: 0.8 })}
                        className="shrink-0 font-bold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {item.targetWord}:
                      </button>
                      <span>{item.tipTr}</span>
                    </div>
                  ))}
              </div>
            )}

            {currentResult.transcript && (
              <p className="mt-2.5 rounded-xl bg-white px-3 py-2 text-xs text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                Algılanan konuşmanız:{' '}
                <strong className="font-semibold text-slate-800 dark:text-white">
                  &ldquo;{currentResult.transcript}&rdquo;
                </strong>
              </p>
            )}
          </div>
        ) : (
          <p className="text-base font-bold leading-relaxed text-slate-900 sm:text-xl dark:text-white">
            &ldquo;{currentSentence}&rdquo;
          </p>
        )}

        {/* Dinleme + #9 A–B Döngü (Loop) + Kendi Sesini Dinleme Kontrolleri */}
        {ttsSupported && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3.5 dark:border-slate-700/70">
            <button
              type="button"
              onClick={() => handleListenSentence(1.0)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                playingSpeed === 1.0 && !loopActive
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              {loadingSpeed === 1.0 ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
              <span>
                {playingSpeed === 1.0 && !loopActive ? 'Durdur' : 'Spiker 1.0x'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleListenSentence(0.8)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                playingSpeed === 0.8 && !loopActive
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              {loadingSpeed === 0.8 ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
              <span>
                {playingSpeed === 0.8 && !loopActive ? 'Durdur' : 'Yavaş 0.8x'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleToggleLoop}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                loopActive
                  ? 'border-violet-600 bg-violet-600 text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <Repeat
                className={`h-4 w-4 ${loopActive ? 'animate-spin' : ''}`}
              />
              <span>{loopActive ? 'Döngüyü Durdur' : 'Cümle Döngüsü'}</span>
            </button>

            {currentRecordedUrl && (
              <button
                type="button"
                onClick={handlePlayOwnVoice}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                  playingOwnVoice
                    ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                }`}
              >
                <Headphones className="h-4 w-4" />
                <span>
                  {playingOwnVoice ? 'Kaydı Durdur' : 'Kendi Sesini Dinle'}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Mikrofon Kayıt Alanı */}
      <div className="mt-4">
        {canRecord ? (
          <div className="space-y-3">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                disabled={analyzingAudio}
                onClick={handleToggleRecord}
                className={`inline-flex items-center justify-center gap-2.5 rounded-2xl px-5 py-3.5 text-sm font-bold shadow-sm transition-all disabled:opacity-60 ${
                  analyzingAudio
                    ? 'bg-indigo-600 text-white'
                    : isRecording
                    ? 'animate-pulse bg-rose-600 text-white hover:bg-rose-700'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                }`}
              >
                {analyzingAudio ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Gemini Telaffuzunu İnceliyor...</span>
                  </>
                ) : isRecording ? (
                  <>
                    <Square className="h-4 w-4 fill-current" />
                    <span>Kaydediliyor... Analiz İçin Bitir</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4" />
                    <span>
                      {engineMode === 'ai-coach'
                        ? currentResult
                          ? 'AI Koç ile Tekrar Oku'
                          : 'Mikrofona Bas ve AI Koç ile Oku'
                        : currentResult
                        ? 'Tekrar Sesli Oku'
                        : 'Mikrofona Bas ve Sesli Oku'}
                    </span>
                  </>
                )}
              </button>

              <div className="flex items-center justify-between gap-2 sm:justify-end">
                <button
                  type="button"
                  disabled={activeIndex === 0}
                  onClick={() => switchSentence(Math.max(0, activeIndex - 1))}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 sm:flex-initial dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Önceki</span>
                </button>
                <button
                  type="button"
                  disabled={activeIndex >= sentences.length - 1}
                  onClick={() =>
                    switchSentence(
                      Math.min(sentences.length - 1, activeIndex + 1)
                    )
                  }
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 sm:flex-initial dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <span>Sonraki</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {isRecording && (
              <div className="rounded-2xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-900 sm:text-sm dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-100">
                <span className="font-semibold">
                  {engineMode === 'ai-coach'
                    ? 'Ses kaydı aktif: '
                    : 'Canlı algılanan: '}
                </span>
                <span>
                  {engineMode === 'ai-coach'
                    ? 'Cümleyi net bir şekilde okuduktan sonra "Bitir" butonuna basın.'
                    : interimTranscript || 'Şimdi İngilizce cümleyi okuyun...'}
                </span>
              </div>
            )}

            {sttError && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 sm:text-sm dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>{sttError}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 sm:text-sm dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <p className="font-bold">
                  Mikrofon Kaydı Bu Ortamda Kullanılamıyor
                </p>
                <p className="mt-1 leading-relaxed">
                  Yukarıdaki <strong>Spiker / Cümle Döngüsü</strong>{' '}
                  butonlarıyla cümleleri dinleyip sesli tekrar yapabilirsiniz.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleManualCompleteFallback}
              disabled={manualCompleted}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors ${
                manualCompleted
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-600 text-white hover:bg-amber-700'
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>
                {manualCompleted
                  ? 'Sesli Tekrar Tamamlandı'
                  : 'Cümleleri Dinledim ve Sesli Tekrar Ettim'}
              </span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
