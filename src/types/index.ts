export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export const CEFR_LEVELS: readonly CefrLevel[] = [
  'A1',
  'A2',
  'B1',
  'B2',
  'C1',
  'C2',
] as const;

export const CEFR_LEVEL_META: Record<
  CefrLevel,
  {
    shortLabel: string;
    fullLabel: string;
    descriptionTr: string;
    nextBridge: string;
    badgeClass: string;
    solidClass: string;
    barClass: string;
  }
> = {
  A1: {
    shortLabel: 'A1 Başlangıç',
    fullLabel: 'CEFR A1 Başlangıç Metin',
    descriptionTr: 'Çok kısa, net cümleler (~90–120 kelime), temel sözcükler.',
    nextBridge: 'A1–A2',
    badgeClass:
      'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30',
    solidClass: 'bg-teal-600 text-white',
    barClass: 'bg-teal-500',
  },
  A2: {
    shortLabel: 'A2 Temel',
    fullLabel: 'CEFR A2 Temel Metin',
    descriptionTr: 'Kısa, akıcı cümleler (~120–160 kelime), günlük dil.',
    nextBridge: 'A2–B1',
    badgeClass:
      'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
    solidClass: 'bg-emerald-600 text-white',
    barClass: 'bg-emerald-500',
  },
  B1: {
    shortLabel: 'B1 Orta',
    fullLabel: 'CEFR B1 Orta Seviye Metin',
    descriptionTr: 'Doğal bağlaçlar ve orta seviye yapılar (~185–240 kelime).',
    nextBridge: 'B1–B2',
    badgeClass:
      'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
    solidClass: 'bg-sky-600 text-white',
    barClass: 'bg-sky-500',
  },
  B2: {
    shortLabel: 'B2 Orta-Üstü',
    fullLabel: 'CEFR B2 Orta-Üstü Metin',
    descriptionTr: 'Zengin kalıplar, nüanslı ifadeler (~230–290 kelime).',
    nextBridge: 'B2–C1',
    badgeClass:
      'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
    solidClass: 'bg-blue-600 text-white',
    barClass: 'bg-blue-600',
  },
  C1: {
    shortLabel: 'C1 İleri',
    fullLabel: 'CEFR C1 İleri Seviye Metin',
    descriptionTr: 'Akademik/editöryal akıcılık, ileri deyimler (~280–350 kelime).',
    nextBridge: 'C1–C2',
    badgeClass:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
    solidClass: 'bg-amber-600 text-white',
    barClass: 'bg-amber-500',
  },
  C2: {
    shortLabel: 'C2 Ustalık',
    fullLabel: 'CEFR C2 Ana Dil Düzeyi Metin',
    descriptionTr: 'Economist/NYT derinliğinde özgün üslup (~320–400 kelime).',
    nextBridge: 'C2 Native',
    badgeClass:
      'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
    solidClass: 'bg-rose-700 text-white',
    barClass: 'bg-rose-600',
  },
};

export interface ArticleReadingProgress {
  articleId: string;
  percent: number;
  level: CefrLevel;
  updatedAt: string;
}

export type VoiceAccent = 'us' | 'uk';
export type VoiceGender = 'male' | 'female';
export type PlaybackRate = 0.75 | 0.9 | 1.0 | 1.15;

export type NewsCategory =
  | 'general'
  | 'business'
  | 'health'
  | 'ai'
  | 'technology'
  | 'science'
  | 'climate'
  | 'travel'
  | 'entertainment'
  | 'culture'
  | 'education'
  | 'politics'
  | 'sports'
  | 'custom';

export interface RawNewsItem {
  id: string;
  title: string;
  link: string;
  pubDate: string;
  source: string;
  category: NewsCategory;
  snippet: string;
  content?: string;
  imageUrl?: string;
  isCustom?: boolean;
}

export interface SimplifiedParagraph {
  en: string;
  tr: string;
}

export interface KeyVocabulary {
  word: string;
  tr: string;
  example: string;
}

export interface QuizQuestion {
  questionEn: string;
  questionTr: string;
  options: string[];
  correctIndex: number;
  explanationTr: string;
}

