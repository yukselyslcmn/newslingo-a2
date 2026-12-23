'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  BookmarkPlus,
  Loader2,
  Volume2,
  X,
} from 'lucide-react';
import { WordLookupResult } from '@/types';
import {
  findSavedWord,
  getPreferredLevel,
  removeSavedWord,
  saveWordToNotebook,
  VOCAB_UPDATED_EVENT,
} from '@/lib/storage';
import { speakText } from '@/lib/speech';

interface WordModalProps {
  isOpen: boolean;
  word: string;
  contextSentence: string;
  articleTitle: string;
  articleId: string;
  onClose: () => void;
}

export default function WordModal({
  isOpen,
  word,
  contextSentence,
  articleTitle,
  articleId,
  onClose,
}: WordModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WordLookupResult | null>(null);
  const [savedEntryId, setSavedEntryId] = useState<string | null>(null);
  const [isSpeakingWord, setIsSpeakingWord] = useState(false);

  useEffect(() => {
    if (!isOpen || !word) return;

    const syncSavedState = () => {
      const found = findSavedWord(word);
      setSavedEntryId(found ? found.id : null);
    };

    syncSavedState();
    window.addEventListener(VOCAB_UPDATED_EVENT, syncSavedState);
    return () => {
      window.removeEventListener(VOCAB_UPDATED_EVENT, syncSavedState);
    };
  }, [isOpen, word]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !word.trim()) return;

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setResult(null);

    async function fetchMeaning() {
      try {
        const res = await fetch('/api/word', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            word: word.trim(),
            contextSentence: contextSentence.trim(),
            level: getPreferredLevel(),
          }),
          signal: controller.signal,
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Kelime anlamı alınamadı.');
        }

        setResult(data as WordLookupResult);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setError(
          err instanceof Error
            ? err.message
            : 'Kelime çevirisi sırasında hata oluştu.'
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    fetchMeaning();

    return () => {
      controller.abort();
    };
  }, [isOpen, word, contextSentence]);

  if (!isOpen || !word) return null;

  const handleSpeakWord = () => {
    speakText(result?.word || word, {
      rate: 0.85,
      onStart: () => setIsSpeakingWord(true),
      onEnd: () => setIsSpeakingWord(false),
      onError: () => setIsSpeakingWord(false),
    });
  };

  const handleSpeakSentence = () => {
    if (!contextSentence) return;
    speakText(contextSentence, { rate: 0.88 });
  };

  const handleToggleSave = () => {
    if (savedEntryId) {
      removeSavedWord(savedEntryId);
      setSavedEntryId(null);
      return;
    }

    const saved = saveWordToNotebook({
      word: result?.word || word,
      baseForm: result?.baseForm,
      partOfSpeech: result?.partOfSpeech,
      translationTr: result?.translationTr || 'Kaydedilen kelime',
      simpleDefinitionEn: result?.simpleDefinitionEn,
      contextSentence,
      articleTitle,
      articleId,
    });
    setSavedEntryId(saved.id);
  };

  const highlightWordInSentence = (sentence: string, target: string) => {
    if (!sentence || !target) return sentence;
    const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = sentence.split(new RegExp(`(\\b${escaped}\\b)`, 'gi'));
    return parts.map((part, i) =>
      part.toLowerCase() === target.toLowerCase() ? (
        <mark
          key={i}
          className="rounded bg-amber-100 px-1 font-semibold text-amber-900"
        >
          {part}
        </mark>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      )
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="word-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Mobil Tutamaç Çizgisi */}
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-slate-200 sm:hidden dark:bg-slate-700" />

        {/* Üst Başlık ve Seslendirme */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h3
                id="word-modal-title"
                className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
              >
                {result?.word || word}
              </h3>

              <button
                type="button"
                onClick={handleSpeakWord}
                title="Telaffuzu Dinle"
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  isSpeakingWord
                    ? 'bg-blue-600 text-white'
                    : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
                }`}
              >
                <Volume2 className="h-4 w-4" />
                <span>Dinle</span>
              </button>
            </div>

            {result && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                {result.partOfSpeech && (
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                    {result.partOfSpeech}
                  </span>
                )}
                {result.baseForm &&
                  result.baseForm.toLowerCase() !== word.toLowerCase() && (
                    <span>
                      Kök hali:{' '}
                      <strong className="font-semibold text-slate-700">
                        {result.baseForm}
                      </strong>
                    </span>
                  )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Pencereyi Kapat"
            className="rounded-full p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* İçerik Alanı */}
        <div className="mt-4 space-y-3.5">
          {loading && (
            <div className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50 p-4 text-sm text-slate-600">
              <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
              <span>Cümle bağlamına göre anlamı hazırlanıyor...</span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2.5 overflow-hidden rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="min-w-0 break-words">{error}</span>
            </div>
          )}

          {result && !loading && (
            <>
              <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-3.5 dark:border-blue-900/50 dark:bg-blue-950/40">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  Bu Cümledeki Türkçe Anlamı
                </div>
                <div className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                  {result.translationTr}
                </div>
              </div>

              {result.simpleDefinitionEn && (
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-800/60">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Basit İngilizce Açıklama ({getPreferredLevel()})
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                    {result.simpleDefinitionEn}
                  </p>
                </div>
              )}

              {result.isDemoFallback && result.fallbackNotice && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  {result.fallbackNotice}
                </p>
              )}
            </>
          )}

          {contextSentence && (
            <div className="rounded-2xl border border-slate-200/70 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Haberdeki Cümle
                </span>
                <button
                  type="button"
                  onClick={handleSpeakSentence}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  Cümleyi Dinle
                </button>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                {highlightWordInSentence(contextSentence, word)}
              </p>
            </div>
          )}
        </div>

        {/* Alt Aksiyon Butonu */}
        <div className="mt-5 flex items-center gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={handleToggleSave}
            className={`flex flex-1 items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold shadow-sm transition-all disabled:opacity-50 ${
              savedEntryId
                ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            {savedEntryId ? (
              <>
                <BookmarkCheck className="h-4 w-4" />
                <span>Deftere Kaydedildi (Çıkar)</span>
              </>
            ) : (
              <>
                <BookmarkPlus className="h-4 w-4" />
                <span>Kelime Defterine Ekle</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
