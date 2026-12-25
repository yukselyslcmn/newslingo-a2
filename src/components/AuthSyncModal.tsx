'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Database,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  getSupabaseEnv,
  isSupabaseConfigured,
  signInWithEmailMagicLink,
  signInWithGoogleOAuth,
  signOutFromSupabase,
} from '@/lib/supabase';
import { syncAllWithSupabase } from '@/lib/storage';

interface AuthSyncModalProps {
  isOpen: boolean;
  userEmail: string | null;
  lastSyncedAt: string | null;
  onClose: () => void;
  onSynced: (timestamp: string) => void;
}

export default function AuthSyncModal({
  isOpen,
  userEmail,
  lastSyncedAt,
  onClose,
  onSynced,
}: AuthSyncModalProps) {
  const configured = isSupabaseConfigured();
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [email, setEmail] = useState('');
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncSuccess, setSyncSuccess] = useState(false);

  useEffect(() => {
    if (!isOpen || !configured || userEmail) return;
    const env = getSupabaseEnv();
    if (!env) return;

    fetch(`${env.url}/auth/v1/settings`, {
      headers: { apikey: env.anonKey },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        setGoogleEnabled(Boolean(data?.external?.google));
      })
      .catch(() => {
        setGoogleEnabled(false);
      });
  }, [isOpen, configured, userEmail]);

  if (!isOpen) return null;

  const handleGoogleLogin = async () => {
    setError(null);
    setLoadingGoogle(true);
    const res = await signInWithGoogleOAuth();
    if (res.error) {
      setError(res.error);
      setLoadingGoogle(false);
    }
  };

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setError(null);
    setEmailSent(false);
    setLoadingEmail(true);

    const res = await signInWithEmailMagicLink(email);
    setLoadingEmail(false);
    if (res.error) {
      setError(res.error);
    } else {
      setEmailSent(true);
    }
  };

  const handleManualSync = async () => {
    setError(null);
    setSyncSuccess(false);
    setSyncing(true);
    const res = await syncAllWithSupabase();
    setSyncing(false);
    if (!res.ok) {
      setError(
        res.error ||
          'Senkronizasyon başarısız oldu. Lütfen bağlantınızı kontrol edin.'
      );
    } else {
      const now = new Date().toISOString();
      onSynced(now);
      setSyncSuccess(true);
    }
  };

  const handleSignOut = async () => {
    await signOutFromSupabase();
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-sync-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6 dark:border-[#2B373E] dark:bg-[#181F23]"
      >
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-slate-200 sm:hidden dark:bg-slate-700" />

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-2xl ${
                userEmail
                  ? 'bg-emerald-50 text-emerald-600'
                  : configured
                  ? 'bg-blue-50 text-blue-600'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {configured ? (
                <Cloud className="h-5 w-5" />
              ) : (
                <CloudOff className="h-5 w-5" />
              )}
            </div>
            <div>
              <h3
                id="auth-sync-title"
                className="text-lg font-extrabold text-slate-900 dark:text-white"
              >
                PC & Mobil Senkronizasyon
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Kelime defteri, günlük seri ve ilerleme yedekleme
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!configured ? (
          <div className="mt-4 space-y-3.5">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs leading-relaxed text-emerald-900">
              <strong>Yerel Mod Aktif:</strong> Kelimeleriniz, günlük seriniz ve
              yazma çalışmalarınız bu tarayıcıda (<code>localStorage</code>)
              otomatik olarak saklanıyor.
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700">
              <div className="mb-2 flex items-center gap-1.5 font-bold text-slate-900">
                <Database className="h-4 w-4 text-blue-600" />
                <span>Bulut Senkronizasyonunu Etkinleştirmek İçin:</span>
              </div>
              <ol className="list-decimal space-y-1.5 pl-4">
                <li>
                  Supabase SQL Editor&apos;da{' '}
                  <code className="rounded bg-white px-1 py-0.5 font-semibold">
                    supabase/schema.sql
                  </code>{' '}
                  dosyasını çalıştırın.
                </li>
                <li>
                  <code className="rounded bg-white px-1 py-0.5 font-semibold">
                    .env.local
                  </code>{' '}
                  dosyanıza <code>NEXT_PUBLIC_SUPABASE_URL</code> ve{' '}
                  <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> değerlerini ekleyin.
                </li>
              </ol>
            </div>
          </div>
        ) : userEmail ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                <span>Bulut Hesabı Bağlı</span>
              </div>
              <div className="mt-1 truncate text-sm font-bold text-slate-900">
                {userEmail}
              </div>
              {lastSyncedAt && (
                <div className="mt-1 text-[11px] text-slate-500">
                  Son eşitleme:{' '}
                  {new Date(lastSyncedAt).toLocaleTimeString('tr-TR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              )}
            </div>

            {syncSuccess && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Kelime defteri, günlük seri ve haber ilerlemeleri eşitlendi!
                </span>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={handleManualSync}
                disabled={syncing}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`}
                />
                <span>
                  {syncing ? 'Eşitleniyor...' : 'Şimdi Senkronize Et'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-4 w-4" />
                <span>Çıkış Yap</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
              E-posta adresinize tek tıkla giriş bağlantısı (Magic Link)
              göndererek PC ve telefon arasında kelimelerinizi ve günlük
              serinizi eşitleyebilirsiniz. Şifre oluşturmanız gerekmez.
            </p>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {emailSent ? (
              <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs leading-relaxed text-emerald-900">
                <div className="flex items-center gap-1.5 font-bold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Giriş Bağlantısı Gönderildi!</span>
                </div>
                <p>
                  <strong>{email}</strong> adresine giriş bağlantısı gönderdik.
                  E-postanızdaki linke tıklayarak anında oturum açabilirsiniz
                  (gelen kutusunda yoksa spam klasörünü kontrol edin).
                </p>
                <button
                  type="button"
                  onClick={() => setEmailSent(false)}
                  className="text-xs font-bold text-emerald-700 underline hover:text-emerald-900"
                >
                  Farklı e-posta dene
                </button>
              </div>
            ) : (
              <form onSubmit={handleMagicLink} className="space-y-2.5">
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ornek@gmail.com"
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loadingEmail || !email.trim()}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-50"
                >
                  {loadingEmail ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Bağlantı Gönderiliyor...</span>
                    </>
                  ) : (
                    <>
                      <Mail className="h-4 w-4" />
                      <span>E-posta ile Giriş Bağlantısı Gönder</span>
                    </>
                  )}
                </button>
              </form>
            )}

            {googleEnabled && (
              <>
                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-slate-200" />
                  <span className="mx-3 shrink text-[11px] font-semibold uppercase text-slate-400">
                    veya
                  </span>
                  <div className="flex-grow border-t border-slate-200" />
                </div>

                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={loadingGoogle}
                  className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-800 shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-50"
                >
                  {loadingGoogle ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Cloud className="h-4 w-4 text-blue-600" />
                  )}
                  <span>Google ile Giriş Yap</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