export interface GrammarPoint {
  pattern: string;
  exampleEn: string;
  explanationTr: string;
}

export interface ClozeExercise {
  fullSentence: string;
  blankSentence: string;
  answer: string;
  hintTr: string;
  distractors: string[];
}

export interface SimplifiedArticle {
  id: string;
  level?: CefrLevel;
  originalTitle: string;
  a2Title: string;
  a2TitleTr: string;
  source: string;
  publishedAt: string;
  paragraphs: SimplifiedParagraph[];
  keyVocabulary: KeyVocabulary[];
  speakingSentences: string[];
  writingPromptEn: string;
  writingPromptTr: string;
  quiz?: QuizQuestion[];
  grammarPoints?: GrammarPoint[];
  clozeExercises?: ClozeExercise[];
  originalUrl?: string;
  originalText?: string;
  fullTextExtracted?: boolean;
  imageUrl?: string;
  category?: NewsCategory;
  isCustom?: boolean;
  fromSharedCache?: boolean;
  isDemoFallback?: boolean;
  fallbackNotice?: string;
}

export interface WordLookupResult {
  word: string;
  baseForm: string;
  partOfSpeech: string;
  translationTr: string;
  simpleDefinitionEn: string;
  isDemoFallback?: boolean;
  fallbackNotice?: string;
}

export interface WritingFeedback {
  score: number;
  correctedText: string;
  naturalAlternative: string;
  explanationTr: string;
  mistakes: Array<{
    original: string;
    fixed: string;
    reasonTr: string;
  }>;
  isDemoFallback?: boolean;
}

export type SrsRating = 'again' | 'good' | 'easy';

export interface SavedWord {
  id: string;
  word: string;
  baseForm?: string;
  partOfSpeech?: string;
  translationTr: string;
  simpleDefinitionEn?: string;
  contextSentence: string;
  articleTitle: string;
  articleId?: string;
  savedAt: string;
  mastered: boolean;
  srsStage?: number;
  nextReviewAt?: string;
  lastReviewedAt?: string;
  reviewCount?: number;
}

/* ---------------- Günlük Rutin, Seri, Konuşma, Quiz, Sohbet & İstatistik ---------------- */

export type RoutineStepKey = 'read' | 'vocab' | 'writing' | 'speaking';

export interface RoutineStepsState {
  read: boolean;
  vocab: boolean;
  writing: boolean;
  speaking: boolean;
}

export interface DailyProgress {
  date: string;
  steps: RoutineStepsState;
  activeArticleIds: string[];
}

export interface StreakData {
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: string | null;
  completedToday: boolean;
}

export interface SavedWritingDraft {
  articleId: string;
  userText: string;
  feedback?: WritingFeedback;
  updatedAt: string;
}

export type WordComparisonStatus = 'correct' | 'close' | 'missing';

export interface WordComparisonItem {
  targetWord: string;
  spokenWord?: string;
  status: WordComparisonStatus;
  tipTr?: string;
}

export interface SpeechEvaluationResult {
  accuracy: number;
  fluencyScore?: number;
  overallScore?: number;
  feedbackTr?: string;
  engine?: 'gemini-audio' | 'web-speech';
  items: WordComparisonItem[];
  transcript: string;
}

export interface DailyStatsEntry {
  date: string;
  articlesRead: number;
  wordsSaved: number;
  flashcardsReviewed: number;
  quizScores: number[];
  writingScores: number[];
  speakingScores: number[];
}

export interface MistakeLogEntry {
  id: string;
  type: 'writing' | 'pronunciation';
  original: string;
  correction: string;
  reasonTr: string;
  articleTitle: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'assistant' | 'user';
  textEn: string;
  translationTr?: string;
  correctionTipTr?: string;
  betterWayEn?: string;
  createdAt: string;
}

export interface DailyBriefingData {
  date: string;
  level: CefrLevel;
  headlineTr: string;
  segments: Array<{
    source: string;
    title: string;
    textEn: string;
    textTr: string;
  }>;
}

export interface SyncStatusInfo {
  configured: boolean;
  userEmail: string | null;
  userId: string | null;
  syncing: boolean;
  lastSyncedAt: string | null;
  error: string | null;
}
