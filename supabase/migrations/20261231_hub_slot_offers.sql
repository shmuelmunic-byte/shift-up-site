-- Applied to shift-up-cms on 2026-12-31 (migration name: hub_slot_offers).
-- /admin "מתי פנוי": a time offered on a call and saved from the screen, and "not relevant" marks
-- for offers found in WhatsApp (source_key). Busy blocks come from hub_metrics key='availability'.
create table public.hub_slot_offers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text check (char_length(name) <= 80),
  starts_at timestamptz not null,
  minutes int not null default 30 check (minutes between 5 and 480),
  state text not null default 'open' check (state in ('open','dismissed')),
  source_key text unique
);
create index hub_slot_offers_starts_idx on public.hub_slot_offers(starts_at);
alter table public.hub_slot_offers enable row level security;
revoke all on public.hub_slot_offers from anon, authenticated;
grant select, insert, update on public.hub_slot_offers to authenticated;
create policy "hub admin read" on public.hub_slot_offers for select to authenticated using ((select public.is_hub_admin()));
create policy "hub admin insert" on public.hub_slot_offers for insert to authenticated with check ((select public.is_hub_admin()));
create policy "hub admin update" on public.hub_slot_offers for update to authenticated using ((select public.is_hub_admin())) with check ((select public.is_hub_admin()));
