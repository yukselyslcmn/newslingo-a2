'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  BookMarked,
  BookOpen,
  Bot,
  Briefcase,
  CheckCircle2,
  Circle,
  Compass,
  Cpu,
  FilePlus2,
  Film,
  Flame,
  FlaskConical,
  Globe2,
  GraduationCap,
  HeartPulse,
  Keyboard,
  Landmark,
  Leaf,
  Mic,
  Palette,
  PenLine,
  Plane,
  RefreshCw,
  Search,
  Trophy,
  X,
} from 'lucide-react';
import {
  ArticleReadingProgress,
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
  getArticleReadingProgress,
  getBookmarkedArticles,
  getDailyProgress,
  getDueWords,
  getLastInProgressArticle,
  getPreferredLevel,
  getSavedWords,
  getStreakData,
  getTodayDateKey,
  isArticleBookmarked,
  LEVEL_UPDATED_EVENT,
  READING_PROGRESS_UPDATED_EVENT,
  ROUTINE_UPDATED_EVENT,
  saveRawNewsItems,
  toggleBookmarkArticle,
  VOCAB_UPDATED_EVENT,
} from '@/lib/storage';

type HomeCategoryTab = Exclude<NewsCategory, 'custom'> | 'bookmarks';

const CATEGORIES: Array<{
  id: Exclude<NewsCategory, 'custom'>;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'general', label: 'Genel', icon: Compass },
  { id: 'business', label: 'Ekonomi & İş', icon: Briefcase },
  { id: 'health', label: 'Sağlık', icon: HeartPulse },
  { id: 'ai', label: 'Yapay Zeka', icon: Bot },
  { id: 'technology', label: 'Teknoloji', icon: Cpu },
  { id: 'science', label: 'Bilim', icon: FlaskConical },
  { id: 'climate', label: 'İklim & Doğa', icon: Leaf },
  { id: 'travel', label: 'Seyahat', icon: Plane },
  { id: 'entertainment', label: 'Sinema & Müzik', icon: Film },
  { id: 'culture', label: 'Kültür', icon: Palette },
  { id: 'education', label: 'Eğitim', icon: GraduationCap },
  { id: 'politics', label: 'Politika', icon: Landmark },
  { id: 'sports', label: 'Spor', icon: Trophy },
];

