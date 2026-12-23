'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  BookMarked,
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  Cpu,
  FilePlus2,
  Flame,
  FlaskConical,
  Mic,
  Palette,
  PenLine,
  RefreshCw,
  Sparkles,
  Star,
  Trophy,
} from 'lucide-react';
import {
  DailyProgress,
  CefrLevel,
  NewsCategory,
  RawNewsItem,
  RoutineStepKey,
  StreakData,
} from '@/types';
import NewsCard, { formatRelativeDateTr } from '@/components/NewsCard';
import {
  getDailyProgress,
  getPreferredLevel,
  getSavedWords,
  getStreakData,
  getTodayDateKey,
  LEVEL_UPDATED_EVENT,
  ROUTINE_UPDATED_EVENT,
  saveRawNewsItems,
  VOCAB_UPDATED_EVENT,
} from '@/lib/storage';

const CATEGORIES: Array<{
  id: NewsCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'general', label: 'Genel', icon: Compass },
  { id: 'technology', label: 'Teknoloji', icon: Cpu },
  { id: 'science', label: 'Bilim', icon: FlaskConical },
  { id: 'culture', label: 'Kültür', icon: Palette },
  { id: 'sports', label: 'Spor', icon: Trophy },
];

const ROUTINE_STEPS_META: Array<{
  key: RoutineStepKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'read', label: '1. Haberi Oku', icon: BookOpen },
  { key: 'vocab', label: '2. Kelime Kaydet', icon: BookMarked },
  { key: 'writing', label: '3. Özet Yaz', icon: PenLine },
  { key: 'speaking', label: '4. Sesli Oku', icon: Mic },
];

function selectDailyRecommendedArticle(
  items: RawNewsItem[],
  dateKey: string
): RawNewsItem | null {
  if (!items || items.length === 0) return null;

  const richItems = items.filter(
    (item) => Boolean(item.imageUrl) && (item.snippet?.length || 0) > 50
  );
  const pool = richItems.length > 0 ? richItems : items;

  let hash = 0;
  for (let i = 0; i < dateKey.length; i += 1) {
    hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
  }

  return pool[hash % Math.min(pool.length, 5)];
}

