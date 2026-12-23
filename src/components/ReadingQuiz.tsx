'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  HelpCircle,
  Languages,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { SimplifiedArticle } from '@/types';
import { recordQuizScoreStat } from '@/lib/storage';

interface ReadingQuizProps {
  article: SimplifiedArticle;
}

export default function ReadingQuiz({ article }: ReadingQuizProps) {
  const questions = article.quiz || [];
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [showTrQuestions, setShowTrQuestions] = useState(false);
  const [recorded, setRecorded] = useState(false);

  useEffect(() => {
    setAnswers({});
    setRecorded(false);
  }, [article.id, article.level]);

  const answeredCount = Object.keys(answers).length;
  const allAnswered =
    questions.length > 0 && answeredCount === questions.length;

  const correctCount = questions.reduce((acc, q, idx) => {
    return acc + (answers[idx] === q.correctIndex ? 1 : 0);
  }, 0);

  const scorePercent =
    questions.length > 0
      ? Math.round((correctCount / questions.length) * 100)
      : 0;

  useEffect(() => {
    if (allAnswered && !recorded) {
      recordQuizScoreStat(scorePercent);
      setRecorded(true);
    }
  }, [allAnswered, recorded, scorePercent]);

  if (questions.length === 0) return null;

  const handleSelectOption = (qIdx: number, optIdx: number) => {
    if (typeof answers[qIdx] === 'number') return;
    setAnswers((prev) => ({ ...prev, [qIdx]: optIdx }));
  };

  const handleReset = () => {
    setAnswers({});
    setRecorded(false);
  };

  return (
    <section
      id="reading-quiz"
      className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
            <HelpCircle className="h-3.5 w-3.5" />
            <span>Okuduğunu Anlama Mini Testi ({questions.length} Soru)</span>
          </div>
          <h2 className="mt-2 text-lg font-extrabold text-slate-900 sm:text-xl dark:text-white">
            Haberi Ne Kadar Anladın?
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm dark:text-slate-400">
            Metne göre doğru seçeneği işaretle; her sorunun Türkçe açıklamasını
            anında gör.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowTrQuestions((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <Languages className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          <span>{showTrQuestions ? 'Türkçeyi Gizle' : 'Soruları Çevir'}</span>
        </button>
      </div>

      <div className="mt-5 space-y-4">
        {questions.map((q, qIdx) => {
          const picked = answers[qIdx];
          const hasAnswered = typeof picked === 'number';

          return (
            <div
              key={qIdx}
              className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-800/50"
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-extrabold text-white">
                  {qIdx + 1}
                </span>
                <div className="flex-1">
                  <p className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                    {q.questionEn}
                  </p>
                  {showTrQuestions && q.questionTr && (
                    <p className="mt-1 text-xs font-medium text-blue-700 dark:text-blue-300">
                      {q.questionTr}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {q.options.map((opt, optIdx) => {
                  const isCorrectOpt = optIdx === q.correctIndex;
                  const isPicked = picked === optIdx;

                  let btnClass =
                    'border-slate-200 bg-white text-slate-800 hover:border-blue-400 hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-blue-500';

                  if (hasAnswered) {
                    if (isCorrectOpt) {
                      btnClass =
                        'border-emerald-400 bg-emerald-50 text-emerald-900 font-bold dark:border-emerald-500/60 dark:bg-emerald-500/20 dark:text-emerald-200';
                    } else if (isPicked && !isCorrectOpt) {
                      btnClass =
                        'border-rose-400 bg-rose-50 text-rose-900 dark:border-rose-500/60 dark:bg-rose-500/20 dark:text-rose-200';
                    } else {
                      btnClass =
                        'border-slate-200/60 bg-white/50 text-slate-400 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-500';
                    }
                  }

                  return (
                    <button
                      key={optIdx}
                      type="button"
                      disabled={hasAnswered}
                      onClick={() => handleSelectOption(qIdx, optIdx)}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium transition-all sm:text-sm ${btnClass}`}
                    >
                      <span>
                        <strong className="mr-1.5 opacity-60">
                          {String.fromCharCode(65 + optIdx)}.
                        </strong>
                        {opt}
                      </span>
                      {hasAnswered && isCorrectOpt && (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      )}
                      {hasAnswered && isPicked && !isCorrectOpt && (
                        <XCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                      )}
                    </button>
                  );
                })}
              </div>

              {hasAnswered && q.explanationTr && (
                <div className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700 dark:border-indigo-900/50 dark:bg-indigo-950/40 dark:text-slate-200">
                  <strong className="text-indigo-700 dark:text-indigo-300">
                    Açıklama:{' '}
                  </strong>
                  {q.explanationTr}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {allAnswered && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/15">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            <div>
              <div className="text-sm font-extrabold text-emerald-900 dark:text-emerald-200">
                Quiz Tamamlandı: {correctCount} / {questions.length} Doğru (%
                {scorePercent})
              </div>
              <div className="text-xs text-emerald-700 dark:text-emerald-300/80">
                Puanın haftalık istatistiklerine kaydedildi!
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-500/40 dark:bg-slate-900 dark:text-emerald-300"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Tekrar Çöz</span>
          </button>
        </div>
      )}
    </section>
  );
}