const ROUTINE_STEPS_META: Array<{
  key: RoutineStepKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'read', label: 'Haber Oku & Dinle', icon: BookOpen },
  { key: 'vocab', label: 'Kelime Kaydet', icon: BookMarked },
  { key: 'writing', label: 'Özet Yaz', icon: PenLine },
  { key: 'speaking', label: 'Konuşma Pratiği', icon: Mic },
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
  const [dailyProgressPct, setDailyProgressPct] = useState(0);
  const [dailyBookmarked, setDailyBookmarked] = useState(false);
  const [lastInProgress, setLastInProgress] = useState<{
    item: RawNewsItem;
    progress: ArticleReadingProgress;
  } | null>(null);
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
      setLastInProgress(getLastInProgressArticle());
    };

    syncLocalStats();
    window.addEventListener(VOCAB_UPDATED_EVENT, syncLocalStats);
    window.addEventListener(ROUTINE_UPDATED_EVENT, syncLocalStats);
    window.addEventListener(LEVEL_UPDATED_EVENT, syncLocalStats);
    window.addEventListener(BOOKMARKS_UPDATED_EVENT, syncLocalStats);
    window.addEventListener(READING_PROGRESS_UPDATED_EVENT, syncLocalStats);
    window.addEventListener('storage', syncLocalStats);
    return () => {
      window.removeEventListener(VOCAB_UPDATED_EVENT, syncLocalStats);
      window.removeEventListener(ROUTINE_UPDATED_EVENT, syncLocalStats);
      window.removeEventListener(LEVEL_UPDATED_EVENT, syncLocalStats);
      window.removeEventListener(BOOKMARKS_UPDATED_EVENT, syncLocalStats);
      window.removeEventListener(READING_PROGRESS_UPDATED_EVENT, syncLocalStats);
      window.removeEventListener('storage', syncLocalStats);
    };
  }, []);

  useEffect(() => {
    if (!dailyArticle) return;
    setDailyProgressPct(getArticleReadingProgress(dailyArticle.id));
    setDailyBookmarked(isArticleBookmarked(dailyArticle.id));
  }, [dailyArticle, bookmarks]);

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

  const showLeadCard =
    selectedCategory === 'general' &&
    selectedSource === 'ALL' &&
    !searchQuery.trim() &&
    Boolean(dailyArticle);

  const feedItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = activeItems;

    if (showLeadCard && dailyArticle) {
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
  }, [activeItems, dailyArticle, showLeadCard, selectedSource, searchQuery]);

  const { digestItems, gridItems } = useMemo(() => {
    if (selectedSource === 'ALL' && !searchQuery.trim() && feedItems.length > 5) {
      const withImg = feedItems.filter((item) => Boolean(item.imageUrl));
      const withoutImg = feedItems.filter((item) => !item.imageUrl);
      const topDigest = [...withImg.slice(0, 5)];
      if (topDigest.length < 5) {
        topDigest.push(...withoutImg.slice(0, 5 - topDigest.length));
      }
      const usedIds = new Set(topDigest.map((i) => i.id));
      const rest = feedItems.filter((i) => !usedIds.has(i.id));
      return { digestItems: topDigest, gridItems: rest };
    }
    return {
      digestItems: feedItems.slice(0, 5),
      gridItems: feedItems.slice(5),
    };
  }, [feedItems, selectedSource, searchQuery]);

  return (
    <div className="space-y-5">
      {/* 1. Üst Motivasyon & Sıradaki Adım Şeridi (Seçenek 8 + Ultimate) */}
      <section className="nl-card flex flex-col justify-between gap-3.5 p-4 sm:flex-row sm:items-center sm:px-5">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
            <span className="text-slate-800 dark:text-[#ECF2F5]">
              {completedStepsCount === 4
                ? 'Bugünkü 4 adımlı hedef tamamlandı!'
                : `Günlük Hedef: ${completedStepsCount} / 4 Adım (${level})`}
            </span>
            <span className="inline-flex items-center gap-1 text-orange-600 dark:text-orange-400">
              <Flame className="h-3.5 w-3.5 fill-current" />
              <span>{streak.currentStreak} Gün Seri</span>
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-[#2B373E]">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-500 dark:bg-teal-400"
              style={{ width: `${Math.max(6, progressPercent)}%` }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {dueWordCount > 0 ? (
            <Link
              href="/vocabulary"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-3.5 py-2 text-xs font-extrabold text-amber-800 transition-colors hover:bg-amber-500/25 dark:text-amber-300"
            >
              <BookMarked className="h-3.5 w-3.5" />
              <span>Sıradaki: {dueWordCount} SRS Tekrar</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : lastInProgress ? (
            <Link
              href={`/article/${lastInProgress.item.id}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 px-3.5 py-2 text-xs font-extrabold text-[#1A73E8] transition-colors hover:bg-blue-100 dark:bg-teal-500/15 dark:text-teal-300"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Devam Et (%{lastInProgress.progress.percent})</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : (
            <Link
              href="/custom"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-200 dark:bg-[#1F282D] dark:text-[#ECF2F5]"
            >
              <FilePlus2 className="h-3.5 w-3.5 text-[#1A73E8] dark:text-teal-400" />
              <span>YouTube / Metin Ekle</span>
            </Link>
          )}
        </div>
      </section>

      {/* 2. Kategori, Arama & 10 Global Kaynak Filtre Çubuğu (Seçenek 7 Google News) */}
      <section className="nl-card space-y-3 p-3.5 sm:px-5 sm:py-4">
        {/* Üst Satır: Konu Başlığı + Arama + Yenile */}
        <div className="flex flex-col justify-between gap-2.5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-[#93A5B1]">
              Haber Konuları
            </span>
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600 dark:bg-[#1F282D] dark:text-[#93A5B1]">
              {CATEGORIES.length} Kategori
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Haber veya konu ara..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-7 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:border-[#1A73E8] focus:bg-white focus:outline-none dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#ECF2F5] dark:focus:border-teal-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Aramayı temizle"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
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
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#ECF2F5]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                />
                <span className="hidden sm:inline">Yenile</span>
              </button>
            )}
          </div>
        </div>

        {/* Tüm 13 Kategori + Sonra Oku (PC ve Mobilde Tamamı Tek Bakışta Görünür) */}
        <div
          role="tablist"
          aria-label="Haber Kategorileri"
          className="flex flex-wrap items-center gap-1.5"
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
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition-all sm:px-3 sm:text-xs ${
                  active
                    ? 'border-[#1A73E8] bg-[#1A73E8] text-white shadow-sm dark:border-teal-500 dark:bg-teal-500 dark:text-slate-950'
                    : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:border-slate-300 hover:bg-white hover:text-slate-950 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#ECF2F5] dark:hover:border-teal-500/40'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{cat.label}</span>
              </button>
            );
          })}

          <button
            role="tab"
            aria-selected={selectedCategory === 'bookmarks'}
            type="button"
            onClick={() => setSelectedCategory('bookmarks')}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition-all sm:px-3 sm:text-xs ${
              selectedCategory === 'bookmarks'
                ? 'border-amber-500 bg-amber-500 text-slate-950 shadow-sm'
                : 'border-amber-200/80 bg-amber-50/70 text-amber-800 hover:border-amber-300 hover:bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300'
            }`}
          >
            <Bookmark
              className={`h-3.5 w-3.5 shrink-0 ${
                selectedCategory === 'bookmarks' ? 'fill-current' : ''
              }`}
            />
            <span>Sonra Oku ({bookmarks.length})</span>
          </button>
        </div>

        {/* 10 Global Kaynak Tek Tık Filtre Şeridi */}
        {!loading && !error && sourceCounts.length > 0 && (
          <div className="space-y-2 border-t border-slate-100 pt-2.5 dark:border-[#2B373E]">
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 md:flex-wrap md:overflow-visible">
              <button
                type="button"
                onClick={() => setSelectedSource('ALL')}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold transition-colors ${
                  selectedSource === 'ALL'
                    ? 'bg-[#1A73E8] text-white dark:bg-teal-500 dark:text-slate-950'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#93A5B1]'
                }`}
              >
                Tümü ({activeItems.length})
              </button>

              {sourceCounts.map(([sourceName, count]) => {
                const active = selectedSource === sourceName;
                return (
                  <button
                    key={sourceName}
                    type="button"
                    onClick={() => setSelectedSource(sourceName)}
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#0F1D36] text-white dark:bg-teal-500 dark:text-slate-950'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#ECF2F5]'
                    }`}
                  >
                    {sourceName}{' '}
                    <span className="font-mono text-[10px] opacity-70">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedCategory !== 'bookmarks' && (
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-400 dark:text-[#93A5B1]">
                <span className="inline-flex items-center gap-1">
                  <Globe2 className="h-3 w-3 text-[#1A73E8] dark:text-teal-400" />
                  <span>
                    {sourceCounts.length} kaynak aktif · {activeItems.length}{' '}
                    haber
                  </span>
                </span>
                <span>
                  Otomatik yenileme: {refreshIntervalMinutes} dk
                  {lastUpdatedAt
                    ? ` · Son: ${formatRelativeDateTr(lastUpdatedAt)}`
                    : ''}
                </span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. Günlük 2 Dakikalık Sesli Haber Bülteni */}
      <DailyBriefingPlayer level={level} />

      {/* Hata Durumu */}
      {error && selectedCategory !== 'bookmarks' && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => loadNews(selectedCategory, true)}
            className="shrink-0 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
          >
            Tekrar Dene
          </button>
        </div>
      )}

      {/* 4. Ana 12 Sütunlu Editoryal Portal + Sağ Sabit Çalışma Paneli */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Sol 8 Sütun: Manşet + Günün Özetleri + Diğer Haberler */}
        <div className="space-y-5 lg:col-span-8">
          {loading ? (
            <div className="space-y-4">
              <div className="nl-card h-64 animate-pulse p-5" />
              <div className="nl-card space-y-3 p-5">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-16 animate-pulse rounded-xl bg-slate-100 dark:bg-[#1F282D]"
                  />
                ))}
              </div>
            </div>
          ) : (
            <>
              {/* Manşet Kapak Haberi (Seçenek 5 + 8 + 9) */}
              {showLeadCard && dailyArticle && (
                <article className="nl-card overflow-hidden">
                  <Link
                    href={`/article/${dailyArticle.id}`}
                    onClick={() => saveRawNewsItems([dailyArticle])}
                    className="group grid grid-cols-1 sm:grid-cols-12"
                  >
                    {dailyArticle.imageUrl && !dailyImgError && (
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100 sm:col-span-5 sm:aspect-auto dark:bg-[#1F282D]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={dailyArticle.imageUrl}
                          alt={dailyArticle.title}
                          onError={() => setDailyImgError(true)}
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      </div>
                    )}

                    <div
                      className={`flex flex-col justify-between p-5 ${
                        dailyArticle.imageUrl && !dailyImgError
                          ? 'sm:col-span-7'
                          : 'sm:col-span-12'
                      }`}
                    >
                      <div>
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                            <span className="rounded bg-[#C8102E] px-2 py-0.5 font-sans text-[10px] font-extrabold uppercase tracking-wider text-white">
                              Günün Manşeti
                            </span>
                            <span className="font-bold text-slate-800 dark:text-[#ECF2F5]">
                              {dailyArticle.source}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="font-bold text-[#1A73E8] dark:text-teal-400">
                              {level}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-500 dark:text-[#93A5B1]">
                              {formatRelativeDateTr(dailyArticle.pubDate)}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setDailyBookmarked(
                                toggleBookmarkArticle(dailyArticle)
                              );
                            }}
                            aria-label="Sonra Oku"
                            className={`rounded-lg p-1.5 transition-colors ${
                              dailyBookmarked
                                ? 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300'
                                : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1F282D]'
                            }`}
                          >
                            <Bookmark
                              className={`h-4 w-4 ${
                                dailyBookmarked ? 'fill-current' : ''
                              }`}
                            />
                          </button>
                        </div>

                        <h1 className="font-editorial text-xl font-bold leading-snug text-slate-900 transition-colors group-hover:text-[#1A73E8] sm:text-2xl dark:text-[#ECF2F5] dark:group-hover:text-teal-300">
                          {dailyArticle.title}
                        </h1>

                        {dailyArticle.snippet && (
                          <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-[#93A5B1]">
                            {dailyArticle.snippet}
                          </p>
                        )}
                      </div>

                      <div className="mt-4 space-y-2.5 pt-2">
                        {dailyProgressPct >= 10 && dailyProgressPct < 95 && (
                          <div className="space-y-1">
                            <div className="flex justify-between font-mono text-[10px] font-bold text-[#1A73E8] dark:text-teal-400">
                              <span>Okuma İlerlemesi</span>
                              <span>%{dailyProgressPct}</span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#2B373E]">
                              <div
                                className="h-full rounded-full bg-[#1A73E8] dark:bg-teal-400"
                                style={{ width: `${dailyProgressPct}%` }}
                              />
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#1A73E8] px-4 py-2 text-xs font-bold text-white shadow-sm transition-colors group-hover:bg-blue-700 dark:bg-teal-500 dark:text-slate-950">
                            <span>
                              {dailyProgressPct >= 10 && dailyProgressPct < 95
                                ? 'Kaldığın Yerden Devam Et'
                                : `${level} Pratiğine Başla`}
                            </span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </div>
                    </div>
                  </Link>
                </article>
              )}

              {/* Boş Sonuç */}
              {!error && feedItems.length === 0 && !showLeadCard && (
                <div className="nl-card p-8 text-center">
                  <p className="text-sm font-bold text-slate-800 dark:text-[#ECF2F5]">
                    {selectedCategory === 'bookmarks'
                      ? 'Henüz "Sonra Oku" listene eklediğin bir haber yok.'
                      : 'Arama kriterlerine uygun haber bulunamadı.'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-[#93A5B1]">
                    {selectedCategory === 'bookmarks'
                      ? 'Haber kartlarındaki yer imi simgesine basarak daha sonra okumak üzere saklayabilirsin.'
                      : 'Farklı bir kelime dene veya kaynak filtresini Tümü yap.'}
                  </p>
                </div>
              )}

              {/* Günün Özetleri — Google News Kompakt Liste Kutusu (İlk 5 Haber) */}
              {!error && digestItems.length > 0 && (
                <section className="nl-card p-4 sm:p-5">
                  <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-[#2B373E]">
                    <h2 className="text-sm font-extrabold tracking-tight text-slate-900 sm:text-base dark:text-[#ECF2F5]">
                      {selectedCategory === 'bookmarks'
                        ? 'Sonra Oku Listen'
                        : 'Günün Özetleri'}
                    </h2>
                    <span className="font-mono text-[11px] text-slate-400 dark:text-[#93A5B1]">
                      {feedItems.length} haber · {level}
                    </span>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-[#2B373E]">
                    {digestItems.map((item) => (
                      <NewsCard key={item.id} item={item} variant="digest" />
                    ))}
                  </div>
                </section>
              )}

              {/* Kalan Haberler — Dengeli 2 Sütunlu Kart Izgarası */}
              {!error && gridItems.length > 0 && (
                <section
                  aria-label="Daha Fazla Haber"
                  className="grid grid-cols-1 gap-4 sm:grid-cols-2"
                >
                  {gridItems.map((item) => (
                    <NewsCard key={item.id} item={item} variant="card" />
                  ))}
                </section>
              )}
            </>
          )}
        </div>

        {/* Sağ 4 Sütun: Masaüstü Çalışma Kenar Çubuğu (Rutin, Yer İmleri, Kısayollar) */}
        <aside className="space-y-4 lg:col-span-4">
          {/* Günlük 4 Adım Rutini */}
          <div className="nl-card p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-[#ECF2F5]">
                Günlük 4 Adım Rutini
              </h2>
              <span className="font-mono text-xs font-bold text-emerald-600 dark:text-teal-400">
                {completedStepsCount}/4
              </span>
            </div>

            <div className="mt-3 space-y-2">
              {ROUTINE_STEPS_META.map((step) => {
                const done = dailyProgress.steps[step.key];
                const StepIcon = step.icon;
                return (
                  <div
                    key={step.key}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold ${
                      done
                        ? 'border-emerald-200 bg-emerald-50/80 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'border-slate-200/80 bg-slate-50 text-slate-600 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#93A5B1]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <StepIcon className="h-3.5 w-3.5 opacity-80" />
                      <span>{step.label}</span>
                    </span>
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Circle className="h-4 w-4 text-slate-300 dark:text-[#2B373E]" />
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 dark:border-[#2B373E]">
              <Link
                href="/vocabulary"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-200 dark:bg-[#1F282D] dark:text-[#ECF2F5]"
              >
                <BookMarked className="h-3.5 w-3.5 text-[#1A73E8] dark:text-teal-400" />
                <span>{savedWordCount} Kelime</span>
              </Link>
              <Link
                href="/stats"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-200 dark:bg-[#1F282D] dark:text-[#ECF2F5]"
              >
                <span>İstatistikler →</span>
              </Link>
            </div>
          </div>

          {/* Sonra Oku Hızlı Listesi */}
          <div className="nl-card p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-[#ECF2F5]">
                Sonra Oku ({bookmarks.length})
              </h2>
              {bookmarks.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory('bookmarks')}
                  className="text-xs font-bold text-[#1A73E8] hover:underline dark:text-teal-400"
                >
                  Tümünü Gör
                </button>
              )}
            </div>

            {bookmarks.length === 0 ? (
              <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-[#93A5B1]">
                Daha sonra çalışmak istediğin haberlerin yer imi simgesine
                dokunarak buraya ekleyebilirsin.
              </p>
            ) : (
              <div className="mt-2.5 divide-y divide-slate-100 dark:divide-[#2B373E]">
                {bookmarks.slice(0, 4).map((b) => (
                  <Link
                    key={b.id}
                    href={`/article/${b.id}`}
                    className="block py-2 text-xs font-semibold text-slate-700 hover:text-[#1A73E8] dark:text-[#ECF2F5] dark:hover:text-teal-300"
                  >
                    <div className="line-clamp-2 leading-snug">{b.title}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-slate-400 dark:text-[#93A5B1]">
                      {b.source}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* PC Kısayolları (Seçenek 2 Swiss Minimalist) */}
          <div className="nl-card hidden p-4 lg:block sm:p-5">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800 dark:text-[#ECF2F5]">
              <Keyboard className="h-3.5 w-3.5 text-[#1A73E8] dark:text-teal-400" />
              <span>Hızlı Klavye Kısayolları</span>
            </div>
            <div className="mt-2.5 space-y-1.5 text-xs text-slate-600 dark:text-[#93A5B1]">
              <div className="flex items-center justify-between">
                <span>Hızlı Arama</span>
                <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-bold dark:border-[#2B373E] dark:bg-[#1F282D]">
                  Ctrl + K
                </kbd>
              </div>
              <div className="flex items-center justify-between">
                <span>Dinle / Duraklat (Okuyucu)</span>
                <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-bold dark:border-[#2B373E] dark:bg-[#1F282D]">
                  Space
                </kbd>
              </div>
              <div className="flex items-center justify-between">
                <span>Geri / İleri Sar (Okuyucu)</span>
                <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-bold dark:border-[#2B373E] dark:bg-[#1F282D]">
                  ← / →
                </kbd>
              </div>
              <div className="flex items-center justify-between">
                <span>Paralel EN|TR &amp; Odak</span>
                <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-bold dark:border-[#2B373E] dark:bg-[#1F282D]">
                  T / F
                </kbd>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
