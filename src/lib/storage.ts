import {
  ArticleReadingProgress,
  CEFR_LEVELS,
  CefrLevel,
  DailyProgress,
  DailyStatsEntry,
  MistakeLogEntry,
  RawNewsItem,
  RoutineStepKey,
  RoutineStepsState,
  SavedWord,
  SavedWritingDraft,
  SimplifiedArticle,
  SrsRating,
  StreakData,
  WritingFeedback,
} from '@/types';
import { getSupabaseClient } from '@/lib/supabase';

const SAVED_WORDS_KEY = 'newslingo_saved_words';
const RAW_ARTICLES_KEY = 'newslingo_raw_articles';
const CUSTOM_ARTICLES_KEY = 'newslingo_custom_articles';
const BOOKMARKS_KEY = 'newslingo_bookmarked_articles';
const READ_ARTICLES_KEY = 'newslingo_read_article_ids';
const DAILY_STATS_KEY = 'newslingo_daily_stats';
const MISTAKE_LOG_KEY = 'newslingo_mistake_log';
const THEME_KEY = 'newslingo_theme';
const ARTICLE_CACHE_PREFIX = 'article_';
const DAILY_PROGRESS_KEY = 'newslingo_daily_progress';
const STREAK_DATA_KEY = 'newslingo_streak_data';
const ARTICLE_STEPS_PREFIX = 'newslingo_steps_';
const WRITING_DRAFT_PREFIX = 'newslingo_writing_';
const CEFR_LEVEL_KEY = 'newslingo_cefr_level';
const READING_PROGRESS_KEY = 'newslingo_reading_progress';
const LEVEL_READ_COUNTS_KEY = 'newslingo_level_read_counts';
const READER_PREFS_KEY = 'newslingo_reader_prefs';

export const VOCAB_UPDATED_EVENT = 'newslingo-vocab-updated';
export const ROUTINE_UPDATED_EVENT = 'newslingo-routine-updated';
export const LEVEL_UPDATED_EVENT = 'newslingo-level-updated';
export const CUSTOM_ARTICLES_UPDATED_EVENT = 'newslingo-custom-updated';
export const BOOKMARKS_UPDATED_EVENT = 'newslingo-bookmarks-updated';
export const READ_HISTORY_UPDATED_EVENT = 'newslingo-read-history-updated';
export const READING_PROGRESS_UPDATED_EVENT = 'newslingo-reading-progress-updated';
export const STATS_UPDATED_EVENT = 'newslingo-stats-updated';
export const MISTAKES_UPDATED_EVENT = 'newslingo-mistakes-updated';
export const THEME_UPDATED_EVENT = 'newslingo-theme-updated';
export const SYNC_STATUS_EVENT = 'newslingo-sync-status';

// SRS (Aralıklı Tekrar) gün aralıkları: Aşama 1→1g, 2→3g, 3→7g, 4→14g, 5→30g
export const SRS_INTERVAL_DAYS = [0, 1, 3, 7, 14, 30] as const;

function isBrowser(): boolean {
  return (
    typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
  );
}

function dispatchBrowserEvent(name: string, detail?: unknown): void {
  if (isBrowser()) {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  }
}

function notifyVocabUpdated(): void {
  dispatchBrowserEvent(VOCAB_UPDATED_EVENT);
}

function notifyRoutineUpdated(): void {
  dispatchBrowserEvent(ROUTINE_UPDATED_EVENT);
}

function formatLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayDateKey(): string {
  return formatLocalDateKey(new Date());
}

function getYesterdayDateKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return formatLocalDateKey(d);
}

/* ---------------- Tema Yönetimi (Aydınlık / Karanlık Mod) ---------------- */

export type AppTheme = 'light' | 'dark';

export function getPreferredTheme(): AppTheme {
  if (!isBrowser()) return 'light';
  try {
    const stored = window.localStorage.getItem(THEME_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
    return document.documentElement.classList.contains('dark')
      ? 'dark'
      : 'light';
  } catch {
    return 'light';
  }
}

export function setPreferredTheme(theme: AppTheme): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(THEME_KEY, theme);
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    dispatchBrowserEvent(THEME_UPDATED_EVENT, theme);
  } catch {
    // sessizce geç
  }
}

export function togglePreferredTheme(): AppTheme {
  const next: AppTheme = getPreferredTheme() === 'dark' ? 'light' : 'dark';
  setPreferredTheme(next);
  return next;
}

/* ---------------- CEFR Seviye Seçimi (A1 / A2 / B1 / B2 / C1 / C2) ---------------- */

export function isCefrLevel(val: unknown): val is CefrLevel {
  return typeof val === 'string' && CEFR_LEVELS.includes(val as CefrLevel);
}

export function getPreferredLevel(): CefrLevel {
  if (!isBrowser()) return 'A2';
  try {
    const val = window.localStorage.getItem(CEFR_LEVEL_KEY);
    if (isCefrLevel(val)) return val;
    return 'A2';
  } catch {
    return 'A2';
  }
}

export function setPreferredLevel(level: CefrLevel): void {
  if (!isBrowser()) return;
  try {
    const safeLevel: CefrLevel = isCefrLevel(level) ? level : 'A2';
    window.localStorage.setItem(CEFR_LEVEL_KEY, safeLevel);
    dispatchBrowserEvent(LEVEL_UPDATED_EVENT, safeLevel);
  } catch {
    // sessizce geç
  }
}

/* ---------------- Okuma İlerleme Çubuğu (%0-100), Seviye Dağılımı & Okuma Tercihleri ---------------- */

