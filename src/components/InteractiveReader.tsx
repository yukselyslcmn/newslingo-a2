'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  Columns2,
  Database,
  ExternalLink,
  FileCheck2,
  FileText,
  GraduationCap,
  Headphones,
  Languages,
  Loader2,
  MousePointerClick,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Sparkles,
  Square,
  Type,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  KeyVocabulary,
  PlaybackRate,
  SimplifiedArticle,
  VoiceAccent,
  VoiceGender,
} from '@/types';
import {
  getSavedWords,
  saveWordToNotebook,
  VOCAB_UPDATED_EVENT,
} from '@/lib/storage';
import {
  getPreferredAccent,
  getPreferredGender,
  getPreferredVolume,
  isPreferredMuted,
  isSpeechSynthesisSupported,
  pauseSpeaking,
  prefetchSpeech,
  resumeSpeaking,
  seekActiveSpeechBy,
  seekActiveSpeechToFraction,
  setActiveSpeechRate,
  setPreferredAccent,
  setPreferredGender,
  setPreferredMuted,
  setPreferredVolume,
  speakText,
  stopSpeaking,
} from '@/lib/speech';
import { splitEnglishSentences } from '@/lib/textUtils';

interface InteractiveReaderProps {
  article: SimplifiedArticle;
  onSelectWord: (word: string, contextSentence: string) => void;
}

type SpeakingMode =
  | { type: 'idle' }
  | { type: 'full'; paragraphIndex: number; sentenceIndex: number }
  | { type: 'paragraph'; paragraphIndex: number; sentenceIndex: number };

type ReaderFontSize = 'normal' | 'large' | 'xlarge';
type ReaderPaperTheme = 'light' | 'sepia';

interface ParsedToken {
  leading: string;
  core: string;
  trailing: string;
}

interface PhraseSelectionState {
  pIdx: number;
  sIdx: number;
  sentence: string;
  startTokenIdx: number;
  endTokenIdx: number;
  phrase: string;
}

const PLAYBACK_RATES: PlaybackRate[] = [0.75, 0.9, 1.0, 1.15];

function splitIntoSentences(text: string): string[] {
  return splitEnglishSentences(text);
}

