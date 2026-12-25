-- NewsLingo A2/B1 — Faz 3 Supabase PostgreSQL Şeması ve RLS Güvenlik Politikaları
-- Best practices: TO authenticated, (select auth.uid()) = user_id, explicit GRANT/REVOKE

-- 1. Kaydedilen Kelimeler Tablosu (saved_words)
create table if not exists public.saved_words (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  word text not null,
  base_form text,
  part_of_speech text,
  translation_tr text not null,
  simple_definition_en text,
  context_sentence text not null default '',
  article_title text not null default '',
  article_id text,
  mastered boolean not null default false,
  srs_stage integer not null default 0,
  next_review_at timestamptz,
  last_reviewed_at timestamptz,
  review_count integer not null default 0,
  saved_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, word)
);

create index if not exists idx_saved_words_user_saved_at
  on public.saved_words (user_id, saved_at desc);

create index if not exists idx_saved_words_user_next_review
  on public.saved_words (user_id, next_review_at);

-- 1b. Ortak Haber Önbelleği (cached_articles - yalnızca herkese açık RSS haberleri)
create table if not exists public.cached_articles (
  article_id text not null,
  level text not null check (level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  source text not null default '',
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (article_id, level)
);

create index if not exists idx_cached_articles_updated_at
  on public.cached_articles (updated_at desc);

alter table public.cached_articles enable row level security;

revoke all on table public.cached_articles from anon, authenticated;
grant select on table public.cached_articles to anon, authenticated;

drop policy if exists "cached_articles_select_public" on public.cached_articles;
create policy "cached_articles_select_public"
  on public.cached_articles for select
  to anon, authenticated
  using (true);

create or replace function public.upsert_cached_article(
  p_article_id text,
  p_level text,
  p_source text,
  p_payload jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_article_id is null or p_article_id !~ '^[a-f0-9]{12}$' then
    raise exception 'Invalid public RSS article_id';
  end if;
  if p_level not in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2') then
    raise exception 'Invalid CEFR level';
  end if;
  if p_payload is null or not (p_payload ? 'paragraphs') or pg_column_size(p_payload) > 65536 then
    raise exception 'Invalid article payload';
  end if;

  insert into public.cached_articles (article_id, level, source, payload, updated_at)
  values (p_article_id, p_level, coalesce(left(p_source, 120), ''), p_payload, now())
  on conflict (article_id, level)
  do update set
    source = excluded.source,
    payload = excluded.payload,
    updated_at = now();
end;
$$;

revoke all on function public.upsert_cached_article(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.upsert_cached_article(text, text, text, jsonb) to service_role;

-- 2. Tamamlanan / Çalışılan Haberler Tablosu (completed_articles)
create table if not exists public.completed_articles (
  user_id uuid not null references auth.users(id) on delete cascade,
  article_id text not null,
  article_title text not null default '',
  level text not null default 'A2',
  steps jsonb not null default '{"read":false,"vocab":false,"writing":false,"speaking":false}'::jsonb,
  writing_text text,
  writing_feedback jsonb,
  completed_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, article_id)
);

create index if not exists idx_completed_articles_user_updated
  on public.completed_articles (user_id, updated_at desc);

-- 3. Günlük Seri ve Rutin İlerlemesi Tablosu (daily_streaks)
create table if not exists public.daily_streaks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  current_streak integer not null default 0,
  longest_streak integer not null default 0,
  last_active_date text,
  daily_date text,
  daily_steps jsonb not null default '{"read":false,"vocab":false,"writing":false,"speaking":false}'::jsonb,
  active_article_ids jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- Data API yetkileri (sadece giriş yapmış kullanıcılar erişebilir)
revoke all on table public.saved_words from anon;
revoke all on table public.completed_articles from anon;
revoke all on table public.daily_streaks from anon;

grant select, insert, update, delete on table public.saved_words to authenticated;
grant select, insert, update, delete on table public.completed_articles to authenticated;
grant select, insert, update, delete on table public.daily_streaks to authenticated;

-- Row Level Security (RLS) Etkinleştirme
alter table public.saved_words enable row level security;
alter table public.completed_articles enable row level security;
alter table public.daily_streaks enable row level security;

-- RLS Politikaları: saved_words
drop policy if exists "Users manage own saved_words" on public.saved_words;
drop policy if exists "saved_words_select_own" on public.saved_words;
drop policy if exists "saved_words_insert_own" on public.saved_words;
drop policy if exists "saved_words_update_own" on public.saved_words;
drop policy if exists "saved_words_delete_own" on public.saved_words;

create policy "saved_words_select_own"
  on public.saved_words for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "saved_words_insert_own"
  on public.saved_words for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "saved_words_update_own"
  on public.saved_words for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "saved_words_delete_own"
  on public.saved_words for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- RLS Politikaları: completed_articles
drop policy if exists "Users manage own completed_articles" on public.completed_articles;
drop policy if exists "completed_articles_select_own" on public.completed_articles;
drop policy if exists "completed_articles_insert_own" on public.completed_articles;
drop policy if exists "completed_articles_update_own" on public.completed_articles;
drop policy if exists "completed_articles_delete_own" on public.completed_articles;

create policy "completed_articles_select_own"
  on public.completed_articles for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "completed_articles_insert_own"
  on public.completed_articles for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "completed_articles_update_own"
  on public.completed_articles for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "completed_articles_delete_own"
  on public.completed_articles for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- RLS Politikaları: daily_streaks
drop policy if exists "Users manage own daily_streaks" on public.daily_streaks;
drop policy if exists "daily_streaks_select_own" on public.daily_streaks;
drop policy if exists "daily_streaks_insert_own" on public.daily_streaks;
drop policy if exists "daily_streaks_update_own" on public.daily_streaks;
drop policy if exists "daily_streaks_delete_own" on public.daily_streaks;

create policy "daily_streaks_select_own"
  on public.daily_streaks for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "daily_streaks_insert_own"
  on public.daily_streaks for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "daily_streaks_update_own"
  on public.daily_streaks for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "daily_streaks_delete_own"
  on public.daily_streaks for delete
  to authenticated
  using ((select auth.uid()) = user_id);
