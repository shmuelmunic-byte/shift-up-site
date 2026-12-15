-- 15.12.2026: monthly social plan (/admin "תוכנית חודשית"). Spec:
-- "צמיחה ותוכן/תוכניות_חודשיות/SPEC_תוכנית_חודשית.md" in the center.
-- Claude in the center builds the plan and writes it with the service key (bypasses RLS).
-- The screen (hub admin only) creates the 'requested' row, approves / skips / edits posts and schedules them.

create table if not exists public.social_plans (
  id uuid primary key default gen_random_uuid(),
  brand text not null default 'shiftup',
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  status text not null default 'requested' check (status in ('requested','building','ready','approved')),
  progress jsonb not null default '[]'::jsonb,
  summary text,
  goals jsonb not null default '{}'::jsonb,
  campaigns jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (brand, month)
);

create table if not exists public.social_posts (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.social_plans(id) on delete cascade,
  date date not null,
  time text check (time is null or time ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  channel text not null check (channel in ('status','instagram','linkedin','group')),
  format text check (format in ('post','reel','story','carousel','status')),
  campaign_id text,
  title text,
  body text,
  media_path text,
  media_url text,
  why text,
  status text not null default 'draft' check (status in ('draft','approved','scheduled','published','reminded','failed','skipped')),
  external_id text,
  error text,
  published_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists social_posts_plan_date_idx on public.social_posts(plan_id, date);
create index if not exists social_posts_due_idx on public.social_posts(date, time) where status = 'scheduled';

-- updated_at
create or replace function public.social_touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists social_plans_touch on public.social_plans;
create trigger social_plans_touch before update on public.social_plans
  for each row execute function public.social_touch_updated_at();
drop trigger if exists social_posts_touch on public.social_posts;
create trigger social_posts_touch before update on public.social_posts
  for each row execute function public.social_touch_updated_at();

-- RLS: hub admin only (pattern: 20261107_hub_stage1_tables_rls.sql + 20261108_lock_site_tables_to_hub_admin.sql)
alter table public.social_plans enable row level security;
alter table public.social_posts enable row level security;
revoke all on public.social_plans, public.social_posts from anon;

create policy "hub admin read"   on public.social_plans for select to authenticated using ((select public.is_hub_admin()));
create policy "hub admin insert" on public.social_plans for insert to authenticated with check ((select public.is_hub_admin()) and status = 'requested');
create policy "hub admin update" on public.social_plans for update to authenticated using ((select public.is_hub_admin())) with check ((select public.is_hub_admin()));

create policy "hub admin read"   on public.social_posts for select to authenticated using ((select public.is_hub_admin()));
create policy "hub admin update" on public.social_posts for update to authenticated using ((select public.is_hub_admin())) with check ((select public.is_hub_admin()));

-- the "בנה תוכנית" button queues a request for the center
alter table public.hub_actions drop constraint hub_actions_kind_check;
alter table public.hub_actions add constraint hub_actions_kind_check
  check (kind in ('task_done','task_add','task_postpone','task_irrelevant','payment_received','file_open','agent_start','step_approve','output_approve','output_reject','task_reopen','stage_set','inbox_replied','inbox_irrelevant','phone_answer','social_plan_build'));