function parseWordToken(token: string): ParsedToken {
  const match = token.match(
    /^([^\p{L}\p{N}']*)([\p{L}\p{N}'-]+)([^\p{L}\p{N}']*)$/u
  );
  if (!match) {
    return { leading: token, core: '', trailing: '' };
  }
  return {
    leading: match[1] || '',
    core: match[2] || '',
    trailing: match[3] || '',
  };
}

function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
}

function SoundBars({ light = false }: { light?: boolean }) {
  const barColor = light ? 'bg-white' : 'bg-blue-600 dark:bg-blue-400';
  return (
    <span aria-hidden="true" className="inline-flex h-3.5 items-end gap-[2px]">
      <span
        className={`h-full w-[2.5px] origin-bottom rounded-full ${barColor} animate-sound-bar-1`}
      />
      <span
        className={`h-full w-[2.5px] origin-bottom rounded-full ${barColor} animate-sound-bar-2`}
      />
      <span
        className={`h-full w-[2.5px] origin-bottom rounded-full ${barColor} animate-sound-bar-3`}
      />
    </span>
  );
}

const FONT_SIZE_CLASS: Record<ReaderFontSize, string> = {
  normal: 'text-[16px] leading-[1.8] sm:text-[18px] sm:leading-[1.9]',
  large: 'text-[18px] leading-[1.85] sm:text-[20px] sm:leading-[1.95]',
  xlarge: 'text-[20px] leading-[1.9] sm:text-[22px] sm:leading-[2.0]',
};

export default function InteractiveReader({
  article,
  onSelectWord,
}: InteractiveReaderProps) {
  const [openTranslations, setOpenTranslations] = useState<
    Record<number, boolean>
  >({});
  const [parallelMode, setParallelMode] = useState(false);
  const [phraseSelectMode, setPhraseSelectMode] = useState(false);
  const [activePhrase, setActivePhrase] = useState<PhraseSelectionState | null>(
    null
  );
  const [dragSelection, setDragSelection] = useState<{
    phrase: string;
    contextSentence: string;
  } | null>(null);

  const [showTitleTr, setShowTitleTr] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [speechRate, setSpeechRate] = useState<PlaybackRate>(1.0);
  const [accent, setAccent] = useState<VoiceAccent>('us');
  const [gender, setGender] = useState<VoiceGender>('male');
  const [volume, setVolume] = useState<number>(1);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [fontSize, setFontSize] = useState<ReaderFontSize>('normal');
  const [paperTheme, setPaperTheme] = useState<ReaderPaperTheme>('light');
  const [speakingMode, setSpeakingMode] = useState<SpeakingMode>({
    type: 'idle',
  });
  const [isPaused, setIsPaused] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [totalSteps, setTotalSteps] = useState(0);
  const [stepProgress, setStepProgress] = useState(0); // 0..1 aktif cümle içi ilerleme
  const [ttsSupported, setTtsSupported] = useState(true);
  const [savedWordsSet, setSavedWordsSet] = useState<Set<string>>(new Set());

  const playbackIdRef = useRef(0);
  const activeQueueRef = useRef<
    Array<{ pIdx: number; sIdx: number; text: string }>
  >([]);
  const activeModeTypeRef = useRef<'full' | 'paragraph' | null>(null);
  const activeStepRef = useRef(0);
  const speechRateRef = useRef<PlaybackRate>(1.0);
  const accentRef = useRef<VoiceAccent>('us');
  const genderRef = useRef<VoiceGender>('male');
  const lastNonZeroVolumeRef = useRef<number>(0.8);

  const paragraphSentences = useMemo(
    () => article.paragraphs.map((p) => splitIntoSentences(p.en)),
    [article.paragraphs]
  );

  useEffect(() => {
    setTtsSupported(isSpeechSynthesisSupported());
    const savedAccent = getPreferredAccent();
    const savedGender = getPreferredGender();
    const savedVolume = getPreferredVolume();
    const savedMuted = isPreferredMuted();
    setAccent(savedAccent);
    setGender(savedGender);
    setVolume(savedVolume);
    setIsMuted(savedMuted || savedVolume === 0);
    if (savedVolume > 0) {
      lastNonZeroVolumeRef.current = savedVolume;
    }
    accentRef.current = savedAccent;
    genderRef.current = savedGender;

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

  const handleChangeSpeechRate = (nextRate: PlaybackRate) => {
    speechRateRef.current = nextRate;
    setSpeechRate(nextRate);
    setActiveSpeechRate(nextRate);
  };

  const handleChangeAccent = (nextAccent: VoiceAccent) => {
    accentRef.current = nextAccent;
    setAccent(nextAccent);
    setPreferredAccent(nextAccent);
    if (speakingMode.type !== 'idle') {
      handleStopAudio();
    }
  };

  const handleChangeGender = (nextGender: VoiceGender) => {
    genderRef.current = nextGender;
    setGender(nextGender);
    setPreferredGender(nextGender);
    if (speakingMode.type !== 'idle') {
      handleStopAudio();
    }
  };

  const handleChangeVolume = (nextVolume: number) => {
    const clamped = Math.min(1, Math.max(0, nextVolume));
    setVolume(clamped);
    setPreferredVolume(clamped);
    if (clamped === 0) {
      setIsMuted(true);
      setPreferredMuted(true);
    } else {
      lastNonZeroVolumeRef.current = clamped;
      if (isMuted) {
        setIsMuted(false);
        setPreferredMuted(false);
      }
    }
  };

  const handleToggleMute = () => {
    if (isMuted || volume === 0) {
      const restored =
        volume > 0 ? volume : lastNonZeroVolumeRef.current || 0.8;
      setVolume(restored);
      setIsMuted(false);
      setPreferredVolume(restored);
      setPreferredMuted(false);
    } else {
      lastNonZeroVolumeRef.current = volume > 0 ? volume : 0.8;
      setIsMuted(true);
      setPreferredMuted(true);
    }
  };

  const effectiveVolume = isMuted ? 0 : volume;
  const volumePercent = Math.round(effectiveVolume * 100);

  const cycleFontSize = () => {
    setFontSize((prev) =>
      prev === 'normal' ? 'large' : prev === 'large' ? 'xlarge' : 'normal'
    );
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
    activeQueueRef.current = [];
    activeModeTypeRef.current = null;
    activeStepRef.current = 0;
    setAudioLoading(false);
    setIsPaused(false);
    setActiveStepIndex(0);
    setTotalSteps(0);
    setStepProgress(0);
    setSpeakingMode({ type: 'idle' });
  };

  const handleTogglePauseResume = () => {
    if (audioLoading) return;
    if (isPaused) {
      if (resumeSpeaking()) {
        setIsPaused(false);
      }
    } else if (pauseSpeaking()) {
      setIsPaused(true);
    }
  };

  const playSentenceQueue = (
    queue: Array<{ pIdx: number; sIdx: number; text: string }>,
    modeType: 'full' | 'paragraph',
    startAtStep = 0
  ) => {
    const sessionId = playbackIdRef.current + 1;
    playbackIdRef.current = sessionId;
    activeQueueRef.current = queue;
    activeModeTypeRef.current = modeType;
    setIsPaused(false);
    setTotalSteps(queue.length);

    if (queue.length === 0) return;
    const safeStart = Math.min(Math.max(0, startAtStep), queue.length - 1);

    if (queue[safeStart + 1]?.text) {
      prefetchSpeech(
        queue[safeStart + 1].text,
        accentRef.current,
        genderRef.current
      );
    }

    const playAt = (step: number) => {
      if (playbackIdRef.current !== sessionId) return;
      if (step >= queue.length) {
        setAudioLoading(false);
        setIsPaused(false);
        setStepProgress(0);
        setActiveStepIndex(0);
        setTotalSteps(0);
        activeQueueRef.current = [];
        activeModeTypeRef.current = null;
        setSpeakingMode({ type: 'idle' });
        return;
      }

      const current = queue[step];
      const next = queue[step + 1];
      if (next?.text) {
        prefetchSpeech(next.text, accentRef.current, genderRef.current);
      }

      activeStepRef.current = step;
      setActiveStepIndex(step);
      setStepProgress(0);
      setSpeakingMode({
        type: modeType,
        paragraphIndex: current.pIdx,
        sentenceIndex: current.sIdx,
      });

      speakText(current.text, {
        rate: speechRateRef.current,
        accent: accentRef.current,
        gender: genderRef.current,
        onLoading: (isLoading) => {
          if (playbackIdRef.current === sessionId) {
            setAudioLoading(isLoading);
          }
        },
        onTimeUpdate: (curr, dur) => {
          if (playbackIdRef.current === sessionId && dur > 0) {
            setStepProgress(Math.min(1, Math.max(0, curr / dur)));
          }
        },
        onEnd: () => playAt(step + 1),
        onError: () => {
          if (playbackIdRef.current === sessionId) {
            setAudioLoading(false);
            setIsPaused(false);
            setStepProgress(0);
            setSpeakingMode({ type: 'idle' });
          }
        },
      });
    };

    playAt(safeStart);
  };

  /**
   * -5 sn / +5 sn geri al veya ileri sar; cümle sınırında önceki/sonraki cümleye geçer.
   */
  const handleSkipSeconds = (deltaSeconds: number) => {
    const queue = activeQueueRef.current;
    const modeType = activeModeTypeRef.current;
    if (!modeType || queue.length === 0) return;

    const outcome = seekActiveSpeechBy(deltaSeconds);
    if (outcome === 'prev') {
      const prevStep = Math.max(0, activeStepRef.current - 1);
      playSentenceQueue(queue, modeType, prevStep);
    } else if (outcome === 'next') {
      const nextStep = Math.min(queue.length - 1, activeStepRef.current + 1);
      if (nextStep !== activeStepRef.current) {
        playSentenceQueue(queue, modeType, nextStep);
      }
    }
  };

  /**
   * Seek bar sürükleme/tıklama ile istenen konuma atlar (0 .. totalSteps).
   */
  const handleScrubTo = (rawValue: number) => {
    const queue = activeQueueRef.current;
    const modeType = activeModeTypeRef.current;
    if (!modeType || queue.length === 0) return;

    const clamped = Math.min(queue.length - 0.02, Math.max(0, rawValue));
    const targetStep = Math.floor(clamped);
    const inSentenceFraction = clamped - targetStep;

    if (targetStep === activeStepRef.current) {
      if (seekActiveSpeechToFraction(inSentenceFraction)) {
        setStepProgress(inSentenceFraction);
      }
      return;
    }

    playSentenceQueue(queue, modeType, targetStep);
  };

  const handlePlayFullArticle = () => {
    if (speakingMode.type === 'full') {
      handleTogglePauseResume();
      return;
    }

    const queue: Array<{ pIdx: number; sIdx: number; text: string }> = [
      { pIdx: -1, sIdx: 0, text: article.a2Title },
    ];

    paragraphSentences.forEach((sentences, pIdx) => {
      sentences.forEach((sentence, sIdx) => {
        queue.push({ pIdx, sIdx, text: sentence });
      });
    });

    playSentenceQueue(queue, 'full');
  };

  const handlePlaySingleParagraph = (pIdx: number) => {
    if (
      speakingMode.type === 'paragraph' &&
      speakingMode.paragraphIndex === pIdx
    ) {
      handleTogglePauseResume();
      return;
    }

    const sentences = paragraphSentences[pIdx] || [];
    const queue = sentences.map((sentence, sIdx) => ({
      pIdx,
      sIdx,
      text: sentence,
    }));

    playSentenceQueue(queue, 'paragraph');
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

  /**
   * PC fare sürükleme ile 2-6 kelimelik ifade (phrasal verb / idiom) algılama
   */
  const handleParagraphMouseUp = (paragraphText: string) => {
    if (typeof window === 'undefined') return;
    const sel = window.getSelection();
    const rawText = sel?.toString().replace(/\s+/g, ' ').trim() || '';
    if (!rawText) return;

    const wordParts = rawText.split(' ').filter(Boolean);
    if (wordParts.length >= 2 && wordParts.length <= 6 && rawText.length <= 80) {
      const sentences = splitIntoSentences(paragraphText);
      const hitSentence =
        sentences.find((s) =>
          s.toLowerCase().includes(rawText.toLowerCase().slice(0, 18))
        ) || paragraphText;
      setDragSelection({
        phrase: rawText,
        contextSentence: hitSentence.trim(),
      });
    }
  };

  /**
   * Mobil + PC dokunmatik Çoklu İfade Seçimi (başlangıç + bitiş kelimeye dokun)
   */
  const handleWordClick = (
    core: string,
    sentence: string,
    pIdx: number | undefined,
    sIdx: number,
    tIdx: number,
    tokens: string[]
  ) => {
    setDragSelection(null);

    if (!phraseSelectMode || typeof pIdx !== 'number') {
      onSelectWord(core, sentence.trim());
      return;
    }

    if (
      activePhrase &&
      activePhrase.pIdx === pIdx &&
      activePhrase.sIdx === sIdx
    ) {
      const start = Math.min(activePhrase.startTokenIdx, tIdx);
      const end = Math.max(activePhrase.startTokenIdx, tIdx);
      const sliceText = tokens
        .slice(start, end + 1)
        .join('')
        .replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, '')
        .replace(/\s+/g, ' ')
        .trim();

      const wordsInSlice = sliceText.split(' ').filter(Boolean);
      if (wordsInSlice.length <= 6 && sliceText.length > 0) {
        setActivePhrase({
          pIdx,
          sIdx,
          sentence: sentence.trim(),
          startTokenIdx: start,
          endTokenIdx: end,
          phrase: sliceText,
        });
        return;
      }
    }

    setActivePhrase({
      pIdx,
      sIdx,
      sentence: sentence.trim(),
      startTokenIdx: tIdx,
      endTokenIdx: tIdx,
      phrase: core,
    });
  };

  const renderClickableText = (text: string, pIdx?: number) => {
    const sentences = splitIntoSentences(text);

    return sentences.map((sentence, sIdx) => {
      const isHighlightedSentence =
        typeof pIdx === 'number' &&
        speakingMode.type !== 'idle' &&
        speakingMode.paragraphIndex === pIdx &&
        speakingMode.sentenceIndex === sIdx;

      const tokens = sentence.split(/(\s+)/);
      return (
        <React.Fragment key={sIdx}>
          <span
            className={
              isHighlightedSentence
                ? 'rounded-lg bg-amber-200/80 px-1 py-0.5 text-slate-950 transition-colors duration-200 dark:bg-amber-400/25 dark:text-amber-100'
                : 'transition-colors duration-200'
            }
          >
            {tokens.map((token, tIdx) => {
              if (/^\s+$/.test(token) || !token) {
                return <React.Fragment key={tIdx}>{token}</React.Fragment>;
              }

              const { leading, core, trailing } = parseWordToken(token);
              if (!core || !/\p{L}/u.test(core)) {
                return <React.Fragment key={tIdx}>{token}</React.Fragment>;
              }

              const isSaved = savedWordsSet.has(core.toLowerCase());
              const isInSelectedPhrase =
                phraseSelectMode &&
                activePhrase &&
                activePhrase.pIdx === pIdx &&
                activePhrase.sIdx === sIdx &&
                tIdx >= activePhrase.startTokenIdx &&
                tIdx <= activePhrase.endTokenIdx;

              return (
                <React.Fragment key={tIdx}>
                  {leading}
                  <button
                    type="button"
                    onClick={() =>
                      handleWordClick(core, sentence, pIdx, sIdx, tIdx, tokens)
                    }
                    className={`inline rounded-md px-0.5 py-0.5 text-left font-normal transition-colors hover:bg-blue-100/90 hover:text-blue-900 active:bg-blue-200 dark:hover:bg-blue-500/30 dark:hover:text-blue-100 ${
                      isInSelectedPhrase
                        ? 'bg-violet-200 font-semibold text-violet-950 ring-1 ring-violet-400 dark:bg-violet-500/40 dark:text-white'
                        : isSaved
                        ? 'bg-emerald-100/70 font-medium text-emerald-950 underline decoration-emerald-500 decoration-2 underline-offset-4 dark:bg-emerald-500/20 dark:text-emerald-200'
                        : ''
                    }`}
                  >
                    {core}
                  </button>
                  {trailing}
                </React.Fragment>
              );
            })}
          </span>
          {sIdx < sentences.length - 1 ? ' ' : ''}
        </React.Fragment>
      );
    });
  };

  const activeLevel =
    article.level === 'B2' ? 'B2' : article.level === 'B1' ? 'B1' : 'A2';

  const levelBadgeClass =
    activeLevel === 'B2'
      ? 'bg-violet-50 text-violet-700 ring-1 ring-violet-200/60 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/30'
      : activeLevel === 'B1'
      ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/60 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/30'
      : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/60 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30';

  const levelLabel =
    activeLevel === 'B2'
      ? 'CEFR B2 İleri-Orta Metin'
      : activeLevel === 'B1'
      ? 'CEFR B1 Orta Seviye Metin'
      : 'CEFR A2 Basitleştirilmiş Metin';

  const paperCardClass =
    paperTheme === 'sepia'
      ? 'bg-[#fcf8ee] border-amber-200/80 text-stone-800 dark:bg-[#231f18] dark:border-amber-900/60 dark:text-amber-50'
      : 'bg-white border-slate-200/80 text-slate-800 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100';

  const isTitleSpeaking =
    speakingMode.type === 'full' && speakingMode.paragraphIndex === -1;

  const pendingPhrase = activePhrase
    ? { phrase: activePhrase.phrase, contextSentence: activePhrase.sentence }
    : dragSelection;

  return (
    <div id="reading-section" className="space-y-5">
      {/* Modern Editorial Başlık & Stüdyo Ses Oynatıcı Kartı */}
      <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="p-4 sm:p-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${levelBadgeClass}`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {levelLabel}
              </span>

              {article.fullTextExtracted && (
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                  <FileCheck2 className="h-3 w-3" />
                  Tam Metin
                </span>
              )}

              {article.fromSharedCache && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <Database className="h-3 w-3" />
                  Hızlı Önbellek
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowTitleTr((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Languages className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>
                {showTitleTr ? 'Başlık Çevirisini Gizle' : 'Başlığı Çevir'}
              </span>
            </button>
          </div>

          <h1
            className={`text-xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-3xl dark:text-white ${
              isTitleSpeaking
                ? 'rounded-xl bg-amber-100/80 px-2 py-1 dark:bg-amber-400/20'
                : ''
            }`}
          >
            {renderClickableText(article.a2Title)}
          </h1>

          {(showTitleTr || parallelMode) && article.a2TitleTr && (
            <p className="mt-3 rounded-2xl border border-blue-100 bg-blue-50/70 px-4 py-2.5 text-sm font-semibold text-blue-950 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-100">
              {article.a2TitleTr}
            </p>
          )}
        </div>

        {/* Stüdyo Ses Çubuğu */}
        {ttsSupported && (
          <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-indigo-950 px-4 py-3 text-white sm:px-7 sm:py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePlayFullArticle}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold shadow-md transition-all sm:px-4 sm:py-2.5 sm:text-sm ${
                    speakingMode.type === 'full'
                      ? isPaused
                        ? 'bg-emerald-500 text-white hover:bg-emerald-400'
                        : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                      : 'bg-blue-500 text-white hover:bg-blue-400'
                  }`}
                >
                  {speakingMode.type === 'full' ? (
                    audioLoading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Hazırlanıyor...</span>
                      </>
                    ) : isPaused ? (
                      <>
                        <Play className="h-4 w-4 fill-current" />
                        <span>Devam Et</span>
                      </>
                    ) : (
                      <>
                        <Pause className="h-4 w-4 fill-current" />
                        <span>Duraklat</span>
                      </>
                    )
                  ) : (
                    <>
                      <Headphones className="h-4 w-4" />
                      <span>Haberi Dinle</span>
                    </>
                  )}
                </button>

                {speakingMode.type === 'full' && (
                  <button
                    type="button"
                    onClick={handleStopAudio}
                    title="Oynatmayı Durdur"
                    aria-label="Oynatmayı Durdur"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/90 px-3 py-2 text-xs font-bold text-white shadow-md transition-colors hover:bg-rose-600 sm:py-2.5"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span className="hidden sm:inline">Bitir</span>
                  </button>
                )}

                <div
                  role="group"
                  aria-label="Okuma hızı"
                  className="inline-flex rounded-xl bg-white/10 p-0.5 text-[11px] font-bold sm:text-xs"
                >
                  {PLAYBACK_RATES.map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => handleChangeSpeechRate(rate)}
                      className={`rounded-lg px-2 py-1.5 transition-colors sm:px-2.5 ${
                        speechRate === rate
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {rate}x
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Spiker sesi"
                  className="inline-flex items-center rounded-xl bg-white/10 p-0.5 text-xs font-semibold"
                >
                  <button
                    type="button"
                    onClick={() => handleChangeGender('male')}
                    className={`rounded-lg px-2.5 py-1.5 transition-colors ${
                      gender === 'male'
                        ? 'bg-indigo-500 text-white shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Erkek
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeGender('female')}
                    className={`rounded-lg px-2.5 py-1.5 transition-colors ${
                      gender === 'female'
                        ? 'bg-pink-500 text-white shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Kadın
                  </button>
                </div>

                <div
                  role="group"
                  aria-label="İngilizce aksan"
                  className="inline-flex items-center rounded-xl bg-white/10 p-0.5 text-xs font-semibold"
                >
                  <button
                    type="button"
                    onClick={() => handleChangeAccent('us')}
                    className={`rounded-lg px-2.5 py-1.5 transition-colors ${
                      accent === 'us'
                        ? 'bg-blue-500 text-white shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    US
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeAccent('uk')}
                    className={`rounded-lg px-2.5 py-1.5 transition-colors ${
                      accent === 'uk'
                        ? 'bg-blue-500 text-white shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    UK
                  </button>
                </div>

                {/* Haberi Dinle Ses Açma / Kapatma Barı */}
                <div className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-2.5 py-1.5">
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    title={effectiveVolume === 0 ? 'Sesi Aç' : 'Sesi Kapat'}
                    aria-label={
                      effectiveVolume === 0 ? 'Sesi Aç' : 'Sesi Kapat'
                    }
                    className="text-slate-200 transition-colors hover:text-white"
                  >
                    {effectiveVolume === 0 ? (
                      <VolumeX className="h-4 w-4 text-rose-400" />
                    ) : effectiveVolume < 0.5 ? (
                      <Volume1 className="h-4 w-4 text-blue-300" />
                    ) : (
                      <Volume2 className="h-4 w-4 text-blue-300" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={effectiveVolume}
                    onChange={(e) => handleChangeVolume(Number(e.target.value))}
                    aria-label="Haber ses seviyesi"
                    className="h-1.5 w-16 cursor-pointer appearance-none rounded-full bg-white/25 accent-blue-400 sm:w-20"
                  />
                  <span className="w-8 text-right text-[11px] font-bold tabular-nums text-slate-300">
                    %{volumePercent}
                  </span>
                </div>
              </div>
            </div>

            {/* İleri / Geri Sarma Çubuğu (Haberi Dinle Aktifken) */}
            {speakingMode.type === 'full' && totalSteps > 0 && (
              <div className="mt-3 flex items-center gap-2.5 border-t border-white/10 pt-2.5">
                <button
                  type="button"
                  onClick={() => handleSkipSeconds(-5)}
                  title="5 sn Geri Al / Önceki Cümle"
                  aria-label="Geri Al"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-bold text-slate-200 transition-colors hover:bg-white/20"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>-5s</span>
                </button>

                <input
                  type="range"
                  min={0}
                  max={totalSteps}
                  step={0.02}
                  value={Math.min(totalSteps, activeStepIndex + stepProgress)}
                  onChange={(e) => handleScrubTo(Number(e.target.value))}
                  aria-label="Ses oynatma konumu"
                  className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-white/20 accent-blue-400"
                />

                <button
                  type="button"
                  onClick={() => handleSkipSeconds(5)}
                  title="5 sn İleri Sar / Sonraki Cümle"
                  aria-label="İleri Sar"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-bold text-slate-200 transition-colors hover:bg-white/20"
                >
                  <span>+5s</span>
                  <RotateCw className="h-3.5 w-3.5" />
                </button>

                <span className="shrink-0 text-[11px] font-bold tabular-nums text-slate-300">
                  {activeStepIndex + 1}/{totalSteps}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Okuma Konfor & Görünüm Araç Çubuğu */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-3 sm:px-7 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {/* #2 Paralel EN | TR Modu */}
            <button
              type="button"
              onClick={() => setParallelMode((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                parallelMode
                  ? 'border-blue-500 bg-blue-600 text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              <span>Paralel EN|TR</span>
            </button>

            {/* #4 Çoklu Kelime / İfade Seçme Modu (Mobil + PC uyumlu) */}
            <button
              type="button"
              onClick={() => {
                setPhraseSelectMode((prev) => !prev);
                setActivePhrase(null);
                setDragSelection(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                phraseSelectMode
                  ? 'border-violet-500 bg-violet-600 text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <MousePointerClick className="h-3.5 w-3.5" />
              <span>İfade Seç</span>
            </button>

            <button
              type="button"
              onClick={cycleFontSize}
              title="Yazı Boyutunu Değiştir"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Type className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>
                {fontSize === 'normal'
                  ? 'A'
                  : fontSize === 'large'
                  ? 'A+'
                  : 'A++'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setPaperTheme((t) => (t === 'light' ? 'sepia' : 'light'))
              }
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                paperTheme === 'sepia'
                  ? 'border-amber-300 bg-[#fcf8ee] text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <span>{paperTheme === 'sepia' ? 'Sepya' : 'Kağıt'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {!parallelMode && (
              <button
                type="button"
                onClick={toggleAllTranslations}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Languages className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>
                  {allTranslationsOpen ? 'Çevirileri Gizle' : 'Tüm Çeviriler'}
                </span>
              </button>
            )}

            {(article.originalText || article.originalTitle) && (
              <button
                type="button"
                onClick={() => setShowOriginal((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  showOriginal
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/20 dark:text-indigo-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                <span>
                  {showOriginal ? `${activeLevel} Metni` : 'Orijinal'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Çoklu İfade Seçim Çubuğu (Mobil + PC için yapışkan aksiyon çubuğu) */}
      {(phraseSelectMode || pendingPhrase) && !showOriginal && (
        <div className="sticky top-[70px] z-30 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-violet-300 bg-violet-50/95 px-4 py-3 text-xs text-violet-950 shadow-md backdrop-blur-md dark:border-violet-500/40 dark:bg-violet-950/90 dark:text-violet-100">
          <div className="flex items-center gap-2">
            <MousePointerClick className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-300" />
            {pendingPhrase ? (
              <span>
                Seçilen ifade:{' '}
                <strong className="rounded bg-white px-2 py-0.5 text-violet-800 dark:bg-slate-900 dark:text-violet-200">
                  &ldquo;{pendingPhrase.phrase}&rdquo;
                </strong>
              </span>
            ) : (
              <span>
                <strong>Çoklu İfade Modu:</strong> Bir ifadenin başlangıç ve
                bitiş kelimesine dokun (örn. <em>give</em> → <em>up</em>).
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {pendingPhrase && (
              <button
                type="button"
                onClick={() => {
                  onSelectWord(
                    pendingPhrase.phrase,
                    pendingPhrase.contextSentence
                  );
                  setActivePhrase(null);
                  setDragSelection(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-violet-700"
              >
                <Languages className="h-3.5 w-3.5" />
                <span>İfadeyi Çevir</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setActivePhrase(null);
                setDragSelection(null);
                setPhraseSelectMode(false);
              }}
              aria-label="İfade seçimini kapat"
              className="rounded-lg p-1 text-violet-600 hover:bg-violet-200/60 dark:text-violet-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Tıkla-Çevir İpucu */}
      {!showOriginal && !phraseSelectMode && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-blue-200/60 bg-blue-50/70 px-4 py-2.5 text-xs text-blue-950 sm:text-sm dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-100">
          <BookOpen className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
          <span>
            Tek kelimeye dokunarak çevir; deyim/kalıp için{' '}
            <strong>İfade Seç</strong>&apos;i aç veya PC&apos;de fareyle seç.
          </span>
        </div>
      )}

      {/* Orijinal Haber veya Etkileşimli Paragraflar (Normal / Paralel EN|TR) */}
      {showOriginal ? (
        <div className="rounded-3xl border border-indigo-200/80 bg-white p-5 shadow-sm sm:p-7 dark:border-indigo-900/60 dark:bg-slate-900">
          <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
            <FileText className="h-3.5 w-3.5" />
            Orijinal Haber Metni ({article.source})
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            {article.originalTitle}
          </h2>
          {article.originalText && (
            <p className="mt-3 whitespace-pre-line text-base leading-relaxed text-slate-700 dark:text-slate-300">
              {article.originalText}
            </p>
          )}
          {isSafeHttpUrl(article.originalUrl) && (
            <a
              href={article.originalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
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
              speakingMode.type !== 'idle' &&
              speakingMode.paragraphIndex === idx;
            const isParagraphActive =
              speakingMode.type === 'paragraph' &&
              speakingMode.paragraphIndex === idx;
            const isTranslationVisible = Boolean(openTranslations[idx]);

            return (
              <article
                key={idx}
                onMouseUp={() => handleParagraphMouseUp(para.en)}
                className={`relative overflow-hidden rounded-3xl border p-4 shadow-sm transition-all sm:p-6 ${paperCardClass} ${
                  isSpeakingThis
                    ? 'border-blue-500 ring-2 ring-blue-200/80 dark:border-blue-400 dark:ring-blue-500/30'
                    : ''
                }`}
              >
                {isSpeakingThis && (
                  <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-blue-500 to-indigo-600" />
                )}

                {parallelMode ? (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
                    <div>
                      <span className="mb-1.5 inline-block rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                        English ({activeLevel})
                      </span>
                      <p className={FONT_SIZE_CLASS[fontSize]}>
                        {renderClickableText(para.en, idx)}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-indigo-100/90 bg-indigo-50/40 p-3.5 md:border-l md:border-indigo-200/60 md:bg-indigo-50/30 md:p-4 dark:border-indigo-900/50 dark:bg-indigo-950/30">
                      <span className="mb-1.5 inline-block rounded-md bg-indigo-100/80 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                        Türkçe Paralel Çeviri
                      </span>
                      <p className="text-sm leading-relaxed text-slate-700 sm:text-[15.5px] sm:leading-[1.8] dark:text-slate-200">
                        {para.tr}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className={FONT_SIZE_CLASS[fontSize]}>
                    {renderClickableText(para.en, idx)}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/60 pt-3 dark:border-slate-700/60">
                  <div className="flex flex-wrap items-center gap-2">
                    {ttsSupported && (
                      <>
                        <button
                          type="button"
                          onClick={() => handlePlaySingleParagraph(idx)}
                          className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
                            isParagraphActive
                              ? isPaused
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300'
                                : 'bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-500/20 dark:text-amber-300'
                              : 'bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-500/25'
                          }`}
                        >
                          {isParagraphActive ? (
                            audioLoading ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                <span>Hazırlanıyor...</span>
                              </>
                            ) : isPaused ? (
                              <>
                                <Play className="h-3.5 w-3.5 fill-current" />
                                <span>Devam Et</span>
                              </>
                            ) : (
                              <>
                                <Pause className="h-3.5 w-3.5 fill-current" />
                                <span>Duraklat</span>
                              </>
                            )
                          ) : (
                            <>
                              <Volume2 className="h-3.5 w-3.5" />
                              <span>Paragrafı Dinle</span>
                            </>
                          )}
                        </button>

                        {isParagraphActive && (
                          <button
                            type="button"
                            onClick={handleStopAudio}
                            title="Baştan Durdur"
                            aria-label="Oynatmayı Durdur"
                            className="inline-flex items-center gap-1 rounded-xl bg-rose-100 px-3 py-2 text-xs font-bold text-rose-700 transition-colors hover:bg-rose-200 dark:bg-rose-500/20 dark:text-rose-300"
                          >
                            <Square className="h-3 w-3 fill-current" />
                            <span>Durdur</span>
                          </button>
                        )}
                      </>
                    )}

                    {isSpeakingThis && !audioLoading && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
                        {!isPaused && <SoundBars />}
                        <span>
                          Cümle {speakingMode.sentenceIndex + 1}
                          {isPaused ? ' (Duraklatıldı)' : ''}
                        </span>
                      </span>
                    )}
                  </div>

                  {!parallelMode && (
                    <button
                      type="button"
                      onClick={() => toggleParagraphTranslation(idx)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                        isTranslationVisible
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      <Languages className="h-3.5 w-3.5" />
                      <span>
                        {isTranslationVisible
                          ? 'Çeviriyi Gizle'
                          : 'Türkçe Çeviri'}
                      </span>
                    </button>
                  )}
                </div>

                {/* Paragraf İçi İleri / Geri Sarma + Ses Açma / Kapatma Çubuğu */}
                {isParagraphActive && totalSteps > 0 && (
                  <div className="mt-3 space-y-2 rounded-2xl border border-blue-200/70 bg-blue-50/70 px-3 py-2.5 dark:border-blue-500/30 dark:bg-blue-950/40">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSkipSeconds(-5)}
                        title="5 sn Geri Al / Önceki Cümle"
                        aria-label="Geri Al"
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-slate-700 shadow-sm hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>-5s</span>
                      </button>

                      <input
                        type="range"
                        min={0}
                        max={totalSteps}
                        step={0.02}
                        value={Math.min(
                          totalSteps,
                          activeStepIndex + stepProgress
                        )}
                        onChange={(e) => handleScrubTo(Number(e.target.value))}
                        aria-label="Paragraf ses konumu"
                        className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-blue-200 accent-blue-600 dark:bg-slate-700 dark:accent-blue-400"
                      />

                      <button
                        type="button"
                        onClick={() => handleSkipSeconds(5)}
                        title="5 sn İleri Sar / Sonraki Cümle"
                        aria-label="İleri Sar"
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-slate-700 shadow-sm hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <span>+5s</span>
                        <RotateCw className="h-3 w-3" />
                      </button>

                      <span className="shrink-0 text-[11px] font-bold tabular-nums text-blue-700 dark:text-blue-300">
                        {activeStepIndex + 1}/{totalSteps}
                      </span>
                    </div>

                    {/* Paragraf Ses Açma / Kapatma Barı */}
                    <div className="flex items-center gap-2 border-t border-blue-200/60 pt-2 dark:border-blue-500/20">
                      <button
                        type="button"
                        onClick={handleToggleMute}
                        title={
                          effectiveVolume === 0 ? 'Sesi Aç' : 'Sesi Kapat'
                        }
                        aria-label={
                          effectiveVolume === 0 ? 'Sesi Aç' : 'Sesi Kapat'
                        }
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-slate-700 shadow-sm hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {effectiveVolume === 0 ? (
                          <VolumeX className="h-3.5 w-3.5 text-rose-500" />
                        ) : effectiveVolume < 0.5 ? (
                          <Volume1 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                        )}
                        <span>{effectiveVolume === 0 ? 'Sessiz' : 'Ses'}</span>
                      </button>

                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={effectiveVolume}
                        onChange={(e) =>
                          handleChangeVolume(Number(e.target.value))
                        }
                        aria-label="Paragraf ses seviyesi"
                        className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-blue-200 accent-blue-600 sm:max-w-[180px] dark:bg-slate-700 dark:accent-blue-400"
                      />

                      <span className="w-9 text-right text-[11px] font-bold tabular-nums text-blue-700 dark:text-blue-300">
                        %{volumePercent}
                      </span>
                    </div>
                  </div>
                )}

                {!parallelMode && isTranslationVisible && (
                  <div className="mt-3 rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 text-sm leading-relaxed text-slate-700 dark:border-indigo-900/50 dark:bg-indigo-950/40 dark:text-slate-200">
                    <span className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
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

      {/* #3 Gramer & Kalıp Vurgulayıcı (Grammar Spotlight) */}
      {article.grammarPoints && article.grammarPoints.length > 0 && (
        <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 sm:text-lg dark:text-white">
                Haberdeki Gramer & Kalıplar (Grammar Spotlight)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Bu {activeLevel} haberinde öne çıkan dilbilgisi yapıları ve
                doğal ifadeler
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {article.grammarPoints.map((gp, idx) => (
              <div
                key={idx}
                className="flex flex-col justify-between rounded-2xl border border-amber-200/70 bg-amber-50/40 p-4 dark:border-amber-500/25 dark:bg-amber-950/20"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-extrabold text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">
                      {gp.pattern}
                    </span>
                    {ttsSupported && (
                      <button
                        type="button"
                        onClick={() =>
                          speakText(gp.exampleEn, {
                            rate: speechRateRef.current,
                            accent: accentRef.current,
                            gender: genderRef.current,
                          })
                        }
                        aria-label="Örnek cümleyi dinle"
                        className="rounded-lg bg-white p-1.5 text-amber-700 shadow-sm hover:bg-amber-100 dark:bg-slate-800 dark:text-amber-300"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <p className="mt-2.5 text-sm font-semibold leading-relaxed text-slate-900 dark:text-white">
                    &ldquo;{gp.exampleEn}&rdquo;
                  </p>
                </div>

                <p className="mt-2.5 border-t border-amber-200/60 pt-2 text-xs leading-relaxed text-slate-600 dark:border-amber-500/20 dark:text-slate-300">
                  {gp.explanationTr}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Haberin Anahtar Kelimeleri */}
      {article.keyVocabulary && article.keyVocabulary.length > 0 && (
        <section
          id="key-vocab-section"
          className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="mb-4">
            <h2 className="text-base font-extrabold text-slate-900 sm:text-lg dark:text-white">
              Haberin Önemli Kelimeleri
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {activeLevel} seviyesinde öne çıkan anahtar kelimeler — tek tıkla
              dinleyip SRS kelime defterinize ekleyin
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {article.keyVocabulary.map((vocab, index) => {
              const alreadySaved = savedWordsSet.has(vocab.word.toLowerCase());
              return (
                <div
                  key={`${vocab.word}-${index}`}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200/70 bg-slate-50/70 p-4 transition-colors hover:border-blue-200/80 hover:bg-white dark:border-slate-800 dark:bg-slate-800/60 dark:hover:border-blue-500/40 dark:hover:bg-slate-800"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectWord(vocab.word, vocab.example)}
                        className="text-base font-extrabold text-slate-900 hover:text-blue-600 dark:text-white dark:hover:text-blue-400"
                      >
                        {vocab.word}
                      </button>

                      <div className="flex items-center gap-1.5">
                        {ttsSupported && (
                          <button
                            type="button"
                            onClick={() =>
                              speakText(vocab.word, {
                                rate: speechRateRef.current,
                                accent: accentRef.current,
                                gender: genderRef.current,
                              })
                            }
                            aria-label={`${vocab.word} telaffuzunu dinle`}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-blue-600 shadow-sm hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-400"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleQuickSaveKeyVocab(vocab)}
                          disabled={alreadySaved}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                            alreadySaved
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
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

                    <div className="mt-1 text-sm font-bold text-blue-700 dark:text-blue-400">
                      {vocab.tr}
                    </div>
                  </div>

                  {vocab.example && (
                    <p className="mt-2.5 border-t border-slate-200/70 pt-2 text-xs italic leading-relaxed text-slate-600 dark:border-slate-700 dark:text-slate-300">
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
