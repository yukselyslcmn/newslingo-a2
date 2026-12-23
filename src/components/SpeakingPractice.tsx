'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Mic,
  Square,
  Volume2,
} from 'lucide-react';
import { SimplifiedArticle, SpeechEvaluationResult } from '@/types';
import {
  evaluateSpokenSentence,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  speakText,
  startSpeechRecognition,
  stopSpeaking,
} from '@/lib/speech';
import { markRoutineStepCompleted } from '@/lib/storage';

interface SpeakingPracticeProps {
  article: SimplifiedArticle;
  onStepCompleted?: () => void;
}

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
  const [isRecording, setIsRecording] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [sttError, setSttError] = useState<string | null>(null);
  const [resultsByIndex, setResultsByIndex] = useState<
    Record<number, SpeechEvaluationResult>
  >({});
  const [sttSupported, setSttSupported] = useState(true);
  const [ttsSupported, setTtsSupported] = useState(true);
  const [manualCompleted, setManualCompleted] = useState(false);
  const [playingSpeed, setPlayingSpeed] = useState<0.8 | 1.0 | null>(null);
  const [loadingSpeed, setLoadingSpeed] = useState<0.8 | 1.0 | null>(null);

  const recognizerRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    setSttSupported(isSpeechRecognitionSupported());
    setTtsSupported(isSpeechSynthesisSupported());
    setActiveIndex(0);
    setResultsByIndex({});
    setSttError(null);
    setInterimTranscript('');

    return () => {
      recognizerRef.current?.stop();
      stopSpeaking();
    };
  }, [article.id]);

  const currentSentence = sentences[activeIndex] || '';
  const currentResult = resultsByIndex[activeIndex];

  const handleListenSentence = (rate: 0.8 | 1.0) => {
    if (!currentSentence) return;
    if (playingSpeed === rate) {
      stopSpeaking();
      setPlayingSpeed(null);
      setLoadingSpeed(null);
      return;
    }
    recognizerRef.current?.stop();
    setIsRecording(false);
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

  const handleToggleRecord = () => {
    if (isRecording) {
      recognizerRef.current?.stop();
      setIsRecording(false);
      return;
    }

    setSttError(null);
    setInterimTranscript('');
    setPlayingSpeed(null);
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

  if (sentences.length === 0) return null;

  return (
    <section
      id="speaking-practice"
      className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7"
    >
      {/* Üst Başlık */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            <Mic className="h-3.5 w-3.5" />
            <span>Adım 4 • Konuşma Pratiği (Shadowing)</span>
          </div>
          <h2 className="mt-2 text-lg font-extrabold text-slate-900 sm:text-xl">
            Dinle ve Sesli Tekrar Et
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
            Önce cümleyi normal veya yavaş hızda dinleyin, ardından mikrofona
            basarak yüksek sesle okuyun.
          </p>
        </div>

        <div className="text-xs font-semibold text-slate-500">
          Cümle {activeIndex + 1} / {sentences.length}
        </div>
      </div>

      {/* Cümle Seçici Haplar */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {sentences.map((_, idx) => {
          const res = resultsByIndex[idx];
          const isCurrent = idx === activeIndex;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => {
                recognizerRef.current?.stop();
                setIsRecording(false);
                setSttError(null);
                setInterimTranscript('');
                setActiveIndex(idx);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                isCurrent
                  ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                  : res
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <span>Cümle {idx + 1}</span>
              {res && (
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                    isCurrent
                      ? 'bg-white/20 text-white'
                      : 'bg-emerald-200/70 text-emerald-800'
                  }`}
                >
                  %{res.accuracy}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Hedef Cümle Kartı */}
      <div className="mt-4 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-5">
        {currentResult ? (
          <div>
            <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
              <span>Telaffuz sonucu (kelimeyi dinlemek için üzerine dokun):</span>
              <span
                className={`rounded-full px-2.5 py-0.5 font-extrabold ${
                  currentResult.accuracy >= 80
                    ? 'bg-emerald-100 text-emerald-800'
                    : currentResult.accuracy >= 50
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-rose-100 text-rose-800'
                }`}
              >
                %{currentResult.accuracy} Doğruluk
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5 text-lg font-semibold leading-relaxed sm:text-xl">
              {currentResult.items.map((item, idx) => {
                const colorClass =
                  item.status === 'correct'
                    ? 'border-emerald-300 bg-emerald-100/90 text-emerald-900'
                    : item.status === 'close'
                    ? 'border-amber-300 bg-amber-100/90 text-amber-900'
                    : 'border-rose-300 bg-rose-100/90 text-rose-900';

                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => speakText(item.targetWord, { rate: 0.8 })}
                    title={
                      item.status === 'correct'
                        ? 'Doğru telaffuz edildi (Dinlemek için dokun)'
                        : item.status === 'close'
                        ? `Yakın eşleşme: "${item.spokenWord}" (Dinlemek için dokun)`
                        : 'Eksik veya farklı okundu (Dinlemek için dokun)'
                    }
                    className={`rounded-xl border px-2.5 py-1 transition-transform hover:scale-105 ${colorClass}`}
                  >
                    {item.targetWord}
                  </button>
                );
              })}
            </div>

            {/* Renk Açıklaması */}
            <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-500">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                Yeşil: Doğru
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                Sarı: Yakın
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                Kırmızı: Eksik / Farklı
              </span>
            </div>

            {currentResult.transcript && (
              <p className="mt-2.5 rounded-xl bg-white px-3 py-2 text-xs text-slate-600">
                Algılanan konuşmanız:{' '}
                <strong className="font-semibold text-slate-800">
                  &ldquo;{currentResult.transcript}&rdquo;
                </strong>
              </p>
            )}
          </div>
        ) : (
          <p className="text-lg font-bold leading-relaxed text-slate-900 sm:text-xl">
            &ldquo;{currentSentence}&rdquo;
          </p>
        )}

        {/* 1.0x ve 0.8x Dinleme Kontrolleri */}
        {ttsSupported && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3.5">
            <button
              type="button"
              onClick={() => handleListenSentence(1.0)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                playingSpeed === 1.0
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {loadingSpeed === 1.0 ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
              <span>
                {loadingSpeed === 1.0
                  ? 'Hazırlanıyor...'
                  : playingSpeed === 1.0
                  ? 'Durdur (1.0x)'
                  : '1.0x Normal Dinle'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleListenSentence(0.8)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                playingSpeed === 0.8
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {loadingSpeed === 0.8 ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
              <span>
                {loadingSpeed === 0.8
                  ? 'Hazırlanıyor...'
                  : playingSpeed === 0.8
                  ? 'Durdur (0.8x)'
                  : '0.8x Yavaş Dinle'}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Mikrofon Kayıt Alanı veya Desteklenmeyen Tarayıcı Uyarısı */}
      <div className="mt-4">
        {sttSupported ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleToggleRecord}
                className={`inline-flex flex-1 items-center justify-center gap-2.5 rounded-2xl px-5 py-3.5 text-sm font-bold shadow-sm transition-all sm:flex-initial ${
                  isRecording
                    ? 'animate-pulse bg-rose-600 text-white hover:bg-rose-700'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                }`}
              >
                {isRecording ? (
                  <>
                    <Square className="h-4 w-4 fill-current" />
                    <span>Dinleniyor... Bitirmek İçin Dokun</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4" />
                    <span>
                      {currentResult
                        ? 'Tekrar Sesli Oku'
                        : 'Mikrofona Bas ve Sesli Oku'}
                    </span>
                  </>
                )}
              </button>

              {/* Önceki / Sonraki Cümle Gezinme */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={activeIndex === 0}
                  onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Önceki</span>
                </button>
                <button
                  type="button"
                  disabled={activeIndex >= sentences.length - 1}
                  onClick={() =>
                    setActiveIndex((i) =>
                      Math.min(sentences.length - 1, i + 1)
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <span>Sonraki Cümle</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {isRecording && (
              <div className="rounded-2xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-900 sm:text-sm">
                <span className="font-semibold">Canlı algılanan: </span>
                <span>
                  {interimTranscript || 'Şimdi İngilizce cümleyi okuyun...'}
                </span>
              </div>
            )}

            {sttError && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 sm:text-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>{sttError}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 sm:text-sm">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <p className="font-bold">
                  Tarayıcınızda Mikrofonla Konuşma Tanıma Desteklenmiyor
                </p>
                <p className="mt-1 leading-relaxed text-amber-800">
                  Otomatik kelime eşleştirmesi Chrome, Edge ve Android Chrome
                  tarayıcılarında çalışır. Yine de yukarıdaki{' '}
                  <strong>1.0x / 0.8x Dinle</strong> butonlarıyla cümleleri
                  dinleyip kendi kendinize sesli tekrar yapabilirsiniz.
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
