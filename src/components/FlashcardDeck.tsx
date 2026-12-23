'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Eye,
  Layers,
  RotateCcw,
  Shuffle,
  Sparkles,
  Volume2,
  Zap,
} from 'lucide-react';
import { SavedWord, SrsRating } from '@/types';
import {
  getDueWords,
  getNextReviewDaysForRating,
  reviewWordWithSrs,
} from '@/lib/storage';
import { isSpeechSynthesisSupported, speakText } from '@/lib/speech';

interface FlashcardDeckProps {
  words: SavedWord[];
  onBackToList: () => void;
}

type DeckSource = 'due' | 'all';

export default function FlashcardDeck({
  words,
  onBackToList,
}: FlashcardDeckProps) {
  const dueWords = useMemo(() => getDueWords(words), [words]);
  const initialSource: DeckSource = dueWords.length > 0 ? 'due' : 'all';

  const [deckSource, setDeckSource] = useState<DeckSource>(initialSource);
  const [deck, setDeck] = useState<SavedWord[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [goodCount, setGoodCount] = useState(0);
  const [againCount, setAgainCount] = useState(0);
  const [finished, setFinished] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(true);

  const buildDeck = useCallback(
    (source: DeckSource, shuffleCards = false) => {
      const pool = source === 'due' ? getDueWords(words) : [...words];
      const list = pool.length > 0 ? [...pool] : [...words];

      if (shuffleCards) {
        for (let i = list.length - 1; i > 0; i -= 1) {
          const j = Math.floor(Math.random() * (i + 1));
          [list[i], list[j]] = [list[j], list[i]];
        }
      }

      setDeck(list);
      setCurrentIndex(0);
      setFlipped(false);
      setGoodCount(0);
      setAgainCount(0);
      setFinished(false);
    },
    [words]
  );

  useEffect(() => {
    setTtsSupported(isSpeechSynthesisSupported());
  }, []);

  useEffect(() => {
    if (deck.length === 0 && words.length > 0 && !finished) {
      buildDeck(deckSource, false);
    }
  }, [words, deck.length, deckSource, finished, buildDeck]);

  const currentCard = deck[currentIndex];

  const handleSourceChange = (nextSource: DeckSource) => {
    setDeckSource(nextSource);
    buildDeck(nextSource, false);
  };

  const handleSrsAnswer = (rating: SrsRating) => {
    if (!currentCard) return;

    reviewWordWithSrs(currentCard.id, rating);
    if (rating === 'again') {
      setAgainCount((c) => c + 1);
    } else {
      setGoodCount((c) => c + 1);
    }

    if (currentIndex + 1 >= deck.length) {
      setFinished(true);
      setFlipped(false);
    } else {
      setFlipped(false);
      setCurrentIndex((idx) => idx + 1);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (finished || !currentCard) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finished, currentCard]);

  if (words.length === 0) return null;

  const currentStage = currentCard?.srsStage ?? (currentCard?.mastered ? 2 : 0);
  const goodInterval = getNextReviewDaysForRating(currentStage, 'good').intervalDays;
  const easyInterval = getNextReviewDaysForRating(currentStage, 'easy').intervalDays;

  return (
    <div className="space-y-5">
      {/* Üst Kontrol Çubuğu */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
          <button
            type="button"
            disabled={dueWords.length === 0}
            onClick={() => handleSourceChange('due')}
            className={`rounded-lg px-3 py-1.5 transition-colors disabled:opacity-40 ${
              deckSource === 'due'
                ? 'bg-white text-amber-700 shadow-sm dark:bg-slate-900 dark:text-amber-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            Bugün Tekrar Et ({dueWords.length})
          </button>
          <button
            type="button"
            onClick={() => handleSourceChange('all')}
            className={`rounded-lg px-3 py-1.5 transition-colors ${
              deckSource === 'all'
                ? 'bg-white text-blue-700 shadow-sm dark:bg-slate-900 dark:text-blue-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            Tüm Kelimeler ({words.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => buildDeck(deckSource, true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <Shuffle className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          <span>Kartları Karıştır</span>
        </button>
      </div>

      {/* Tur Tamamlandı Ekranı */}
      {finished ? (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-8 text-center shadow-sm sm:p-10 dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
            <Sparkles className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
            SRS Tekrar Turu Tamamlandı!
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
            Toplam {deck.length} kelime kartı aralıklı tekrar (SRS) takvimine
            göre planlandı.
          </p>

          <div className="mx-auto mt-6 grid max-w-xs grid-cols-2 gap-3">
            <div className="rounded-2xl bg-emerald-50 p-3.5 dark:bg-emerald-500/15">
              <div className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-300">
                {goodCount}
              </div>
              <div className="text-xs font-semibold text-emerald-700/80 dark:text-emerald-300/80">
                Hatırlandı
              </div>
            </div>
            <div className="rounded-2xl bg-amber-50 p-3.5 dark:bg-amber-500/15">
              <div className="text-2xl font-extrabold text-amber-700 dark:text-amber-300">
                {againCount}
              </div>
              <div className="text-xs font-semibold text-amber-700/80 dark:text-amber-300/80">
                Tekrar Edilecek
              </div>
            </div>
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() =>
                buildDeck(getDueWords(words).length > 0 ? 'due' : 'all', true)
              }
              className="inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Yeni Tur Başlat</span>
            </button>
            <button
              type="button"
              onClick={onBackToList}
              className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Layers className="h-4 w-4" />
              <span>Kelime Listesine Dön</span>
            </button>
          </div>
        </div>
      ) : (
        currentCard && (
          <div className="mx-auto max-w-xl space-y-4">
            {/* İlerleme Çubuğu */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span>
                  Kart {currentIndex + 1} / {deck.length} • SRS Seviye{' '}
                  {currentStage}/5
                </span>
                <span>
                  Hatırlandı: {goodCount} • Tekrar: {againCount}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-blue-600 transition-all duration-300"
                  style={{
                    width: `${Math.round(
                      ((currentIndex + 1) / deck.length) * 100
                    )}%`,
                  }}
                />
              </div>
            </div>

            {/* Çevrilebilir SRS Flashcard */}
            <div className="flex min-h-[290px] flex-col justify-between rounded-3xl border-2 border-slate-200/90 bg-white p-6 shadow-md transition-all hover:border-blue-300 sm:min-h-[320px] sm:p-8 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500/50">
              <div className="flex items-center justify-between">
                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    flipped
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                  }`}
                >
                  {flipped ? 'Türkçe Anlamı & Açıklama' : 'İngilizce Kelime'}
                </span>

                {ttsSupported && (
                  <button
                    type="button"
                    onClick={() => {
                      speakText(
                        flipped && currentCard.contextSentence
                          ? currentCard.contextSentence
                          : currentCard.word,
                        { rate: 0.9 }
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:bg-slate-800 dark:text-blue-300 dark:hover:bg-slate-700"
                  >
                    <Volume2 className="h-4 w-4" />
                    <span>{flipped ? 'Cümleyi Dinle' : 'Telaffuz'}</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="flex flex-1 flex-col items-center justify-center text-center focus:outline-none"
              >
                {!flipped ? (
                  <div className="my-6 text-center">
                    <h3 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
                      {currentCard.word}
                    </h3>
                    {currentCard.partOfSpeech && (
                      <span className="mt-2 inline-block rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {currentCard.partOfSpeech}
                      </span>
                    )}
                    {currentCard.contextSentence && (
                      <p className="mx-auto mt-5 max-w-md text-sm italic leading-relaxed text-slate-500 dark:text-slate-400">
                        &ldquo;{currentCard.contextSentence}&rdquo;
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="my-6 space-y-3 text-center">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      {currentCard.word}
                    </div>
                    <h3 className="text-2xl font-extrabold text-blue-700 sm:text-3xl dark:text-blue-400">
                      {currentCard.translationTr}
                    </h3>
                    {currentCard.simpleDefinitionEn && (
                      <p className="mx-auto max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {currentCard.simpleDefinitionEn}
                      </p>
                    )}
                  </div>
                )}

                <span className="flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-400">
                  <Eye className="h-3.5 w-3.5" />
                  <span>
                    {flipped
                      ? 'Kelimeye dönmek için karta dokun'
                      : 'Anlamı görmek için karta dokun (veya Boşluk tuşu)'}
                  </span>
                </span>
              </button>
            </div>

            {/* 3 Kademeli SRS Aksiyonları: Tekrar / İyi / Kolay */}
            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => handleSrsAnswer('again')}
                className="flex flex-col items-center justify-center gap-0.5 rounded-2xl border border-amber-200 bg-amber-50 py-3 text-amber-800 shadow-sm transition-colors hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200"
              >
                <span className="inline-flex items-center gap-1 text-xs font-extrabold sm:text-sm">
                  <RotateCcw className="h-3.5 w-3.5" />
                  Tekrar
                </span>
                <span className="text-[11px] opacity-80">Bugün</span>
              </button>

              <button
                type="button"
                onClick={() => handleSrsAnswer('good')}
                className="flex flex-col items-center justify-center gap-0.5 rounded-2xl bg-blue-600 py-3 text-white shadow-sm transition-colors hover:bg-blue-700"
              >
                <span className="inline-flex items-center gap-1 text-xs font-extrabold sm:text-sm">
                  <Clock className="h-3.5 w-3.5" />
                  İyi
                </span>
                <span className="text-[11px] text-blue-100">
                  +{goodInterval} gün
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleSrsAnswer('easy')}
                className="flex flex-col items-center justify-center gap-0.5 rounded-2xl bg-emerald-600 py-3 text-white shadow-sm transition-colors hover:bg-emerald-700"
              >
                <span className="inline-flex items-center gap-1 text-xs font-extrabold sm:text-sm">
                  <Zap className="h-3.5 w-3.5" />
                  Kolay
                </span>
                <span className="text-[11px] text-emerald-100">
                  +{easyInterval} gün
                </span>
              </button>
            </div>

            <p className="text-center text-[11px] text-slate-400">
              Aralıklı Tekrar (SRS) takvimi: 1g → 3g → 7g → 14g → 30g
            </p>
          </div>
        )
      )}
    </div>
  );
}
