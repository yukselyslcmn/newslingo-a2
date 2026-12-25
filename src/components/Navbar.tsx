'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  BookMarked,
  ChevronDown,
  Cloud,
  FilePlus2,
  Flame,
  Moon,
  Newspaper,
  Search,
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
import { CEFR_LEVEL_META, CEFR_LEVELS, CefrLevel, StreakData } from '@/types';
import AuthSyncModal from '@/components/AuthSyncModal';
import QuickSearchModal from '@/components/QuickSearchModal';

export default function Navbar() {
  const pathname = usePathname();
  const [wordCount, setWordCount] = useState<number>(0);
  const [dueWordCount, setDueWordCount] = useState<number>(0);
  const [level, setLevel] = useState<CefrLevel>('A2');
  const [levelMenuOpen, setLevelMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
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
  const levelDropdownRef = useRef<HTMLDivElement | null>(null);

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

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };

    const onClickOutside = (e: MouseEvent) => {
      if (
        levelDropdownRef.current &&
        !levelDropdownRef.current.contains(e.target as Node)
      ) {
        setLevelMenuOpen(false);
      }
    };

    syncLocal();
    window.addEventListener(VOCAB_UPDATED_EVENT, syncLocal);
    window.addEventListener(ROUTINE_UPDATED_EVENT, syncLocal);
    window.addEventListener(LEVEL_UPDATED_EVENT, syncLocal);
    window.addEventListener(THEME_UPDATED_EVENT, syncLocal);
    window.addEventListener(SYNC_STATUS_EVENT, onSyncStatus);
    window.addEventListener('storage', syncLocal);
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClickOutside);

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
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClickOutside);
      unsubscribeAuth?.();
    };
  }, []);

  const handleToggleLevel = (next: CefrLevel) => {
    setLevel(next);
    setPreferredLevel(next);
    setLevelMenuOpen(false);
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
      <header className="sticky top-0 z-40 shadow-sm">
        {/* Seçenek 5: İnce Kırmızı Editoryal Şerit */}
        <div className="h-[3px] w-full bg-[#C8102E] dark:bg-rose-600" />

        {/* Derin Lacivert Yayın Üst Barı */}
        <div className="border-b border-white/10 bg-[#0F1D36] text-white dark:bg-[#0B1218]">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-1.5 px-3 sm:gap-2 sm:px-6">
            {/* Sol: Editoryal Logo + A1–C2 Seviye Seçici */}
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
              <Link
                href="/"
                className="group flex shrink-0 items-center gap-1.5 transition-opacity hover:opacity-95 sm:gap-2"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/20 bg-white/10 font-sans text-xs font-black tracking-tight text-white sm:h-8 sm:w-8 sm:text-sm">
                  N
                </span>
                <span className="font-editorial text-[17px] font-bold tracking-tight text-white sm:text-[22px]">
                  NewsLingo
                </span>
              </Link>

              {/* Geniş Ekranlar (xl+): 6 Seviye Tek Satır Hap */}
              <div
                role="group"
                aria-label="CEFR İngilizce Seviyesi"
                className="hidden items-center rounded-lg border border-white/15 bg-white/10 p-0.5 text-[11px] font-bold xl:inline-flex"
              >
                {CEFR_LEVELS.map((lvl) => {
                  const active = level === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => handleToggleLevel(lvl)}
                      title={CEFR_LEVEL_META[lvl].fullLabel}
                      className={`rounded-md px-2 py-1 transition-all ${
                        active
                          ? 'bg-[#1A73E8] text-white shadow-sm dark:bg-teal-500 dark:text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {lvl}
                    </button>
                  );
                })}
              </div>

              {/* Mobil / Tablet / Laptop (<xl): Kompakt A1–C2 Açılır Menü */}
              <div ref={levelDropdownRef} className="relative xl:hidden">
                <button
                  type="button"
                  onClick={() => setLevelMenuOpen((v) => !v)}
                  aria-expanded={levelMenuOpen}
                  aria-haspopup="listbox"
                  aria-label="İngilizce seviyesini seç"
                  className="inline-flex items-center gap-0.5 rounded-lg border border-white/20 bg-[#1A73E8] px-2 py-1 text-[11px] font-extrabold text-white shadow-sm transition-colors hover:bg-blue-500 sm:gap-1 sm:px-2.5 sm:py-1.5 sm:text-xs dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400"
                >
                  <span>{level}</span>
                  <ChevronDown className="h-3 w-3 opacity-90 sm:h-3.5 sm:w-3.5" />
                </button>

                {levelMenuOpen && (
                  <div
                    role="listbox"
                    className="absolute left-0 top-full z-50 mt-2 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 text-slate-900 shadow-xl dark:border-[#2B373E] dark:bg-[#181F23] dark:text-[#ECF2F5]"
                  >
                    <div className="px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-[#93A5B1]">
                      CEFR Seviyesi (A1 – C2)
                    </div>
                    {CEFR_LEVELS.map((lvl) => {
                      const active = level === lvl;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => handleToggleLevel(lvl)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                            active
                              ? 'bg-blue-50 font-bold text-blue-700 dark:bg-teal-500/20 dark:text-teal-300'
                              : 'hover:bg-slate-50 dark:hover:bg-[#1F282D]'
                          }`}
                        >
                          <span className="font-bold">
                            {CEFR_LEVEL_META[lvl].shortLabel}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {lvl}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Orta: Masaüstü Navigasyon (Alt Çizgili Editoryal Menü) */}
            <nav
              aria-label="Ana Menü"
              className="hidden h-full items-center gap-1 md:flex lg:gap-2"
            >
              <Link
                href="/"
                className={`flex h-full shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 text-xs font-semibold transition-colors lg:px-3 lg:text-[13px] ${
                  isNewsActive
                    ? 'border-[#3B82F6] text-white dark:border-teal-400'
                    : 'border-transparent text-slate-300 hover:text-white'
                }`}
              >
                <Newspaper className="h-4 w-4 shrink-0" />
                <span>Haberler</span>
              </Link>

              <Link
                href="/custom"
                className={`flex h-full shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 text-xs font-semibold transition-colors lg:px-3 lg:text-[13px] ${
                  isCustomActive
                    ? 'border-[#3B82F6] text-white dark:border-teal-400'
                    : 'border-transparent text-slate-300 hover:text-white'
                }`}
              >
                <FilePlus2 className="h-4 w-4 shrink-0" />
                <span>Metin Ekle</span>
              </Link>

              <Link
                href="/vocabulary"
                className={`flex h-full shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 text-xs font-semibold transition-colors lg:px-3 lg:text-[13px] ${
                  isVocabActive
                    ? 'border-[#3B82F6] text-white dark:border-teal-400'
                    : 'border-transparent text-slate-300 hover:text-white'
                }`}
              >
                <BookMarked className="h-4 w-4 shrink-0" />
                <span>Defter</span>
                {dueWordCount > 0 ? (
                  <span
                    title={`${dueWordCount} kelime bugün tekrar edilmeli`}
                    className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-slate-950"
                  >
                    {dueWordCount}
                  </span>
                ) : wordCount > 0 ? (
                  <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                    {wordCount}
                  </span>
                ) : null}
              </Link>

              <Link
                href="/stats"
                className={`flex h-full shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 text-xs font-semibold transition-colors lg:px-3 lg:text-[13px] ${
                  isStatsActive
                    ? 'border-[#3B82F6] text-white dark:border-teal-400'
                    : 'border-transparent text-slate-300 hover:text-white'
                }`}
              >
                <BarChart3 className="h-4 w-4 shrink-0" />
                <span>İstatistik</span>
              </Link>
            </nav>

            {/* Sağ Araçlar: Ctrl+K Hızlı Arama, Seri, Tema, Bulut */}
            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
              <button
                type="button"
                data-testid="quick-search-trigger"
                onClick={(e) => {
                  e.stopPropagation();
                  setSearchOpen(true);
                }}
                aria-label="Hızlı Arama (Ctrl+K)"
                title="Hızlı Arama (Ctrl+K)"
                className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2 text-xs font-medium text-slate-200 transition-colors hover:bg-white/20 hover:text-white sm:h-8 sm:px-2.5"
              >
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden lg:inline">Ara</span>
                <kbd className="hidden rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] text-slate-200 lg:inline">
                  Ctrl K
                </kbd>
              </button>

              <div
                title={
                  streak.completedToday
                    ? 'Bugünkü çalışma serin aktif!'
                    : 'Serini sürdürmek için bugün bir haber çalış'
                }
                className={`inline-flex h-7 items-center gap-0.5 rounded-lg px-1.5 text-[11px] font-extrabold sm:h-8 sm:gap-1 sm:px-2 sm:text-xs ${
                  streak.completedToday
                    ? 'bg-orange-500/25 text-orange-300 ring-1 ring-orange-400/30'
                    : 'bg-white/10 text-slate-300'
                }`}
              >
                <Flame
                  className={`h-3.5 w-3.5 ${
                    streak.completedToday
                      ? 'fill-orange-400 text-orange-400'
                      : 'text-slate-400'
                  }`}
                />
                <span>{streak.currentStreak}</span>
              </div>

              <button
                type="button"
                onClick={handleToggleTheme}
                aria-label={
                  theme === 'dark' ? 'Aydınlık Moda Geç' : 'Sakin Kömür Karanlık Moda Geç'
                }
                title={
                  theme === 'dark' ? 'Aydınlık Mod' : 'Sakin Kömür Karanlık Mod'
                }
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-slate-200 transition-colors hover:bg-white/20 hover:text-white sm:h-8 sm:w-8"
              >
                {theme === 'dark' ? (
                  <Sun className="h-3.5 w-3.5 text-amber-300 sm:h-4 sm:w-4" />
                ) : (
                  <Moon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                aria-label="Bulut Senkronizasyon"
                title={
                  userEmail
                    ? `Bulut Senkronizasyonu Aktif (${userEmail})`
                    : 'PC & Mobil Senkronizasyon'
                }
                className={`inline-flex h-7 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors sm:h-8 sm:px-2.5 ${
                  userEmail
                    ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30 hover:bg-emerald-500/30'
                    : 'bg-white/10 text-slate-200 hover:bg-white/20 hover:text-white'
                }`}
              >
                <Cloud className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                <span className="hidden lg:inline">
                  {userEmail ? 'Eşitli' : 'Bulut'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobil Alt Gezinme Çubuğu (4 Sekme · Seçenek 5/7/8) */}
      <nav
        aria-label="Mobil Gezinme"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 shadow-[0_-4px_20px_rgba(15,23,42,0.08)] backdrop-blur-xl md:hidden dark:border-[#2B373E] dark:bg-[#181F23]/95"
      >
        <div className="mx-auto grid max-w-md grid-cols-4">
          <Link
            href="/"
            className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-bold transition-colors ${
              isNewsActive
                ? 'text-[#1A73E8] dark:text-teal-400'
                : 'text-slate-500 dark:text-[#93A5B1]'
            }`}
          >
            <Newspaper className="h-5 w-5" />
            <span>Haberler</span>
          </Link>

          <Link
            href="/custom"
            className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-bold transition-colors ${
              isCustomActive
                ? 'text-[#1A73E8] dark:text-teal-400'
                : 'text-slate-500 dark:text-[#93A5B1]'
            }`}
          >
            <FilePlus2 className="h-5 w-5" />
            <span>Metin Ekle</span>
          </Link>

          <Link
            href="/vocabulary"
            className={`relative flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-bold transition-colors ${
              isVocabActive
                ? 'text-[#1A73E8] dark:text-teal-400'
                : 'text-slate-500 dark:text-[#93A5B1]'
            }`}
          >
            <div className="relative">
              <BookMarked className="h-5 w-5" />
              {(dueWordCount > 0 || wordCount > 0) && (
                <span
                  className={`absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-extrabold ${
                    dueWordCount > 0
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-[#1A73E8] text-white dark:bg-teal-500 dark:text-slate-950'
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
                ? 'text-[#1A73E8] dark:text-teal-400'
                : 'text-slate-500 dark:text-[#93A5B1]'
            }`}
          >
            <BarChart3 className="h-5 w-5" />
            <span>İstatistik</span>
          </Link>
        </div>
      </nav>

      <QuickSearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
      />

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
