'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BookMarked,
  Cloud,
  FilePlus2,
  Flame,
  Newspaper,
  Sparkles,
} from 'lucide-react';
import {
  getPreferredLevel,
  getSavedWords,
  getStreakData,
  LEVEL_UPDATED_EVENT,
  ROUTINE_UPDATED_EVENT,
  setPreferredLevel,
  SYNC_STATUS_EVENT,
  syncAllWithSupabase,
  VOCAB_UPDATED_EVENT,
} from '@/lib/storage';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';
import { CefrLevel, StreakData } from '@/types';
import AuthSyncModal from '@/components/AuthSyncModal';

export default function Navbar() {
  const pathname = usePathname();
  const [wordCount, setWordCount] = useState<number>(0);
  const [level, setLevel] = useState<CefrLevel>('A2');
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
      setWordCount(getSavedWords().length);
      setStreak(getStreakData());
      setLevel(getPreferredLevel());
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
      window.removeEventListener(SYNC_STATUS_EVENT, onSyncStatus);
      window.removeEventListener('storage', syncLocal);
      unsubscribeAuth?.();
    };
  }, []);

  const handleToggleLevel = (next: CefrLevel) => {
    setLevel(next);
    setPreferredLevel(next);
  };

  const isNewsActive =
    pathname === '/' || (pathname?.startsWith('/article') ?? false);
  const isCustomActive = pathname?.startsWith('/custom') ?? false;
  const isVocabActive = pathname?.startsWith('/vocabulary') ?? false;

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          {/* Sol: Logo + A2/B1 Seviye Anahtarı */}
          <div className="flex items-center gap-2.5">
            <Link
              href="/"
              className="flex items-center gap-2 transition-opacity hover:opacity-90"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm">
                <Sparkles className="h-5 w-5" />
              </div>
              <span className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                NewsLingo
              </span>
            </Link>

            {/* A2 / B1 Seviye Geçiş Anahtarı */}
            <div
              role="group"
              aria-label="İngilizce Seviyesi Seçimi"
              className="inline-flex rounded-xl border border-slate-200 bg-slate-100/90 p-0.5 text-xs font-extrabold"
            >
              <button
                type="button"
                onClick={() => handleToggleLevel('A2')}
                title="CEFR A2 Seviyesi"
                className={`rounded-lg px-2 py-1 transition-all ${
                  level === 'A2'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                A2
              </button>
              <button
                type="button"
                onClick={() => handleToggleLevel('B1')}
                title="CEFR B1 Seviyesi"
                className={`rounded-lg px-2 py-1 transition-all ${
                  level === 'B1'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                B1
              </button>
            </div>
          </div>

          {/* Masaüstü / Tablet Üst Menü */}
          <div className="hidden items-center gap-1.5 sm:flex">
            <div
              title={
                streak.completedToday
                  ? 'Bugünkü çalışma serin aktif!'
                  : 'Serini sürdürmek için bugün bir haber çalış'
              }
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-bold ${
                streak.completedToday
                  ? 'border-orange-200 bg-orange-50 text-orange-700'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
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

            <nav className="flex items-center gap-1">
              <Link
                href="/"
                className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                  isNewsActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Newspaper className="h-4 w-4" />
                <span>Haberler</span>
              </Link>

              <Link
                href="/custom"
                className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                  isCustomActive
                    ? 'bg-violet-50 text-violet-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <FilePlus2 className="h-4 w-4" />
                <span>Metin Ekle</span>
              </Link>

              <Link
                href="/vocabulary"
                className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                  isVocabActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <BookMarked className="h-4 w-4" />
                <span>Defter</span>
                {wordCount > 0 && (
                  <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-blue-600 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white">
                    {wordCount}
                  </span>
                )}
              </Link>
            </nav>

            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              title={
                userEmail
                  ? `Bulut Senkronizasyonu Aktif (${userEmail})`
                  : 'PC & Mobil Senkronizasyon / Giriş'
              }
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                userEmail
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Cloud className="h-4 w-4" />
              <span>{userEmail ? 'Eşitli' : 'Senkronize'}</span>
            </button>
          </div>

          {/* Mobil Üst Sağ Araçlar: Seri + Senkronizasyon */}
          <div className="flex items-center gap-1.5 sm:hidden">
            <div
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold ${
                streak.completedToday
                  ? 'border-orange-200 bg-orange-50 text-orange-700'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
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
              onClick={() => setAuthModalOpen(true)}
              aria-label="Bulut Senkronizasyon"
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                userEmail
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
            >
              <Cloud className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobil Öncelikli 3 Sekmeli Alt Çubuk */}
      <nav
        aria-label="Mobil Gezinme"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md sm:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-3">
          <Link
            href="/"
            className={`flex flex-col items-center justify-center gap-1 py-2.5 text-xs font-medium transition-colors ${
              isNewsActive
                ? 'text-blue-600'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Newspaper className="h-5 w-5" />
            <span>Haberler</span>
          </Link>

          <Link
            href="/custom"
            className={`flex flex-col items-center justify-center gap-1 py-2.5 text-xs font-medium transition-colors ${
              isCustomActive
                ? 'text-violet-600'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <FilePlus2 className="h-5 w-5" />
            <span>Metin Ekle</span>
          </Link>

          <Link
            href="/vocabulary"
            className={`relative flex flex-col items-center justify-center gap-1 py-2.5 text-xs font-medium transition-colors ${
              isVocabActive
                ? 'text-blue-600'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <div className="relative">
              <BookMarked className="h-5 w-5" />
              {wordCount > 0 && (
                <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white">
                  {wordCount}
                </span>
              )}
            </div>
            <span>Kelime Defteri</span>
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
