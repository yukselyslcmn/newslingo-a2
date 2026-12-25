'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  Headphones,
  Mic,
  PenLine,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  CEFR_LEVEL_META,
  CEFR_LEVELS,
  CefrLevel,
  RawNewsItem,
  RoutineStepsState,
  SimplifiedArticle,
} from '@/types';
import {
  getArticleSteps,
  getCachedSimplifiedArticle,
  getPreferredLevel,
  getRawNewsItemById,
  LEVEL_UPDATED_EVENT,
  markArticleAsRead,
  markRoutineStepCompleted,
  ROUTINE_UPDATED_EVENT,
  saveRawNewsItems,
  setArticleReadingProgress,
  setCachedSimplifiedArticle,
  setPreferredLevel,
  VOCAB_UPDATED_EVENT,
} from '@/lib/storage';
import InteractiveReader from '@/components/InteractiveReader';
import ReadingQuiz from '@/components/ReadingQuiz';
import ListeningCloze from '@/components/ListeningCloze';
import WritingPractice from '@/components/WritingPractice';
import NewsChatTutor from '@/components/NewsChatTutor';
import SpeakingPractice from '@/components/SpeakingPractice';
import WordModal from '@/components/WordModal';
import { CATEGORY_META, formatRelativeDateTr } from '@/components/NewsCard';

type StudioTab = 'read' | 'practice' | 'write' | 'speak';

