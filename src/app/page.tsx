'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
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
  Globe2,
  Mic,
  Palette,
  PenLine,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trophy,
  X,
} from 'lucide-react';
import {
  CefrLevel,
  DailyProgress,
  NewsCategory,
  RawNewsItem,
  RoutineStepKey,
  StreakData,
} from '@/types';
import NewsCard, { formatRelativeDateTr } from '@/components/NewsCard';
import DailyBriefingPlayer from '@/components/DailyBriefingPlayer';
import {
  BOOKMARKS_UPDATED_EVENT,
  getBookmarkedArticles,
  getDailyProgress,
  getDueWords,
  getPreferredLevel,
  getSavedWords,
  getStreakData,
  getTodayDateKey,
  LEVEL_UPDATED_EVENT,
  ROUTINE_UPDATED_EVENT,
  saveRawNewsItems,
  VOCAB_UPDATED_EVENT,
} from '@/lib/storage';

type HomeCategoryTab = Exclude<NewsCategory, 'custom'> | 'bookmarks';

const CATEGORIES: Array<{
  id: Exclude<NewsCategory, 'custom'>;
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
  { key: 'read', label: 'Oku & Dinle', icon: BookOpen },
  { key: 'vocab', label: 'Kelime Kaydet', icon: BookMarked },
  { key: 'writing', label: 'Özet Yaz', icon: PenLine },
  { key: 'speaking', label: 'Sesli Tekrar', icon: Mic },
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
    useState<HomeCategoryTab>('general');
  const [selectedSource, setSelectedSource] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [news, setNews] = useState<RawNewsItem[]>([]);
  const [bookmarks, setBookmarks] = useState<RawNewsItem[]>([]);
  const [refreshIntervalMinutes, setRefreshIntervalMinutes] =
    useState<number>(20);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [dailyArticle, setDailyArticle] = useState<RawNewsItem | null>(null);
  const [dailyImgError, setDailyImgError] = useState(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [savedWordCount, setSavedWordCount] = useState<number>(0);
  const [dueWordCount, setDueWordCount] = useState<number>(0);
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
      const words = getSavedWords();
      setSavedWordCount(words.length);
      setDueWordCount(getDueWords(words).length);
      setDailyProgress(getDailyProgress());
      setStreak(getStreakData());
      setLevel(getPreferredLevel());
      setBookmarks(getBookmarkedArticles());
    };

    syncLocalStats();
    window.addEventListener(VOCAB_UPDATED_EVENT, syncLocalStats);
    window.addEventListener(ROUTINE_UPDATED_EVENT, syncLocalStats);
    window.addEventListener(LEVEL_UPDATED_EVENT, syncLocalStats);
    window.addEventListener(BOOKMARKS_UPDATED_EVENT, syncLocalStats);
    window.addEventListener('storage', syncLocalStats);
    return () => {
      window.removeEventListener(VOCAB_UPDATED_EVENT, syncLocalStats);
      window.removeEventListener(ROUTINE_UPDATED_EVENT, syncLocalStats);
      window.removeEventListener(LEVEL_UPDATED_EVENT, syncLocalStats);
      window.removeEventListener(BOOKMARKS_UPDATED_EVENT, syncLocalStats);
      window.removeEventListener('storage', syncLocalStats);
    };
  }, []);

  const loadNews = useCallback(
    async (
      category: Exclude<NewsCategory, 'custom'>,
      forceRefresh = false
    ) => {
      setLoading(true);
      setError(null);
      try {
        const query = forceRefresh
          ? `/api/news?category=${category}&refresh=1`
          : `/api/news?category=${category}`;
        const res = await fetch(query);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Haberler alınamadı.');
        }
        const items = (data.items || []) as RawNewsItem[];
        setNews(items);
        saveRawNewsItems(items);
        if (typeof data.refreshIntervalMinutes === 'number') {
          setRefreshIntervalMinutes(data.refreshIntervalMinutes);
        }
        if (typeof data.updatedAt === 'string') {
          setLastUpdatedAt(data.updatedAt);
        }

        if (category === 'general' && items.length > 0) {
          const picked = selectDailyRecommendedArticle(
            items,
            getTodayDateKey()
          );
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
    },
    []
  );

  useEffect(() => {
    setSelectedSource('ALL');
    if (selectedCategory === 'bookmarks') {
      setBookmarks(getBookmarkedArticles());
      setLoading(false);
      setError(null);
      return;
    }
    loadNews(selectedCategory, false);
  }, [selectedCategory, loadNews]);

  const completedStepsCount = useMemo(() => {
    return Object.values(dailyProgress.steps).filter(Boolean).length;
  }, [dailyProgress.steps]);

  const progressPercent = Math.round((completedStepsCount / 4) * 100);

  const activeItems = useMemo(
    () => (selectedCategory === 'bookmarks' ? bookmarks : news),
    [selectedCategory, bookmarks, news]
  );

  const sourceCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of activeItems) {
      map.set(item.source, (map.get(item.source) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [activeItems]);

  const feedItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = activeItems;

    if (
      selectedCategory === 'general' &&
      selectedSource === 'ALL' &&
      !q &&
      dailyArticle
    ) {
      list = list.filter((item) => item.id !== dailyArticle.id);
    }

    if (selectedSource !== 'ALL') {
      list = list.filter((item) => item.source === selectedSource);
    }

    if (q) {
      list = list.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.snippet.toLowerCase().includes(q) ||
          item.source.toLowerCase().includes(q)
      );
    }

    return list;
  }, [activeItems, dailyArticle, selectedCategory, selectedSource, searchQuery]);

  return (
    <div className="space-y-7">
      {/* Modern Bento Dashboard: Sol Günün Önerilen Haberi + Sağ Günlük Rutin & Seri */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Sol 7 Kolon: Günün Önerilen Haberi */}
        <div className="lg:col-span-7">
          {dailyArticle ? (
            <Link
              href={`/article/${dailyArticle.id}`}
              onClick={() => saveRawNewsItems([dailyArticle])}
              className="group relative flex h-full min-h-[300px] flex-col justify-end overflow-hidden rounded-3xl bg-slate-900 text-white shadow-lg shadow-slate-900/10 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl"
            >
              {dailyArticle.imageUrl && !dailyImgError && (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={dailyArticle.imageUrl}
                    alt={dailyArticle.title}
                    onError={() => setDailyImgError(true)}
                    className="absolute inset-0 h-full w-full object-cover opacity-70 transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/75 to-slate-950/20" />
                </>
              )}

              <div className="relative z-10 flex flex-col justify-between p-6 sm:p-7">
                <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1 font-extrabold text-slate-950 shadow-sm">
                    <Star className="h-3.5 w-3.5 fill-slate-950" />
                    Günün Önerilen Haberi
                  </span>
                  <span className="rounded-full bg-white/15 px-2.5 py-1 font-semibold text-white backdrop-blur-md">
                    {dailyArticle.source}
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-200">
                    <Clock className="h-3 w-3" />
                    {formatRelativeDateTr(dailyArticle.pubDate)}
                  </span>
                </div>

                <h1 className="text-xl font-extrabold leading-snug tracking-tight text-white sm:text-2xl">
                  {dailyArticle.title}
                </h1>

                {dailyArticle.snippet && (
                  <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-200/90 sm:text-sm">
                    {dailyArticle.snippet}
                  </p>
                )}

                <div className="mt-5 flex items-center justify-between pt-1">
                  <span className="inline-flex items-center gap-2 rounded-2xl bg-white px-4 py-2.5 text-xs font-extrabold text-slate-900 shadow-md transition-transform group-hover:translate-x-0.5 sm:text-sm">
                    <Sparkles className="h-4 w-4 text-blue-600" />
                    <span>{level} Pratiğine Başla</span>
                    <ArrowRight className="h-4 w-4 text-blue-600" />
                  </span>
                </div>
              </div>
            </Link>
          ) : (
            <div className="h-full min-h-[280px] animate-pulse rounded-3xl bg-slate-200/70 dark:bg-slate-800/70" />
          )}
        </div>

        {/* Sağ 5 Kolon: Günlük 4 Adımlı Mini Rutin & Seri Kartı */}
        <div className="flex flex-col justify-between rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                <Sparkles className="h-3.5 w-3.5" />
                Günlük {level} Rutini
              </span>

              <span
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold ${
                  streak.completedToday
                    ? 'bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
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

            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
                <span className="text-slate-700 dark:text-slate-200">
                  {completedStepsCount === 4
                    ? 'Bugünkü hedef tamamlandı!'
                    : `Tamamlanan: ${completedStepsCount} / 4 Adım`}
                </span>
                <span
                  className={
                    completedStepsCount === 4
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-blue-600 dark:text-blue-400'
                  }
                >
                  %{progressPercent}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    completedStepsCount === 4
                      ? 'bg-emerald-500'
                      : 'bg-gradient-to-r from-blue-600 to-indigo-600'
                  }`}
                  style={{ width: `${Math.max(5, progressPercent)}%` }}
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              {ROUTINE_STEPS_META.map((step) => {
                const done = dailyProgress.steps[step.key];
                const StepIcon = step.icon;
                return (
                  <div
                    key={step.key}
                    className={`flex items-center gap-2 rounded-2xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                      done
                        ? 'border-emerald-200 bg-emerald-50/80 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200'
                        : 'border-slate-200/70 bg-slate-50/70 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300'
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Circle className="h-4 w-4 shrink-0 text-slate-300 dark:text-slate-600" />
                    )}
                    <StepIcon className="h-3.5 w-3.5 shrink-0 opacity-75" />
                    <span className="truncate">{step.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <Link
              href="/custom"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-violet-50 px-3 py-2.5 text-xs font-bold text-violet-700 transition-colors hover:bg-violet-100 dark:bg-violet-500/15 dark:text-violet-300 dark:hover:bg-violet-500/25"
            >
              <FilePlus2 className="h-4 w-4" />
              <span>Metin Ekle</span>
            </Link>
            <Link
              href="/vocabulary"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <BookMarked className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>
                {dueWordCount > 0
                  ? `${dueWordCount} SRS Tekrar`
                  : `${savedWordCount} Kelime`}
              </span>
            </Link>
          </div>
        </div>
      </section>

      {/* #7 Günlük 2 Dakikalık Sesli Haber Bülteni (Podcast Modu) */}
      <DailyBriefingPlayer level={level} />

      {/* Kategori Filtreleri, Sonra Oku Sekmesi & Arama */}
      <div className="space-y-3">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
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
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-2xl border px-4 py-2 text-xs font-bold transition-all sm:text-sm ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white shadow-sm dark:border-blue-500 dark:bg-blue-600'
                      : 'border-slate-200/80 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{cat.label}</span>
                </button>
              );
            })}

            <button
              role="tab"
              aria-selected={selectedCategory === 'bookmarks'}
              type="button"
              onClick={() => setSelectedCategory('bookmarks')}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-2xl border px-4 py-2 text-xs font-bold transition-all sm:text-sm ${
                selectedCategory === 'bookmarks'
                  ? 'border-amber-500 bg-amber-500 text-white shadow-sm'
                  : 'border-slate-200/80 bg-white text-slate-600 hover:border-amber-300 hover:text-amber-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-amber-500/40 dark:hover:text-amber-300'
              }`}
            >
              <Bookmark
                className={`h-4 w-4 ${
                  selectedCategory === 'bookmarks' ? 'fill-current' : ''
                }`}
              />
              <span>Sonra Oku ({bookmarks.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {/* Haber Arama Kutusu */}
            <div className="relative flex-1 sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Haber veya konu ara..."
                className="w-full rounded-2xl border border-slate-200/80 bg-white py-2 pl-9 pr-8 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none sm:text-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Aramayı temizle"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {selectedCategory !== 'bookmarks' && (
              <button
                type="button"
                onClick={() => loadNews(selectedCategory, true)}
                disabled={loading}
                title="Haberleri Yenile"
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RefreshCw
                  className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
                />
                <span className="hidden sm:inline">Yenile</span>
              </button>
            )}
          </div>
        </div>

        {/* Kaynak Filtre Çubuğu (Dünyanın En İyi 10 İngilizce Haber Kaynağı) */}
        {!loading && !error && sourceCounts.length > 0 && (
          <div className="space-y-2 rounded-2xl border border-slate-200/70 bg-white/85 p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                <Globe2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>
                  {selectedCategory === 'bookmarks'
                    ? `${bookmarks.length} kayıtlı haber`
                    : `${sourceCounts.length} global kaynak aktif (${activeItems.length} haber)`}
                </span>
              </span>
              {selectedCategory !== 'bookmarks' && (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <Clock className="h-3 w-3" />
                  <span>
                    Her {refreshIntervalMinutes} dk otomatik güncellenir
                    {lastUpdatedAt
                      ? ` • Son: ${formatRelativeDateTr(lastUpdatedAt)}`
                      : ''}
                  </span>
                </span>
              )}
            </div>

            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedSource('ALL')}
                className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                  selectedSource === 'ALL'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                Tüm Kaynaklar ({activeItems.length})
              </button>

              {sourceCounts.map(([sourceName, count]) => {
                const active = selectedSource === sourceName;
                return (
                  <button
                    key={sourceName}
                    type="button"
                    onClick={() => setSelectedSource(sourceName)}
                    className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-slate-900 text-white shadow-sm dark:bg-blue-500'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    {sourceName}{' '}
                    <span
                      className={
                        active
                          ? 'text-slate-300 dark:text-blue-100'
                          : 'text-slate-400 dark:text-slate-500'
                      }
                    >
                      ({count})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Hata Durumu */}
      {error && selectedCategory !== 'bookmarks' && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => loadNews(selectedCategory, true)}
            className="shrink-0 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
          >
            Tekrar Dene
          </button>
        </div>
      )}

      {/* Yükleniyor İskeleti */}
      {loading && (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="animate-pulse overflow-hidden rounded-3xl border border-slate-200/70 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-3 h-40 w-full rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
              <div className="mb-2 h-4 w-28 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="mb-2 h-5 w-4/5 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-4 w-2/3 rounded bg-slate-100 dark:bg-slate-800/60" />
            </div>
          ))}
        </div>
      )}

      {/* Boş Sonuç (Sonra Oku veya Arama) */}
      {!loading && !error && feedItems.length === 0 && (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {selectedCategory === 'bookmarks'
              ? 'Henüz "Sonra Oku" listene eklediğin bir haber yok.'
              : 'Arama kriterlerine uygun haber bulunamadı.'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {selectedCategory === 'bookmarks'
              ? 'Beğendiğin haber kartlarının sağ üstündeki yer imi simgesine dokunarak listene ekleyebilirsin.'
              : 'Farklı bir kelime deneyebilir veya kaynak filtresini temizleyebilirsin.'}
          </p>
        </div>
      )}

      {/* Modern 3 Kolonlu Haber Akışı */}
      {!loading && !error && feedItems.length > 0 && (
        <section
          aria-label="Güncel Haberler"
          className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3"
        >
          {feedItems.map((item) => (
            <NewsCard key={item.id} item={item} />
          ))}
        </section>
      )}
    </div>
  );
}
