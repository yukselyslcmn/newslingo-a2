'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Clock, Sparkles } from 'lucide-react';
import { CefrLevel, NewsCategory, RawNewsItem } from '@/types';
import {
  getPreferredLevel,
  LEVEL_UPDATED_EVENT,
  saveRawNewsItems,
} from '@/lib/storage';

export const CATEGORY_META: Record<
  NewsCategory,
  { label: string; badgeClass: string }
> = {
  general: {
    label: 'Genel',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200/70',
  },
  technology: {
    label: 'Teknoloji',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200/70',
  },
  science: {
    label: 'Bilim',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
  },
  culture: {
    label: 'Kültür & Sanat',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200/70',
  },
  sports: {
    label: 'Spor',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200/70',
  },
  custom: {
    label: 'Özel Metin',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200/70',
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

  useEffect(() => {
    const sync = () => setLevel(getPreferredLevel());
    sync();
    window.addEventListener(LEVEL_UPDATED_EVENT, sync);
    return () => window.removeEventListener(LEVEL_UPDATED_EVENT, sync);
  }, []);

  const categoryInfo = CATEGORY_META[item.category] || CATEGORY_META.general;
  const showImage =
    Boolean(item.imageUrl) &&
    /^https?:\/\//i.test(item.imageUrl || '') &&
    !imgError;

  const handleCacheBeforeNavigate = () => {
    saveRawNewsItems([item]);
  };

  return (
    <Link
      href={`/article/${item.id}`}
      onClick={handleCacheBeforeNavigate}
      className={`group flex flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-blue-300/90 hover:shadow-xl hover:shadow-blue-950/5 ${
        featured ? 'md:col-span-2 md:flex-row' : ''
      }`}
    >
      {showImage && (
        <div
          className={`relative shrink-0 overflow-hidden bg-slate-100 ${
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
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-slate-900/20 to-transparent" />
        </div>
      )}

      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          <div className="mb-2.5 flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-semibold ${categoryInfo.badgeClass}`}
            >
              {categoryInfo.label}
            </span>
            <span className="font-semibold text-slate-600">{item.source}</span>
            <span className="text-slate-300">•</span>
            <span className="inline-flex items-center gap-1 text-slate-500">
              <Clock className="h-3 w-3" />
              {formatRelativeDateTr(item.pubDate)}
            </span>
          </div>

          <h2 className="text-base font-extrabold leading-snug tracking-tight text-slate-900 transition-colors group-hover:text-blue-600 sm:text-[17px]">
            {item.title}
          </h2>

          {item.snippet && (
            <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slate-600">
              {item.snippet}
            </p>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600">
            <Sparkles className="h-3.5 w-3.5" />
            {level} Seviyesinde Oku & Dinle
          </span>
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-all group-hover:translate-x-0.5 group-hover:bg-blue-600 group-hover:text-white">
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}