export function getAllRawNewsItems(): RawNewsItem[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(RAW_ARTICLES_KEY);
    const list: RawNewsItem[] = raw ? Object.values(JSON.parse(raw)) : [];
    const seen = new Set<string>();
    const merged: RawNewsItem[] = [];
    for (const item of [...getCustomArticles(), ...getBookmarkedArticles(), ...list]) {
      if (item?.id && !seen.has(item.id)) {
        seen.add(item.id);
        merged.push(item);
      }
    }
    return merged;
  } catch {
    return [];
  }
}

export function getArticleProgressMap(): Record<string, ArticleReadingProgress> {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(READING_PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ArticleReadingProgress>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getArticleReadingProgress(articleId: string): number {
  if (!articleId) return 0;
  const hit = getArticleProgressMap()[articleId];
  return hit ? Math.min(100, Math.max(0, Math.round(hit.percent))) : 0;
}

export function setArticleReadingProgress(
  articleId: string,
  percent: number,
  level: CefrLevel = getPreferredLevel()
): void {
  if (!isBrowser() || !articleId) return;
  const clamped = Math.min(100, Math.max(0, Math.round(percent)));
  try {
    const map = getArticleProgressMap();
    const prev = map[articleId]?.percent || 0;
    const nextPercent = Math.max(prev, clamped);
    map[articleId] = {
      articleId,
      percent: nextPercent,
      level: isCefrLevel(level) ? level : 'A2',
      updatedAt: new Date().toISOString(),
    };
    const entries = Object.entries(map)
      .sort((a, b) => Date.parse(b[1].updatedAt) - Date.parse(a[1].updatedAt))
      .slice(0, 120);
    window.localStorage.setItem(
      READING_PROGRESS_KEY,
      JSON.stringify(Object.fromEntries(entries))
    );
    dispatchBrowserEvent(READING_PROGRESS_UPDATED_EVENT, { articleId, percent: nextPercent });
  } catch {
    // sessizce geç
  }
}

export function getLastInProgressArticle(): {
  item: RawNewsItem;
  progress: ArticleReadingProgress;
} | null {
  if (!isBrowser()) return null;
  const map = getArticleProgressMap();
  const sorted = Object.values(map)
    .filter((p) => p.percent >= 10 && p.percent < 95)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  for (const progress of sorted) {
    const item = getRawNewsItemById(progress.articleId);
    if (item) {
      return { item, progress };
    }
  }
  return null;
}

export function getLevelReadCounts(): Record<CefrLevel, number> {
  const empty: Record<CefrLevel, number> = {
    A1: 0,
    A2: 0,
    B1: 0,
    B2: 0,
    C1: 0,
    C2: 0,
  };
  if (!isBrowser()) return empty;
  try {
    const raw = window.localStorage.getItem(LEVEL_READ_COUNTS_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<Record<CefrLevel, number>>;
    return {
      A1: Number(parsed.A1) || 0,
      A2: Number(parsed.A2) || 0,
      B1: Number(parsed.B1) || 0,
      B2: Number(parsed.B2) || 0,
      C1: Number(parsed.C1) || 0,
      C2: Number(parsed.C2) || 0,
    };
  } catch {
    return empty;
  }
}

export function recordLevelReadStat(level: CefrLevel): void {
  if (!isBrowser() || !isCefrLevel(level)) return;
  try {
    const counts = getLevelReadCounts();
    counts[level] = (counts[level] || 0) + 1;
    window.localStorage.setItem(LEVEL_READ_COUNTS_KEY, JSON.stringify(counts));
    dispatchBrowserEvent(STATS_UPDATED_EVENT);
  } catch {
    // sessizce geç
  }
}

export interface ReaderPreferences {
  fontSize: 'normal' | 'large' | 'xlarge';
  paperTheme: 'light' | 'sepia';
  focusMode: boolean;
}

export function getReaderPreferences(): ReaderPreferences {
  if (!isBrowser()) {
    return { fontSize: 'normal', paperTheme: 'light', focusMode: false };
  }
  try {
    const raw = window.localStorage.getItem(READER_PREFS_KEY);
    if (!raw) return { fontSize: 'normal', paperTheme: 'light', focusMode: false };
    const parsed = JSON.parse(raw) as Partial<ReaderPreferences>;
    return {
      fontSize:
        parsed.fontSize === 'large' || parsed.fontSize === 'xlarge'
          ? parsed.fontSize
          : 'normal',
      paperTheme: parsed.paperTheme === 'sepia' ? 'sepia' : 'light',
      focusMode: Boolean(parsed.focusMode),
    };
  } catch {
    return { fontSize: 'normal', paperTheme: 'light', focusMode: false };
  }
}

export function saveReaderPreferences(prefs: ReaderPreferences): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(READER_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // sessizce geç
  }
}

/* ---------------- Raw News, Bookmarks (Sonra Oku) & Read History (Okundu) ---------------- */

export function saveRawNewsItems(items: RawNewsItem[]): void {
  if (!isBrowser() || items.length === 0) return;
  try {
    const existingRaw = window.localStorage.getItem(RAW_ARTICLES_KEY);
    const map: Record<string, RawNewsItem> = existingRaw
      ? JSON.parse(existingRaw)
      : {};

    for (const item of items) {
      map[item.id] = item;
    }

    const entries = Object.entries(map);
    const trimmed =
      entries.length > 200
        ? Object.fromEntries(entries.slice(entries.length - 200))
        : map;

    window.localStorage.setItem(RAW_ARTICLES_KEY, JSON.stringify(trimmed));
  } catch {
    // sessizce geç
  }
}

export function getRawNewsItemById(id: string): RawNewsItem | null {
  if (!isBrowser() || !id) return null;
  try {
    const raw = window.localStorage.getItem(RAW_ARTICLES_KEY);
    if (raw) {
      const map = JSON.parse(raw) as Record<string, RawNewsItem>;
      if (map[id]) return map[id];
    }
    const bookmarkHit = getBookmarkedArticles().find((b) => b.id === id);
    if (bookmarkHit) return bookmarkHit;
    const customHit = getCustomArticles().find((c) => c.id === id);
    return customHit || null;
  } catch {
    return null;
  }
}

export function getBookmarkedArticles(): RawNewsItem[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as RawNewsItem[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function isArticleBookmarked(id: string): boolean {
  if (!id) return false;
  return getBookmarkedArticles().some((item) => item.id === id);
}

export function toggleBookmarkArticle(item: RawNewsItem): boolean {
  if (!isBrowser() || !item?.id) return false;
  const list = getBookmarkedArticles();
  const exists = list.some((b) => b.id === item.id);
  const updated = exists
    ? list.filter((b) => b.id !== item.id)
    : [item, ...list].slice(0, 80);

  try {
    window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(updated));
    if (!exists) {
      saveRawNewsItems([item]);
    }
    dispatchBrowserEvent(BOOKMARKS_UPDATED_EVENT);
  } catch {
    // sessizce geç
  }
  return !exists;
}

export function getReadArticleIds(): string[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(READ_ARTICLES_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as string[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function isArticleRead(id: string): boolean {
  if (!id) return false;
  return getReadArticleIds().includes(id);
}

export function markArticleAsRead(id: string, level?: CefrLevel): void {
  if (!isBrowser() || !id) return;
  const list = getReadArticleIds();
  if (list.includes(id)) return;
  const updated = [id, ...list].slice(0, 300);
  try {
    window.localStorage.setItem(READ_ARTICLES_KEY, JSON.stringify(updated));
    dispatchBrowserEvent(READ_HISTORY_UPDATED_EVENT);
    recordArticleReadStat();
    recordLevelReadStat(level || getPreferredLevel());
  } catch {
    // sessizce geç
  }
}

export function getCustomArticles(): RawNewsItem[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_ARTICLES_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as RawNewsItem[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveCustomArticle(item: RawNewsItem): void {
  if (!isBrowser()) return;
  saveRawNewsItems([item]);
  try {
    const existing = getCustomArticles().filter((c) => c.id !== item.id);
    const updated = [item, ...existing].slice(0, 30);
    window.localStorage.setItem(CUSTOM_ARTICLES_KEY, JSON.stringify(updated));
    dispatchBrowserEvent(CUSTOM_ARTICLES_UPDATED_EVENT);
  } catch {
    // sessizce geç
  }
}

export function removeCustomArticle(id: string): void {
  if (!isBrowser()) return;
  try {
    const updated = getCustomArticles().filter((c) => c.id !== id);
    window.localStorage.setItem(CUSTOM_ARTICLES_KEY, JSON.stringify(updated));
    dispatchBrowserEvent(CUSTOM_ARTICLES_UPDATED_EVENT);
  } catch {
    // sessizce geç
  }
}

/* ---------------- Simplified Article Cache (A1–C2) ---------------- */

function getArticleCacheKey(id: string, level: CefrLevel = 'A2'): string {
  if (level === 'A2') return `${ARTICLE_CACHE_PREFIX}${id}`;
  return `${ARTICLE_CACHE_PREFIX}${id}_${level}`;
}

export function getCachedSimplifiedArticle(
  id: string,
  level: CefrLevel = 'A2'
): SimplifiedArticle | null {
  if (!isBrowser() || !id) return null;
  try {
    const safeLevel: CefrLevel = isCefrLevel(level) ? level : 'A2';
    const raw = window.localStorage.getItem(getArticleCacheKey(id, safeLevel));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SimplifiedArticle;
    if (parsed.isDemoFallback) {
      return null;
    }
    // Quiz veya Gramer içermeyen eski önbellek kayıtlarını yenilemek için geçersiz say
    if (
      !Array.isArray(parsed.quiz) ||
      parsed.quiz.length === 0 ||
      !Array.isArray(parsed.grammarPoints) ||
      parsed.grammarPoints.length === 0
    ) {
      return null;
    }
    return { ...parsed, level: isCefrLevel(parsed.level) ? parsed.level : safeLevel };
  } catch {
    return null;
  }
}

export function setCachedSimplifiedArticle(article: SimplifiedArticle): void {
  if (!isBrowser() || !article?.id || article.isDemoFallback) return;
  const level: CefrLevel = isCefrLevel(article.level) ? article.level : 'A2';
  try {
    window.localStorage.setItem(
      getArticleCacheKey(article.id, level),
      JSON.stringify({ ...article, level })
    );
  } catch {
    // Kota dolarsa sessizce geç
  }
}

/* ---------------- Günlük İstatistik & Haftalık İlerleme Kaydı ---------------- */

function createEmptyDailyStats(date: string): DailyStatsEntry {
  return {
    date,
    articlesRead: 0,
    wordsSaved: 0,
    flashcardsReviewed: 0,
    quizScores: [],
    writingScores: [],
    speakingScores: [],
  };
}

export function getAllDailyStats(): Record<string, DailyStatsEntry> {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(DAILY_STATS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, DailyStatsEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function updateTodayStats(
  updater: (entry: DailyStatsEntry) => void
): void {
  if (!isBrowser()) return;
  const today = getTodayDateKey();
  const map = getAllDailyStats();
  const entry = map[today]
    ? {
        ...createEmptyDailyStats(today),
        ...map[today],
        quizScores: [...(map[today].quizScores || [])],
        writingScores: [...(map[today].writingScores || [])],
        speakingScores: [...(map[today].speakingScores || [])],
      }
    : createEmptyDailyStats(today);

  updater(entry);
  map[today] = entry;

  // Son 60 günü tut
  const sortedKeys = Object.keys(map).sort().slice(-60);
  const trimmed: Record<string, DailyStatsEntry> = {};
  for (const k of sortedKeys) {
    trimmed[k] = map[k];
  }

  try {
    window.localStorage.setItem(DAILY_STATS_KEY, JSON.stringify(trimmed));
    dispatchBrowserEvent(STATS_UPDATED_EVENT);
  } catch {
    // sessizce geç
  }
}

export function recordArticleReadStat(): void {
  updateTodayStats((e) => {
    e.articlesRead += 1;
  });
}

export function recordWordSavedStat(): void {
  updateTodayStats((e) => {
    e.wordsSaved += 1;
  });
}

export function recordFlashcardReviewStat(): void {
  updateTodayStats((e) => {
    e.flashcardsReviewed += 1;
  });
}

export function recordQuizScoreStat(score: number): void {
  updateTodayStats((e) => {
    e.quizScores.push(Math.min(100, Math.max(0, Math.round(score))));
  });
}

export function recordWritingScoreStat(score: number): void {
  updateTodayStats((e) => {
    e.writingScores.push(Math.min(100, Math.max(0, Math.round(score))));
  });
}

export function recordSpeakingScoreStat(score: number): void {
  updateTodayStats((e) => {
    e.speakingScores.push(Math.min(100, Math.max(0, Math.round(score))));
  });
}

export function getRecentDailyStats(days = 7): DailyStatsEntry[] {
  const map = getAllDailyStats();
  const list: DailyStatsEntry[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = formatLocalDateKey(d);
    list.push(map[key] || createEmptyDailyStats(key));
  }
  return list;
}

/* ---------------- #8 Kişisel Hata Defteri (Yazma & Telaffuz Hataları) ---------------- */

export function getMistakeLogs(): MistakeLogEntry[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(MISTAKE_LOG_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as MistakeLogEntry[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function addMistakeLogs(
  entries: Array<Omit<MistakeLogEntry, 'id' | 'createdAt'>>
): void {
  if (!isBrowser() || entries.length === 0) return;
  const existing = getMistakeLogs();
  const nowIso = new Date().toISOString();

  const newEntries: MistakeLogEntry[] = entries
    .filter((e) => e.original.trim() && e.reasonTr.trim())
    .map((e, idx) => ({
      ...e,
      id: `err_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: nowIso,
    }));

  if (newEntries.length === 0) return;

  // Aynı hata çiftinin üst üste kopyalanmasını önle
  const deduped: MistakeLogEntry[] = [...newEntries];
  for (const old of existing) {
    const dup = newEntries.some(
      (n) =>
        n.type === old.type &&
        n.original.toLowerCase() === old.original.toLowerCase() &&
        n.correction.toLowerCase() === old.correction.toLowerCase()
    );
    if (!dup) deduped.push(old);
  }

  try {
    window.localStorage.setItem(
      MISTAKE_LOG_KEY,
      JSON.stringify(deduped.slice(0, 120))
    );
    dispatchBrowserEvent(MISTAKES_UPDATED_EVENT);
  } catch {
    // sessizce geç
  }
}

export function removeMistakeLog(id: string): void {
  if (!isBrowser()) return;
  const updated = getMistakeLogs().filter((m) => m.id !== id);
  try {
    window.localStorage.setItem(MISTAKE_LOG_KEY, JSON.stringify(updated));
    dispatchBrowserEvent(MISTAKES_UPDATED_EVENT);
  } catch {
    // sessizce geç
  }
}

export function clearMistakeLogs(): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(MISTAKE_LOG_KEY);
    dispatchBrowserEvent(MISTAKES_UPDATED_EVENT);
  } catch {
    // sessizce geç
  }
}

/* ---------------- Günlük Rutin (4 Adım) & Günlük Seri (Streak) ---------------- */

const EMPTY_STEPS: RoutineStepsState = {
  read: false,
  vocab: false,
  writing: false,
  speaking: false,
};

export function getDailyProgress(): DailyProgress {
  const today = getTodayDateKey();
  if (!isBrowser()) {
    return { date: today, steps: { ...EMPTY_STEPS }, activeArticleIds: [] };
  }

  try {
    const raw = window.localStorage.getItem(DAILY_PROGRESS_KEY);
    if (!raw) {
      return { date: today, steps: { ...EMPTY_STEPS }, activeArticleIds: [] };
    }
    const parsed = JSON.parse(raw) as DailyProgress;
    if (parsed.date !== today) {
      return { date: today, steps: { ...EMPTY_STEPS }, activeArticleIds: [] };
    }
    return {
      date: today,
      steps: { ...EMPTY_STEPS, ...(parsed.steps || {}) },
      activeArticleIds: Array.isArray(parsed.activeArticleIds)
        ? parsed.activeArticleIds
        : [],
    };
  } catch {
    return { date: today, steps: { ...EMPTY_STEPS }, activeArticleIds: [] };
  }
}

export function getArticleSteps(articleId: string): RoutineStepsState {
  if (!isBrowser() || !articleId) return { ...EMPTY_STEPS };
  try {
    const raw = window.localStorage.getItem(
      `${ARTICLE_STEPS_PREFIX}${articleId}`
    );
    if (!raw) return { ...EMPTY_STEPS };
    return {
      ...EMPTY_STEPS,
      ...(JSON.parse(raw) as Partial<RoutineStepsState>),
    };
  } catch {
    return { ...EMPTY_STEPS };
  }
}

export function getStreakData(): StreakData {
  const today = getTodayDateKey();
  const yesterday = getYesterdayDateKey();

  if (!isBrowser()) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      lastActiveDate: null,
      completedToday: false,
    };
  }

  try {
    const raw = window.localStorage.getItem(STREAK_DATA_KEY);
    if (!raw) {
      return {
        currentStreak: 0,
        longestStreak: 0,
        lastActiveDate: null,
        completedToday: false,
      };
    }

    const stored = JSON.parse(raw) as {
      currentStreak?: number;
      longestStreak?: number;
      lastActiveDate?: string | null;
    };

    const lastDate = stored.lastActiveDate || null;
    const isAlive = lastDate === today || lastDate === yesterday;
    const currentStreak = isAlive ? stored.currentStreak || 0 : 0;
    const longestStreak = Math.max(stored.longestStreak || 0, currentStreak);

    return {
      currentStreak,
      longestStreak,
      lastActiveDate: lastDate,
      completedToday: lastDate === today,
    };
  } catch {
    return {
      currentStreak: 0,
      longestStreak: 0,
      lastActiveDate: null,
      completedToday: false,
    };
  }
}

export function markRoutineStepCompleted(
  step: RoutineStepKey,
  articleId?: string
): void {
  if (!isBrowser()) return;

  const today = getTodayDateKey();
  const yesterday = getYesterdayDateKey();

  const progress = getDailyProgress();
  progress.steps[step] = true;
  if (articleId && !progress.activeArticleIds.includes(articleId)) {
    progress.activeArticleIds.push(articleId);
  }
  try {
    window.localStorage.setItem(DAILY_PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // sessizce geç
  }

  if (articleId) {
    const updatedArticleSteps = getArticleSteps(articleId);
    updatedArticleSteps[step] = true;
    try {
      window.localStorage.setItem(
        `${ARTICLE_STEPS_PREFIX}${articleId}`,
        JSON.stringify(updatedArticleSteps)
      );
    } catch {
      // sessizce geç
    }
    if (step === 'read') {
      markArticleAsRead(articleId);
    }
  }

  const streak = getStreakData();

  if (streak.lastActiveDate !== today) {
    const nextCurrent =
      streak.lastActiveDate === yesterday ? streak.currentStreak + 1 : 1;
    const nextLongest = Math.max(streak.longestStreak, nextCurrent);
    try {
      window.localStorage.setItem(
        STREAK_DATA_KEY,
        JSON.stringify({
          currentStreak: nextCurrent,
          longestStreak: nextLongest,
          lastActiveDate: today,
        })
      );
    } catch {
      // sessizce geç
    }
  }

  notifyRoutineUpdated();
  void pushStreakAndArticleToCloud(articleId);
}

/* ---------------- Yazma Taslağı & Son AI Geri Bildirimi ---------------- */

export function getSavedWritingDraft(
  articleId: string
): SavedWritingDraft | null {
  if (!isBrowser() || !articleId) return null;
  try {
    const raw = window.localStorage.getItem(
      `${WRITING_DRAFT_PREFIX}${articleId}`
    );
    if (!raw) return null;
    return JSON.parse(raw) as SavedWritingDraft;
  } catch {
    return null;
  }
}

export function saveWritingDraft(draft: SavedWritingDraft): void {
  if (!isBrowser() || !draft.articleId) return;
  try {
    window.localStorage.setItem(
      `${WRITING_DRAFT_PREFIX}${draft.articleId}`,
      JSON.stringify(draft)
    );
  } catch {
    // sessizce geç
  }

  if (draft.feedback && !draft.feedback.isDemoFallback) {
    void pushStreakAndArticleToCloud(draft.articleId);
  }
}

/* ---------------- Saved Vocabulary & SRS (Spaced Repetition) ---------------- */

export function getSavedWords(): SavedWord[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(SAVED_WORDS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as SavedWord[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function isWordDueForReview(word: SavedWord, nowMs = Date.now()): boolean {
  if (!word.nextReviewAt) {
    return !word.mastered;
  }
  const dueMs = Date.parse(word.nextReviewAt);
  if (Number.isNaN(dueMs)) return !word.mastered;
  return dueMs <= nowMs;
}

export function getDueWords(words?: SavedWord[]): SavedWord[] {
  const list = words || getSavedWords();
  const nowMs = Date.now();
  return list.filter((w) => isWordDueForReview(w, nowMs));
}

export function getNextReviewDaysForRating(
  currentStage: number,
  rating: SrsRating
): { nextStage: number; intervalDays: number } {
  const safeStage = Math.max(
    0,
    Math.min(SRS_INTERVAL_DAYS.length - 1, currentStage || 0)
  );

  if (rating === 'again') {
    return { nextStage: 0, intervalDays: 0 };
  }
  if (rating === 'easy') {
    const nextStage = Math.min(SRS_INTERVAL_DAYS.length - 1, safeStage + 2);
    return { nextStage, intervalDays: SRS_INTERVAL_DAYS[nextStage] };
  }
  const nextStage = Math.min(SRS_INTERVAL_DAYS.length - 1, safeStage + 1);
  return { nextStage, intervalDays: SRS_INTERVAL_DAYS[nextStage] };
}

export function formatNextReviewLabelTr(word: SavedWord): string {
  if (isWordDueForReview(word)) {
    return 'Bugün tekrar et';
  }
  if (!word.nextReviewAt) return 'Öğrenildi';
  const diffMs = Date.parse(word.nextReviewAt) - Date.now();
  const diffDays = Math.max(1, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
  if (diffDays === 1) return 'Yarın';
  return `${diffDays} gün sonra`;
}

export function reviewWordWithSrs(
  id: string,
  rating: SrsRating
): SavedWord | null {
  if (!isBrowser()) return null;
  const list = getSavedWords();
  let updatedWord: SavedWord | null = null;
  const now = new Date();

  const updated = list.map((item) => {
    if (item.id !== id) return item;
    const { nextStage, intervalDays } = getNextReviewDaysForRating(
      item.srsStage ?? (item.mastered ? 2 : 0),
      rating
    );
    const nextDate = new Date(
      now.getTime() + intervalDays * 24 * 60 * 60 * 1000
    );
    updatedWord = {
      ...item,
      srsStage: nextStage,
      mastered: nextStage >= 3,
      lastReviewedAt: now.toISOString(),
      nextReviewAt: nextDate.toISOString(),
      reviewCount: (item.reviewCount || 0) + 1,
    };
    return updatedWord;
  });

  window.localStorage.setItem(SAVED_WORDS_KEY, JSON.stringify(updated));
  recordFlashcardReviewStat();
  notifyVocabUpdated();

  if (updatedWord) {
    void pushWordToCloud(updatedWord);
  }
  return updatedWord;
}

export function findSavedWord(word: string): SavedWord | undefined {
  const normalized = word.trim().toLowerCase();
  if (!normalized) return undefined;
  return getSavedWords().find(
    (item) =>
      item.word.toLowerCase() === normalized ||
      (item.baseForm && item.baseForm.toLowerCase() === normalized)
  );
}

export interface SaveWordInput {
  word: string;
  baseForm?: string;
  partOfSpeech?: string;
  translationTr: string;
  simpleDefinitionEn?: string;
  contextSentence: string;
  articleTitle: string;
  articleId?: string;
}

export function saveWordToNotebook(input: SaveWordInput): SavedWord {
  const list = getSavedWords();
  const normalized = input.word.trim().toLowerCase();

  const existingIndex = list.findIndex(
    (w) => w.word.toLowerCase() === normalized
  );

  const nowIso = new Date().toISOString();
  const prev = existingIndex >= 0 ? list[existingIndex] : null;

  const entry: SavedWord = {
    id:
      prev?.id ||
      `word_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    word: input.word.trim(),
    baseForm: input.baseForm?.trim(),
    partOfSpeech: input.partOfSpeech?.trim(),
    translationTr: input.translationTr.trim(),
    simpleDefinitionEn: input.simpleDefinitionEn?.trim(),
    contextSentence: input.contextSentence.trim(),
    articleTitle: input.articleTitle.trim(),
    articleId: input.articleId,
    savedAt: nowIso,
    mastered: prev ? prev.mastered : false,
    srsStage: prev?.srsStage ?? 0,
    nextReviewAt: prev?.nextReviewAt ?? nowIso,
    lastReviewedAt: prev?.lastReviewedAt,
    reviewCount: prev?.reviewCount ?? 0,
  };

  let updated: SavedWord[];
  if (existingIndex >= 0) {
    updated = [...list];
    updated[existingIndex] = entry;
  } else {
    updated = [entry, ...list];
  }

  if (isBrowser()) {
    window.localStorage.setItem(SAVED_WORDS_KEY, JSON.stringify(updated));
    if (existingIndex < 0) {
      recordWordSavedStat();
    }
    notifyVocabUpdated();
    markRoutineStepCompleted('vocab', input.articleId);
    void pushWordToCloud(entry);
  }

  return entry;
}

export function removeSavedWord(id: string): void {
  if (!isBrowser()) return;
  const existing = getSavedWords().find((item) => item.id === id);
  const updated = getSavedWords().filter((item) => item.id !== id);
  window.localStorage.setItem(SAVED_WORDS_KEY, JSON.stringify(updated));
  notifyVocabUpdated();

  if (existing) {
    void deleteWordFromCloud(existing.word);
  }
}

export function toggleWordMastered(id: string): SavedWord | null {
  if (!isBrowser()) return null;
  const list = getSavedWords();
  let toggled: SavedWord | null = null;
  const now = new Date();

  const updated = list.map((item) => {
    if (item.id === id) {
      const nextMastered = !item.mastered;
      const nextStage = nextMastered ? Math.max(item.srsStage || 0, 3) : 0;
      const nextReview = nextMastered
        ? new Date(now.getTime() + SRS_INTERVAL_DAYS[nextStage] * 86400_000)
        : now;
      toggled = {
        ...item,
        mastered: nextMastered,
        srsStage: nextStage,
        nextReviewAt: nextReview.toISOString(),
        lastReviewedAt: now.toISOString(),
      };
      return toggled;
    }
    return item;
  });

  window.localStorage.setItem(SAVED_WORDS_KEY, JSON.stringify(updated));
  notifyVocabUpdated();

  if (toggled) {
    void pushWordToCloud(toggled);
  }
  return toggled;
}

export function setWordMastered(
  id: string,
  mastered: boolean
): SavedWord | null {
  return reviewWordWithSrs(id, mastered ? 'good' : 'again');
}

/* ---------------- Supabase PC & Mobil Bulut Senkronizasyonu ---------------- */

async function getActiveUserId(): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return session?.user?.id || null;
  } catch {
    return null;
  }
}

async function pushWordToCloud(word: SavedWord): Promise<void> {
  const supabase = getSupabaseClient();
  const userId = await getActiveUserId();
  if (!supabase || !userId) return;

  try {
    await supabase.from('saved_words').upsert(
      {
        id: word.id,
        user_id: userId,
        word: word.word.toLowerCase(),
        base_form: word.baseForm || null,
        part_of_speech: word.partOfSpeech || null,
        translation_tr: word.translationTr,
        simple_definition_en: word.simpleDefinitionEn || null,
        context_sentence: word.contextSentence || '',
        article_title: word.articleTitle || '',
        article_id: word.articleId || null,
        mastered: word.mastered,
        srs_stage: word.srsStage ?? 0,
        next_review_at: word.nextReviewAt || null,
        last_reviewed_at: word.lastReviewedAt || null,
        review_count: word.reviewCount ?? 0,
        saved_at: word.savedAt,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,word' }
    );
  } catch {
    // sessizce geç
  }
}

async function deleteWordFromCloud(wordText: string): Promise<void> {
  const supabase = getSupabaseClient();
  const userId = await getActiveUserId();
  if (!supabase || !userId) return;

  try {
    await supabase
      .from('saved_words')
      .delete()
      .eq('user_id', userId)
      .eq('word', wordText.trim().toLowerCase());
  } catch {
    // sessizce geç
  }
}

async function pushStreakAndArticleToCloud(articleId?: string): Promise<void> {
  const supabase = getSupabaseClient();
  const userId = await getActiveUserId();
  if (!supabase || !userId) return;

  const streak = getStreakData();
  const daily = getDailyProgress();

  try {
    await supabase.from('daily_streaks').upsert(
      {
        user_id: userId,
        current_streak: streak.currentStreak,
        longest_streak: streak.longestStreak,
        last_active_date: streak.lastActiveDate,
        daily_date: daily.date,
        daily_steps: daily.steps,
        active_article_ids: daily.activeArticleIds,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );

    if (articleId) {
      const steps = getArticleSteps(articleId);
      const draft = getSavedWritingDraft(articleId);
      const rawItem = getRawNewsItemById(articleId);

      await supabase.from('completed_articles').upsert(
        {
          user_id: userId,
          article_id: articleId,
          article_title: rawItem?.title || '',
          level: getPreferredLevel(),
          steps,
          writing_text: draft?.userText || null,
          writing_feedback: draft?.feedback || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,article_id' }
      );
    }
  } catch {
    // sessizce geç
  }
}

interface RemoteSavedWordRow {
  id: string;
  word: string;
  base_form: string | null;
  part_of_speech: string | null;
  translation_tr: string;
  simple_definition_en: string | null;
  context_sentence: string;
  article_title: string;
  article_id: string | null;
  mastered: boolean;
  srs_stage?: number | null;
  next_review_at?: string | null;
  last_reviewed_at?: string | null;
  review_count?: number | null;
  saved_at: string;
}

interface RemoteCompletedArticleRow {
  article_id: string;
  steps: Partial<RoutineStepsState> | null;
  writing_text: string | null;
  writing_feedback: WritingFeedback | null;
  updated_at: string;
}

interface RemoteDailyStreakRow {
  current_streak: number;
  longest_streak: number;
  last_active_date: string | null;
  daily_date: string | null;
  daily_steps: Partial<RoutineStepsState> | null;
  active_article_ids: string[] | null;
}

export async function syncAllWithSupabase(): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (!isBrowser()) return { ok: false };
  const supabase = getSupabaseClient();
  const userId = await getActiveUserId();
  if (!supabase || !userId) {
    return { ok: false, error: 'Aktif kullanıcı oturumu bulunamadı.' };
  }

  try {
    // 1. Kelime Defteri + SRS Senkronizasyonu (saved_words)
    const { data: remoteWords, error: wordsError } = await supabase
      .from('saved_words')
      .select('*')
      .eq('user_id', userId)
      .order('saved_at', { ascending: false });

    if (wordsError) {
      throw new Error(wordsError.message);
    }

    const localWords = getSavedWords();
    const mergedMap = new Map<string, SavedWord>();

    for (const row of (remoteWords || []) as RemoteSavedWordRow[]) {
      const key = row.word.trim().toLowerCase();
      mergedMap.set(key, {
        id: row.id || `word_${key}`,
        word: row.word,
        baseForm: row.base_form || undefined,
        partOfSpeech: row.part_of_speech || undefined,
        translationTr: row.translation_tr,
        simpleDefinitionEn: row.simple_definition_en || undefined,
        contextSentence: row.context_sentence || '',
        articleTitle: row.article_title || '',
        articleId: row.article_id || undefined,
        savedAt: row.saved_at || new Date().toISOString(),
        mastered: Boolean(row.mastered),
        srsStage: row.srs_stage ?? (row.mastered ? 3 : 0),
        nextReviewAt: row.next_review_at || undefined,
        lastReviewedAt: row.last_reviewed_at || undefined,
        reviewCount: row.review_count ?? 0,
      });
    }

    const wordsToUpsert: SavedWord[] = [];
    for (const local of localWords) {
      const key = local.word.trim().toLowerCase();
      const remote = mergedMap.get(key);
      if (!remote) {
        mergedMap.set(key, local);
        wordsToUpsert.push(local);
      } else {
        const localReviews = local.reviewCount || 0;
        const remoteReviews = remote.reviewCount || 0;
        const preferred = localReviews > remoteReviews ? local : remote;
        const combinedMastered = local.mastered || remote.mastered;
        const merged: SavedWord = {
          ...preferred,
          mastered: combinedMastered,
          srsStage: Math.max(local.srsStage || 0, remote.srsStage || 0),
          reviewCount: Math.max(localReviews, remoteReviews),
        };
        mergedMap.set(key, merged);
        if (
          localReviews > remoteReviews ||
          combinedMastered !== remote.mastered
        ) {
          wordsToUpsert.push(merged);
        }
      }
    }

    if (wordsToUpsert.length > 0) {
      await supabase.from('saved_words').upsert(
        wordsToUpsert.map((w) => ({
          id: w.id,
          user_id: userId,
          word: w.word.toLowerCase(),
          base_form: w.baseForm || null,
          part_of_speech: w.partOfSpeech || null,
          translation_tr: w.translationTr,
          simple_definition_en: w.simpleDefinitionEn || null,
          context_sentence: w.contextSentence || '',
          article_title: w.articleTitle || '',
          article_id: w.articleId || null,
          mastered: w.mastered,
          srs_stage: w.srsStage ?? 0,
          next_review_at: w.nextReviewAt || null,
          last_reviewed_at: w.lastReviewedAt || null,
          review_count: w.reviewCount ?? 0,
          saved_at: w.savedAt,
          updated_at: new Date().toISOString(),
        })),
        { onConflict: 'user_id,word' }
      );
    }

    const mergedWords = Array.from(mergedMap.values()).sort(
      (a, b) => (Date.parse(b.savedAt) || 0) - (Date.parse(a.savedAt) || 0)
    );
    window.localStorage.setItem(SAVED_WORDS_KEY, JSON.stringify(mergedWords));
    notifyVocabUpdated();

    // 2. Günlük Seri & Bugünün 4 Adımı Senkronizasyonu (daily_streaks)
    const { data: remoteStreakRow, error: streakError } = await supabase
      .from('daily_streaks')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (streakError) {
      throw new Error(streakError.message);
    }

    const localStreak = getStreakData();
    const localDaily = getDailyProgress();
    const today = getTodayDateKey();

    let mergedLastDate = localStreak.lastActiveDate;
    let mergedCurrentStreak = localStreak.currentStreak;
    let mergedLongestStreak = localStreak.longestStreak;
    const mergedSteps: RoutineStepsState = { ...localDaily.steps };
    const mergedArticleIds = new Set<string>(localDaily.activeArticleIds);

    if (remoteStreakRow) {
      const r = remoteStreakRow as RemoteDailyStreakRow;
      mergedLongestStreak = Math.max(
        mergedLongestStreak,
        r.longest_streak || 0
      );

      if (
        r.last_active_date &&
        (!mergedLastDate || r.last_active_date > mergedLastDate)
      ) {
        mergedLastDate = r.last_active_date;
        mergedCurrentStreak = Math.max(
          mergedCurrentStreak,
          r.current_streak || 0
        );
      } else if (r.last_active_date === mergedLastDate) {
        mergedCurrentStreak = Math.max(
          mergedCurrentStreak,
          r.current_streak || 0
        );
      }

      if (r.daily_date === today && r.daily_steps) {
        mergedSteps.read = mergedSteps.read || Boolean(r.daily_steps.read);
        mergedSteps.vocab = mergedSteps.vocab || Boolean(r.daily_steps.vocab);
        mergedSteps.writing =
          mergedSteps.writing || Boolean(r.daily_steps.writing);
        mergedSteps.speaking =
          mergedSteps.speaking || Boolean(r.daily_steps.speaking);
        for (const id of r.active_article_ids || []) {
          mergedArticleIds.add(id);
        }
      }
    }

    const finalDaily: DailyProgress = {
      date: today,
      steps: mergedSteps,
      activeArticleIds: Array.from(mergedArticleIds),
    };

    window.localStorage.setItem(DAILY_PROGRESS_KEY, JSON.stringify(finalDaily));
    if (mergedLastDate) {
      window.localStorage.setItem(
        STREAK_DATA_KEY,
        JSON.stringify({
          currentStreak: mergedCurrentStreak,
          longestStreak: Math.max(mergedLongestStreak, mergedCurrentStreak),
          lastActiveDate: mergedLastDate,
        })
      );
    }

    await supabase.from('daily_streaks').upsert(
      {
        user_id: userId,
        current_streak: mergedCurrentStreak,
        longest_streak: Math.max(mergedLongestStreak, mergedCurrentStreak),
        last_active_date: mergedLastDate,
        daily_date: today,
        daily_steps: mergedSteps,
        active_article_ids: finalDaily.activeArticleIds,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );

    // 3. Çalışılan Haberler & Yazma Taslakları Senkronizasyonu (completed_articles)
    const { data: remoteArticles, error: articlesError } = await supabase
      .from('completed_articles')
      .select('*')
      .eq('user_id', userId)
      .limit(50);

    if (articlesError) {
      throw new Error(articlesError.message);
    }

    const remoteArticleMap = new Map<string, RemoteCompletedArticleRow>();
    for (const row of (remoteArticles || []) as RemoteCompletedArticleRow[]) {
      remoteArticleMap.set(row.article_id, row);
      const localSteps = getArticleSteps(row.article_id);
      const combinedSteps: RoutineStepsState = {
        read: localSteps.read || Boolean(row.steps?.read),
        vocab: localSteps.vocab || Boolean(row.steps?.vocab),
        writing: localSteps.writing || Boolean(row.steps?.writing),
        speaking: localSteps.speaking || Boolean(row.steps?.speaking),
      };
      window.localStorage.setItem(
        `${ARTICLE_STEPS_PREFIX}${row.article_id}`,
        JSON.stringify(combinedSteps)
      );

      if (combinedSteps.read) {
        markArticleAsRead(row.article_id);
      }

      if (row.writing_text && !getSavedWritingDraft(row.article_id)) {
        window.localStorage.setItem(
          `${WRITING_DRAFT_PREFIX}${row.article_id}`,
          JSON.stringify({
            articleId: row.article_id,
            userText: row.writing_text,
            feedback: row.writing_feedback || undefined,
            updatedAt: row.updated_at || new Date().toISOString(),
          } satisfies SavedWritingDraft)
        );
      }
    }

    for (const activeId of finalDaily.activeArticleIds) {
      const steps = getArticleSteps(activeId);
      const draft = getSavedWritingDraft(activeId);
      const rawItem = getRawNewsItemById(activeId);
      if (!remoteArticleMap.has(activeId) || draft?.feedback) {
        await supabase.from('completed_articles').upsert(
          {
            user_id: userId,
            article_id: activeId,
            article_title: rawItem?.title || '',
            level: getPreferredLevel(),
            steps,
            writing_text: draft?.userText || null,
            writing_feedback: draft?.feedback || null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,article_id' }
        );
      }
    }

    notifyRoutineUpdated();
    dispatchBrowserEvent(SYNC_STATUS_EVENT, {
      syncedAt: new Date().toISOString(),
    });

    return { ok: true };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Senkronizasyon hatası oluştu.';
    return { ok: false, error: message };
  }
}
