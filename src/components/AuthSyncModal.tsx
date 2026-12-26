'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Database,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  getSupabaseEnv,
  isSupabaseConfigured,
  signInWithEmailMagicLink,
  signInWithEmailPassword,
  signInWithGoogleOAuth,
  signOutFromSupabase,
  signUpWithEmailPassword,
  updateUserPassword,
} from '@/lib/supabase';
import { syncAllWithSupabase } from '@/lib/storage';

interface AuthSyncModalProps {
  isOpen: boolean;
  userEmail: string | null;
  lastSyncedAt: string | null;
  onClose: () => void;
  onSynced: (timestamp: string) => void;
}

type AuthTab = 'password' | 'magic';
type PasswordMode = 'signin' | 'signup';

export default function AuthSyncModal({
  isOpen,
  userEmail,
  lastSyncedAt,
  onClose,
  onSynced,
}: AuthSyncModalProps) {
  const configured = isSupabaseConfigured();
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [authTab, setAuthTab] = useState<AuthTab>('password');
  const [passwordMode, setPasswordMode] = useState<PasswordMode>('signin');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showSetPassword, setShowSetPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordSavedMsg, setPasswordSavedMsg] = useState(false);

  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingSubmit, setLoadingSubmit] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [signupNotice, setSignupNotice] = useState<string | null>(null);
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

  const resetMessages = () => {
    setError(null);
    setEmailSent(false);
    setSignupNotice(null);
    setPasswordSavedMsg(false);
  };

  const handleGoogleLogin = async () => {
    resetMessages();
    setLoadingGoogle(true);
    const res = await signInWithGoogleOAuth();
    if (res.error) {
      setError(res.error);
      setLoadingGoogle(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || password.length < 6) {
      setError('Lütfen geçerli bir e-posta ve en az 6 karakterli bir şifre girin.');
      return;
    }

    resetMessages();
    setLoadingSubmit(true);

    if (passwordMode === 'signin') {
      const res = await signInWithEmailPassword(email, password);
      setLoadingSubmit(false);
      if (res.error) {
        setError(res.error);
      } else {
        setPassword('');
      }
      return;
    }

    const res = await signUpWithEmailPassword(email, password);
    setLoadingSubmit(false);
    if (res.error) {
      setError(res.error);
    } else if (res.needsEmailConfirmation) {
      setSignupNotice(
        `${email.trim()} adresine doğrulama bağlantısı gönderildi. Onayladıktan sonra şifrenle sınırsız giriş yapabilirsin.`
      );
      setPassword('');
    } else {
      setPassword('');
    }
  };

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    resetMessages();
    setLoadingSubmit(true);

    const res = await signInWithEmailMagicLink(email);
    setLoadingSubmit(false);
    if (res.error) {
      setError(res.error);
    } else {
      setEmailSent(true);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      setError('Şifre en az 6 karakter olmalıdır.');
      return;
    }
    setError(null);
    setPasswordSavedMsg(false);
    setSavingPassword(true);
    const res = await updateUserPassword(newPassword);
    setSavingPassword(false);
    if (res.error) {
      setError(res.error);
    } else {
      setNewPassword('');
      setPasswordSavedMsg(true);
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:rounded-2xl sm:p-6 dark:border-[#2B373E] dark:bg-[#181F23]"
      >
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-slate-200 sm:hidden dark:bg-[#2B373E]" />

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                userEmail
                  ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : configured
                  ? 'bg-blue-50 text-[#1A73E8] dark:bg-teal-500/15 dark:text-teal-300'
                  : 'bg-slate-100 text-slate-600 dark:bg-[#1F282D] dark:text-[#93A5B1]'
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
                className="text-lg font-extrabold text-slate-900 dark:text-[#ECF2F5]"
              >
                PC &amp; Mobil Senkronizasyon
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#93A5B1]">
                Kelime defteri, günlük seri ve ilerleme yedekleme
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1F282D] dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!configured ? (
          <div className="mt-4 space-y-3.5">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs leading-relaxed text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200">
              <strong>Yerel Mod Aktif:</strong> Kelimeleriniz, günlük seriniz ve
              yazma çalışmalarınız bu tarayıcıda (<code>localStorage</code>)
              otomatik olarak saklanıyor.
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#93A5B1]">
              <div className="mb-2 flex items-center gap-1.5 font-bold text-slate-900 dark:text-[#ECF2F5]">
                <Database className="h-4 w-4 text-[#1A73E8] dark:text-teal-400" />
                <span>Bulut Senkronizasyonunu Etkinleştirmek İçin:</span>
              </div>
              <ol className="list-decimal space-y-1.5 pl-4">
                <li>
                  Supabase SQL Editor&apos;da{' '}
                  <code className="rounded bg-white px-1 py-0.5 font-semibold dark:bg-[#181F23]">
                    supabase/schema.sql
                  </code>{' '}
                  dosyasını çalıştırın.
                </li>
                <li>
                  <code>.env.local</code> dosyanıza{' '}
                  <code>NEXT_PUBLIC_SUPABASE_URL</code> ve{' '}
                  <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> değerlerini ekleyin.
                </li>
              </ol>
            </div>
          </div>
        ) : userEmail ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                <span>Bulut Hesabı Bağlı</span>
              </div>
              <div className="mt-1 truncate text-sm font-bold text-slate-900 dark:text-[#ECF2F5]">
                {userEmail}
              </div>
              {lastSyncedAt && (
                <div className="mt-1 text-[11px] text-slate-500 dark:text-[#93A5B1]">
                  Son eşitleme:{' '}
                  {new Date(lastSyncedAt).toLocaleTimeString('tr-TR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              )}
            </div>

            {syncSuccess && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Kelime defteri, günlük seri ve haber ilerlemeleri eşitlendi!
                </span>
              </div>
            )}

            {passwordSavedMsg && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Şifren kaydedildi! Artık diğer cihazlardan e-posta beklemeden
                  E-posta &amp; Şifre ile anında giriş yapabilirsin.
                </span>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Magic Link ile girenler için şifre belirleme (diğer cihazda limitsiz giriş için) */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-[#2B373E] dark:bg-[#1F282D]">
              <button
                type="button"
                onClick={() => {
                  setShowSetPassword((v) => !v);
                  setError(null);
                }}
                className="flex w-full items-center justify-between text-xs font-bold text-slate-700 dark:text-[#ECF2F5]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-[#1A73E8] dark:text-teal-400" />
                  <span>Diğer Cihaz İçin Şifre Belirle / Güncelle</span>
                </span>
                <span className="text-[11px] text-[#1A73E8] dark:text-teal-400">
                  {showSetPassword ? 'Gizle' : 'Aç'}
                </span>
              </button>

              {showSetPassword && (
                <form
                  onSubmit={handleUpdatePassword}
                  className="mt-2.5 flex items-center gap-2"
                >
                  <input
                    type="password"
                    minLength={6}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="En az 6 karakter şifre"
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1A73E8] focus:outline-none dark:border-[#2B373E] dark:bg-[#181F23] dark:text-[#ECF2F5]"
                  />
                  <button
                    type="submit"
                    disabled={savingPassword || newPassword.length < 6}
                    className="shrink-0 rounded-lg bg-[#1A73E8] px-3 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50 dark:bg-teal-500 dark:text-slate-950"
                  >
                    {savingPassword ? '...' : 'Kaydet'}
                  </button>
                </form>
              )}
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={handleManualSync}
                disabled={syncing}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#1A73E8] px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 dark:bg-teal-500 dark:text-slate-950"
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
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#ECF2F5]"
              >
                <LogOut className="h-4 w-4" />
                <span>Çıkış Yap</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Giriş Yöntemi Sekmeleri: E-posta & Şifre (Limitsiz) vs Magic Link */}
            <div className="grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-bold dark:border-[#2B373E] dark:bg-[#1F282D]">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('password');
                  resetMessages();
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 transition-colors ${
                  authTab === 'password'
                    ? 'bg-white text-[#1A73E8] shadow-sm dark:bg-[#181F23] dark:text-teal-300'
                    : 'text-slate-600 dark:text-[#93A5B1]'
                }`}
              >
                <Lock className="h-3.5 w-3.5" />
                <span>E-posta &amp; Şifre</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('magic');
                  resetMessages();
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 transition-colors ${
                  authTab === 'magic'
                    ? 'bg-white text-[#1A73E8] shadow-sm dark:bg-[#181F23] dark:text-teal-300'
                    : 'text-slate-600 dark:text-[#93A5B1]'
                }`}
              >
                <Mail className="h-3.5 w-3.5" />
                <span>Magic Link</span>
              </button>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs leading-relaxed text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {signupNotice && (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{signupNotice}</span>
              </div>
            )}

            {authTab === 'password' ? (
              <form onSubmit={handlePasswordSubmit} className="space-y-3">
                <p className="text-xs leading-relaxed text-slate-600 dark:text-[#93A5B1]">
                  E-posta limitine takılmadan PC ve mobilde anında giriş yap.
                </p>

                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ornek@hotmail.com"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 focus:border-[#1A73E8] focus:bg-white focus:outline-none dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#ECF2F5]"
                  />
                </div>

                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Şifreniz (en az 6 karakter)"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 focus:border-[#1A73E8] focus:bg-white focus:outline-none dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#ECF2F5]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loadingSubmit || !email.trim() || password.length < 6}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1A73E8] px-4 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-50 dark:bg-teal-500 dark:text-slate-950"
                >
                  {loadingSubmit ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>İşleniyor...</span>
                    </>
                  ) : (
                    <>
                      <KeyRound className="h-4 w-4" />
                      <span>
                        {passwordMode === 'signin'
                          ? 'Şifre ile Giriş Yap'
                          : 'Yeni Hesap Oluştur'}
                      </span>
                    </>
                  )}
                </button>

                <div className="text-center text-xs text-slate-500 dark:text-[#93A5B1]">
                  {passwordMode === 'signin' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPasswordMode('signup');
                        resetMessages();
                      }}
                      className="font-bold text-[#1A73E8] hover:underline dark:text-teal-400"
                    >
                      Hesabın yok mu? Yeni hesap oluştur
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setPasswordMode('signin');
                        resetMessages();
                      }}
                      className="font-bold text-[#1A73E8] hover:underline dark:text-teal-400"
                    >
                      Zaten hesabın var mı? Giriş yap
                    </button>
                  )}
                </div>
              </form>
            ) : emailSent ? (
              <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs leading-relaxed text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200">
                <div className="flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Giriş Bağlantısı Gönderildi!</span>
                </div>
                <p>
                  <strong>{email}</strong> adresine giriş bağlantısı gönderdik.
                  E-postanızdaki linke tıklayarak oturum açabilirsiniz (spam
                  klasörünü de kontrol edin).
                </p>
                <button
                  type="button"
                  onClick={() => setEmailSent(false)}
                  className="text-xs font-bold text-emerald-700 underline dark:text-emerald-300"
                >
                  Farklı e-posta dene
                </button>
              </div>
            ) : (
              <form onSubmit={handleMagicLink} className="space-y-3">
                <p className="text-xs leading-relaxed text-slate-600 dark:text-[#93A5B1]">
                  Şifresiz giriş bağlantısı e-postana gönderilir.{' '}
                  <span className="text-slate-400">
                    (Ücretsiz planda saatte en fazla 2 e-posta gönderilebilir.)
                  </span>
                </p>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ornek@hotmail.com"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 focus:border-[#1A73E8] focus:bg-white focus:outline-none dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#ECF2F5]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loadingSubmit || !email.trim()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1A73E8] px-4 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-50 dark:bg-teal-500 dark:text-slate-950"
                >
                  {loadingSubmit ? (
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
                  <div className="flex-grow border-t border-slate-200 dark:border-[#2B373E]" />
                  <span className="mx-3 shrink text-[11px] font-semibold uppercase text-slate-400">
                    veya
                  </span>
                  <div className="flex-grow border-t border-slate-200 dark:border-[#2B373E]" />
                </div>

                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={loadingGoogle}
                  className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 shadow-sm hover:bg-slate-50 disabled:opacity-50 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#ECF2F5]"
                >
                  {loadingGoogle ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Cloud className="h-4 w-4 text-[#1A73E8] dark:text-teal-400" />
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