export default function ArticlePage() {
  const params = useParams<{ id: string }>();
  const articleId = typeof params?.id === 'string' ? params.id : '';

  const [level, setLevel] = useState<CefrLevel>('A2');
  const [levelInitialized, setLevelInitialized] = useState(false);
  const [activeTab, setActiveTab] = useState<StudioTab>('read');
  const [article, setArticle] = useState<SimplifiedArticle | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [scrollProgress, setScrollProgress] = useState<number>(12);
  const [steps, setSteps] = useState<RoutineStepsState>({
    read: false,
    vocab: false,
    writing: false,
    speaking: false,
  });

  const [selectedWord, setSelectedWord] = useState<{
    word: string;
    contextSentence: string;
  } | null>(null);

  useEffect(() => {
    setLevel(getPreferredLevel());
    setLevelInitialized(true);

    const onLevelEvent = () => {
      setLevel(getPreferredLevel());
    };
    window.addEventListener(LEVEL_UPDATED_EVENT, onLevelEvent);
    return () => window.removeEventListener(LEVEL_UPDATED_EVENT, onLevelEvent);
  }, []);

  const syncSteps = useCallback(() => {
    if (!articleId) return;
    setSteps(getArticleSteps(articleId));
  }, [articleId]);

  useEffect(() => {
    syncSteps();
    window.addEventListener(ROUTINE_UPDATED_EVENT, syncSteps);
    window.addEventListener(VOCAB_UPDATED_EVENT, syncSteps);
    return () => {
      window.removeEventListener(ROUTINE_UPDATED_EVENT, syncSteps);
      window.removeEventListener(VOCAB_UPDATED_EVENT, syncSteps);
    };
  }, [syncSteps]);

  // Okuma ilerleme çubuğu takibi (#9)
  useEffect(() => {
    if (!article || loading) return;
    setArticleReadingProgress(article.id, 15, level);

    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const doc = document.documentElement;
        const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
        const rawPct = Math.round((window.scrollY / maxScroll) * 100);
        const pct = Math.min(100, Math.max(12, rawPct));
        setScrollProgress(pct);
        setArticleReadingProgress(article.id, pct, level);
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [article, loading, level]);

  useEffect(() => {
    if (!article || loading) return;
    const timer = window.setTimeout(() => {
      markArticleAsRead(article.id, level);
      markRoutineStepCompleted('read', article.id);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [article, loading, level]);

  const loadAndSimplify = useCallback(
    async (targetLevel: CefrLevel, forceRefresh = false) => {
      if (!articleId) return;

      setLoading(true);
      setError(null);

      try {
        if (!forceRefresh) {
          const cached = getCachedSimplifiedArticle(articleId, targetLevel);
          if (cached) {
            setArticle(cached);
            setLoading(false);
            return;
          }
        }

        let rawItem: RawNewsItem | null = getRawNewsItemById(articleId);

        if (!rawItem && !articleId.startsWith('custom_')) {
          const newsRes = await fetch(
            `/api/news?id=${encodeURIComponent(articleId)}`
          );
          if (newsRes.ok) {
            const newsData = await newsRes.json();
            if (newsData?.item) {
              rawItem = newsData.item as RawNewsItem;
              saveRawNewsItems([rawItem]);
            }
          }
        }

        if (!rawItem) {
          throw new Error(
            'Haber detayı bulunamadı. Lütfen ana sayfadan veya Metin Ekle ekranından bir içerik seçin.'
          );
        }

        const simplifyRes = await fetch('/api/simplify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: rawItem.id,
            level: targetLevel,
            title: rawItem.title,
            contentOrSnippet: rawItem.content || rawItem.snippet,
            source: rawItem.source,
            link: rawItem.link || undefined,
            publishedAt: rawItem.pubDate,
            imageUrl: rawItem.imageUrl,
            category: rawItem.category,
            isCustom: rawItem.isCustom,
            forceRefresh,
          }),
        });

        const simplifiedData = await simplifyRes.json();
        if (!simplifyRes.ok) {
          throw new Error(
            simplifiedData?.error ||
              `Haber ${targetLevel} seviyesine dönüştürülemedi.`
          );
        }

        const simplified: SimplifiedArticle = {
          ...(simplifiedData as SimplifiedArticle),
          level: targetLevel,
        };
        setCachedSimplifiedArticle(simplified);
        setArticle(simplified);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Haber hazırlanırken beklenmeyen bir hata oluştu.'
        );
      } finally {
        setLoading(false);
      }
    },
    [articleId]
  );

  useEffect(() => {
    if (!levelInitialized) return;
    loadAndSimplify(level, false);
  }, [level, levelInitialized, loadAndSimplify]);

  const handleSwitchArticleLevel = (nextLevel: CefrLevel) => {
    if (nextLevel === level && !error) return;
    setLevel(nextLevel);
    setPreferredLevel(nextLevel);
  };

  const categoryInfo = article?.category
    ? CATEGORY_META[article.category]
    : null;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Seçenek 9: İnce Sabit Okuma İlerleme Çubuğu */}
      {!loading && article && (
        <div
          aria-hidden="true"
          className="fixed inset-x-0 top-[59px] z-30 h-[3px] bg-slate-200/70 dark:bg-[#1F282D]"
        >
          <div
            className="h-full bg-[#1A73E8] transition-all duration-150 dark:bg-teal-400"
            style={{ width: `${scrollProgress}%` }}
          />
        </div>
      )}

      {/* Üst Geri Dönüş, A1–C2 Seviye Geçişi ve Kaynak Bilgisi */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={article?.isCustom ? '/custom' : '/'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#2B373E] dark:bg-[#181F23] dark:text-[#ECF2F5] dark:hover:bg-[#1F282D]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{article?.isCustom ? 'Metinlerim' : 'Haberler'}</span>
          </Link>

          <div
            role="group"
            aria-label="CEFR Seviye Seçici (A1-C2)"
            className="no-scrollbar inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl border border-slate-200 bg-white p-0.5 text-xs font-extrabold dark:border-[#2B373E] dark:bg-[#181F23]"
          >
            {CEFR_LEVELS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                disabled={loading}
                onClick={() => handleSwitchArticleLevel(lvl)}
                title={CEFR_LEVEL_META[lvl].fullLabel}
                className={`shrink-0 rounded-lg px-2.5 py-1 transition-all disabled:opacity-50 ${
                  level === lvl
                    ? 'bg-[#1A73E8] text-white shadow-sm dark:bg-teal-500 dark:text-slate-950'
                    : 'text-slate-600 hover:text-slate-900 dark:text-[#93A5B1] dark:hover:text-white'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>

        {article && (
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-[#93A5B1]">
            {categoryInfo && (
              <span
                className={`rounded-md border px-2 py-0.5 font-sans text-[10px] font-bold ${categoryInfo.badgeClass}`}
              >
                {categoryInfo.label}
              </span>
            )}
            <span className="font-bold text-slate-800 dark:text-[#ECF2F5]">
              {article.source}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {formatRelativeDateTr(article.publishedAt)}
            </span>
            {article.originalUrl &&
              /^https?:\/\//i.test(article.originalUrl) && (
                <a
                  href={article.originalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 font-sans font-semibold text-slate-700 hover:border-blue-400 dark:border-[#2B373E] dark:bg-[#181F23] dark:text-[#ECF2F5]"
                >
                  <span>Kaynak</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
          </div>
        )}
      </div>

      {/* 4 Sekmeli Çalışma Stüdyosu Sekme Çubuğu */}
      {!loading && article && (
        <div
          role="tablist"
          aria-label="Haber Çalışma Stüdyosu"
          className="nl-card grid grid-cols-2 gap-1.5 p-1.5 sm:grid-cols-4"
        >
          {(
            [
              {
                id: 'read',
                label: '1. Oku & Gramer',
                icon: BookOpen,
                done: steps.read && steps.vocab,
              },
              {
                id: 'practice',
                label: '2. Quiz & Dinle',
                icon: Headphones,
                done: false,
              },
              {
                id: 'write',
                label: '3. Yaz & AI Sohbet',
                icon: PenLine,
                done: steps.writing,
              },
              {
                id: 'speak',
                label: '4. Konuş (Koç)',
                icon: Mic,
                done: steps.speaking,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-all sm:text-[13px] ${
                  active
                    ? 'bg-[#1A73E8] text-white shadow-sm dark:bg-teal-500 dark:text-slate-950'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100 dark:bg-[#1F282D] dark:text-[#93A5B1] dark:hover:text-white'
                }`}
              >
                {tab.done ? (
                  <CheckCircle2
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-white dark:text-slate-950' : 'text-emerald-500'
                    }`}
                  />
                ) : (
                  <Icon className="h-4 w-4 shrink-0 opacity-85" />
                )}
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Yükleniyor Durumu */}
      {loading && (
        <div className="nl-card p-8 text-center sm:p-12">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#1A73E8] dark:bg-teal-500/15 dark:text-teal-400">
            <Sparkles className="h-6 w-6 animate-pulse" />
          </div>
          <h2 className="text-lg font-extrabold text-slate-900 sm:text-xl dark:text-[#ECF2F5]">
            {CEFR_LEVEL_META[level].shortLabel} Çalışma Stüdyosu Hazırlanıyor...
          </h2>
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-slate-500 sm:text-sm dark:text-[#93A5B1]">
            Haber metni {level} düzeyine uyarlanıyor; paralel Türkçe çeviriler,
            gramer odağı, 3 soruluk Quiz, dinleme Cloze ve konuşma cümleleri
            hazırlanıyor.
          </p>
          <div className="mx-auto mt-6 max-w-lg space-y-2.5">
            <div className="h-3 w-full animate-pulse rounded-full bg-slate-200 dark:bg-[#1F282D]" />
            <div className="h-3 w-5/6 animate-pulse rounded-full bg-slate-200 dark:bg-[#1F282D]" />
            <div className="h-3 w-4/6 animate-pulse rounded-full bg-slate-200 dark:bg-[#1F282D]" />
          </div>
        </div>
      )}

      {/* Hata Durumu */}
      {!loading && error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
            <div className="space-y-3">
              <h2 className="font-bold">İçerik Hazırlanamadı</h2>
              <p className="text-sm leading-relaxed">{error}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => loadAndSimplify(level, true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Tekrar Dene</span>
                </button>
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 dark:border-rose-700 dark:bg-[#181F23] dark:text-rose-300"
                >
                  Ana Sayfaya Dön
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Demo / API Anahtarı Bilgilendirme */}
      {!loading && article?.isDemoFallback && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 sm:flex-row sm:items-center sm:text-sm dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <span>{article.fallbackNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => loadAndSimplify(level, true)}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Yeniden Sadeleştir</span>
          </button>
        </div>
      )}

      {/* Sekme İçerikleri */}
      {!loading && article && (
        <>
          {activeTab === 'read' && (
            <InteractiveReader
              article={article}
              onSelectWord={(word, contextSentence) => {
                markArticleAsRead(article.id, level);
                markRoutineStepCompleted('read', article.id);
                setSelectedWord({ word, contextSentence });
              }}
            />
          )}

          {activeTab === 'practice' && (
            <div className="space-y-5">
              <ReadingQuiz article={article} />
              <ListeningCloze article={article} />
            </div>
          )}

          {activeTab === 'write' && (
            <div className="space-y-5">
              <WritingPractice article={article} onStepCompleted={syncSteps} />
              <NewsChatTutor article={article} />
            </div>
          )}

          {activeTab === 'speak' && (
            <SpeakingPractice article={article} onStepCompleted={syncSteps} />
          )}

          {/* Alt Sekme Geçiş Çubuğu */}
          <div className="nl-card flex items-center justify-between gap-3 px-4 py-3 text-xs font-bold">
            <div className="flex items-center gap-2 text-slate-600 dark:text-[#93A5B1]">
              {steps.read && steps.vocab && steps.writing && steps.speaking ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              ) : (
                <Circle className="h-4 w-4 text-slate-300 dark:text-[#2B373E]" />
              )}
              <span>
                {activeTab === 'read'
                  ? 'Okumayı bitirdin mi? Quiz & Dinleme adımına geç.'
                  : activeTab === 'practice'
                  ? 'Harika! Şimdi Yazma & AI Sohbet pratiğine geç.'
                  : activeTab === 'write'
                  ? 'Son adım: AI Telaffuz Koçu ile konuşma pratiği.'
                  : 'Tebrikler! Tüm adımları dilediğin seviyede tekrar edebilirsin.'}
              </span>
            </div>

            {activeTab !== 'speak' && (
              <button
                type="button"
                onClick={() => {
                  const order: StudioTab[] = [
                    'read',
                    'practice',
                    'write',
                    'speak',
                  ];
                  const next = order[order.indexOf(activeTab) + 1];
                  if (next) {
                    setActiveTab(next);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                }}
                className="shrink-0 rounded-xl bg-[#1A73E8] px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700 dark:bg-teal-500 dark:text-slate-950"
              >
                Sonraki Adım →
              </button>
            )}
          </div>
        </>
      )}

      {/* Tıkla-Çevir & Çoklu İfade Penceresi */}
      <WordModal
        isOpen={Boolean(selectedWord)}
        word={selectedWord?.word || ''}
        contextSentence={selectedWord?.contextSentence || ''}
        articleTitle={article?.a2Title || ''}
        articleId={article?.id || articleId}
        onClose={() => setSelectedWord(null)}
      />
    </div>
  );
}
