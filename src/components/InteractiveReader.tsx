'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  ExternalLink,
  FileText,
  Languages,
  Loader2,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { KeyVocabulary, SimplifiedArticle } from '@/types';
import {
  getSavedWords,
  saveWordToNotebook,
  VOCAB_UPDATED_EVENT,
} from '@/lib/storage';
import {
  isSpeechSynthesisSupported,
  prefetchSpeech,
  setActiveSpeechRate,
  speakText,
  stopSpeaking,
} from '@/lib/speech';

interface InteractiveReaderProps {
  article: SimplifiedArticle;
  onSelectWord: (word: string, contextSentence: string) => void;
}

type SpeakingMode =
  | { type: 'idle' }
  | { type: 'full'; paragraphIndex: number }
  | { type: 'paragraph'; paragraphIndex: number };

interface ParsedToken {
  leading: string;
  core: string;
  trailing: string;
}

function parseWordToken(token: string): ParsedToken {
  const match = token.match(/^([^a-zA-Z0-9']*)([a-zA-Z0-9'-]+)([^a-zA-Z0-9']*)$/);
  if (!match) {
    return { leading: token, core: '', trailing: '' };
  }
  return {
    leading: match[1] || '',
    core: match[2] || '',
    trailing: match[3] || '',
  };
}

export default function InteractiveReader({
  article,
  onSelectWord,
}: InteractiveReaderProps) {
  const [openTranslations, setOpenTranslations] = useState<
    Record<number, boolean>
  >({});
  const [showTitleTr, setShowTitleTr] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [speechRate, setSpeechRate] = useState<0.8 | 1.0>(0.8);
  const [speakingMode, setSpeakingMode] = useState<SpeakingMode>({
    type: 'idle',
  });
  const [audioLoading, setAudioLoading] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(true);
  const [savedWordsSet, setSavedWordsSet] = useState<Set<string>>(new Set());

  const playbackIdRef = useRef(0);
  const speechRateRef = useRef<0.8 | 1.0>(0.8);

  useEffect(() => {
    setTtsSupported(isSpeechSynthesisSupported());

    const syncSaved = () => {
      const words = getSavedWords();
      const set = new Set<string>();
      for (const item of words) {
        set.add(item.word.toLowerCase());
        if (item.baseForm) set.add(item.baseForm.toLowerCase());
      }
      setSavedWordsSet(set);
    };

    syncSaved();
    window.addEventListener(VOCAB_UPDATED_EVENT, syncSaved);
    return () => {
      window.removeEventListener(VOCAB_UPDATED_EVENT, syncSaved);
      playbackIdRef.current += 1;
      stopSpeaking();
    };
  }, []);

  const handleChangeSpeechRate = (nextRate: 0.8 | 1.0) => {
    speechRateRef.current = nextRate;
    setSpeechRate(nextRate);
    setActiveSpeechRate(nextRate);
  };

  const allTranslationsOpen =
    article.paragraphs.length > 0 &&
    article.paragraphs.every((_, idx) => Boolean(openTranslations[idx]));

  const toggleAllTranslations = () => {
    if (allTranslationsOpen) {
      setOpenTranslations({});
      setShowTitleTr(false);
    } else {
      const next: Record<number, boolean> = {};
      article.paragraphs.forEach((_, idx) => {
        next[idx] = true;
      });
      setOpenTranslations(next);
      setShowTitleTr(true);
    }
  };

  const toggleParagraphTranslation = (idx: number) => {
    setOpenTranslations((prev) => ({
      ...prev,
      [idx]: !prev[idx],
    }));
  };

  const handleStopAudio = () => {
    playbackIdRef.current += 1;
    stopSpeaking();
    setAudioLoading(false);
    setSpeakingMode({ type: 'idle' });
  };

  const handlePlayFullArticle = () => {
    if (speakingMode.type === 'full') {
      handleStopAudio();
      return;
    }

    const sessionId = playbackIdRef.current + 1;
    playbackIdRef.current = sessionId;

    // Başlık okunurken 1. paragrafı arka planda hazırla
    if (article.paragraphs[0]?.en) {
      prefetchSpeech(article.paragraphs[0].en);
    }

    const playParagraphAt = (index: number) => {
      if (playbackIdRef.current !== sessionId) return;
      if (index >= article.paragraphs.length) {
        setAudioLoading(false);
        setSpeakingMode({ type: 'idle' });
        return;
      }

      // Bir sonraki paragrafı beklemesiz geçiş için önceden hazırla
      if (article.paragraphs[index + 1]?.en) {
        prefetchSpeech(article.paragraphs[index + 1].en);
      }

      setSpeakingMode({ type: 'full', paragraphIndex: index });
      speakText(article.paragraphs[index].en, {
        rate: speechRateRef.current,
        onLoading: (isLoading) => {
          if (playbackIdRef.current === sessionId) {
            setAudioLoading(isLoading);
          }
        },
        onEnd: () => {
          playParagraphAt(index + 1);
        },
        onError: () => {
          setAudioLoading(false);
          setSpeakingMode({ type: 'idle' });
        },
      });
    };

    setSpeakingMode({ type: 'full', paragraphIndex: -1 });
    speakText(article.a2Title, {
      rate: speechRateRef.current,
      onLoading: (isLoading) => {
        if (playbackIdRef.current === sessionId) {
          setAudioLoading(isLoading);
        }
      },
      onEnd: () => playParagraphAt(0),
      onError: () => {
        setAudioLoading(false);
        setSpeakingMode({ type: 'idle' });
      },
    });
  };

  const handlePlaySingleParagraph = (idx: number, text: string) => {
    if (
      speakingMode.type === 'paragraph' &&
      speakingMode.paragraphIndex === idx
    ) {
      handleStopAudio();
      return;
    }

    const sessionId = playbackIdRef.current + 1;
    playbackIdRef.current = sessionId;
    setSpeakingMode({ type: 'paragraph', paragraphIndex: idx });

    speakText(text, {
      rate: speechRateRef.current,
      onLoading: (isLoading) => {
        if (playbackIdRef.current === sessionId) {
          setAudioLoading(isLoading);
        }
      },
      onEnd: () => {
        if (playbackIdRef.current === sessionId) {
          setAudioLoading(false);
          setSpeakingMode({ type: 'idle' });
        }
      },
      onError: () => {
        if (playbackIdRef.current === sessionId) {
          setAudioLoading(false);
          setSpeakingMode({ type: 'idle' });
        }
      },
    });
  };

  const handleQuickSaveKeyVocab = (vocab: KeyVocabulary) => {
    saveWordToNotebook({
      word: vocab.word,
      translationTr: vocab.tr,
      contextSentence: vocab.example,
      articleTitle: article.a2Title,
      articleId: article.id,
    });
  };

  const renderClickableParagraph = (paragraphText: string) => {
    const sentences = paragraphText.split(/(?<=[.!?])\s+/);

    return sentences.map((sentence, sIdx) => {
      const tokens = sentence.split(/(\s+)/);
      return (
        <React.Fragment key={sIdx}>
          {tokens.map((token, tIdx) => {
            if (/^\s+$/.test(token) || !token) {
              return <React.Fragment key={tIdx}>{token}</React.Fragment>;
            }

            const { leading, core, trailing } = parseWordToken(token);
            if (!core || !/[a-zA-Z]/.test(core)) {
              return <React.Fragment key={tIdx}>{token}</React.Fragment>;
            }

            const isSaved = savedWordsSet.has(core.toLowerCase());

            return (
              <React.Fragment key={tIdx}>
                {leading}
                <button
                  type="button"
                  onClick={() => onSelectWord(core, sentence.trim())}
                  className={`inline rounded-md px-0.5 py-0.5 text-left font-normal transition-colors hover:bg-blue-100/80 hover:text-blue-800 active:bg-blue-200 ${
                    isSaved
                      ? ' bg-emerald-50/80 font-medium text-emerald-900 underline decoration-emerald-400 decoration-2 underline-offset-4'
                      : ''
                  }`}
                >
                  {core}
                </button>
                {trailing}
              </React.Fragment>
            );
          })}
          {sIdx < sentences.length - 1 ? ' ' : ''}
        </React.Fragment>
      );
    });
  };

  const activeLevel = article.level === 'B1' ? 'B1' : 'A2';

  return (
    <div id="reading-section" className="space-y-5">
      {/* Başlık Kartı */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
              activeLevel === 'B1'
                ? 'bg-indigo-50 text-indigo-700'
                : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {activeLevel === 'B1'
              ? 'CEFR B1 Orta Seviye Metin'
              : 'CEFR A2 Basitleştirilmiş Metin'}
          </span>

          <button
            type="button"
            onClick={() => setShowTitleTr((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
          >
            <Languages className="h-3.5 w-3.5 text-blue-600" />
            <span>{showTitleTr ? 'Başlık Çevirisini Gizle' : 'Başlığı Çevir'}</span>
          </button>
        </div>

        <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-3xl">
          {renderClickableParagraph(article.a2Title)}
        </h1>

        {showTitleTr && article.a2TitleTr && (
          <p className="mt-2.5 rounded-xl border border-blue-100 bg-blue-50/60 px-3.5 py-2 text-sm font-medium text-blue-900">
            {article.a2TitleTr}
          </p>
        )}

        {/* Sesli Dinleme & Görünüm Araç Çubuğu */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            {ttsSupported ? (
              <>
                <button
                  type="button"
                  onClick={handlePlayFullArticle}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold shadow-sm transition-colors ${
                    speakingMode.type === 'full'
                      ? 'bg-rose-600 text-white hover:bg-rose-700'
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  {speakingMode.type === 'full' ? (
                    audioLoading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Ses Hazırlanıyor...</span>
                      </>
                    ) : (
                      <>
                        <Square className="h-4 w-4 fill-current" />
                        <span>Dinlemeyi Durdur</span>
                      </>
                    )
                  ) : (
                    <>
                      <Volume2 className="h-4 w-4" />
                      <span>Haberi Dinle (Doğal İngilizce)</span>
                    </>
                  )}
                </button>

                {/* Hız Seçici: 0.8x A2 Yavaş vs 1.0x Normal */}
                <div
                  role="group"
                  aria-label="Okuma hızı"
                  className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold"
                >
                  <button
                    type="button"
                    onClick={() => handleChangeSpeechRate(0.8)}
                    className={`rounded-lg px-2.5 py-1.5 transition-colors ${
                      speechRate === 0.8
                        ? 'bg-white text-blue-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    0.8x Yavaş
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeSpeechRate(1.0)}
                    className={`rounded-lg px-2.5 py-1.5 transition-colors ${
                      speechRate === 1.0
                        ? 'bg-white text-blue-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    1.0x Normal
                  </button>
                </div>
              </>
            ) : (
              <span className="text-xs text-slate-500">
                Tarayıcınız ses çalma özelliğini desteklemiyor.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleAllTranslations}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Languages className="h-4 w-4 text-blue-600" />
              <span>
                {allTranslationsOpen
                  ? 'Tüm Çevirileri Gizle'
                  : 'Tüm Çevirileri Göster'}
              </span>
            </button>

            {(article.originalText || article.originalTitle) && (
              <button
                type="button"
                onClick={() => setShowOriginal((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  showOriginal
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <FileText className="h-4 w-4" />
                <span>
                  {showOriginal
                    ? `${activeLevel} Metnine Dön`
                    : 'Orijinal Metni Gör'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tıkla-Çevir Kullanıcı İpucu */}
      {!showOriginal && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-blue-100 bg-blue-50/70 px-4 py-3 text-xs text-blue-900 sm:text-sm">
          <BookOpen className="h-4 w-4 shrink-0 text-blue-600" />
          <span>
            <strong>İpucu:</strong> Metindeki herhangi bir kelimeye dokunarak
            cümledeki Türkçe anlamını görebilir, doğal İngilizce telaffuzunu
            dinleyebilir ve <strong>Kelime Defteri</strong>&apos;ne
            ekleyebilirsiniz.
          </span>
        </div>
      )}

      {/* Orijinal Haber Görünümü veya A2 Paragrafları */}
      {showOriginal ? (
        <div className="rounded-3xl border border-indigo-200/80 bg-white p-5 shadow-sm sm:p-7">
          <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            <FileText className="h-3.5 w-3.5" />
            Orijinal Haber Özeti ({article.source})
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            {article.originalTitle}
          </h2>
          {article.originalText && (
            <p className="mt-3 whitespace-pre-line text-base leading-relaxed text-slate-700">
              {article.originalText}
            </p>
          )}
          {article.originalUrl && (
            <a
              href={article.originalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-200"
            >
              <span>Haberin Tamamını Kaynağında Aç ({article.source})</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {article.paragraphs.map((para, idx) => {
            const isSpeakingThis =
              (speakingMode.type === 'full' &&
                speakingMode.paragraphIndex === idx) ||
              (speakingMode.type === 'paragraph' &&
                speakingMode.paragraphIndex === idx);
            const isParagraphActive =
              speakingMode.type === 'paragraph' &&
              speakingMode.paragraphIndex === idx;
            const isTranslationVisible = Boolean(openTranslations[idx]);

            return (
              <article
                key={idx}
                className={`rounded-3xl border bg-white p-5 shadow-sm transition-all sm:p-6 ${
                  isSpeakingThis
                    ? 'border-blue-400 ring-2 ring-blue-200'
                    : 'border-slate-200/80'
                }`}
              >
                <p className="text-[17px] leading-8 text-slate-800 sm:text-lg sm:leading-9">
                  {renderClickableParagraph(para.en)}
                </p>

                {/* Paragraf Alt Araçları: Sesli Dinle + Türkçe Çeviriyi Göster/Gizle */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="flex items-center gap-2">
                    {ttsSupported && (
                      <button
                        type="button"
                        onClick={() => handlePlaySingleParagraph(idx, para.en)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                          isParagraphActive
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {isParagraphActive ? (
                          audioLoading ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-600" />
                              <span>Ses Hazırlanıyor...</span>
                            </>
                          ) : (
                            <>
                              <Square className="h-3.5 w-3.5 fill-current" />
                              <span>Durdur</span>
                            </>
                          )
                        ) : (
                          <>
                            <Volume2 className="h-3.5 w-3.5 text-blue-600" />
                            <span>Paragrafı Dinle</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleParagraphTranslation(idx)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                      isTranslationVisible
                        ? 'bg-blue-50 text-blue-700'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <Languages className="h-3.5 w-3.5" />
                    <span>
                      {isTranslationVisible
                        ? 'Türkçe Çeviriyi Gizle'
                        : 'Türkçe Çeviriyi Göster'}
                    </span>
                  </button>
                </div>

                {isTranslationVisible && (
                  <div className="mt-3 rounded-2xl border border-blue-100 bg-blue-50/60 p-3.5 text-sm leading-relaxed text-slate-700">
                    <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-blue-600">
                      Türkçe Çeviri
                    </span>
                    {para.tr}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Haberin Anahtar Kelimeleri */}
      {article.keyVocabulary && article.keyVocabulary.length > 0 && (
        <section
          id="key-vocab-section"
          className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6"
        >
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                Haberin Önemli Kelimeleri
              </h2>
              <p className="text-xs text-slate-500">
                Bu haberde geçen A2–B1 geçişi için seçilmiş anahtar kelimeler
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {article.keyVocabulary.map((vocab, index) => {
              const alreadySaved = savedWordsSet.has(vocab.word.toLowerCase());
              return (
                <div
                  key={`${vocab.word}-${index}`}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200/70 bg-slate-50/70 p-3.5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectWord(vocab.word, vocab.example)}
                        className="text-base font-bold text-slate-900 hover:text-blue-600"
                      >
                        {vocab.word}
                      </button>

                      <div className="flex items-center gap-1.5">
                        {ttsSupported && (
                          <button
                            type="button"
                            onClick={() =>
                              speakText(vocab.word, { rate: 0.9 })
                            }
                            aria-label={`${vocab.word} telaffuzunu dinle`}
                            className="rounded-lg bg-white p-1.5 text-blue-600 shadow-sm hover:bg-blue-50"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleQuickSaveKeyVocab(vocab)}
                          disabled={alreadySaved}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                            alreadySaved
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-blue-600 text-white hover:bg-blue-700'
                          }`}
                        >
                          {alreadySaved ? (
                            <>
                              <BookmarkCheck className="h-3.5 w-3.5" />
                              <span>Kaydedildi</span>
                            </>
                          ) : (
                            <>
                              <BookmarkPlus className="h-3.5 w-3.5" />
                              <span>Ekle</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="mt-1 text-sm font-semibold text-blue-700">
                      {vocab.tr}
                    </div>
                  </div>

                  {vocab.example && (
                    <p className="mt-2 border-t border-slate-200/70 pt-2 text-xs italic leading-relaxed text-slate-600">
                      &ldquo;{vocab.example}&rdquo;
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
