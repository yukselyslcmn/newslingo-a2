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
  markRoutineStepCompleted,
  ROUTINE_UPDATED_EVENT,
  saveRawNewsItems,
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

  useEffect(() => {
    if (!article || loading) return;
    const timer = window.setTimeout(() => {
      markRoutineStepCompleted('read', article.id);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [article, loading]);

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
            'Haber detayı bulunamadı. Lütfen ana sayfadan veya Kendi Metnini Ekle ekranından bir içerik seçin.'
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
    <div className="space-y-5 sm:space-y-6">
      {/* Üst Geri Dönüş, Seviye Geçişi (A2/B1/B2) ve Kaynak Bilgisi */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={article?.isCustom ? '/custom' : '/'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-900 sm:px-3.5 sm:text-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{article?.isCustom ? 'Metinlerime Dön' : 'Haberler'}</span>
          </Link>

          <div
            role="group"
            aria-label="Haber Okuma Seviyesi"
            className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-0.5 text-xs font-extrabold shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            {(
              [
                {
                  id: 'A2',
                  label: 'A2 Basit',
                  active: 'bg-emerald-600 text-white shadow-sm',
                },
                {
                  id: 'B1',
                  label: 'B1 Orta',
                  active: 'bg-indigo-600 text-white shadow-sm',
                },
                {
                  id: 'B2',
                  label: 'B2 İleri',
                  active: 'bg-violet-600 text-white shadow-sm',
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={loading}
                onClick={() => handleSwitchArticleLevel(opt.id)}
                className={`rounded-lg px-2.5 py-1.5 transition-all disabled:opacity-50 ${
                  level === opt.id
                    ? opt.active
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {article && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            {categoryInfo && (
              <span
                className={`rounded-full border px-2.5 py-0.5 font-medium ${categoryInfo.badgeClass}`}
              >
                {categoryInfo.label}
              </span>
            )}
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {article.source}
            </span>
            <span>•</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {formatRelativeDateTr(article.publishedAt)}
            </span>
            {article.originalUrl &&
              /^https?:\/\//i.test(article.originalUrl) && (
                <a
                  href={article.originalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <span>Kaynak</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
          </div>
        )}
      </div>

      {/* 4 Sekmeli Mobil & PC Çalışma Stüdyosu Sekme Çubuğu */}
      {!loading && article && (
        <div
          role="tablist"
          aria-label="Haber Çalışma Stüdyosu"
          className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200/80 bg-white p-2 shadow-sm sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900"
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
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-bold transition-all sm:text-sm ${
                  active
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {tab.done ? (
                  <CheckCircle2
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-emerald-200' : 'text-emerald-500'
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

      {/* Gemini A2 / B1 / B2 Sadeleştirme Yükleniyor Durumu */}
      {loading && (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-8 text-center shadow-sm sm:p-12 dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
            <Sparkles className="h-7 w-7 animate-pulse" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
            İçerik CEFR {level} Çalışma Stüdyosuna Hazırlanıyor...
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-500 dark:text-slate-400">
            Haber metni, Türkçe çeviriler, gramer kalıpları, 3 soruluk Quiz,
            dinleme boşluk doldurma ve konuşma cümleleri üretiliyor.
          </p>
          <div className="mx-auto mt-6 max-w-lg space-y-2.5">
            <div className="h-3.5 w-full animate-pulse rounded-full bg-slate-100 dark:bg-slate-800" />
            <div className="h-3.5 w-5/6 animate-pulse rounded-full bg-slate-100 dark:bg-slate-800" />
            <div className="h-3.5 w-4/6 animate-pulse rounded-full bg-slate-100 dark:bg-slate-800" />
          </div>
        </div>
      )}

      {/* Hata Durumu */}
      {!loading && error && (
        <div className="rounded-3xl border border-rose-200 bg-rose-50 p-6 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
            <div className="space-y-3">
              <h2 className="font-bold">İçerik Hazırlanamadı</h2>
              <p className="text-sm leading-relaxed">{error}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => loadAndSimplify(level, true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Tekrar Dene</span>
                </button>
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-700 dark:bg-slate-900 dark:text-rose-300"
                >
                  Ana Sayfaya Dön
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Demo / API Anahtarı Bilgilendirme Çubuğu */}
      {!loading && article?.isDemoFallback && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 sm:flex-row sm:items-center sm:text-sm dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <span>{article.fallbackNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => loadAndSimplify(level, true)}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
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
                markRoutineStepCompleted('read', article.id);
                setSelectedWord({ word, contextSentence });
              }}
            />
          )}

          {activeTab === 'practice' && (
            <div className="space-y-6">
              <ReadingQuiz article={article} />
              <ListeningCloze article={article} />
            </div>
          )}

          {activeTab === 'write' && (
            <div className="space-y-6">
              <WritingPractice article={article} onStepCompleted={syncSteps} />
              <NewsChatTutor article={article} />
            </div>
          )}

          {activeTab === 'speak' && (
            <SpeakingPractice article={article} onStepCompleted={syncSteps} />
          )}

          {/* Alt Sekme Geçiş Kısayolu (Mobil & PC Akışı) */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-xs font-bold shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
              {steps.read && steps.vocab && steps.writing && steps.speaking ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              ) : (
                <Circle className="h-4 w-4 text-slate-300 dark:text-slate-600" />
              )}
              <span>
                {activeTab === 'read'
                  ? 'Okumayı bitirdin mi? Quiz & Dinleme adımına geç.'
                  : activeTab === 'practice'
                  ? 'Harika! Şimdi Yazma & AI Sohbet pratiğine geç.'
                  : activeTab === 'write'
                  ? 'Son adım: AI Telaffuz Koçu ile konuşma pratiği.'
                  : 'Tebrikler! Tüm adımları dilediğin gibi tekrar edebilirsin.'}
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
                className="shrink-0 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700"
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
