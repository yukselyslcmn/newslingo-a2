'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Clock,
  Sparkles,
} from 'lucide-react';
import { CefrLevel, NewsCategory, RawNewsItem } from '@/types';
import {
  BOOKMARKS_UPDATED_EVENT,
  getPreferredLevel,
  isArticleBookmarked,
  isArticleRead,
  LEVEL_UPDATED_EVENT,
  READ_HISTORY_UPDATED_EVENT,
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
      'bg-blue-50 text-blue-700 border-blue-200/70 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
  },
  technology: {
    label: 'Teknoloji',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200/70 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
  },
  science: {
    label: 'Bilim',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  },
  culture: {
    label: 'Kültür & Sanat',
    badgeClass:
      'bg-amber-50 text-amber-700 border-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  },
  sports: {
    label: 'Spor',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200/70 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
  },
  custom: {
    label: 'Özel Metin',
    badgeClass:
      'bg-violet-50 text-violet-700 border-violet-200/70 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30',
  },
};

export function formatRelativeDateTr(pubDate: string): string {
  const parsed = Date.parse(pubDate);
  if (Number.isNaN(parsed)) return 'Güncel';

  const diffMs = Date.now() - parsed;
  const diffMin = Math.floor(diffMs / 60000);

  if (diffMin < 1) return 'Az önce';
  if (diffMin < 60) return `${diffMin} dk önce`;

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} saat önce`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Dün';
  if (diffDays < 7) return `${diffDays} gün önce`;

  return new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(parsed));
}

interface NewsCardProps {
  item: RawNewsItem;
  featured?: boolean;
}

export default function NewsCard({ item, featured = false }: NewsCardProps) {
  const [imgError, setImgError] = useState(false);
  const [level, setLevel] = useState<CefrLevel>('A2');
  const [bookmarked, setBookmarked] = useState(false);
  const [read, setRead] = useState(false);

  useEffect(() => {
    const sync = () => {
      setLevel(getPreferredLevel());
      setBookmarked(isArticleBookmarked(item.id));
      setRead(isArticleRead(item.id));
    };
    sync();
    window.addEventListener(LEVEL_UPDATED_EVENT, sync);
    window.addEventListener(BOOKMARKS_UPDATED_EVENT, sync);
    window.addEventListener(READ_HISTORY_UPDATED_EVENT, sync);
    return () => {
      window.removeEventListener(LEVEL_UPDATED_EVENT, sync);
      window.removeEventListener(BOOKMARKS_UPDATED_EVENT, sync);
      window.removeEventListener(READ_HISTORY_UPDATED_EVENT, sync);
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

  return (
    <Link
      href={`/article/${item.id}`}
      onClick={handleCacheBeforeNavigate}
      className={`group relative flex flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-blue-300/90 hover:shadow-xl hover:shadow-blue-950/5 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500/50 ${
        featured ? 'md:col-span-2 md:flex-row' : ''
      } ${read ? 'ring-1 ring-emerald-500/30' : ''}`}
    >
      {showImage && (
        <div
          className={`relative shrink-0 overflow-hidden bg-slate-100 dark:bg-slate-800 ${
            featured
              ? 'aspect-[16/9] w-full md:aspect-auto md:w-2/5'
              : 'aspect-[16/10] w-full'
          }`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={item.imageUrl}
            alt={item.title}
            loading="lazy"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-slate-900/25 to-transparent" />
        </div>
      )}

      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          <div className="mb-2.5 flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-semibold ${categoryInfo.badgeClass}`}
              >
                {categoryInfo.label}
              </span>
              {read && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Okundu
                </span>
              )}
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                {item.source}
              </span>
              <span className="text-slate-300 dark:text-slate-600">•</span>
              <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                <Clock className="h-3 w-3" />
                {formatRelativeDateTr(item.pubDate)}
              </span>
            </div>

            <button
              type="button"
              onClick={handleToggleBookmark}
              aria-label={bookmarked ? 'Yer iminden çıkar' : 'Sonra oku olarak kaydet'}
              title={bookmarked ? 'Kaydedilenlerden çıkar' : 'Sonra Oku'}
              className={`shrink-0 rounded-xl p-1.5 transition-colors ${
                bookmarked
                  ? 'bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300'
                  : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Bookmark
                className={`h-4 w-4 ${bookmarked ? 'fill-current' : ''}`}
              />
            </button>
          </div>

          <h2 className="text-base font-extrabold leading-snug tracking-tight text-slate-900 transition-colors group-hover:text-blue-600 sm:text-[17px] dark:text-white dark:group-hover:text-blue-400">
            {item.title}
          </h2>

          {item.snippet && (
            <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {item.snippet}
            </p>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400">
            <Sparkles className="h-3.5 w-3.5" />
            {level} Seviyesinde Oku & Dinle
          </span>
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-all group-hover:translate-x-0.5 group-hover:bg-blue-600 group-hover:text-white dark:bg-slate-800 dark:text-slate-300">
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}
