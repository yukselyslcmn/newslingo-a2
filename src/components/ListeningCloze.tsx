'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Headphones,
  Keyboard,
  Loader2,
  RotateCcw,
  Sparkles,
  Volume2,
  XCircle,
} from 'lucide-react';
import { SimplifiedArticle } from '@/types';
import { isSpeechSynthesisSupported, speakText } from '@/lib/speech';

interface ListeningClozeProps {
  article: SimplifiedArticle;
}

function deterministicShuffle(items: string[], seed: number): string[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = (seed * 31 + i * 17) % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export default function ListeningCloze({ article }: ListeningClozeProps) {
  const exercises = useMemo(
    () => article.clozeExercises || [],
    [article.clozeExercises]
  );

  const [inputMode, setInputMode] = useState<'chips' | 'type'>('chips');
  const [typedValues, setTypedValues] = useState<Record<number, string>>({});
  const [submitted, setSubmitted] = useState<
    Record<number, { value: string; correct: boolean }>
  >({});
  const [showHint, setShowHint] = useState<Record<number, boolean>>({});
  const [loadingIdx, setLoadingIdx] = useState<number | null>(null);
  const [ttsSupported, setTtsSupported] = useState(true);

  useEffect(() => {
    setTtsSupported(isSpeechSynthesisSupported());
    setTypedValues({});
    setSubmitted({});
    setShowHint({});
  }, [article.id, article.level]);

  const optionsByIdx = useMemo(() => {
    return exercises.map((ex, idx) => {
      const unique = Array.from(
        new Set([ex.answer, ...(ex.distractors || [])].filter(Boolean))
      );
      return deterministicShuffle(unique, idx + ex.answer.length);
    });
  }, [exercises]);

  if (exercises.length === 0) return null;

  const handlePlay = (idx: number, rate: number) => {
    const ex = exercises[idx];
    if (!ex) return;
    setLoadingIdx(idx);
    speakText(ex.fullSentence, {
      rate,
      onLoading: (isLoading) => {
        if (!isLoading) setLoadingIdx(null);
      },
      onEnd: () => setLoadingIdx(null),
      onError: () => setLoadingIdx(null),
    });
  };

  const handleCheck = (idx: number, rawValue: string) => {
    const ex = exercises[idx];
    if (!ex || submitted[idx]) return;
    const cleaned = rawValue.trim();
    if (!cleaned) return;
    const isCorrect =
      cleaned.toLowerCase().replace(/[^a-z0-9'-]/g, '') ===
      ex.answer.toLowerCase().replace(/[^a-z0-9'-]/g, '');

    setSubmitted((prev) => ({
      ...prev,
      [idx]: { value: cleaned, correct: isCorrect },
    }));
  };

  const handleReset = () => {
    setSubmitted({});
    setTypedValues({});
    setShowHint({});
  };

  const totalDone = Object.keys(submitted).length;
  const correctCount = Object.values(submitted).filter((s) => s.correct).length;

  return (
    <section
      id="listening-cloze"
      className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
            <Headphones className="h-3.5 w-3.5" />
            <span>Dinleme & Boşluk Doldurma ({exercises.length} Cümle)</span>
          </div>
          <h2 className="mt-2 text-lg font-extrabold text-slate-900 sm:text-xl dark:text-white">
            Dinle ve Eksik Kelimeyi Yakala
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm dark:text-slate-400">
            Cümleyi dinle; boşluğa hangi kelimenin geldiğini seç veya klavyeyle
            yaz.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setInputMode('chips')}
            className={`rounded-lg px-2.5 py-1.5 transition-colors ${
              inputMode === 'chips'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            Seçenekli
          </button>
          <button
            type="button"
            onClick={() => setInputMode('type')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition-colors ${
              inputMode === 'type'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            <Keyboard className="h-3.5 w-3.5" />
            <span>Yazarak</span>
          </button>
        </div>
      </div>

      <div className="mt-5 space-y-4">
        {exercises.map((ex, idx) => {
          const result = submitted[idx];
          const parts = ex.blankSentence.split('___');
          const options = optionsByIdx[idx] || [];

          return (
            <div
              key={idx}
              className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-800/50"
            >
              {/* Dinleme Butonları */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {ttsSupported && (
                    <>
                      <button
                        type="button"
                        onClick={() => handlePlay(idx, 1.0)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
                      >
                        {loadingIdx === idx ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" />
                        )}
                        <span>Dinle (1.0x)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePlay(idx, 0.8)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <Volume2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Yavaş (0.8x)</span>
                      </button>
                    </>
                  )}
                </div>

                {ex.hintTr && !result && (
                  <button
                    type="button"
                    onClick={() =>
                      setShowHint((prev) => ({ ...prev, [idx]: !prev[idx] }))
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline dark:text-amber-300"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>
                      {showHint[idx] ? `İpucu: ${ex.hintTr}` : 'Türkçe İpucu'}
                    </span>
                  </button>
                )}
              </div>

              {/* Boşluklu Cümle */}
              <p className="mt-3.5 text-sm font-semibold leading-relaxed text-slate-900 sm:text-base dark:text-white">
                {parts[0]}
                <span
                  className={`mx-1 inline-block rounded-lg border px-2.5 py-0.5 font-extrabold ${
                    result
                      ? result.correct
                        ? 'border-emerald-400 bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200'
                        : 'border-rose-400 bg-rose-100 text-rose-900 dark:bg-rose-500/20 dark:text-rose-200'
                      : 'border-dashed border-blue-400 bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                  }`}
                >
                  {result ? ex.answer : '______'}
                </span>
                {parts.slice(1).join('___')}
              </p>

              {/* Seçenekli veya Yazarak Cevap Alanı */}
              {!result ? (
                inputMode === 'chips' && options.length >= 2 ? (
                  <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {options.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => handleCheck(idx, opt)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-800 transition-colors hover:border-blue-400 hover:bg-blue-50 sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-blue-500"
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleCheck(idx, typedValues[idx] || '');
                    }}
                    className="mt-3.5 flex flex-col gap-2 sm:flex-row"
                  >
                    <input
                      type="text"
                      value={typedValues[idx] || ''}
                      onChange={(e) =>
                        setTypedValues((prev) => ({
                          ...prev,
                          [idx]: e.target.value,
                        }))
                      }
                      placeholder="Eksik İngilizce kelimeyi yaz..."
                      className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={!(typedValues[idx] || '').trim()}
                      className="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      Kontrol Et
                    </button>
                  </form>
                )
              ) : (
                <div
                  className={`mt-3 flex flex-wrap items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold ${
                    result.correct
                      ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200'
                      : 'bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200'
                  }`}
                >
                  {result.correct ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>
                        Doğru yakaladın! ({ex.answer} = {ex.hintTr})
                      </span>
                    </>
                  ) : (
                    <>
                      <XCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                      <span>
                        Senin cevabın: <strong>{result.value}</strong> • Doğru
                        kelime: <strong>{ex.answer}</strong> ({ex.hintTr})
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {totalDone === exercises.length && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-200 bg-sky-50/80 p-4 dark:border-sky-500/30 dark:bg-sky-500/15">
          <div className="flex items-center gap-2 text-sm font-extrabold text-sky-900 dark:text-sky-200">
            <Sparkles className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            <span>
              Dinleme Pratiği Tamamlandı: {correctCount} / {exercises.length}{' '}
              Doğru!
            </span>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300 bg-white px-3.5 py-2 text-xs font-bold text-sky-800 hover:bg-sky-50 dark:border-sky-500/40 dark:bg-slate-900 dark:text-sky-300"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Tekrar Dinle & Çöz</span>
          </button>
        </div>
      )}
    </section>
  );
}
