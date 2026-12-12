-- INVRS schema (applied to the Supabase project). Kept here for reference / re-creation.

-- Per-user app state (demo portfolio per profile, watchlist, alerts, settings).
create table if not exists public.invrs_user_state (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  key text not null check (char_length(key) <= 200),
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.invrs_user_state enable row level security;
create policy "invrs: read own state" on public.invrs_user_state for select to authenticated using ((select auth.uid()) = user_id);
create policy "invrs: insert own state" on public.invrs_user_state for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "invrs: update own state" on public.invrs_user_state for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "invrs: delete own state" on public.invrs_user_state for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.invrs_user_state from anon;
grant select, insert, update, delete on public.invrs_user_state to authenticated;

-- Web Push subscriptions (one row per device/browser).
create table if not exists public.invrs_push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  subscription jsonb not null,
  device text,
  created_at timestamptz not null default now()
);
alter table public.invrs_push_subscriptions enable row level security;
create policy "invrs push: read own" on public.invrs_push_subscriptions for select to authenticated using ((select auth.uid()) = user_id);
create policy "invrs push: insert own" on public.invrs_push_subscriptions for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "invrs push: update own" on public.invrs_push_subscriptions for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "invrs push: delete own" on public.invrs_push_subscriptions for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.invrs_push_subscriptions from anon;
grant select, insert, update, delete on public.invrs_push_subscriptions to authenticated;
create index if not exists invrs_push_subscriptions_user_idx on public.invrs_push_subscriptions(user_id);

-- Server-only dedupe of sent pushes.
create table if not exists public.invrs_push_sent (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
alter table public.invrs_push_sent enable row level security;
revoke all on public.invrs_push_sent from anon, authenticated;

-- Every minute, only when some device is subscribed. Uses the project's existing
-- public.call_edge_function() helper (Vault: project_url, cron_secret).
select cron.schedule('invrs-push', '* * * * *',
  $$ select public.call_edge_function('invrs-push') where exists (select 1 from public.invrs_push_subscriptions) $$);

-- Autopilot (piloto automático): every 30 s, only while some bot is enabled.
-- Config lives in invrs_user_state key 'botcfg:<profile>' (written by the app),
-- state in 'bot:<profile>' (written by the invrs-bot edge function).
create index if not exists invrs_user_state_key_idx on public.invrs_user_state (key text_pattern_ops);
select cron.schedule('invrs-bot', '30 seconds',
  $$ select public.call_edge_function('invrs-bot') where exists (select 1 from public.invrs_user_state where key like 'botcfg:%' and (value->>'enabled')::boolean) $$);
