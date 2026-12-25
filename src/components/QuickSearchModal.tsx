'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BarChart3,
  BookMarked,
  FilePlus2,
  Newspaper,
  Search,
  X,
} from 'lucide-react';
import { RawNewsItem, SavedWord } from '@/types';
import { getAllRawNewsItems, getSavedWords } from '@/lib/storage';

interface QuickSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface SearchHit {
  id: string;
  kind: 'news' | 'word' | 'page';
  title: string;
  subtitle: string;
  href: string;
}

const QUICK_PAGES: SearchHit[] = [
  {
    id: 'page-home',
    kind: 'page',
    title: 'Ana Sayfa — 10 Global Haber Kaynağı',
    subtitle: 'BBC, NYT, CNN, Reuters, AP, Al Jazeera, Guardian...',
    href: '/',
  },
  {
    id: 'page-custom',
    kind: 'page',
    title: 'Özel Metin & YouTube Videosu Ekle',
    subtitle: 'YouTube altyazısı veya kendi metnini A1–C2 dersine çevir',
    href: '/custom',
  },
  {
    id: 'page-vocab',
    kind: 'page',
    title: 'Kelime Defteri & SRS Flashcard',
    subtitle: 'Aralıklı tekrar kartları, Anki CSV ve yazdırma',
    href: '/vocabulary',
  },
  {
    id: 'page-stats',
    kind: 'page',
    title: 'İstatistikler & Kişisel Hata Defteri',
    subtitle: 'Haftalık gelişim, A1–C2 dağılımı ve hata kayıtları',
    href: '/stats',
  },
];

export default function QuickSearchModal({
  isOpen,
  onClose,
}: QuickSearchModalProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [articles, setArticles] = useState<RawNewsItem[]>([]);
  const [words, setWords] = useState<SavedWord[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    setArticles(getAllRawNewsItems());
    setWords(getSavedWords());
    setQuery('');
    setSelectedIdx(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  const results = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    const newsHits: SearchHit[] = articles
      .filter(
        (a) =>
          !q ||
          a.title.toLowerCase().includes(q) ||
          a.source.toLowerCase().includes(q) ||
          (a.snippet || '').toLowerCase().includes(q)
      )
      .slice(0, q ? 8 : 5)
      .map((a) => ({
        id: `news-${a.id}`,
        kind: 'news',
        title: a.title,
        subtitle: `${a.source}${a.isCustom ? ' • Özel İçerik' : ''}`,
        href: `/article/${a.id}`,
      }));

    const wordHits: SearchHit[] = words
      .filter(
        (w) =>
          !q ||
          w.word.toLowerCase().includes(q) ||
          w.translationTr.toLowerCase().includes(q)
      )
      .slice(0, q ? 6 : 3)
      .map((w) => ({
        id: `word-${w.id}`,
        kind: 'word',
        title: `${w.word} — ${w.translationTr}`,
        subtitle: w.contextSentence
          ? w.contextSentence.slice(0, 75)
          : 'Kelime Defteri (SRS)',
        href: '/vocabulary',
      }));

    const pageHits = QUICK_PAGES.filter(
      (p) =>
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q)
    );

    return q ? [...newsHits, ...wordHits, ...pageHits] : [...pageHits, ...newsHits, ...wordHits];
  }, [query, articles, words]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((i) => Math.min(results.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && results[selectedIdx]) {
        e.preventDefault();
        router.push(results[selectedIdx].href);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, results, selectedIdx, router, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hızlı Arama"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 px-4 pt-16 backdrop-blur-sm sm:pt-24"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#2B373E] dark:bg-[#181F23]"
      >
        <div className="flex items-center gap-2.5 border-b border-slate-200 px-4 py-3 dark:border-[#2B373E]">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="10 kaynakta haber, kayıtlı kelime veya sayfa ara..."
            className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-[#ECF2F5] dark:placeholder:text-[#93A5B1]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Hızlı aramayı kapat"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#93A5B1]"
          >
            <span>ESC</span>
            <X className="h-3 w-3" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-slate-500 dark:text-[#93A5B1]">
              &ldquo;{query}&rdquo; için eşleşen haber veya kelime bulunamadı.
            </div>
          ) : (
            <div className="space-y-1">
              {results.map((hit, idx) => {
                const active = idx === selectedIdx;
                const Icon =
                  hit.kind === 'news'
                    ? Newspaper
                    : hit.kind === 'word'
                    ? BookMarked
                    : hit.href === '/custom'
                    ? FilePlus2
                    : hit.href === '/stats'
                    ? BarChart3
                    : Newspaper;

                return (
                  <button
                    key={hit.id}
                    type="button"
                    onMouseEnter={() => setSelectedIdx(idx)}
                    onClick={() => {
                      router.push(hit.href);
                      onClose();
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                      active
                        ? 'bg-blue-50 text-blue-950 dark:bg-teal-500/15 dark:text-[#ECF2F5]'
                        : 'text-slate-800 hover:bg-slate-50 dark:text-[#ECF2F5] dark:hover:bg-[#1F282D]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                          hit.kind === 'word'
                            ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                            : hit.kind === 'news'
                            ? 'bg-blue-100 text-blue-700 dark:bg-teal-500/20 dark:text-teal-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-[#1F282D] dark:text-[#93A5B1]'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold">
                          {hit.title}
                        </div>
                        <div className="truncate text-xs text-slate-500 dark:text-[#93A5B1]">
                          {hit.subtitle}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/80 px-4 py-2 font-mono text-[11px] text-slate-500 dark:border-[#2B373E] dark:bg-[#111618] dark:text-[#93A5B1]">
          <span>↑↓ Gezin · Enter Aç · Esc Kapat</span>
          <span>Ctrl+K</span>
        </div>
      </div>
    </div>
  );
}
