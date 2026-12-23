'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  BookMarked,
  Cloud,
  FilePlus2,
  Flame,
  Moon,
  Newspaper,
  Sparkles,
  Sun,
} from 'lucide-react';
import {
  AppTheme,
  getDueWords,
  getPreferredLevel,
  getPreferredTheme,
  getSavedWords,
  getStreakData,
  LEVEL_UPDATED_EVENT,
  ROUTINE_UPDATED_EVENT,
  setPreferredLevel,
  SYNC_STATUS_EVENT,
  syncAllWithSupabase,
  THEME_UPDATED_EVENT,
  togglePreferredTheme,
  VOCAB_UPDATED_EVENT,
} from '@/lib/storage';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';
import { CefrLevel, StreakData } from '@/types';
import AuthSyncModal from '@/components/AuthSyncModal';

export default function Navbar() {
  const pathname = usePathname();
  const [wordCount, setWordCount] = useState<number>(0);
  const [dueWordCount, setDueWordCount] = useState<number>(0);
  const [level, setLevel] = useState<CefrLevel>('A2');
  const [theme, setTheme] = useState<AppTheme>('light');
  const [streak, setStreak] = useState<StreakData>({
    currentStreak: 0,
    longestStreak: 0,
    lastActiveDate: null,
    completedToday: false,
  });

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  useEffect(() => {
    const syncLocal = () => {
      const words = getSavedWords();
      setWordCount(words.length);
      setDueWordCount(getDueWords(words).length);
      setStreak(getStreakData());
      setLevel(getPreferredLevel());
      setTheme(getPreferredTheme());
    };

    const onSyncStatus = (e: Event) => {
      const detail = (e as CustomEvent<{ syncedAt?: string }>).detail;
      if (detail?.syncedAt) {
        setLastSyncedAt(detail.syncedAt);
      }
    };

    syncLocal();
    window.addEventListener(VOCAB_UPDATED_EVENT, syncLocal);
    window.addEventListener(ROUTINE_UPDATED_EVENT, syncLocal);
    window.addEventListener(LEVEL_UPDATED_EVENT, syncLocal);
    window.addEventListener(THEME_UPDATED_EVENT, syncLocal);
    window.addEventListener(SYNC_STATUS_EVENT, onSyncStatus);
    window.addEventListener('storage', syncLocal);

    let unsubscribeAuth: (() => void) | undefined;
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      if (supabase) {
        supabase.auth.getSession().then(({ data: { session } }) => {
          const email = session?.user?.email || null;
          setUserEmail(email);
          if (session?.user) {
            void syncAllWithSupabase();
          }
        });

        const {
          data: { subscription },
        } = supabase.auth.onAuthStateChange((event, session) => {
          const email = session?.user?.email || null;
          setUserEmail(email);
          if (event === 'SIGNED_IN' && session?.user) {
            void syncAllWithSupabase();
          }
        });
        unsubscribeAuth = () => subscription.unsubscribe();
      }
    }

    return () => {
      window.removeEventListener(VOCAB_UPDATED_EVENT, syncLocal);
      window.removeEventListener(ROUTINE_UPDATED_EVENT, syncLocal);
      window.removeEventListener(LEVEL_UPDATED_EVENT, syncLocal);
      window.removeEventListener(THEME_UPDATED_EVENT, syncLocal);
      window.removeEventListener(SYNC_STATUS_EVENT, onSyncStatus);
      window.removeEventListener('storage', syncLocal);
      unsubscribeAuth?.();
    };
  }, []);

  const handleToggleLevel = (next: CefrLevel) => {
    setLevel(next);
    setPreferredLevel(next);
  };

  const handleToggleTheme = () => {
    setTheme(togglePreferredTheme());
  };

  const isNewsActive =
    pathname === '/' || (pathname?.startsWith('/article') ?? false);
  const isCustomActive = pathname?.startsWith('/custom') ?? false;
  const isVocabActive = pathname?.startsWith('/vocabulary') ?? false;
  const isStatsActive = pathname?.startsWith('/stats') ?? false;

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-950/85">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-2 px-4 sm:px-6">
          {/* Sol: Marka & A2/B1/B2 Geçişi */}
          <div className="flex items-center gap-2.5">
            <Link
              href="/"
              className="group flex items-center gap-2 transition-opacity hover:opacity-95"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 via-indigo-600 to-violet-600 text-white shadow-md shadow-blue-600/20 transition-transform group-hover:scale-105">
                <Sparkles className="h-4 w-4" />
              </div>
              <span className="hidden text-lg font-extrabold tracking-tight text-slate-900 sm:inline dark:text-white">
                NewsLingo
              </span>
            </Link>

            <div
              role="group"
              aria-label="İngilizce Seviyesi Seçimi"
              className="inline-flex rounded-xl border border-slate-200/80 bg-slate-100/90 p-0.5 text-[11px] font-extrabold dark:border-slate-700 dark:bg-slate-900"
            >
              {(['A2', 'B1', 'B2'] as CefrLevel[]).map((lvl) => {
                const active = level === lvl;
                const activeBg =
                  lvl === 'B2'
                    ? 'bg-violet-600 text-white shadow-sm'
                    : lvl === 'B1'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-emerald-600 text-white shadow-sm';
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => handleToggleLevel(lvl)}
                    title={`CEFR ${lvl} Seviyesi`}
                    className={`rounded-lg px-2 py-1 transition-all sm:px-2.5 ${
                      active
                        ? activeBg
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {lvl}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Masaüstü / Tablet Menü */}
          <div className="hidden items-center gap-1.5 md:flex">
            <nav className="flex items-center gap-1 rounded-2xl border border-slate-200/70 bg-slate-50/80 p-1 dark:border-slate-800 dark:bg-slate-900/90">
              <Link
                href="/"
                className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all lg:px-3 lg:text-sm ${
                  isNewsActive
                    ? 'bg-white text-blue-700 shadow-sm ring-1 ring-slate-200/70 dark:bg-slate-800 dark:text-blue-400 dark:ring-slate-700'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Newspaper className="h-4 w-4 shrink-0" />
                <span>Haberler</span>
              </Link>

              <Link
                href="/custom"
                className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all lg:px-3 lg:text-sm ${
                  isCustomActive
                    ? 'bg-white text-violet-700 shadow-sm ring-1 ring-slate-200/70 dark:bg-slate-800 dark:text-violet-400 dark:ring-slate-700'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <FilePlus2 className="h-4 w-4 shrink-0" />
                <span>Metin Ekle</span>
              </Link>

              <Link
                href="/vocabulary"
                className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all lg:px-3 lg:text-sm ${
                  isVocabActive
                    ? 'bg-white text-blue-700 shadow-sm ring-1 ring-slate-200/70 dark:bg-slate-800 dark:text-blue-400 dark:ring-slate-700'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <BookMarked className="h-4 w-4 shrink-0" />
                <span>Defter</span>
                {dueWordCount > 0 ? (
                  <span
                    title={`${dueWordCount} kelime bugün tekrar edilmeli`}
                    className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white"
                  >
                    {dueWordCount}
                  </span>
                ) : wordCount > 0 ? (
                  <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-blue-600 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white">
                    {wordCount}
                  </span>
                ) : null}
              </Link>

              <Link
                href="/stats"
                className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all lg:px-3 lg:text-sm ${
                  isStatsActive
                    ? 'bg-white text-emerald-700 shadow-sm ring-1 ring-slate-200/70 dark:bg-slate-800 dark:text-emerald-400 dark:ring-slate-700'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <BarChart3 className="h-4 w-4 shrink-0" />
                <span>İstatistik</span>
              </Link>
            </nav>

            <div
              title={
                streak.completedToday
                  ? 'Bugünkü çalışma serin aktif!'
                  : 'Serini sürdürmek için bugün bir haber çalış'
              }
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-extrabold ${
                streak.completedToday
                  ? 'border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300'
                  : 'border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              <Flame
                className={`h-4 w-4 ${
                  streak.completedToday
                    ? 'fill-orange-500 text-orange-500'
                    : 'text-slate-400'
                }`}
              />
              <span>{streak.currentStreak}</span>
            </div>

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={
                theme === 'dark' ? 'Aydınlık Moda Geç' : 'Karanlık Moda Geç'
              }
              title={
                theme === 'dark' ? 'Aydınlık Moda Geç' : 'Karanlık Moda Geç'
              }
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm transition-colors hover:border-blue-300 hover:text-blue-600 dark:border-slate-800 dark:bg-slate-900 dark:text-amber-300 dark:hover:border-slate-700"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              title={
                userEmail
                  ? `Bulut Senkronizasyonu Aktif (${userEmail})`
                  : 'PC & Mobil Senkronizasyon / Giriş'
              }
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-all ${
                userEmail
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : 'border-slate-200 bg-white text-slate-700 shadow-sm hover:border-blue-300 hover:text-blue-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-700'
              }`}
            >
              <Cloud className="h-4 w-4 shrink-0" />
              <span className="hidden lg:inline">
                {userEmail ? 'Eşitli' : 'Senkronize'}
              </span>
            </button>
          </div>

          {/* Mobil / Küçük Tablet Sağ Araçlar */}
          <div className="flex items-center gap-1.5 md:hidden">
            <div
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-extrabold ${
                streak.completedToday
                  ? 'border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300'
                  : 'border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              <Flame
                className={`h-3.5 w-3.5 ${
                  streak.completedToday
                    ? 'fill-orange-500 text-orange-500'
                    : 'text-slate-400'
                }`}
              />
              <span>{streak.currentStreak}</span>
            </div>

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label="Temayı Değiştir"
              className="inline-flex items-center justify-center rounded-full border border-slate-200 bg-white p-2 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-amber-300"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              aria-label="Bulut Senkronizasyon"
              className={`inline-flex items-center justify-center rounded-full border p-2 ${
                userEmail
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : 'border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <Cloud className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobil Alt Gezinme Çubuğu (4 Sekme) */}
      <nav
        aria-label="Mobil Gezinme"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] backdrop-blur-xl md:hidden dark:border-slate-800 dark:bg-slate-950/95"
      >
        <div className="mx-auto grid max-w-md grid-cols-4">
          <Link
            href="/"
            className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-bold transition-colors ${
              isNewsActive
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Newspaper className="h-5 w-5" />
            <span>Haberler</span>
          </Link>

          <Link
            href="/custom"
            className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-bold transition-colors ${
              isCustomActive
                ? 'text-violet-600 dark:text-violet-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <FilePlus2 className="h-5 w-5" />
            <span>Metin Ekle</span>
          </Link>

          <Link
            href="/vocabulary"
            className={`relative flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-bold transition-colors ${
              isVocabActive
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <div className="relative">
              <BookMarked className="h-5 w-5" />
              {(dueWordCount > 0 || wordCount > 0) && (
                <span
                  className={`absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ${
                    dueWordCount > 0 ? 'bg-amber-500' : 'bg-blue-600'
                  }`}
                >
                  {dueWordCount > 0 ? dueWordCount : wordCount}
                </span>
              )}
            </div>
            <span>Defter</span>
          </Link>

          <Link
            href="/stats"
            className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-bold transition-colors ${
              isStatsActive
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <BarChart3 className="h-5 w-5" />
            <span>İstatistik</span>
          </Link>
        </div>
      </nav>

      <AuthSyncModal
        isOpen={authModalOpen}
        userEmail={userEmail}
        lastSyncedAt={lastSyncedAt}
        onClose={() => setAuthModalOpen(false)}
        onSynced={(ts) => setLastSyncedAt(ts)}
      />
    </>
  );
}