export default function HomePage() {
  const [selectedCategory, setSelectedCategory] =
    useState<NewsCategory>('general');
  const [news, setNews] = useState<RawNewsItem[]>([]);
  const [dailyArticle, setDailyArticle] = useState<RawNewsItem | null>(null);
  const [dailyImgError, setDailyImgError] = useState(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [savedWordCount, setSavedWordCount] = useState<number>(0);
  const [level, setLevel] = useState<CefrLevel>('A2');

  const [dailyProgress, setDailyProgress] = useState<DailyProgress>({
    date: '',
    steps: { read: false, vocab: false, writing: false, speaking: false },
    activeArticleIds: [],
  });
  const [streak, setStreak] = useState<StreakData>({
    currentStreak: 0,
    longestStreak: 0,
    lastActiveDate: null,
    completedToday: false,
  });

  useEffect(() => {
    const syncLocalStats = () => {
      setSavedWordCount(getSavedWords().length);
      setDailyProgress(getDailyProgress());
      setStreak(getStreakData());
      setLevel(getPreferredLevel());
    };

    syncLocalStats();
    window.addEventListener(VOCAB_UPDATED_EVENT, syncLocalStats);
    window.addEventListener(ROUTINE_UPDATED_EVENT, syncLocalStats);
    window.addEventListener(LEVEL_UPDATED_EVENT, syncLocalStats);
    window.addEventListener('storage', syncLocalStats);
    return () => {
      window.removeEventListener(VOCAB_UPDATED_EVENT, syncLocalStats);
      window.removeEventListener(ROUTINE_UPDATED_EVENT, syncLocalStats);
      window.removeEventListener(LEVEL_UPDATED_EVENT, syncLocalStats);
      window.removeEventListener('storage', syncLocalStats);
    };
  }, []);

  const loadNews = useCallback(async (category: NewsCategory) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/news?category=${category}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Haberler alınamadı.');
      }
      const items = (data.items || []) as RawNewsItem[];
      setNews(items);
      saveRawNewsItems(items);

      if (category === 'general' && items.length > 0) {
        const picked = selectDailyRecommendedArticle(items, getTodayDateKey());
        setDailyArticle(picked);
        setDailyImgError(false);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Haber akışı yüklenirken bir sorun oluştu.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNews(selectedCategory);
  }, [selectedCategory, loadNews]);

  const completedStepsCount = useMemo(() => {
    return Object.values(dailyProgress.steps).filter(Boolean).length;
  }, [dailyProgress.steps]);

  const progressPercent = Math.round((completedStepsCount / 4) * 100);

  const feedItems = useMemo(() => {
    if (!dailyArticle) return news;
    return news.filter((item) => item.id !== dailyArticle.id);
  }, [news, dailyArticle]);

  return (
    <div className="space-y-6">
      {/* Günlük İlerleme (4 Adım) + Günlük Seri (Streak) Paneli */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
                <Sparkles className="h-3.5 w-3.5" />
                Günlük {level} Mini Rutin
              </span>

              <span
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold ${
                  streak.completedToday
                    ? 'bg-orange-100 text-orange-700'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                <Flame
                  className={`h-3.5 w-3.5 ${
                    streak.completedToday
                      ? 'fill-orange-500 text-orange-500'
                      : 'text-slate-400'
                  }`}
                />
                {streak.currentStreak} Gün Seri
              </span>
            </div>

            <h1 className="mt-2 text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
              {completedStepsCount === 4
                ? 'Tebrikler! Bugünkü 4 adımlı İngilizce rutinini tamamladın 🎉'
                : 'Her gün 1 haberle Oku → Kelime Kaydet → Özet Yaz → Sesli Oku'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/custom"
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2 text-xs font-bold text-violet-700 transition-colors hover:bg-violet-100"
            >
              <FilePlus2 className="h-4 w-4" />
              <span>Kendi Metnini Ekle</span>
            </Link>

            <Link
              href="/vocabulary"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100"
            >
              <BookMarked className="h-4 w-4 text-blue-600" />
              <span>{savedWordCount} Kelime</span>
            </Link>
          </div>
        </div>

        {/* İlerleme Çubuğu */}
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
            <span className="text-slate-600">
              Günlük İlerleme: {completedStepsCount} / 4 Adım
            </span>
            <span
              className={
                completedStepsCount === 4
                  ? 'font-bold text-emerald-600'
                  : 'text-blue-600'
              }
            >
              %{progressPercent}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                completedStepsCount === 4 ? 'bg-emerald-500' : 'bg-blue-600'
              }`}
              style={{ width: `${Math.max(4, progressPercent)}%` }}
            />
          </div>
        </div>

        {/* 4 Adım Kutucukları */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {ROUTINE_STEPS_META.map((step) => {
            const done = dailyProgress.steps[step.key];
            const StepIcon = step.icon;
            return (
              <div
                key={step.key}
                className={`flex items-center gap-2.5 rounded-2xl border p-3 text-xs font-semibold transition-colors ${
                  done
                    ? 'border-emerald-200 bg-emerald-50/80 text-emerald-800'
                    : 'border-slate-200/70 bg-slate-50/70 text-slate-600'
                }`}
              >
                {done ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <Circle className="h-4 w-4 shrink-0 text-slate-300" />
                )}
                <div className="flex items-center gap-1.5 truncate">
                  <StepIcon className="h-3.5 w-3.5 shrink-0 opacity-80" />
                  <span className="truncate">{step.label}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Günün Önerilen Haberi */}
      {dailyArticle && (
        <section aria-label="Günün Önerilen Haberi">
          <Link
            href={`/article/${dailyArticle.id}`}
            onClick={() => saveRawNewsItems([dailyArticle])}
            className="group relative flex flex-col overflow-hidden rounded-3xl bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800 text-white shadow-md transition-all hover:-translate-y-0.5 hover:shadow-lg md:flex-row"
          >
            {dailyArticle.imageUrl && !dailyImgError && (
              <div className="relative aspect-[16/9] w-full shrink-0 overflow-hidden bg-blue-900/40 md:aspect-auto md:w-2/5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={dailyArticle.imageUrl}
                  alt={dailyArticle.title}
                  onError={() => setDailyImgError(true)}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              </div>
            )}

            <div className="flex flex-1 flex-col justify-between p-5 sm:p-7">
              <div>
                <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/95 px-3 py-1 font-extrabold text-slate-950 shadow-sm">
                    <Star className="h-3.5 w-3.5 fill-slate-950" />
                    Günün Önerilen Haberi
                  </span>
                  <span className="font-semibold text-blue-100">
                    {dailyArticle.source}
                  </span>
                  <span className="text-blue-300">•</span>
                  <span className="inline-flex items-center gap-1 text-blue-100">
                    <Clock className="h-3 w-3" />
                    {formatRelativeDateTr(dailyArticle.pubDate)}
                  </span>
                </div>

                <h2 className="text-xl font-extrabold leading-snug tracking-tight text-white sm:text-2xl">
                  {dailyArticle.title}
                </h2>

                {dailyArticle.snippet && (
                  <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-blue-100 sm:text-sm">
                    {dailyArticle.snippet}
                  </p>
                )}
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-white/15 pt-3.5">
                <span className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-extrabold text-blue-700 shadow-sm transition-transform group-hover:translate-x-0.5 sm:text-sm">
                  <span>Günlük Pratiğe Başla (Oku • Yaz • Konuş)</span>
                  <ArrowRight className="h-4 w-4" />
                </span>
              </div>
            </div>
          </Link>
        </section>
      )}

      {/* Kategori Filtreleri ve Yenile Butonu */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <div
          role="tablist"
          aria-label="Haber Kategorileri"
          className="no-scrollbar flex flex-1 items-center gap-2 overflow-x-auto py-1"
        >
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition-all sm:text-sm ${
                  active
                    ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => loadNews(selectedCategory)}
          disabled={loading}
          title="Haberleri Yenile"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white p-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Yenile</span>
        </button>
      </div>

      {/* Hata Durumu */}
      {error && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => loadNews(selectedCategory)}
            className="shrink-0 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
          >
            Tekrar Dene
          </button>
        </div>
      )}

      {/* Yükleniyor İskeleti */}
      {loading && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="animate-pulse overflow-hidden rounded-2xl border border-slate-200/70 bg-white p-4"
            >
              <div className="mb-3 h-40 w-full rounded-xl bg-slate-200/70" />
              <div className="mb-2 h-4 w-28 rounded bg-slate-200" />
              <div className="mb-2 h-5 w-4/5 rounded bg-slate-200" />
              <div className="h-4 w-2/3 rounded bg-slate-100" />
            </div>
          ))}
        </div>
      )}

      {/* Serbest Keşif Haber Listesi */}
      {!loading && !error && feedItems.length > 0 && (
        <section
          aria-label="Güncel Haberler"
          className="grid grid-cols-1 gap-4 md:grid-cols-2"
        >
          {feedItems.map((item) => (
            <NewsCard key={item.id} item={item} />
          ))}
        </section>
      )}
    </div>
  );
}
