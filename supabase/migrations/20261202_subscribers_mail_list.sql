-- ════════════════════════════════════════════════════════════════════════
-- Shift Up · רשימת המייל (S-271127-07, 2.12.2026)
-- טופס /mail שומר כאן קודם (נשמר בלחיצה, גם אם Kit לא מחובר),
-- ו-Database Webhook על INSERT מפעיל את edge function `kit-subscribe` שמעביר ל-Kit.
-- תיעוד הסכמה לפי תיקון 13 וחוק הספאם: מתי, איזה נוסח (גרסה + הטקסט המלא), מאיזה דף.
-- ════════════════════════════════════════════════════════════════════════

create table if not exists public.subscribers (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  email            text not null check (char_length(email) between 5 and 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  marketing_opt_in boolean not null check (marketing_opt_in = true),
  consent_at       timestamptz not null default now(),
  consent_version  text not null check (char_length(consent_version) <= 40),
  consent_text     text not null check (char_length(consent_text) <= 2000),
  source           text default 'mail_page' check (char_length(source) <= 80),
  page             text check (char_length(page) <= 300),
  kit_synced_at    timestamptz,
  kit_error        text,
  unsubscribed_at  timestamptz
);

-- מייל אחד פעם אחת (הרשמה כפולה = שגיאת 23505, הטופס מתייחס אליה כהצלחה)
create unique index if not exists subscribers_email_uq on public.subscribers (lower(email));
create index if not exists subscribers_created_at_idx on public.subscribers (created_at desc);

alter table public.subscribers enable row level security;

-- מבקר אנונימי: רק הוספה. בלי קריאה, עדכון או מחיקה
drop policy if exists "anon insert subscribers" on public.subscribers;
create policy "anon insert subscribers"
  on public.subscribers for insert
  to anon, authenticated
  with check (marketing_opt_in = true and kit_synced_at is null and kit_error is null and unsubscribed_at is null);

-- קריאה וניהול: רק אדמין ההאב (אותו דפוס כמו leads אחרי 20261108_lock_site_tables_to_hub_admin)
drop policy if exists "hub admin all subscribers" on public.subscribers;
create policy "hub admin all subscribers"
  on public.subscribers for all
  to authenticated
  using ((select public.is_hub_admin()))
  with check ((select public.is_hub_admin()));
grant insert on public.subscribers to anon, authenticated;
alter table public.subscribers add column if not exists first_name text check (first_name is null or char_length(first_name) between 1 and 60);
