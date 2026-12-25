'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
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
  Maximize2,
  Minimize2,
  MousePointerClick,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Sparkles,
  Square,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  CEFR_LEVEL_META,
  CEFR_LEVELS,
  CefrLevel,
  KeyVocabulary,
  PlaybackRate,
  SimplifiedArticle,
  VoiceAccent,
  VoiceGender,
} from '@/types';
import {
  getReaderPreferences,
  getSavedWords,
  saveReaderPreferences,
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
  SentenceBoundaryPair,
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

interface SpeechQueueItem {
  pIdx: number;
  text: string;
  sentences: string[];
}

const PLAYBACK_RATES: PlaybackRate[] = [0.75, 0.9, 1.0, 1.15];
const FONT_SIZE_ORDER: ReaderFontSize[] = ['normal', 'large', 'xlarge'];

function formatClockTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function resolveSentenceIndex(
  currentTime: number,
  duration: number,
  boundaries: SentenceBoundaryPair[],
  sentences: string[]
): number {
  if (sentences.length <= 1) return 0;

  if (boundaries.length === sentences.length) {
    for (let i = boundaries.length - 1; i >= 0; i -= 1) {
      if (currentTime + 0.06 >= boundaries[i][0]) {
        return i;
      }
    }
    return 0;
  }

  if (duration > 0) {
    const progress = Math.min(0.9999, Math.max(0, currentTime / duration));
    const weights = sentences.map((s) => Math.max(8, s.length));
    const totalWeight = weights.reduce((acc, w) => acc + w, 0);
    let acc = 0;
    for (let i = 0; i < weights.length; i += 1) {
      acc += weights[i];
      if (progress < acc / totalWeight) {
        return i;
      }
    }
    return sentences.length - 1;
  }

  return 0;
}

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

function isTypingElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function SoundBars() {
  return (
    <span aria-hidden="true" className="inline-flex h-3.5 items-end gap-[2px]">
      <span className="h-full w-[2.5px] origin-bottom rounded-full bg-[#1A73E8] animate-sound-bar-1 dark:bg-teal-400" />
      <span className="h-full w-[2.5px] origin-bottom rounded-full bg-[#1A73E8] animate-sound-bar-2 dark:bg-teal-400" />
      <span className="h-full w-[2.5px] origin-bottom rounded-full bg-[#1A73E8] animate-sound-bar-3 dark:bg-teal-400" />
    </span>
  );
}

const FONT_SIZE_CLASS: Record<ReaderFontSize, string> = {
  normal: 'text-[16px] leading-[1.85] sm:text-[17.5px] sm:leading-[1.9]',
  large: 'text-[18px] leading-[1.85] sm:text-[19.5px] sm:leading-[1.95]',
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
  const [focusMode, setFocusMode] = useState<boolean>(false);
  const [speakingMode, setSpeakingMode] = useState<SpeakingMode>({
    type: 'idle',
  });
  const [isPaused, setIsPaused] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [totalSteps, setTotalSteps] = useState(0);
  const [stepProgress, setStepProgress] = useState(0);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [ttsSupported, setTtsSupported] = useState(true);
  const [savedWordsSet, setSavedWordsSet] = useState<Set<string>>(new Set());

  const playbackIdRef = useRef(0);
  const activeQueueRef = useRef<SpeechQueueItem[]>([]);
  const activeModeTypeRef = useRef<'full' | 'paragraph' | null>(null);
  const activeStepRef = useRef(0);
  const activeSentenceIdxRef = useRef(0);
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
    const prefs = getReaderPreferences();

    setAccent(savedAccent);
    setGender(savedGender);
    setVolume(savedVolume);
    setIsMuted(savedMuted || savedVolume === 0);
    setFontSize(prefs.fontSize);
    setPaperTheme(prefs.paperTheme);
    setFocusMode(prefs.focusMode);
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

  const updateReaderPrefs = (patch: {
    fontSize?: ReaderFontSize;
    paperTheme?: ReaderPaperTheme;
    focusMode?: boolean;
  }) => {
    const next = {
      fontSize: patch.fontSize ?? fontSize,
      paperTheme: patch.paperTheme ?? paperTheme,
      focusMode: patch.focusMode ?? focusMode,
    };
    setFontSize(next.fontSize);
    setPaperTheme(next.paperTheme);
    setFocusMode(next.focusMode);
    saveReaderPreferences(next);
  };

  const stepFontSize = (delta: -1 | 1) => {
    const idx = FONT_SIZE_ORDER.indexOf(fontSize);
    const nextIdx = Math.min(
      FONT_SIZE_ORDER.length - 1,
      Math.max(0, idx + delta)
    );
    updateReaderPrefs({ fontSize: FONT_SIZE_ORDER[nextIdx] });
  };

  const handleChangeSpeechRate = (nextRate: PlaybackRate) => {
    speechRateRef.current = nextRate;
    setSpeechRate(nextRate);
    setActiveSpeechRate(nextRate);
  };

  const handleStopAudio = useCallback(() => {
    playbackIdRef.current += 1;
    stopSpeaking();
    activeQueueRef.current = [];
    activeModeTypeRef.current = null;
    activeStepRef.current = 0;
    activeSentenceIdxRef.current = 0;
    setAudioLoading(false);
    setAudioError(null);
    setIsPaused(false);
    setActiveStepIndex(0);
    setTotalSteps(0);
    setStepProgress(0);
    setAudioCurrentTime(0);
    setAudioDuration(0);
    setSpeakingMode({ type: 'idle' });
  }, []);

  const handleChangeAccent = (nextAccent: VoiceAccent) => {
    accentRef.current = nextAccent;
    setAccent(nextAccent);
    setPreferredAccent(nextAccent);
    setAudioError(null);
    if (speakingMode.type !== 'idle') {
      handleStopAudio();
    }
  };

  const handleChangeGender = (nextGender: VoiceGender) => {
    genderRef.current = nextGender;
    setGender(nextGender);
    setPreferredGender(nextGender);
    setAudioError(null);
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

  const handleTogglePauseResume = useCallback(() => {
    if (audioLoading) return;
    if (isPaused) {
      if (resumeSpeaking()) {
        setIsPaused(false);
      }
    } else if (pauseSpeaking()) {
      setIsPaused(true);
    }
  }, [audioLoading, isPaused]);

  const playParagraphQueue = useCallback(
    (
      queue: SpeechQueueItem[],
      modeType: 'full' | 'paragraph',
      startAtStep = 0
    ) => {
      const sessionId = playbackIdRef.current + 1;
      playbackIdRef.current = sessionId;
      activeQueueRef.current = queue;
      activeModeTypeRef.current = modeType;
      setAudioError(null);
      setIsPaused(false);
      setTotalSteps(queue.length);

      if (queue.length === 0) return;
      const safeStart = Math.min(Math.max(0, startAtStep), queue.length - 1);

      const playAt = (step: number) => {
        if (playbackIdRef.current !== sessionId) return;
        if (step >= queue.length) {
          setAudioLoading(false);
          setIsPaused(false);
          setStepProgress(0);
          setAudioCurrentTime(0);
          setAudioDuration(0);
          setActiveStepIndex(0);
          setTotalSteps(0);
          activeQueueRef.current = [];
          activeModeTypeRef.current = null;
          activeSentenceIdxRef.current = 0;
          setSpeakingMode({ type: 'idle' });
          return;
        }

        const current = queue[step];
        const next = queue[step + 1];

        activeStepRef.current = step;
        activeSentenceIdxRef.current = 0;
        setActiveStepIndex(step);
        setStepProgress(0);
        setAudioCurrentTime(0);
        setAudioDuration(0);
        setSpeakingMode({
          type: modeType,
          paragraphIndex: current.pIdx,
          sentenceIndex: 0,
        });

        speakText(current.text, {
          rate: speechRateRef.current,
          accent: accentRef.current,
          gender: genderRef.current,
          includeBoundaries: true,
          onLoading: (isLoading) => {
            if (playbackIdRef.current === sessionId) {
              setAudioLoading(isLoading);
            }
          },
          onStart: () => {
            // Sonraki paragrafı aktif paragraf başladıktan sonra tek sesle ön-yükle
            if (playbackIdRef.current === sessionId && next?.text) {
              prefetchSpeech(
                next.text,
                accentRef.current,
                genderRef.current,
                true
              );
            }
          },
          onTimeUpdate: (curr, dur, boundaries) => {
            if (playbackIdRef.current !== sessionId) return;
            setAudioCurrentTime(curr);
            if (dur > 0) {
              setAudioDuration(dur);
              setStepProgress(Math.min(1, Math.max(0, curr / dur)));
            }
            const nextSentenceIdx = resolveSentenceIndex(
              curr,
              dur,
              boundaries,
              current.sentences
            );
            if (nextSentenceIdx !== activeSentenceIdxRef.current) {
              activeSentenceIdxRef.current = nextSentenceIdx;
              setSpeakingMode({
                type: modeType,
                paragraphIndex: current.pIdx,
                sentenceIndex: nextSentenceIdx,
              });
            }
          },
          onEnd: () => playAt(step + 1),
          onError: (message) => {
            if (playbackIdRef.current === sessionId) {
              setAudioLoading(false);
              setIsPaused(false);
              setStepProgress(0);
              setAudioCurrentTime(0);
              setAudioDuration(0);
              setSpeakingMode({ type: 'idle' });
              setAudioError(
                message ||
                  'Ses servisine geçici olarak ulaşılamadı. Lütfen tekrar deneyin.'
              );
            }
          },
        });
      };

      playAt(safeStart);
    },
    []
  );

  const handleSkipSeconds = useCallback(
    (deltaSeconds: number) => {
      const queue = activeQueueRef.current;
      const modeType = activeModeTypeRef.current;
      if (!modeType || queue.length === 0) return;

      const outcome = seekActiveSpeechBy(deltaSeconds);
      if (outcome === 'prev') {
        if (activeStepRef.current === 0) {
          if (seekActiveSpeechToFraction(0)) {
            setStepProgress(0);
            setAudioCurrentTime(0);
          }
        } else {
          const prevStep = Math.max(0, activeStepRef.current - 1);
          playParagraphQueue(queue, modeType, prevStep);
        }
      } else if (outcome === 'next') {
        const nextStep = Math.min(queue.length - 1, activeStepRef.current + 1);
        if (nextStep !== activeStepRef.current) {
          playParagraphQueue(queue, modeType, nextStep);
        }
      }
    },
    [playParagraphQueue]
  );

  const handleScrubTo = (rawValue: number) => {
    const queue = activeQueueRef.current;
    const modeType = activeModeTypeRef.current;
    if (!modeType || queue.length === 0) return;

    const clamped = Math.min(queue.length - 0.01, Math.max(0, rawValue));
    const targetStep = Math.floor(clamped);
    const inStepFraction = clamped - targetStep;

    if (targetStep === activeStepRef.current) {
      if (seekActiveSpeechToFraction(inStepFraction)) {
        setStepProgress(inStepFraction);
      }
      return;
    }

    playParagraphQueue(queue, modeType, targetStep);
  };

  const handlePlayFullArticle = useCallback(() => {
    if (speakingMode.type === 'full') {
      handleTogglePauseResume();
      return;
    }

    const queue: SpeechQueueItem[] = [
      {
        pIdx: -1,
        text: article.a2Title,
        sentences: [article.a2Title],
      },
    ];

    article.paragraphs.forEach((para, pIdx) => {
      const cleaned = para.en.replace(/\s+/g, ' ').trim();
      if (!cleaned) return;
      const sentences = paragraphSentences[pIdx] || [cleaned];
      queue.push({
        pIdx,
        text: cleaned,
        sentences: sentences.length > 0 ? sentences : [cleaned],
      });
    });

    playParagraphQueue(queue, 'full');
  }, [
    speakingMode.type,
    handleTogglePauseResume,
    article.a2Title,
    article.paragraphs,
    paragraphSentences,
    playParagraphQueue,
  ]);

  const handlePlaySingleParagraph = (pIdx: number) => {
    if (
      speakingMode.type === 'paragraph' &&
      speakingMode.paragraphIndex === pIdx
    ) {
      handleTogglePauseResume();
      return;
    }

    const cleaned = (article.paragraphs[pIdx]?.en || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) return;

    const sentences = paragraphSentences[pIdx] || [cleaned];
    const queue: SpeechQueueItem[] = [
      {
        pIdx,
        text: cleaned,
        sentences: sentences.length > 0 ? sentences : [cleaned],
      },
    ];

    playParagraphQueue(queue, 'paragraph');
  };

  // Seçenek 2: PC Klavye Kısayolları (Space, ←/→, T, F)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingElement(e.target)) return;

      if (e.code === 'Space' && ttsSupported) {
        e.preventDefault();
        if (speakingMode.type === 'idle') {
          handlePlayFullArticle();
        } else {
          handleTogglePauseResume();
        }
      } else if (e.key === 'ArrowLeft' && speakingMode.type !== 'idle') {
        e.preventDefault();
        handleSkipSeconds(-5);
      } else if (e.key === 'ArrowRight' && speakingMode.type !== 'idle') {
        e.preventDefault();
        handleSkipSeconds(5);
      } else if (e.key.toLowerCase() === 't') {
        setParallelMode((p) => !p);
      } else if (e.key.toLowerCase() === 'f') {
        setFocusMode((prev) => {
          const next = !prev;
          saveReaderPreferences({ fontSize, paperTheme, focusMode: next });
          return next;
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    ttsSupported,
    speakingMode.type,
    handlePlayFullArticle,
    handleTogglePauseResume,
    handleSkipSeconds,
    fontSize,
    paperTheme,
  ]);

  const handleQuickSaveKeyVocab = (vocab: KeyVocabulary) => {
    saveWordToNotebook({
      word: vocab.word,
      translationTr: vocab.tr,
      contextSentence: vocab.example,
      articleTitle: article.a2Title,
      articleId: article.id,
    });
  };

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
                ? 'rounded-md bg-blue-100/90 px-1 py-0.5 text-slate-950 transition-colors duration-200 dark:bg-teal-500/25 dark:text-teal-50'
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
                    className={`inline rounded px-0.5 py-0.5 text-left font-normal transition-colors hover:bg-blue-100 hover:text-blue-950 active:bg-blue-200 dark:hover:bg-teal-500/30 dark:hover:text-teal-50 ${
                      isInSelectedPhrase
                        ? 'bg-amber-200 font-semibold text-amber-950 ring-1 ring-amber-400 dark:bg-amber-500/35 dark:text-white'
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

  const activeLevel: CefrLevel = CEFR_LEVELS.includes(article.level as CefrLevel)
    ? (article.level as CefrLevel)
    : 'A2';
  const levelMeta = CEFR_LEVEL_META[activeLevel];

  const paperCardClass =
    paperTheme === 'sepia'
      ? 'bg-[#FBF8F1] border-[#E6DEC8] text-[#1F1B16] dark:bg-[#1C1A16] dark:border-[#3A3428] dark:text-[#F3ECE0]'
      : 'bg-white border-slate-200/90 text-slate-800 dark:bg-[#181F23] dark:border-[#2B373E] dark:text-[#ECF2F5]';

  const isTitleSpeaking =
    speakingMode.type === 'full' && speakingMode.paragraphIndex === -1;

  const pendingPhrase = activePhrase
    ? { phrase: activePhrase.phrase, contextSentence: activePhrase.sentence }
    : dragSelection;

  const hasSidebar =
    !focusMode &&
    ((article.grammarPoints && article.grammarPoints.length > 0) ||
      (article.keyVocabulary && article.keyVocabulary.length > 0));

  return (
    <div id="reading-section" className="space-y-4">
      {/* Başlık Kartı (Sayfayla birlikte kayar) */}
      <div className="nl-card overflow-hidden">
        <div className="p-4 sm:p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-xs font-bold ${levelMeta.badgeClass}`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {levelMeta.fullLabel}
              </span>

              {article.fullTextExtracted && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                  <FileCheck2 className="h-3 w-3" />
                  Tam Metin
                </span>
              )}

              {article.fromSharedCache && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600 dark:bg-[#1F282D] dark:text-[#93A5B1]">
                  <Database className="h-3 w-3" />
                  Önbellek
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowTitleTr((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#ECF2F5]"
            >
              <Languages className="h-3.5 w-3.5 text-[#1A73E8] dark:text-teal-400" />
              <span>{showTitleTr ? 'Başlığı Gizle' : 'Başlığı Çevir'}</span>
            </button>
          </div>

          <h1
            className={`font-editorial text-2xl font-bold leading-snug tracking-tight text-slate-900 sm:text-3xl dark:text-[#ECF2F5] ${
              isTitleSpeaking
                ? 'rounded-lg bg-blue-100/80 px-2 py-1 dark:bg-teal-500/20'
                : ''
            }`}
          >
            {renderClickableText(article.a2Title)}
          </h1>

          {(showTitleTr || parallelMode) && article.a2TitleTr && (
            <p className="mt-3 rounded-xl border border-blue-200/70 bg-blue-50/70 px-3.5 py-2.5 text-sm font-semibold text-slate-800 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-[#ECF2F5]">
              {article.a2TitleTr}
            </p>
          )}
        </div>
      </div>

      {/* PC & Mobil Üstte Sabit (Sticky) Ses Oynatıcı + Okuma Araç Çubuğu */}
      <div
        role="region"
        aria-label="Sabit Ses ve Okuma Araç Çubuğu"
        className="sticky top-[62px] z-30 overflow-hidden rounded-2xl border border-slate-300/80 bg-white/95 shadow-lg shadow-slate-900/10 backdrop-blur-xl dark:border-[#2B373E] dark:bg-[#141A1D]/95 dark:shadow-black/45"
      >
        {/* Katman 1: Stüdyo Ses Çubuğu (Haberi Dinle / Paragraf Oynatma / Hız / Ses / Sarma Çubuğu) */}
        {ttsSupported && (
          <div className="bg-[#0F1D36] px-3 py-2 text-white sm:px-5 sm:py-2.5 dark:bg-[#0B1218]">
            <div className="no-scrollbar flex flex-nowrap items-center justify-between gap-2 overflow-x-auto sm:flex-wrap">
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={
                    speakingMode.type !== 'idle'
                      ? handleTogglePauseResume
                      : handlePlayFullArticle
                  }
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold shadow-sm transition-colors sm:px-3.5 sm:py-2 sm:text-sm ${
                    speakingMode.type !== 'idle'
                      ? isPaused
                        ? 'bg-emerald-500 text-white hover:bg-emerald-400'
                        : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                      : 'bg-[#1A73E8] text-white hover:bg-blue-500 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400'
                  }`}
                >
                  {speakingMode.type !== 'idle' ? (
                    audioLoading ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin sm:h-4 sm:w-4" />
                        <span>Hazırlanıyor...</span>
                      </>
                    ) : isPaused ? (
                      <>
                        <Play className="h-3.5 w-3.5 fill-current sm:h-4 sm:w-4" />
                        <span>Devam Et</span>
                      </>
                    ) : (
                      <>
                        <Pause className="h-3.5 w-3.5 fill-current sm:h-4 sm:w-4" />
                        <span>Duraklat</span>
                      </>
                    )
                  ) : (
                    <>
                      <Headphones className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                      <span>Haberi Dinle</span>
                    </>
                  )}
                </button>

                {speakingMode.type !== 'idle' && (
                  <button
                    type="button"
                    onClick={handleStopAudio}
                    title="Oynatmayı Durdur"
                    aria-label="Oynatmayı Durdur"
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-rose-500 sm:px-3 sm:py-2"
                  >
                    <Square className="h-3 w-3 fill-current sm:h-3.5 sm:w-3.5" />
                    <span>Durdur</span>
                  </button>
                )}

                <div
                  role="group"
                  aria-label="Okuma hızı"
                  className="inline-flex shrink-0 rounded-lg bg-white/10 p-0.5 font-mono text-[11px] font-bold"
                >
                  {PLAYBACK_RATES.map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => handleChangeSpeechRate(rate)}
                      className={`rounded-md px-1.5 py-1 transition-colors sm:px-2 ${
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

              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                <div
                  role="group"
                  aria-label="Spiker sesi"
                  className="inline-flex shrink-0 items-center rounded-lg bg-white/10 p-0.5 text-[11px] font-semibold sm:text-xs"
                >
                  <button
                    type="button"
                    onClick={() => handleChangeGender('male')}
                    className={`rounded-md px-2 py-1 transition-colors ${
                      gender === 'male'
                        ? 'bg-[#1A73E8] text-white dark:bg-teal-500 dark:text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Erkek
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeGender('female')}
                    className={`rounded-md px-2 py-1 transition-colors ${
                      gender === 'female'
                        ? 'bg-[#1A73E8] text-white dark:bg-teal-500 dark:text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Kadın
                  </button>
                </div>

                <div
                  role="group"
                  aria-label="İngilizce aksan"
                  className="inline-flex shrink-0 items-center rounded-lg bg-white/10 p-0.5 font-mono text-[11px] font-bold sm:text-xs"
                >
                  <button
                    type="button"
                    onClick={() => handleChangeAccent('us')}
                    className={`rounded-md px-2 py-1 transition-colors ${
                      accent === 'us'
                        ? 'bg-white text-slate-900'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    US
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeAccent('uk')}
                    className={`rounded-md px-2 py-1 transition-colors ${
                      accent === 'uk'
                        ? 'bg-white text-slate-900'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    UK
                  </button>
                </div>

                {/* Ses Açma / Kapatma & Düzey Barı */}
                <div className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white/10 px-2 py-1 sm:px-2.5">
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    title={effectiveVolume === 0 ? 'Sesi Aç' : 'Sesi Kapat'}
                    aria-label={
                      effectiveVolume === 0 ? 'Sesi Aç' : 'Sesi Kapat'
                    }
                    className="text-slate-200 hover:text-white"
                  >
                    {effectiveVolume === 0 ? (
                      <VolumeX className="h-3.5 w-3.5 text-rose-400 sm:h-4 sm:w-4" />
                    ) : effectiveVolume < 0.5 ? (
                      <Volume1 className="h-3.5 w-3.5 text-sky-300 sm:h-4 sm:w-4" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-sky-300 sm:h-4 sm:w-4" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={effectiveVolume}
                    onChange={(e) => handleChangeVolume(Number(e.target.value))}
                    aria-label="Ses seviyesi"
                    className="h-1.5 w-14 cursor-pointer appearance-none rounded-full bg-white/25 accent-sky-400 sm:w-20"
                  />
                  <span className="w-8 text-right font-mono text-[11px] font-bold tabular-nums text-slate-300">
                    %{volumePercent}
                  </span>
                </div>
              </div>
            </div>

            {/* Sabit İleri / Geri Sarma Çubuğu (Hem Haberi Dinle hem Paragrafı Dinle Aktifken) */}
            {speakingMode.type !== 'idle' && totalSteps > 0 && (
              <div className="mt-2 flex items-center gap-2 border-t border-white/10 pt-2">
                <span className="hidden shrink-0 items-center gap-1.5 rounded-md bg-white/10 px-2 py-0.5 font-mono text-[11px] font-bold text-teal-300 sm:inline-flex">
                  {!isPaused && !audioLoading && <SoundBars />}
                  <span>
                    {speakingMode.type === 'paragraph'
                      ? `Paragraf ${speakingMode.paragraphIndex + 1} · Cümle ${speakingMode.sentenceIndex + 1}`
                      : speakingMode.paragraphIndex === -1
                      ? 'Başlık'
                      : `P${speakingMode.paragraphIndex + 1} · Cümle ${speakingMode.sentenceIndex + 1}`}
                    {isPaused ? ' (Duraklatıldı)' : ''}
                  </span>
                </span>

                <button
                  type="button"
                  onClick={() => handleSkipSeconds(-5)}
                  title="5 sn Geri Al / Önceki Cümle"
                  aria-label="Geri Al"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2 py-1 font-mono text-[11px] font-bold text-slate-200 hover:bg-white/20"
                >
                  <RotateCcw className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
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
                  className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-white/20 accent-sky-400"
                />

                <button
                  type="button"
                  onClick={() => handleSkipSeconds(5)}
                  title="5 sn İleri Sar / Sonraki Cümle"
                  aria-label="İleri Sar"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2 py-1 font-mono text-[11px] font-bold text-slate-200 hover:bg-white/20"
                >
                  <span>+5s</span>
                  <RotateCw className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                </button>

                <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums text-teal-300">
                  {totalSteps === 1
                    ? audioDuration > 0
                      ? `${formatClockTime(audioCurrentTime)} / ${formatClockTime(audioDuration)}`
                      : `Cümle ${speakingMode.sentenceIndex + 1}/${Math.max(1, paragraphSentences[speakingMode.paragraphIndex]?.length || 1)}`
                    : `${activeStepIndex + 1}/${totalSteps}`}
                </span>
              </div>
            )}

            {audioError && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1.5 text-xs text-rose-100">
                <span className="inline-flex items-center gap-1.5">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-300" />
                  <span>{audioError}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setAudioError(null)}
                  aria-label="Hata mesajını kapat"
                  className="rounded p-0.5 text-rose-200 hover:bg-rose-400/20"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Katman 2: Sabit Okuma Konfor & Görünüm Araç Çubuğu */}
        <div className="no-scrollbar flex flex-nowrap items-center justify-between gap-1.5 overflow-x-auto border-t border-slate-200/80 bg-slate-50/95 px-3 py-2 sm:flex-wrap sm:px-5 sm:py-2.5 dark:border-[#2B373E] dark:bg-[#141A1D]/95">
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setParallelMode((prev) => !prev)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                parallelMode
                  ? 'border-[#1A73E8] bg-[#1A73E8] text-white dark:border-teal-500 dark:bg-teal-500 dark:text-slate-950'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#2B373E] dark:bg-[#181F23] dark:text-[#ECF2F5]'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              <span>Paralel EN|TR</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPhraseSelectMode((prev) => !prev);
                setActivePhrase(null);
                setDragSelection(null);
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                phraseSelectMode
                  ? 'border-amber-500 bg-amber-500 text-slate-950'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#2B373E] dark:bg-[#181F23] dark:text-[#ECF2F5]'
              }`}
            >
              <MousePointerClick className="h-3.5 w-3.5" />
              <span>İfade Seç</span>
            </button>

            <div className="inline-flex shrink-0 items-center rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-bold dark:border-[#2B373E] dark:bg-[#181F23]">
              <button
                type="button"
                disabled={fontSize === 'normal'}
                onClick={() => stepFontSize(-1)}
                title="Yazıyı Küçült"
                className="rounded-md px-2 py-1 text-slate-700 hover:bg-slate-100 disabled:opacity-35 dark:text-[#ECF2F5] dark:hover:bg-[#1F282D]"
              >
                A-
              </button>
              <button
                type="button"
                disabled={fontSize === 'xlarge'}
                onClick={() => stepFontSize(1)}
                title="Yazıyı Büyüt"
                className="rounded-md px-2 py-1 text-slate-700 hover:bg-slate-100 disabled:opacity-35 dark:text-[#ECF2F5] dark:hover:bg-[#1F282D]"
              >
                A+
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                updateReaderPrefs({
                  paperTheme: paperTheme === 'light' ? 'sepia' : 'light',
                })
              }
              className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                paperTheme === 'sepia'
                  ? 'border-amber-300 bg-[#FBF8F1] text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#2B373E] dark:bg-[#181F23] dark:text-[#ECF2F5]'
              }`}
            >
              <span>{paperTheme === 'sepia' ? 'Sepya Açık' : 'Sepya Kağıt'}</span>
            </button>

            <button
              type="button"
              onClick={() => updateReaderPrefs({ focusMode: !focusMode })}
              title="Yan panelleri gizle (Kısayol: F)"
              className={`hidden shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors lg:inline-flex ${
                focusMode
                  ? 'border-[#1A73E8] bg-[#1A73E8] text-white dark:border-teal-500 dark:bg-teal-500 dark:text-slate-950'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#2B373E] dark:bg-[#181F23] dark:text-[#ECF2F5]'
              }`}
            >
              {focusMode ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
              <span>{focusMode ? 'Odak Açık' : 'Odak Modu'}</span>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {!parallelMode && (
              <button
                type="button"
                onClick={toggleAllTranslations}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-[#2B373E] dark:bg-[#181F23] dark:text-[#ECF2F5]"
              >
                <Languages className="h-3.5 w-3.5 text-[#1A73E8] dark:text-teal-400" />
                <span>
                  {allTranslationsOpen ? 'Çevirileri Gizle' : 'Tüm Çeviriler'}
                </span>
              </button>
            )}

            {(article.originalText || article.originalTitle) && (
              <button
                type="button"
                onClick={() => setShowOriginal((prev) => !prev)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  showOriginal
                    ? 'border-[#1A73E8] bg-blue-50 text-[#1A73E8] dark:border-teal-500/40 dark:bg-teal-500/15 dark:text-teal-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#2B373E] dark:bg-[#181F23] dark:text-[#ECF2F5]'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                <span>{showOriginal ? `${activeLevel} Metni` : 'Orijinal'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Çoklu İfade Seçim Çubuğu (Sabit çubuğun altında entegre) */}
        {(phraseSelectMode || pendingPhrase) && !showOriginal && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-300 bg-amber-50/95 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-[#231F16]/95 dark:text-amber-100">
            <div className="flex items-center gap-2">
              <MousePointerClick className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              {pendingPhrase ? (
                <span>
                  Seçilen ifade:{' '}
                  <strong className="rounded bg-white px-2 py-0.5 text-slate-900 dark:bg-[#181F23] dark:text-amber-200">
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
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1A73E8] px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700 dark:bg-teal-500 dark:text-slate-950"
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
                className="rounded-lg p-1 text-amber-700 hover:bg-amber-200/60 dark:text-amber-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Ana 2 Sütunlu Okuma Alanı (Odak Modunda Tam Genişlik Ortalanır) */}
      <div
        className={`grid grid-cols-1 gap-5 ${
          hasSidebar ? 'lg:grid-cols-12' : ''
        }`}
      >
        <div
          className={`space-y-4 ${
            hasSidebar ? 'lg:col-span-8' : 'mx-auto w-full max-w-3xl'
          }`}
        >
          {/* Tıkla-Çevir İpucu */}
          {!showOriginal && !phraseSelectMode && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2 text-xs text-slate-600 dark:border-[#2B373E] dark:bg-[#181F23] dark:text-[#93A5B1]">
              <span className="inline-flex items-center gap-2">
                <BookOpen className="h-4 w-4 shrink-0 text-[#1A73E8] dark:text-teal-400" />
                <span>
                  Kelimeye dokunarak bağlam içi çevirisini gör; deyim için{' '}
                  <strong className="text-slate-800 dark:text-[#ECF2F5]">
                    İfade Seç
                  </strong>
                  &apos;i aç.
                </span>
              </span>
              <span className="hidden shrink-0 font-mono text-[10px] text-slate-400 sm:inline">
                Space · ←/→ · T · F
              </span>
            </div>
          )}

          {/* Orijinal Haber veya Etkileşimli Paragraflar */}
          {showOriginal ? (
            <div className="nl-card p-5 sm:p-7">
              <div className="mb-3 inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-bold text-[#1A73E8] dark:bg-teal-500/15 dark:text-teal-300">
                <FileText className="h-3.5 w-3.5" />
                Orijinal Haber Metni ({article.source})
              </div>
              <h2 className="font-editorial text-xl font-bold text-slate-900 dark:text-[#ECF2F5]">
                {article.originalTitle}
              </h2>
              {article.originalText && (
                <p className="mt-3 whitespace-pre-line text-base leading-relaxed text-slate-700 dark:text-[#93A5B1]">
                  {article.originalText}
                </p>
              )}
              {isSafeHttpUrl(article.originalUrl) && (
                <a
                  href={article.originalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#0F1D36] px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 dark:bg-teal-500 dark:text-slate-950"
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
                    className={`relative overflow-hidden rounded-2xl border p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all sm:p-6 ${paperCardClass} ${
                      isSpeakingThis
                        ? 'border-[#1A73E8] ring-2 ring-blue-200/80 dark:border-teal-400 dark:ring-teal-500/30'
                        : ''
                    }`}
                  >
                    {isSpeakingThis && (
                      <div className="absolute inset-y-0 left-0 w-1 bg-[#1A73E8] dark:bg-teal-400" />
                    )}

                    {parallelMode ? (
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
                        <div>
                          <span className="mb-1.5 inline-block rounded bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#1A73E8] dark:bg-teal-500/15 dark:text-teal-300">
                            English ({activeLevel})
                          </span>
                          <p className={FONT_SIZE_CLASS[fontSize]}>
                            {renderClickableText(para.en, idx)}
                          </p>
                        </div>

                        <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 dark:border-[#2B373E] dark:bg-[#1F282D]">
                          <span className="mb-1.5 inline-block rounded bg-slate-200/70 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-600 dark:bg-[#2B373E] dark:text-[#93A5B1]">
                            Türkçe Paralel Çeviri
                          </span>
                          <p className="text-sm leading-relaxed text-slate-700 sm:text-[15.5px] sm:leading-[1.8] dark:text-[#ECF2F5]">
                            {para.tr}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p className={FONT_SIZE_CLASS[fontSize]}>
                        {renderClickableText(para.en, idx)}
                      </p>
                    )}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/60 pt-3 dark:border-[#2B373E]">
                      <div className="flex flex-wrap items-center gap-2">
                        {ttsSupported && (
                          <>
                            <button
                              type="button"
                              onClick={() => handlePlaySingleParagraph(idx)}
                              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                                isParagraphActive
                                  ? isPaused
                                    ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300'
                                    : 'bg-amber-100 text-amber-900 hover:bg-amber-200 dark:bg-amber-500/20 dark:text-amber-300'
                                  : 'bg-blue-50 text-[#1A73E8] hover:bg-blue-100 dark:bg-teal-500/15 dark:text-teal-300 dark:hover:bg-teal-500/25'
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
                                className="inline-flex items-center gap-1 rounded-xl bg-rose-100 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-200 dark:bg-rose-500/20 dark:text-rose-300"
                              >
                                <Square className="h-3 w-3 fill-current" />
                                <span>Durdur</span>
                              </button>
                            )}
                          </>
                        )}

                        {isSpeakingThis && !audioLoading && (
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-[#1A73E8] dark:text-teal-400">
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
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                            isTranslationVisible
                              ? 'bg-blue-50 text-[#1A73E8] dark:bg-teal-500/15 dark:text-teal-300'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-[#1F282D] dark:text-[#93A5B1]'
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

                    {/* Paragraf İçi İleri / Geri Sarma + Ses Seviyesi Çubuğu */}
                    {isParagraphActive && totalSteps > 0 && (
                      <div className="mt-3 space-y-2 rounded-xl border border-blue-200/80 bg-blue-50/70 px-3 py-2.5 dark:border-teal-500/30 dark:bg-[#141A1D]">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSkipSeconds(-5)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2 py-1 font-mono text-[11px] font-bold text-slate-700 shadow-sm dark:bg-[#1F282D] dark:text-[#ECF2F5]"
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
                            onChange={(e) =>
                              handleScrubTo(Number(e.target.value))
                            }
                            aria-label="Paragraf ses konumu"
                            className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-blue-200 accent-[#1A73E8] dark:bg-[#2B373E] dark:accent-teal-400"
                          />

                          <button
                            type="button"
                            onClick={() => handleSkipSeconds(5)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2 py-1 font-mono text-[11px] font-bold text-slate-700 shadow-sm dark:bg-[#1F282D] dark:text-[#ECF2F5]"
                          >
                            <span>+5s</span>
                            <RotateCw className="h-3 w-3" />
                          </button>

                          <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums text-[#1A73E8] dark:text-teal-300">
                            {audioDuration > 0
                              ? `${formatClockTime(audioCurrentTime)} / ${formatClockTime(audioDuration)}`
                              : `${speakingMode.sentenceIndex + 1}/${Math.max(1, paragraphSentences[idx]?.length || 1)}`}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 border-t border-blue-200/60 pt-2 dark:border-[#2B373E]">
                          <button
                            type="button"
                            onClick={handleToggleMute}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-slate-700 shadow-sm dark:bg-[#1F282D] dark:text-[#ECF2F5]"
                          >
                            {effectiveVolume === 0 ? (
                              <VolumeX className="h-3.5 w-3.5 text-rose-500" />
                            ) : effectiveVolume < 0.5 ? (
                              <Volume1 className="h-3.5 w-3.5 text-[#1A73E8] dark:text-teal-400" />
                            ) : (
                              <Volume2 className="h-3.5 w-3.5 text-[#1A73E8] dark:text-teal-400" />
                            )}
                            <span>
                              {effectiveVolume === 0 ? 'Sessiz' : 'Ses'}
                            </span>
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
                            className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-blue-200 accent-[#1A73E8] sm:max-w-[180px] dark:bg-[#2B373E] dark:accent-teal-400"
                          />

                          <span className="w-9 text-right font-mono text-[11px] font-bold tabular-nums text-[#1A73E8] dark:text-teal-300">
                            %{volumePercent}
                          </span>
                        </div>
                      </div>
                    )}

                    {!parallelMode && isTranslationVisible && (
                      <div className="mt-3 rounded-xl border border-slate-200/80 bg-slate-50/90 p-3.5 text-sm leading-relaxed text-slate-700 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#ECF2F5]">
                        <span className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-[#1A73E8] dark:text-teal-400">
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
        </div>

        {/* Sağ 4 Sütun: Gramer Odağı & Haberin Kelimeleri (Odak Modunda Gizlenir) */}
        {hasSidebar && (
          <aside className="space-y-4 lg:col-span-4">
            {article.grammarPoints && article.grammarPoints.length > 0 && (
              <section className="nl-card p-4 sm:p-5">
                <div className="mb-3 flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                    <GraduationCap className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900 dark:text-[#ECF2F5]">
                      Gramer Odağı ({activeLevel})
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-[#93A5B1]">
                      Haberde öne çıkan yapılar
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {article.grammarPoints.map((gp, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-[#2B373E] dark:bg-[#1F282D]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-md bg-amber-100/90 px-2 py-0.5 text-[11px] font-extrabold text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">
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
                            className="rounded-lg bg-white p-1 text-[#1A73E8] shadow-sm hover:bg-blue-50 dark:bg-[#181F23] dark:text-teal-400"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="mt-2 text-xs font-semibold leading-relaxed text-slate-900 dark:text-[#ECF2F5]">
                        &ldquo;{gp.exampleEn}&rdquo;
                      </p>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-[#93A5B1]">
                        {gp.explanationTr}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {article.keyVocabulary && article.keyVocabulary.length > 0 && (
              <section id="key-vocab-section" className="nl-card p-4 sm:p-5">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900 dark:text-[#ECF2F5]">
                      Haberin Kelimeleri ({article.keyVocabulary.length})
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-[#93A5B1]">
                      Tek tıkla SRS defterine ekle
                    </p>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-[#2B373E]">
                  {article.keyVocabulary.map((vocab, index) => {
                    const alreadySaved = savedWordsSet.has(
                      vocab.word.toLowerCase()
                    );
                    return (
                      <div
                        key={`${vocab.word}-${index}`}
                        className="py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onSelectWord(vocab.word, vocab.example)
                            }
                            className="text-sm font-extrabold text-slate-900 hover:text-[#1A73E8] dark:text-[#ECF2F5] dark:hover:text-teal-300"
                          >
                            {vocab.word}
                          </button>

                          <div className="flex items-center gap-1">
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
                                aria-label={`${vocab.word} dinle`}
                                className="rounded-lg p-1 text-[#1A73E8] hover:bg-blue-50 dark:text-teal-400 dark:hover:bg-[#1F282D]"
                              >
                                <Volume2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleQuickSaveKeyVocab(vocab)}
                              disabled={alreadySaved}
                              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition-colors ${
                                alreadySaved
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                  : 'bg-[#1A73E8] text-white hover:bg-blue-700 dark:bg-teal-500 dark:text-slate-950'
                              }`}
                            >
                              {alreadySaved ? (
                                <>
                                  <BookmarkCheck className="h-3 w-3" />
                                  <span>Eklendi</span>
                                </>
                              ) : (
                                <>
                                  <BookmarkPlus className="h-3 w-3" />
                                  <span>Ekle</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="text-xs font-semibold text-[#1A73E8] dark:text-teal-400">
                          {vocab.tr}
                        </div>
                        {vocab.example && (
                          <p className="mt-1 text-[11px] italic leading-relaxed text-slate-500 dark:text-[#93A5B1]">
                            &ldquo;{vocab.example}&rdquo;
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
