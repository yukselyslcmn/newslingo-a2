export type CefrLevel = 'A2' | 'B1';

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
  speakingSentences: string[]; // Konuşma pratiği için 3-5 kısa cümle
  writingPromptEn: string;     // Örn: "Summarize this news in 2-3 simple sentences."
  writingPromptTr: string;     // Örn: "Bu haberi 2-3 basit İngilizce cümleyle özetle."
  originalUrl?: string;
  originalText?: string;
  imageUrl?: string;
  category?: NewsCategory;
  isCustom?: boolean;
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
  score: number;               // 0-100 arası anlaşılırlık ve dilbilgisi puanı
  correctedText: string;       // Düzeltilmiş İngilizce metin
  naturalAlternative: string;  // Daha doğal alternatif
  explanationTr: string;       // Türkçe kısa, motive edici açıklama
  mistakes: Array<{
    original: string;
    fixed: string;
    reasonTr: string;
  }>;
  isDemoFallback?: boolean;
}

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
}

/* ---------------- Faz 2 & 3: Günlük Rutin, Seri, Konuşma ve Senkronizasyon ---------------- */

export type RoutineStepKey = 'read' | 'vocab' | 'writing' | 'speaking';

export interface RoutineStepsState {
  read: boolean;
  vocab: boolean;
  writing: boolean;
  speaking: boolean;
}

export interface DailyProgress {
  date: string; // YYYY-MM-DD (yerel tarih)
  steps: RoutineStepsState;
  activeArticleIds: string[];
}

export interface StreakData {
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: string | null; // YYYY-MM-DD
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
}

export interface SpeechEvaluationResult {
  accuracy: number; // 0-100
  items: WordComparisonItem[];
  transcript: string;
}

export interface SyncStatusInfo {
  configured: boolean;
  userEmail: string | null;
  userId: string | null;
  syncing: boolean;
  lastSyncedAt: string | null;
  error: string | null;
}
