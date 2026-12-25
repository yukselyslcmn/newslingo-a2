import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { CEFR_LEVELS, CefrLevel, SimplifiedArticle } from '@/types';

let readCacheClient: SupabaseClient | null = null;
let writeCacheClient: SupabaseClient | null = null;

function isValidEnv(val?: string): val is string {
  if (!val) return false;
  const t = val.trim();
  return Boolean(t) && !t.includes('buraya_') && !t.includes('your_');
}

function getReadSupabaseClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!isValidEnv(url) || !isValidEnv(key) || !/^https?:\/\//i.test(url)) {
    return null;
  }

  if (!readCacheClient) {
    readCacheClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return readCacheClient;
}

function getServiceRoleSupabaseClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (
    !isValidEnv(url) ||
    !isValidEnv(serviceKey) ||
    !/^https?:\/\//i.test(url)
  ) {
    return null;
  }

  if (!writeCacheClient) {
    writeCacheClient = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return writeCacheClient;
}

const PUBLIC_RSS_ID_REGEX = /^[a-f0-9]{12}$/;

/**
 * Herkese açık RSS haberleri için Supabase ortak önbelleğinden sadeleştirilmiş içeriği okur.
 */
export async function getCachedArticleFromSupabase(
  articleId: string,
  level: CefrLevel
): Promise<SimplifiedArticle | null> {
  if (!PUBLIC_RSS_ID_REGEX.test(articleId)) return null;
  const supabase = getReadSupabaseClient();
  if (!supabase) return null;

  try {
    const { data, error } = await supabase
      .from('cached_articles')
      .select('payload')
      .eq('article_id', articleId)
      .eq('level', level)
      .maybeSingle();

    if (error || !data?.payload) return null;
    const payload = data.payload as SimplifiedArticle;
    if (!Array.isArray(payload.paragraphs) || payload.paragraphs.length === 0) {
      return null;
    }

    return {
      ...payload,
      id: articleId,
      level,
      fromSharedCache: true,
    };
  } catch {
    return null;
  }
}

/**
 * Sadeleştirilmiş herkese açık RSS haberini yalnızca sunucu tarafı service_role yetkisiyle
 * Supabase ortak önbelleğine kaydeder (anon yazma yüzeyi tamamen kapalıdır).
 */
export async function saveCachedArticleToSupabase(
  article: SimplifiedArticle
): Promise<void> {
  if (
    !article?.id ||
    article.isCustom ||
    article.isDemoFallback ||
    !PUBLIC_RSS_ID_REGEX.test(article.id)
  ) {
    return;
  }

  const supabase = getServiceRoleSupabaseClient();
  if (!supabase) return;

  const level: CefrLevel = CEFR_LEVELS.includes(article.level as CefrLevel)
    ? (article.level as CefrLevel)
    : 'A2';

  try {
    const payloadToStore: SimplifiedArticle = {
      ...article,
      level,
      fromSharedCache: undefined,
    };

    await supabase.rpc('upsert_cached_article', {
      p_article_id: article.id,
      p_level: level,
      p_source: article.source || '',
      p_payload: payloadToStore,
    });
  } catch {
    // Önbellek yazma hatası kullanıcı deneyimini kesmemeli
  }
}
