import { createClient, SupabaseClient } from '@supabase/supabase-js';

let browserClient: SupabaseClient | null = null;

export function getSupabaseEnv(): { url: string; anonKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || '';

  if (
    !url ||
    !anonKey ||
    !/^https?:\/\//i.test(url) ||
    url.includes('buraya_') ||
    anonKey.includes('buraya_')
  ) {
    return null;
  }

  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseEnv() !== null;
}

export function getSupabaseClient(): SupabaseClient | null {
  if (typeof window === 'undefined') return null;
  const env = getSupabaseEnv();
  if (!env) return null;

  if (!browserClient) {
    browserClient = createClient(env.url, env.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }

  return browserClient;
}

export function translateAuthErrorTr(rawMessage?: string): string {
  const msg = (rawMessage || '').trim();
  const lower = msg.toLowerCase();

  if (lower.includes('rate limit') || lower.includes('over_email_send_rate_limit')) {
    return 'Saatlik e-posta gönderim sınırı doldu (Supabase ücretsiz planında saatte en fazla 2 e-posta gönderilebilir). Beklemeden giriş yapmak için "E-posta & Şifre" sekmesini kullanabilirsin.';
  }
  if (lower.includes('invalid login credentials')) {
    return 'E-posta veya şifre hatalı. Daha önce yalnızca Magic Link ile giriş yaptıysan, oturumun açık olduğu cihazdan şifre belirleyebilirsin.';
  }
  if (lower.includes('email not confirmed')) {
    return 'E-posta adresin henüz doğrulanmamış. Gelen kutundaki onay bağlantısına tıkla (spam klasörünü de kontrol et).';
  }
  if (lower.includes('user already registered')) {
    return 'Bu e-posta adresi zaten kayıtlı. "Giriş Yap" seçeneğiyle oturum açabilirsin.';
  }
  if (lower.includes('password should be at least')) {
    return 'Şifre en az 6 karakter olmalıdır.';
  }
  if (lower.includes('unable to validate email')) {
    return 'Lütfen geçerli bir e-posta adresi girin.';
  }
  return msg || 'Oturum işlemi sırasında bir hata oluştu.';
}

export async function signInWithGoogleOAuth(): Promise<{ error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      error:
        'Supabase bağlantısı henüz yapılandırılmamış (.env.local içinde NEXT_PUBLIC_SUPABASE_URL ve NEXT_PUBLIC_SUPABASE_ANON_KEY gerekli).',
    };
  }

  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
    },
  });

  if (error) {
    return { error: translateAuthErrorTr(error.message) };
  }
  return {};
}

export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<{ error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { error: 'Supabase bağlantısı yapılandırılmamış.' };
  }

  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error) {
    return { error: translateAuthErrorTr(error.message) };
  }
  return {};
}

export async function signUpWithEmailPassword(
  email: string,
  password: string
): Promise<{ error?: string; needsEmailConfirmation?: boolean }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { error: 'Supabase bağlantısı yapılandırılmamış.' };
  }

  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      emailRedirectTo: window.location.origin,
    },
  });

  if (error) {
    return { error: translateAuthErrorTr(error.message) };
  }

  return {
    needsEmailConfirmation: !data.session,
  };
}

export async function updateUserPassword(
  newPassword: string
): Promise<{ error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { error: 'Supabase bağlantısı yapılandırılmamış.' };
  }

  const { error } = await supabase.auth.updateUser({
    password: newPassword,
  });

  if (error) {
    return { error: translateAuthErrorTr(error.message) };
  }
  return {};
}

export async function signInWithEmailMagicLink(
  email: string
): Promise<{ error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { error: 'Supabase bağlantısı yapılandırılmamış.' };
  }

  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim(),
    options: {
      emailRedirectTo: window.location.origin,
    },
  });

  if (error) {
    return { error: translateAuthErrorTr(error.message) };
  }
  return {};
}

export async function signOutFromSupabase(): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  await supabase.auth.signOut();
}
