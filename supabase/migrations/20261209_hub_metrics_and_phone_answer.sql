-- Applied to shift-up-cms on 2026-12-09 (migration name: hub_metrics_and_phone_answer).
-- 1) hub_metrics: one JSON snapshot per key, written by "0 - תשתית קבועה/סוכנות/metrics.py" (service key).
--    /admin "מדדים" tab reads key='main'.
create table if not exists public.hub_metrics (
  key text primary key,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.hub_metrics enable row level security;
revoke all on public.hub_metrics from anon;
create policy "hub admin read" on public.hub_metrics for select to authenticated using ((select public.is_hub_admin()));

-- 2) phone_answer: "#כן N" / "#לא N סיבה" from the WhatsApp self chat (dashboard.mjs) on a decision
--    that waits for Shmuel. hub-sync.mjs applies it to the files (status + log + queue for the manager).
alter table public.hub_actions drop constraint hub_actions_kind_check;
alter table public.hub_actions add constraint hub_actions_kind_check
  check (kind in ('task_done','task_add','task_postpone','task_irrelevant','payment_received','file_open','agent_start','step_approve','output_approve','output_reject','task_reopen','stage_set','inbox_replied','inbox_irrelevant','phone_answer'));
