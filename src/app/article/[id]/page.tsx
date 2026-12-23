'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BookMarked,
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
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
import WritingPractice from '@/components/WritingPractice';
import SpeakingPractice from '@/components/SpeakingPractice';
import WordModal from '@/components/WordModal';
import { CATEGORY_META, formatRelativeDateTr } from '@/components/NewsCard';

export default function ArticlePage() {
  const params = useParams<{ id: string }>();
  const articleId = typeof params?.id === 'string' ? params.id : '';

  const [level, setLevel] = useState<CefrLevel>('A2');
  const [levelInitialized, setLevelInitialized] = useState(false);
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

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="space-y-6">
      {/* Üst Geri Dönüş, Seviye Geçişi (A2/B1) ve Kaynak Bilgisi */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link
            href={article?.isCustom ? '/custom' : '/'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-900 sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{article?.isCustom ? 'Metinlerime Dön' : 'Haberlere Dön'}</span>
          </Link>

          {/* Haber İçi A2 ↔ B1 Anlık Seviye Geçişi */}
          <div
            role="group"
            aria-label="Haber Okuma Seviyesi"
            className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-0.5 text-xs font-extrabold shadow-sm"
          >
            <button
              type="button"
              disabled={loading}
              onClick={() => handleSwitchArticleLevel('A2')}
              className={`rounded-lg px-2.5 py-1.5 transition-all disabled:opacity-50 ${
                level === 'A2'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              A2 Basit
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleSwitchArticleLevel('B1')}
              className={`rounded-lg px-2.5 py-1.5 transition-all disabled:opacity-50 ${
                level === 'B1'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              B1 Orta
            </button>
          </div>
        </div>

        {article && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            {categoryInfo && (
              <span
                className={`rounded-full border px-2.5 py-0.5 font-medium ${categoryInfo.badgeClass}`}
              >
                {categoryInfo.label}
              </span>
            )}
            <span className="font-semibold text-slate-700">
              {article.source}
            </span>
            <span>•</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {formatRelativeDateTr(article.publishedAt)}
            </span>
            {article.originalUrl && (
              <a
                href={article.originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-200"
              >
                <span>Kaynak</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        )}
      </div>

      {/* 4 Adımlı Haber Çalışma İlerleme & Hızlı Geçiş Çubuğu */}
      {!loading && article && (
        <nav
          aria-label="Haber Çalışma Adımları"
          className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200/80 bg-white p-2.5 shadow-sm sm:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => scrollToSection('reading-section')}
            className={`flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors ${
              steps.read
                ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {steps.read ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <Circle className="h-4 w-4 shrink-0 text-slate-300" />
            )}
            <BookOpen className="h-3.5 w-3.5 shrink-0 opacity-75" />
            <span className="truncate">1. Oku & Dinle</span>
          </button>

          <button
            type="button"
            onClick={() => scrollToSection('key-vocab-section')}
            className={`flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors ${
              steps.vocab
                ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {steps.vocab ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <Circle className="h-4 w-4 shrink-0 text-slate-300" />
            )}
            <BookMarked className="h-3.5 w-3.5 shrink-0 opacity-75" />
            <span className="truncate">2. Kelime Kaydet</span>
          </button>

          <button
            type="button"
            onClick={() => scrollToSection('writing-practice')}
            className={`flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors ${
              steps.writing
                ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {steps.writing ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <Circle className="h-4 w-4 shrink-0 text-slate-300" />
            )}
            <PenLine className="h-3.5 w-3.5 shrink-0 opacity-75" />
            <span className="truncate">3. Özet Yaz</span>
          </button>

          <button
            type="button"
            onClick={() => scrollToSection('speaking-practice')}
            className={`flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors ${
              steps.speaking
                ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {steps.speaking ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <Circle className="h-4 w-4 shrink-0 text-slate-300" />
            )}
            <Mic className="h-3.5 w-3.5 shrink-0 opacity-75" />
            <span className="truncate">4. Sesli Oku</span>
          </button>
        </nav>
      )}

      {/* Gemini A2 / B1 Sadeleştirme Yükleniyor Durumu */}
      {loading && (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-8 text-center shadow-sm sm:p-12">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
            <Sparkles className="h-7 w-7 animate-pulse" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 sm:text-xl">
            İçerik CEFR {level} İngilizce Seviyesine Hazırlanıyor...
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-500">
            Yapay zeka metni {level} seviyesine uygun cümlelere dönüştürüyor,
            paragraf çevirilerini, yazma ve konuşma alıştırmalarını çıkarıyor.
          </p>
          <div className="mx-auto mt-6 max-w-lg space-y-2.5">
            <div className="h-3.5 w-full animate-pulse rounded-full bg-slate-100" />
            <div className="h-3.5 w-5/6 animate-pulse rounded-full bg-slate-100" />
            <div className="h-3.5 w-4/6 animate-pulse rounded-full bg-slate-100" />
          </div>
        </div>
      )}

      {/* Hata Durumu */}
      {!loading && error && (
        <div className="rounded-3xl border border-rose-200 bg-rose-50 p-6 text-rose-800">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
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
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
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
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 sm:flex-row sm:items-center sm:text-sm">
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

      {/* Adım 1 & 2: Etkileşimli Okuyucu + Tıkla-Çevir + Önemli Kelimeler */}
      {!loading && article && (
        <>
          <InteractiveReader
            article={article}
            onSelectWord={(word, contextSentence) => {
              markRoutineStepCompleted('read', article.id);
              setSelectedWord({ word, contextSentence });
            }}
          />

          {/* Adım 3: Yazma Pratiği */}
          <WritingPractice article={article} onStepCompleted={syncSteps} />

          {/* Adım 4: Konuşma Pratiği (Shadowing) */}
          <SpeakingPractice article={article} onStepCompleted={syncSteps} />
        </>
      )}

      {/* Tıkla-Çevir Kelime Penceresi */}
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
