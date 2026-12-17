-- ════════════════════════════════════════════════════════════════════════
-- Shift Up · דף פעילות (תכלס שיווק) · S-261217-05 · 17.12.2026
-- 🔴 לא הורץ. להרצה על ידי המנהל ב-Supabase SQL Editor (או apply_migration).
-- 1) טבלת activity_entries: שורה אחת להשתתפות. אנונימי: insert בלבד. קריאה: אדמין ההאב.
-- 2) Storage bucket פרטי activity-uploads: אנונימי מעלה בלבד (תמונה עד 5MB), בלי קריאה.
-- 3) מגבלת קצב: עד 40 השתתפויות ב-10 דקות לכלל, ועד 3 בשעה לאותו טלפון באותה פעילות.
-- idempotent.
-- ════════════════════════════════════════════════════════════════════════

create table if not exists public.activity_entries (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  slug        text not null check (char_length(slug) between 1 and 60 and slug ~ '^[a-z0-9-]+$'),
  name        text not null check (char_length(name) between 2 and 100),
  phone       text not null check (char_length(phone) between 8 and 25),
  business    text not null check (char_length(business) between 1 and 200),
  payload     jsonb not null default '{}'::jsonb check (pg_column_size(payload) < 8000),
  open_answer text check (open_answer is null or char_length(open_answer) <= 2000),
  file_url    text check (file_url is null or char_length(file_url) <= 200),   -- נתיב ב-bucket activity-uploads, לא קישור ציבורי
  email       text check (email is null or (char_length(email) <= 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  consents    jsonb not null default '{}'::jsonb check (pg_column_size(consents) < 2000 and (consents->>'privacy')::boolean is true),
  utm         jsonb not null default '{}'::jsonb check (pg_column_size(utm) < 2000),
  handled     boolean not null default false    -- סימון "טופל / נבחר" לניהול בהאב
);

create index if not exists activity_entries_slug_created_idx on public.activity_entries (slug, created_at desc);
create index if not exists activity_entries_phone_idx on public.activity_entries (slug, phone);

alter table public.activity_entries enable row level security;

drop policy if exists "anon insert activity_entries" on public.activity_entries;
create policy "anon insert activity_entries"
  on public.activity_entries for insert
  to anon, authenticated
  with check (handled = false);

drop policy if exists "hub admin all activity_entries" on public.activity_entries;
create policy "hub admin all activity_entries"
  on public.activity_entries for all
  to authenticated
  using ((select public.is_hub_admin()))
  with check ((select public.is_hub_admin()));

grant insert on public.activity_entries to anon, authenticated;

-- מגבלת קצב (אותו דפוס כמו public_insert_rate_limit של leads/subscribers)
create or replace function public.activity_entries_rate_limit() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare n_all int; n_same int;
begin
  select count(*) into n_all  from public.activity_entries where created_at > now() - interval '10 minutes';
  select count(*) into n_same from public.activity_entries
    where slug = new.slug and phone = new.phone and created_at > now() - interval '1 hour';
  if n_all >= 40 or n_same >= 3 then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  return new;
end $$;
revoke execute on function public.activity_entries_rate_limit() from public, anon, authenticated;

drop trigger if exists trg_activity_entries_rate_limit on public.activity_entries;
create trigger trg_activity_entries_rate_limit before insert on public.activity_entries
  for each row execute function public.activity_entries_rate_limit();

-- Storage: bucket פרטי. העלאה אנונימית לנתיב slug/uuid.ext בלבד, תמונות עד 5MB. בלי select/update/delete לאנונימי.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('activity-uploads', 'activity-uploads', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "anon upload activity-uploads" on storage.objects;
create policy "anon upload activity-uploads"
  on storage.objects for insert
  to anon, authenticated
  with check (
    bucket_id = 'activity-uploads'
    and name ~ '^[a-z0-9-]+/[0-9a-f-]{36}\.(jpg|png|webp)$'
  );

drop policy if exists "hub admin read activity-uploads" on storage.objects;
create policy "hub admin read activity-uploads"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'activity-uploads' and (select public.is_hub_admin()));
