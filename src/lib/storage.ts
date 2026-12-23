import {
  CefrLevel,
  DailyProgress,
  RawNewsItem,
  RoutineStepKey,
  RoutineStepsState,
  SavedWord,
  SavedWritingDraft,
  SimplifiedArticle,
  StreakData,
  WritingFeedback,
} from '@/types';
import { getSupabaseClient } from '@/lib/supabase';

const SAVED_WORDS_KEY = 'newslingo_saved_words';
const RAW_ARTICLES_KEY = 'newslingo_raw_articles';
const CUSTOM_ARTICLES_KEY = 'newslingo_custom_articles';
const ARTICLE_CACHE_PREFIX = 'article_';
const DAILY_PROGRESS_KEY = 'newslingo_daily_progress';
const STREAK_DATA_KEY = 'newslingo_streak_data';
const ARTICLE_STEPS_PREFIX = 'newslingo_steps_';
const WRITING_DRAFT_PREFIX = 'newslingo_writing_';
const CEFR_LEVEL_KEY = 'newslingo_cefr_level';

export const VOCAB_UPDATED_EVENT = 'newslingo-vocab-updated';
export const ROUTINE_UPDATED_EVENT = 'newslingo-routine-updated';
export const LEVEL_UPDATED_EVENT = 'newslingo-level-updated';
export const CUSTOM_ARTICLES_UPDATED_EVENT = 'newslingo-custom-updated';
export const SYNC_STATUS_EVENT = 'newslingo-sync-status';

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

/* ---------------- CEFR Seviye Seçimi (A2 / B1) ---------------- */

export function getPreferredLevel(): CefrLevel {
  if (!isBrowser()) return 'A2';
  try {
    const val = window.localStorage.getItem(CEFR_LEVEL_KEY);
    return val === 'B1' ? 'B1' : 'A2';
  } catch {
    return 'A2';
  }
}

export function setPreferredLevel(level: CefrLevel): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(CEFR_LEVEL_KEY, level);
    dispatchBrowserEvent(LEVEL_UPDATED_EVENT, level);
  } catch {
    // sessizce geç
  }
}

/* ---------------- Raw News & Custom Articles Cache ---------------- */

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
      entries.length > 120
        ? Object.fromEntries(entries.slice(entries.length - 120))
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
    const customHit = getCustomArticles().find((c) => c.id === id);
    return customHit || null;
  } catch {
    return null;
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

/* ---------------- Simplified Article Cache (A2: article_<id>, B1: article_<id>_B1) ---------------- */

function getArticleCacheKey(id: string, level: CefrLevel = 'A2'): string {
  return level === 'B1'
    ? `${ARTICLE_CACHE_PREFIX}${id}_B1`
    : `${ARTICLE_CACHE_PREFIX}${id}`;
}

export function getCachedSimplifiedArticle(
  id: string,
  level: CefrLevel = 'A2'
): SimplifiedArticle | null {
  if (!isBrowser() || !id) return null;
  try {
    const raw = window.localStorage.getItem(getArticleCacheKey(id, level));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SimplifiedArticle;
    if (parsed.isDemoFallback) {
      return null;
    }
    return { ...parsed, level: parsed.level || level };
  } catch {
    return null;
  }
}

export function setCachedSimplifiedArticle(article: SimplifiedArticle): void {
  if (!isBrowser() || !article?.id || article.isDemoFallback) return;
  const level: CefrLevel = article.level === 'B1' ? 'B1' : 'A2';
  try {
    window.localStorage.setItem(
      getArticleCacheKey(article.id, level),
      JSON.stringify({ ...article, level })
    );
  } catch {
    // Kota dolarsa sessizce geç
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

  let updatedArticleSteps: RoutineStepsState | null = null;
  if (articleId) {
    updatedArticleSteps = getArticleSteps(articleId);
    updatedArticleSteps[step] = true;
    try {
      window.localStorage.setItem(
        `${ARTICLE_STEPS_PREFIX}${articleId}`,
        JSON.stringify(updatedArticleSteps)
      );
    } catch {
      // sessizce geç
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

  // Arka planda Supabase bulut senkronizasyonu (oturum açıksa)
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

/* ---------------- Saved Vocabulary (Kelime Defteri) ---------------- */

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

  const entry: SavedWord = {
    id:
      existingIndex >= 0
        ? list[existingIndex].id
        : `word_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    word: input.word.trim(),
    baseForm: input.baseForm?.trim(),
    partOfSpeech: input.partOfSpeech?.trim(),
    translationTr: input.translationTr.trim(),
    simpleDefinitionEn: input.simpleDefinitionEn?.trim(),
    contextSentence: input.contextSentence.trim(),
    articleTitle: input.articleTitle.trim(),
    articleId: input.articleId,
    savedAt: new Date().toISOString(),
    mastered: existingIndex >= 0 ? list[existingIndex].mastered : false,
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

  const updated = list.map((item) => {
    if (item.id === id) {
      toggled = { ...item, mastered: !item.mastered };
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
  if (!isBrowser()) return null;
  const list = getSavedWords();
  let changed: SavedWord | null = null;

  const updated = list.map((item) => {
    if (item.id === id) {
      changed = { ...item, mastered };
      return changed;
    }
    return item;
  });

  window.localStorage.setItem(SAVED_WORDS_KEY, JSON.stringify(updated));
  notifyVocabUpdated();

  if (changed) {
    void pushWordToCloud(changed);
  }
  return changed;
}

/* ---------------- Faz 3: Supabase PC & Mobil Bulut Senkronizasyonu ---------------- */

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
        saved_at: word.savedAt,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,word' }
    );
  } catch {
    // Bulut senkronizasyonu başarısız olsa bile yerel kayıt korunur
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

/**
 * Giriş yapan kullanıcının PC ve mobil verilerini çift yönlü birleştirir (bidirectional merge).
 */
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
    // 1. Kelime Defteri Senkronizasyonu (saved_words)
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
        const combinedMastered = local.mastered || remote.mastered;
        if (combinedMastered !== remote.mastered) {
          const merged = { ...remote, mastered: combinedMastered };
          mergedMap.set(key, merged);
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

    // Bugün aktif olan yerel haberleri buluta yükle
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
