'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BookMarked,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  ExternalLink,
  Layers,
  List,
  Newspaper,
  Printer,
  Search,
  Trash2,
  Volume2,
} from 'lucide-react';
import { SavedWord } from '@/types';
import {
  formatNextReviewLabelTr,
  getDueWords,
  getSavedWords,
  isWordDueForReview,
  removeSavedWord,
  toggleWordMastered,
  VOCAB_UPDATED_EVENT,
} from '@/lib/storage';
import { isSpeechSynthesisSupported, speakText } from '@/lib/speech';
import FlashcardDeck from '@/components/FlashcardDeck';

type FilterTab = 'all' | 'due' | 'mastered';
type ViewMode = 'list' | 'flashcards';

export default function VocabularyPage() {
  const [words, setWords] = useState<SavedWord[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [query, setQuery] = useState('');
  const [ttsSupported, setTtsSupported] = useState(true);

  useEffect(() => {
    setTtsSupported(isSpeechSynthesisSupported());
    const syncWords = () => {
      setWords(getSavedWords());
    };
    syncWords();
    window.addEventListener(VOCAB_UPDATED_EVENT, syncWords);
    window.addEventListener('storage', syncWords);
    return () => {
      window.removeEventListener(VOCAB_UPDATED_EVENT, syncWords);
      window.removeEventListener('storage', syncWords);
    };
  }, []);

  const masteredCount = useMemo(
    () => words.filter((w) => w.mastered).length,
    [words]
  );
  const dueCount = useMemo(() => getDueWords(words).length, [words]);

  const filteredWords = useMemo(() => {
    return words.filter((item) => {
      if (filter === 'due' && !isWordDueForReview(item)) return false;
      if (filter === 'mastered' && !item.mastered) return false;

      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const matchWord = item.word.toLowerCase().includes(q);
        const matchTr = item.translationTr.toLowerCase().includes(q);
        const matchContext = item.contextSentence.toLowerCase().includes(q);
        return matchWord || matchTr || matchContext;
      }
      return true;
    });
  }, [words, filter, query]);

  const handleExportAnkiCsv = () => {
    if (words.length === 0) return;
    const escapeCsv = (val?: string) => {
      const raw = String(val || '');
      const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };

    const header = [
      'Word',
      'TurkishMeaning',
      'PartOfSpeech',
      'SimpleDefinitionEn',
      'ContextSentence',
      'Article',
    ].join(',');

    const rows = words.map((w) =>
      [
        escapeCsv(w.word),
        escapeCsv(w.translationTr),
        escapeCsv(w.partOfSpeech),
        escapeCsv(w.simpleDefinitionEn),
        escapeCsv(w.contextSentence),
        escapeCsv(w.articleTitle),
      ].join(',')
    );

    const csvContent = `\uFEFF${header}\n${rows.join('\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `newslingo-kelimeler-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePrintWorksheet = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  return (
    <div className="space-y-6">
      {/* Başlık, Mod Seçici ve SRS Özet İstatistikler */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7 dark:border-[#2B373E] dark:bg-[#181F23]">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
              <BookMarked className="h-3.5 w-3.5" />
              <span>Akıllı SRS Kelime Defterim</span>
            </div>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Kaydettiğin Kelimeler
            </h1>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm dark:text-slate-400">
              Aralıklı tekrar (1g → 3g → 7g → 14g → 30g) takvimiyle kelimeleri
              kalıcı hafızana yerleştir.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center sm:min-w-[270px]">
            <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800">
              <div className="text-lg font-extrabold text-slate-900 dark:text-white">
                {words.length}
              </div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Toplam
              </div>
            </div>
            <div className="rounded-2xl bg-amber-50 p-3 dark:bg-amber-500/15">
              <div className="text-lg font-extrabold text-amber-700 dark:text-amber-300">
                {dueCount}
              </div>
              <div className="text-[11px] font-medium text-amber-700/80 dark:text-amber-300/80">
                Bugün SRS
              </div>
            </div>
            <div className="rounded-2xl bg-emerald-50 p-3 dark:bg-emerald-500/15">
              <div className="text-lg font-extrabold text-emerald-700 dark:text-emerald-300">
                {masteredCount}
              </div>
              <div className="text-[11px] font-medium text-emerald-700/80 dark:text-emerald-300/80">
                Kalıcı
              </div>
            </div>
          </div>
        </div>

        {/* Görünüm Seçici: Kelime Listesi vs SRS Flashcard Modu */}
        {words.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="inline-flex rounded-2xl border border-slate-200 bg-slate-50 p-1 text-xs font-bold sm:text-sm dark:border-[#2B373E] dark:bg-[#1F282D]">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 transition-colors ${
                  viewMode === 'list'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <List className="h-4 w-4" />
                <span>Kelime Listesi</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode('flashcards')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 transition-colors ${
                  viewMode === 'flashcards'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <Layers className="h-4 w-4" />
                <span>SRS Flashcard ({dueCount} bugün)</span>
              </button>
            </div>

            {viewMode === 'list' && (
              <div className="relative w-full flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Kelime veya Türkçe anlam ara..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-slate-100"
                />
              </div>
            )}
          </div>
        )}

        {/* Liste Modu Durum Filtreleri + #10 Anki CSV / Yazdır Dışa Aktarma */}
        {words.length > 0 && viewMode === 'list' && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold dark:border-[#2B373E] dark:bg-[#1F282D]">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`rounded-lg px-3 py-1.5 transition-colors ${
                  filter === 'all'
                    ? 'bg-white text-blue-700 shadow-sm dark:bg-slate-900 dark:text-blue-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Tümü ({words.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('due')}
                className={`rounded-lg px-3 py-1.5 transition-colors ${
                  filter === 'due'
                    ? 'bg-white text-amber-700 shadow-sm dark:bg-slate-900 dark:text-amber-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Bugün Tekrar Et ({dueCount})
              </button>
              <button
                type="button"
                onClick={() => setFilter('mastered')}
                className={`rounded-lg px-3 py-1.5 transition-colors ${
                  filter === 'mastered'
                    ? 'bg-white text-emerald-700 shadow-sm dark:bg-slate-900 dark:text-emerald-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Kalıcı Öğrenilen ({masteredCount})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <button
                type="button"
                onClick={handleExportAnkiCsv}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>Anki CSV İndir</span>
              </button>
              <button
                type="button"
                onClick={handlePrintWorksheet}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Printer className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                <span>Yazdır / PDF</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Boş Durum */}
      {words.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center sm:p-12 dark:border-slate-700 dark:bg-slate-900">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
            <BookMarked className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Kelime Defteriniz Henüz Boş
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-slate-500 dark:text-slate-400">
            Haber okurken bilmediğiniz herhangi bir İngilizce kelimeye dokunun
            ve <strong>&ldquo;Kelime Defterine Ekle&rdquo;</strong> butonuna
            basarak SRS tekrar sistemine ekleyin.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
          >
            <Newspaper className="h-4 w-4" />
            <span>Haber Okumaya Başla</span>
          </Link>
        </div>
      ) : viewMode === 'flashcards' ? (
        <FlashcardDeck
          words={words}
          onBackToList={() => setViewMode('list')}
        />
      ) : filteredWords.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-[#2B373E] dark:bg-[#181F23] dark:text-slate-400">
          Bu filtreyle eşleşen kayıtlı kelime bulunamadı.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          {filteredWords.map((item) => {
            const isDue = isWordDueForReview(item);
            return (
              <article
                key={item.id}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-sm transition-all sm:p-5 dark:bg-[#181F23] ${
                  item.mastered
                    ? 'border-emerald-200/80 bg-emerald-50/20 dark:border-emerald-500/30 dark:bg-emerald-950/20'
                    : 'border-slate-200/80 dark:border-slate-800'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                          {item.word}
                        </h2>
                        {ttsSupported && (
                          <button
                            type="button"
                            onClick={() => speakText(item.word, { rate: 0.9 })}
                            title="Telaffuzu Dinle"
                            className="rounded-full bg-blue-50 p-1.5 text-blue-600 transition-colors hover:bg-blue-100 dark:bg-blue-500/15 dark:text-blue-300"
                          >
                            <Volume2 className="h-4 w-4" />
                          </button>
                        )}
                        {item.partOfSpeech && (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {item.partOfSpeech}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-base font-semibold text-blue-700 dark:text-blue-400">
                        {item.translationTr}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeSavedWord(item.id)}
                      aria-label={`${item.word} kelimesini sil`}
                      title="Defterden Sil"
                      className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {/* SRS Durum Rozeti */}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                        isDue
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      {formatNextReviewLabelTr(item)}
                    </span>
                    <span className="text-slate-400">
                      SRS Seviye {item.srsStage ?? 0}/5
                    </span>
                  </div>

                  {item.simpleDefinitionEn && (
                    <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {item.simpleDefinitionEn}
                    </p>
                  )}

                  {item.contextSentence && (
                    <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
                        <span>HABERDEKİ CÜMLE</span>
                        {ttsSupported && (
                          <button
                            type="button"
                            onClick={() =>
                              speakText(item.contextSentence, { rate: 0.9 })
                            }
                            className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 dark:text-blue-400"
                          >
                            <Volume2 className="h-3 w-3" />
                            <span>Dinle</span>
                          </button>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                        &ldquo;{item.contextSentence}&rdquo;
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  {item.articleId ? (
                    <Link
                      href={`/article/${item.articleId}`}
                      className="inline-flex max-w-[60%] items-center gap-1 truncate text-xs font-medium text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
                    >
                      <span className="truncate">{item.articleTitle}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </Link>
                  ) : (
                    <span className="max-w-[60%] truncate text-xs text-slate-400">
                      {item.articleTitle}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => toggleWordMastered(item.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                      item.mastered
                        ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {item.mastered ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Kalıcı</span>
                      </>
                    ) : (
                      <>
                        <Circle className="h-3.5 w-3.5" />
                        <span>Öğrendim</span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
