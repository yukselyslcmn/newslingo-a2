export type CefrLevel = 'A2' | 'B1' | 'B2';

export type VoiceAccent = 'us' | 'uk';
export type VoiceGender = 'male' | 'female';
export type PlaybackRate = 0.75 | 0.9 | 1.0 | 1.15;

export type NewsCategory =
  | 'general'
  | 'technology'
  | 'science'
  | 'culture'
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
