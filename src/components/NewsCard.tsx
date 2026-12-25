'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { CefrLevel, NewsCategory, RawNewsItem } from '@/types';
import {
  BOOKMARKS_UPDATED_EVENT,
  getArticleReadingProgress,
  getPreferredLevel,
  isArticleBookmarked,
  isArticleRead,
  LEVEL_UPDATED_EVENT,
  READ_HISTORY_UPDATED_EVENT,
  READING_PROGRESS_UPDATED_EVENT,
  saveRawNewsItems,
  toggleBookmarkArticle,
} from '@/lib/storage';

export const CATEGORY_META: Record<
  NewsCategory,
  { label: string; badgeClass: string }
> = {
  general: {
    label: 'Genel',
    badgeClass:
      'bg-blue-50 text-blue-700 border-blue-200/80 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
  },
  business: {
    label: 'Ekonomi & İş',
    badgeClass:
      'bg-emerald-50 text-emerald-800 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  },
  health: {
    label: 'Sağlık & Yaşam',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
  },
  ai: {
    label: 'Yapay Zeka',
    badgeClass:
      'bg-cyan-50 text-cyan-800 border-cyan-200/80 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30',
  },
  technology: {
    label: 'Teknoloji',
    badgeClass:
      'bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
  },
  science: {
    label: 'Bilim',
    badgeClass:
      'bg-teal-50 text-teal-700 border-teal-200/80 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30',
  },
  climate: {
    label: 'İklim & Doğa',
    badgeClass:
      'bg-lime-50 text-lime-800 border-lime-200/80 dark:bg-lime-500/15 dark:text-lime-300 dark:border-lime-500/30',
  },
  travel: {
    label: 'Seyahat',
    badgeClass:
      'bg-orange-50 text-orange-800 border-orange-200/80 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30',
  },
  entertainment: {
    label: 'Sinema & Müzik',
    badgeClass:
      'bg-pink-50 text-pink-700 border-pink-200/80 dark:bg-pink-500/15 dark:text-pink-300 dark:border-pink-500/30',
  },
  culture: {
    label: 'Kültür',
    badgeClass:
      'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  },
  education: {
    label: 'Eğitim',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
  },
  politics: {
    label: 'Politika',
    badgeClass:
      'bg-slate-100 text-slate-800 border-slate-300/80 dark:bg-slate-500/20 dark:text-slate-200 dark:border-slate-500/40',
  },
  sports: {
    label: 'Spor',
    badgeClass:
      'bg-red-50 text-red-700 border-red-200/80 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30',
  },
  custom: {
    label: 'Özel İçerik',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-[#1F282D] dark:text-[#ECF2F5] dark:border-[#2B373E]',
  },
};

export function formatRelativeDateTr(pubDate: string): string {
  const parsed = Date.parse(pubDate);
  if (Number.isNaN(parsed)) return 'Güncel';

  const diffMs = Date.now() - parsed;
  const diffMin = Math.floor(diffMs / 60000);

  if (diffMin < 1) return 'Az önce';
  if (diffMin < 60) return `${diffMin} dk`;

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} sa`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Dün';
  if (diffDays < 7) return `${diffDays} gün`;

  return new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(parsed));
}

const SOURCE_BRAND_META: Record<
  string,
  { monogram: string; bgClass: string; accentClass: string }
> = {
  'BBC News': {
    monogram: 'BBC',
    bgClass: 'bg-[#991B1B] dark:bg-[#7F1D1D]',
    accentClass: 'text-rose-200',
  },
  'The New York Times': {
    monogram: 'NYT',
    bgClass: 'bg-[#111827] dark:bg-[#0B1218]',
    accentClass: 'text-slate-300',
  },
  CNN: {
    monogram: 'CNN',
    bgClass: 'bg-[#B91C1C] dark:bg-[#991B1B]',
    accentClass: 'text-red-200',
  },
  Reuters: {
    monogram: 'REUTERS',
    bgClass: 'bg-[#C2410C] dark:bg-[#9A3412]',
    accentClass: 'text-orange-200',
  },
  'Associated Press (AP)': {
    monogram: 'AP',
    bgClass: 'bg-[#1E293B] dark:bg-[#1E293B]',
    accentClass: 'text-sky-200',
  },
  'Al Jazeera English': {
    monogram: 'AJ',
    bgClass: 'bg-[#A16207] dark:bg-[#854D0E]',
    accentClass: 'text-amber-200',
  },
  'The Guardian': {
    monogram: 'GUARDIAN',
    bgClass: 'bg-[#052962] dark:bg-[#0A2540]',
    accentClass: 'text-sky-200',
  },
  'NPR News': {
    monogram: 'NPR',
    bgClass: 'bg-[#1D4ED8] dark:bg-[#1E3A8A]',
    accentClass: 'text-blue-200',
  },
  'CBS News': {
    monogram: 'CBS',
    bgClass: 'bg-[#0369A1] dark:bg-[#0C4A6E]',
    accentClass: 'text-sky-200',
  },
  'Sky News': {
    monogram: 'SKY',
    bgClass: 'bg-[#0F1D36] dark:bg-[#0B1218]',
    accentClass: 'text-red-300',
  },
};

function SourceBrandThumbnail({
  source,
  categoryLabel,
  compact = true,
}: {
  source: string;
  categoryLabel: string;
  compact?: boolean;
}) {
  const brand = SOURCE_BRAND_META[source] || {
    monogram: source.slice(0, 4).toUpperCase(),
    bgClass: 'bg-[#0F1D36] dark:bg-[#1F282D]',
    accentClass: 'text-slate-300',
  };

  return (
    <div
      aria-hidden="true"
      className={`flex h-full w-full flex-col items-center justify-center px-2 text-center text-white select-none ${brand.bgClass}`}
    >
      <span
        className={`font-editorial font-bold tracking-tight text-white ${
          brand.monogram.length > 4
            ? compact
              ? 'text-xs sm:text-sm'
              : 'text-lg'
            : compact
            ? 'text-lg sm:text-xl'
            : 'text-2xl'
        }`}
      >
        {brand.monogram}
      </span>
      <span
        className={`mt-0.5 truncate max-w-full font-mono uppercase tracking-wider ${
          compact ? 'text-[9px]' : 'text-[10px]'
        } ${brand.accentClass}`}
      >
        {categoryLabel}
      </span>
    </div>
  );
}

interface NewsCardProps {
  item: RawNewsItem;
  variant?: 'card' | 'digest';
}

export default function NewsCard({ item, variant = 'card' }: NewsCardProps) {
  const [imgError, setImgError] = useState(false);
  const [level, setLevel] = useState<CefrLevel>('A2');
  const [bookmarked, setBookmarked] = useState(false);
  const [read, setRead] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const sync = () => {
      setLevel(getPreferredLevel());
      setBookmarked(isArticleBookmarked(item.id));
      setRead(isArticleRead(item.id));
      setProgress(getArticleReadingProgress(item.id));
    };
    sync();
    window.addEventListener(LEVEL_UPDATED_EVENT, sync);
    window.addEventListener(BOOKMARKS_UPDATED_EVENT, sync);
    window.addEventListener(READ_HISTORY_UPDATED_EVENT, sync);
    window.addEventListener(READING_PROGRESS_UPDATED_EVENT, sync);
    return () => {
      window.removeEventListener(LEVEL_UPDATED_EVENT, sync);
      window.removeEventListener(BOOKMARKS_UPDATED_EVENT, sync);
      window.removeEventListener(READ_HISTORY_UPDATED_EVENT, sync);
      window.removeEventListener(READING_PROGRESS_UPDATED_EVENT, sync);
    };
  }, [item.id]);

  const categoryInfo = CATEGORY_META[item.category] || CATEGORY_META.general;
  const showImage =
    Boolean(item.imageUrl) &&
    /^https?:\/\//i.test(item.imageUrl || '') &&
    !imgError;

  const handleCacheBeforeNavigate = () => {
    saveRawNewsItems([item]);
  };

  const handleToggleBookmark = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setBookmarked(toggleBookmarkArticle(item));
  };

  const isInProgress = !read && progress >= 10 && progress < 95;

  // Seçenek 7: Google News kompakt yatay "Günün Özetleri" satırı
  if (variant === 'digest') {
    return (
      <Link
        href={`/article/${item.id}`}
        onClick={handleCacheBeforeNavigate}
        className="group flex items-start justify-between gap-3.5 py-3.5 transition-colors first:pt-1 last:pb-1 hover:bg-slate-50/70 sm:px-2 sm:rounded-xl dark:hover:bg-[#1F282D]/60"
      >
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-500 dark:text-[#93A5B1]">
            <span className="font-bold text-slate-800 dark:text-[#ECF2F5]">
              {item.source}
            </span>
            <span>·</span>
            <span className="font-bold text-[#1A73E8] dark:text-teal-400">
              {level}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-0.5">
              <Clock className="h-3 w-3" />
              {formatRelativeDateTr(item.pubDate)}
            </span>
            {isInProgress && (
              <span className="rounded bg-blue-50 px-1.5 py-0.5 font-sans text-[10px] font-bold text-[#1A73E8] dark:bg-teal-500/15 dark:text-teal-300">
                %{progress}
              </span>
            )}
          </div>

          <h3 className="font-editorial text-[16px] font-bold leading-snug text-slate-900 transition-colors group-hover:text-[#1A73E8] sm:text-[17px] dark:text-[#ECF2F5] dark:group-hover:text-teal-300">
            {item.title}
          </h3>

          {item.snippet && (
            <p className="line-clamp-1 text-xs text-slate-500 sm:text-[13px] dark:text-[#93A5B1]">
              {item.snippet}
            </p>
          )}

          <div className="flex items-center gap-2 pt-0.5">
            {read ? (
              <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Okundu
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-lg bg-[#1A73E8] px-2.5 py-1 text-[11px] font-bold text-white transition-colors group-hover:bg-blue-700 dark:bg-teal-500 dark:text-slate-950">
                <span>{isInProgress ? 'Devam Et' : `${level} Başla`}</span>
                <ArrowRight className="h-3 w-3" />
              </span>
            )}

            <button
              type="button"
              onClick={handleToggleBookmark}
              aria-label={bookmarked ? 'Kaydedilenlerden çıkar' : 'Sonra Oku'}
              className={`rounded-lg p-1.5 transition-colors ${
                bookmarked
                  ? 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300'
                  : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1F282D] dark:hover:text-white'
              }`}
            >
              <Bookmark
                className={`h-3.5 w-3.5 ${bookmarked ? 'fill-current' : ''}`}
              />
            </button>
          </div>
        </div>

        <div className="h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-100 sm:h-24 sm:w-28 dark:bg-[#1F282D]">
          {showImage ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={item.imageUrl}
              alt={item.title}
              loading="lazy"
              onError={() => setImgError(true)}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <SourceBrandThumbnail
              source={item.source}
              categoryLabel={categoryInfo.label}
              compact
            />
          )}
        </div>
      </Link>
    );
  }

  // Standart 7+5+8 Kart Görünümü (Grid için)
  return (
    <Link
      href={`/article/${item.id}`}
      onClick={handleCacheBeforeNavigate}
      className={`nl-card group relative flex flex-col overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-400/70 hover:shadow-md dark:hover:border-teal-500/50 ${
        read ? 'ring-1 ring-emerald-500/30' : ''
      }`}
    >
      <div
        className={`relative w-full shrink-0 overflow-hidden bg-slate-100 dark:bg-[#1F282D] ${
          showImage ? 'aspect-[16/9]' : 'h-24'
        }`}
      >
        {showImage ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={item.imageUrl}
            alt={item.title}
            loading="lazy"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <SourceBrandThumbnail
            source={item.source}
            categoryLabel={categoryInfo.label}
            compact={false}
          />
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <div className="mb-2 flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-500 dark:text-[#93A5B1]">
              <span
                className={`rounded-md border px-2 py-0.5 font-sans text-[10px] font-bold ${categoryInfo.badgeClass}`}
              >
                {categoryInfo.label}
              </span>
              <span className="font-bold text-slate-700 dark:text-[#ECF2F5]">
                {item.source}
              </span>
              <span>·</span>
              <span>{formatRelativeDateTr(item.pubDate)}</span>
            </div>

            <button
              type="button"
              onClick={handleToggleBookmark}
              aria-label={bookmarked ? 'Yer iminden çıkar' : 'Sonra Oku'}
              className={`shrink-0 rounded-lg p-1.5 transition-colors ${
                bookmarked
                  ? 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300'
                  : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1F282D] dark:hover:text-white'
              }`}
            >
              <Bookmark
                className={`h-4 w-4 ${bookmarked ? 'fill-current' : ''}`}
              />
            </button>
          </div>

          <h2 className="font-editorial text-base font-bold leading-snug text-slate-900 transition-colors group-hover:text-[#1A73E8] sm:text-[17px] dark:text-[#ECF2F5] dark:group-hover:text-teal-300">
            {item.title}
          </h2>

          {item.snippet && (
            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600 sm:text-[13px] dark:text-[#93A5B1]">
              {item.snippet}
            </p>
          )}
        </div>

        <div className="mt-3.5 space-y-2 border-t border-slate-100 pt-3 dark:border-[#2B373E]">
          {isInProgress && (
            <div className="space-y-1">
              <div className="flex justify-between font-mono text-[10px] font-bold text-[#1A73E8] dark:text-teal-400">
                <span>Okuma İlerlemesi</span>
                <span>%{progress}</span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#2B373E]">
                <div
                  className="h-full rounded-full bg-[#1A73E8] dark:bg-teal-400"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            {read ? (
              <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Okundu
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A73E8] px-3 py-1.5 text-xs font-bold text-white transition-colors group-hover:bg-blue-700 dark:bg-teal-500 dark:text-slate-950">
                <span>{isInProgress ? 'Devam Et' : `${level} Başla`}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            )}
            <span className="font-mono text-[11px] text-slate-400 dark:text-[#93A5B1]">
              {level}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
