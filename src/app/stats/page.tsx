'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Award,
  BarChart3,
  BookMarked,
  BookOpen,
  Flame,
  HelpCircle,
  Layers,
  Mic,
  Newspaper,
  PenLine,
  Trash2,
} from 'lucide-react';
import {
  CEFR_LEVEL_META,
  CEFR_LEVELS,
  CefrLevel,
  DailyStatsEntry,
  MistakeLogEntry,
  SavedWord,
  StreakData,
} from '@/types';
import {
  clearMistakeLogs,
  getBookmarkedArticles,
  getDueWords,
  getLevelReadCounts,
  getMistakeLogs,
  getReadArticleIds,
  getRecentDailyStats,
  getSavedWords,
  getStreakData,
  MISTAKES_UPDATED_EVENT,
  removeMistakeLog,
  ROUTINE_UPDATED_EVENT,
  STATS_UPDATED_EVENT,
  VOCAB_UPDATED_EVENT,
} from '@/lib/storage';

function average(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const total = nums.reduce((a, b) => a + b, 0);
  return Math.round(total / nums.length);
}

function formatDayShortTr(dateKey: string): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3) return dateKey;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return new Intl.DateTimeFormat('tr-TR', { weekday: 'short' }).format(d);
}

export default function StatsPage() {
  const [weeklyStats, setWeeklyStats] = useState<DailyStatsEntry[]>([]);
  const [words, setWords] = useState<SavedWord[]>([]);
  const [mistakes, setMistakes] = useState<MistakeLogEntry[]>([]);
  const [mistakeFilter, setMistakeFilter] = useState<'all' | 'writing' | 'pronunciation'>('all');
  const [readIdsCount, setReadIdsCount] = useState(0);
  const [bookmarksCount, setBookmarksCount] = useState(0);
  const [levelCounts, setLevelCounts] = useState<Record<CefrLevel, number>>({
    A1: 0,
    A2: 0,
    B1: 0,
    B2: 0,
    C1: 0,
    C2: 0,
  });
  const [streak, setStreak] = useState<StreakData>({
    currentStreak: 0,
    longestStreak: 0,
    lastActiveDate: null,
    completedToday: false,
  });

  useEffect(() => {
    const sync = () => {
      setWeeklyStats(getRecentDailyStats(7));
      setWords(getSavedWords());
      setMistakes(getMistakeLogs());
      setReadIdsCount(getReadArticleIds().length);
      setBookmarksCount(getBookmarkedArticles().length);
      setLevelCounts(getLevelReadCounts());
      setStreak(getStreakData());
    };
    sync();
    window.addEventListener(STATS_UPDATED_EVENT, sync);
    window.addEventListener(VOCAB_UPDATED_EVENT, sync);
    window.addEventListener(ROUTINE_UPDATED_EVENT, sync);
    window.addEventListener(MISTAKES_UPDATED_EVENT, sync);
    return () => {
      window.removeEventListener(STATS_UPDATED_EVENT, sync);
      window.removeEventListener(VOCAB_UPDATED_EVENT, sync);
      window.removeEventListener(ROUTINE_UPDATED_EVENT, sync);
      window.removeEventListener(MISTAKES_UPDATED_EVENT, sync);
    };
  }, []);

  const summary = useMemo(() => {
    const weeklyArticles = weeklyStats.reduce((s, d) => s + d.articlesRead, 0);
    const weeklyWords = weeklyStats.reduce((s, d) => s + d.wordsSaved, 0);
    const weeklyReviews = weeklyStats.reduce(
      (s, d) => s + d.flashcardsReviewed,
      0
    );
    const allQuiz = weeklyStats.flatMap((d) => d.quizScores);
    const allWriting = weeklyStats.flatMap((d) => d.writingScores);
    const allSpeaking = weeklyStats.flatMap((d) => d.speakingScores);

    const dueCount = getDueWords(words).length;
    const masteredCount = words.filter((w) => w.mastered).length;

    return {
      weeklyArticles,
      weeklyWords,
      weeklyReviews,
      avgQuiz: average(allQuiz),
      avgWriting: average(allWriting),
      avgSpeaking: average(allSpeaking),
      dueCount,
      masteredCount,
    };
  }, [weeklyStats, words]);

  const maxDailyActivity = useMemo(() => {
    const vals = weeklyStats.map(
      (d) =>
        d.articlesRead * 3 +
        d.wordsSaved +
        d.flashcardsReviewed +
        d.quizScores.length * 2 +
        d.writingScores.length * 2 +
        d.speakingScores.length * 2
    );
    return Math.max(4, ...vals);
  }, [weeklyStats]);

  const srsDistribution = useMemo(() => {
    const counts = [0, 0, 0, 0, 0, 0];
    for (const w of words) {
      const stage = Math.min(5, Math.max(0, w.srsStage ?? (w.mastered ? 3 : 0)));
      counts[stage] += 1;
    }
    return [
      { label: 'Yeni / Tekrar', count: counts[0], color: 'bg-amber-500' },
      { label: '1 Gün', count: counts[1], color: 'bg-blue-400' },
      { label: '3 Gün', count: counts[2], color: 'bg-blue-600' },
      { label: '7 Gün', count: counts[3], color: 'bg-indigo-500' },
      { label: '14 Gün', count: counts[4], color: 'bg-emerald-500' },
      { label: '30 Gün (Kalıcı)', count: counts[5], color: 'bg-emerald-600' },
    ];
  }, [words]);

  return (
    <div className="space-y-6">
      {/* Üst Başlık */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7 dark:border-[#2B373E] dark:bg-[#181F23]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              <BarChart3 className="h-3.5 w-3.5" />
              <span>Haftalık İlerleme & İstatistikler</span>
            </div>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              İngilizce Gelişim Panelin
            </h1>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm dark:text-slate-400">
              Son 7 günlük okuma, SRS kelime tekrarı, quiz, yazma ve konuşma
              performansının özeti.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="rounded-2xl border border-orange-200 bg-orange-50 px-4 py-2.5 text-center dark:border-orange-500/30 dark:bg-orange-500/15">
              <div className="inline-flex items-center gap-1 text-lg font-extrabold text-orange-700 dark:text-orange-300">
                <Flame className="h-5 w-5 fill-orange-500 text-orange-500" />
                {streak.currentStreak}
              </div>
              <div className="text-[11px] font-semibold text-orange-700/80 dark:text-orange-300/80">
                Aktif Seri
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-center dark:border-slate-700 dark:bg-slate-800">
              <div className="inline-flex items-center gap-1 text-lg font-extrabold text-slate-900 dark:text-white">
                <Award className="h-5 w-5 text-amber-500" />
                {streak.longestStreak}
              </div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Rekor Seri
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* KPI Kartları */}
      <section className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-[#2B373E] dark:bg-[#181F23]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Okunan Haber</span>
            <BookOpen className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
            {readIdsCount}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Bu hafta: +{summary.weeklyArticles} • {bookmarksCount} yer imi
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-[#2B373E] dark:bg-[#181F23]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Kelime & SRS</span>
            <BookMarked className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
            {words.length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {summary.masteredCount} kalıcı • {summary.dueCount} bugün SRS
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-[#2B373E] dark:bg-[#181F23]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Ort. Yazma & Quiz</span>
            <PenLine className="h-4 w-4 text-violet-600 dark:text-violet-400" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
            {summary.avgWriting !== null ? `%${summary.avgWriting}` : '—'}
          </div>
          <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
            <HelpCircle className="h-3 w-3" />
            Quiz ort:{' '}
            {summary.avgQuiz !== null ? `%${summary.avgQuiz}` : 'henüz yok'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-[#2B373E] dark:bg-[#181F23]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Ort. Telaffuz</span>
            <Mic className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
            {summary.avgSpeaking !== null ? `%${summary.avgSpeaking}` : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            SRS kart tekrarı: {summary.weeklyReviews}
          </div>
        </div>
      </section>

      {/* Son 7 Günlük Aktivite Grafiği */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7 dark:border-[#2B373E] dark:bg-[#181F23]">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 sm:text-lg dark:text-white">
              Son 7 Günlük Çalışma Grafiği
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Okunan haber, kaydedilen/tekrarlanan kelime, quiz ve pratik puanı
            </p>
          </div>
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
            +{summary.weeklyWords} yeni kelime / hafta
          </span>
        </div>

        <div className="grid grid-cols-7 items-end gap-2 sm:gap-4">
          {weeklyStats.map((day) => {
            const activityPoints =
              day.articlesRead * 3 +
              day.wordsSaved +
              day.flashcardsReviewed +
              day.quizScores.length * 2 +
              day.writingScores.length * 2 +
              day.speakingScores.length * 2;
            const heightPct =
              activityPoints === 0
                ? 8
                : Math.max(16, Math.round((activityPoints / maxDailyActivity) * 100));

            return (
              <div key={day.date} className="flex flex-col items-center gap-2">
                <div className="flex h-36 w-full items-end justify-center rounded-2xl bg-slate-50 p-1.5 dark:bg-slate-800/70">
                  <div
                    title={`${day.date}: ${day.articlesRead} haber, ${day.wordsSaved} kelime, ${day.flashcardsReviewed} SRS tekrar`}
                    style={{ height: `${heightPct}%` }}
                    className={`w-full max-w-[36px] rounded-xl transition-all duration-500 ${
                      activityPoints > 0
                        ? 'bg-[#1A73E8] dark:bg-teal-500'
                        : 'bg-slate-200 dark:bg-slate-700'
                    }`}
                  />
                </div>
                <div className="text-center">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {formatDayShortTr(day.date)}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {day.articlesRead}h · {day.wordsSaved}k
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* SRS Hafıza Dağılımı & Hızlı Aksiyonlar */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6 lg:col-span-7 dark:border-[#2B373E] dark:bg-[#181F23]">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              SRS Kelime Hafıza Dağılımı
            </h2>
            <Layers className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>

          <div className="space-y-3">
            {srsDistribution.map((bucket) => {
              const pct =
                words.length > 0
                  ? Math.round((bucket.count / words.length) * 100)
                  : 0;
              return (
                <div key={bucket.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-slate-700 dark:text-slate-200">
                      {bucket.label}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {bucket.count} kelime (%{pct})
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${bucket.color}`}
                      style={{ width: `${bucket.count > 0 ? Math.max(4, pct) : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="nl-card flex flex-col justify-between p-5 sm:p-6 lg:col-span-5">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-[#ECF2F5]">
              CEFR Seviye Dağılımı (A1 – C2)
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#93A5B1]">
              Hangi seviyelerde haber okuduğunun özeti
            </p>

            <div className="mt-4 space-y-2.5">
              {CEFR_LEVELS.map((lvl) => {
                const count = levelCounts[lvl] || 0;
                const total = Math.max(
                  1,
                  CEFR_LEVELS.reduce((sum, k) => sum + (levelCounts[k] || 0), 0)
                );
                const pct = Math.round((count / total) * 100);
                return (
                  <div key={lvl} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-slate-700 dark:text-[#ECF2F5]">
                        {CEFR_LEVEL_META[lvl].shortLabel}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-[#93A5B1]">
                        {count} haber
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#2B373E]">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${CEFR_LEVEL_META[lvl].barClass}`}
                        style={{ width: `${count > 0 ? Math.max(8, pct) : 0}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-2 border-t border-slate-100 pt-4 dark:border-[#2B373E]">
            <Link
              href="/vocabulary"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1A73E8] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700 dark:bg-teal-500 dark:text-slate-950"
            >
              <Layers className="h-4 w-4" />
              <span>SRS Flashcard Çalış ({summary.dueCount})</span>
            </Link>
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#ECF2F5]"
            >
              <Newspaper className="h-4 w-4" />
              <span>Güncel Haberlere Dön</span>
            </Link>
          </div>
        </div>
      </section>
      {/* #8 Kişisel Hata Defteri & Zayıf Nokta Analizi */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7 dark:border-[#2B373E] dark:bg-[#181F23]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>Kişisel Hata Defteri ({mistakes.length})</span>
            </div>
            <h2 className="mt-2 text-base font-extrabold text-slate-900 sm:text-lg dark:text-white">
              Tekrar Etmen Gereken Zayıf Noktaların
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Yazma, AI sohbet ve konuşma pratiklerindeki düzeltmeler burada
              otomatik toplanır.
            </p>
          </div>

          {mistakes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
                {(
                  [
                    { id: 'all', label: 'Tümü' },
                    { id: 'writing', label: 'Yazma/Gramer' },
                    { id: 'pronunciation', label: 'Telaffuz' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMistakeFilter(tab.id)}
                    className={`rounded-lg px-2.5 py-1 transition-colors ${
                      mistakeFilter === tab.id
                        ? 'bg-white text-blue-700 shadow-sm dark:bg-slate-900 dark:text-blue-400'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => clearMistakeLogs()}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:text-slate-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Temizle</span>
              </button>
            </div>
          )}
        </div>

        {mistakes.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
            Henüz kaydedilmiş hata yok. Bir haberde <strong>Özet Yaz</strong>,{' '}
            <strong>AI Sohbet</strong> veya <strong>AI Telaffuz Koçu</strong>{' '}
            çalıştığında düzeltmeler otomatik olarak buraya eklenecek.
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {mistakes
              .filter(
                (m) => mistakeFilter === 'all' || m.type === mistakeFilter
              )
              .slice(0, 12)
              .map((m) => (
                <div
                  key={m.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/50"
                >
                  <div>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                          m.type === 'pronunciation'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                            : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300'
                        }`}
                      >
                        {m.type === 'pronunciation'
                          ? 'Telaffuz'
                          : 'Yazma / Gramer'}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeMistakeLog(m.id)}
                        aria-label="Hatayı kaldır"
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="rounded-lg bg-rose-100 px-2 py-0.5 font-medium text-rose-800 line-through dark:bg-rose-500/20 dark:text-rose-200">
                        {m.original}
                      </span>
                      <span className="text-slate-400">→</span>
                      <span className="rounded-lg bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200">
                        {m.correction}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {m.reasonTr}
                    </p>
                  </div>

                  {m.articleTitle && (
                    <div className="mt-2.5 truncate border-t border-slate-200/70 pt-2 text-[11px] text-slate-400 dark:border-slate-700">
                      Kaynak: {m.articleTitle}
                    </div>
                  )}
                </div>
              ))}
          </div>
        )}
      </section>
    </div>
  );
}
