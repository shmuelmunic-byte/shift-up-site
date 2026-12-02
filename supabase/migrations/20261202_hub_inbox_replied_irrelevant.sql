-- Applied to shift-up-cms on 2026-12-02 (migration name: hub_inbox_replied_irrelevant_actions).
-- "עניתי" / "לא רלוונטי" on a "לענות" row in /admin. hub-sync.mjs keeps them in data/inbox-dismissed.json
alter table public.hub_actions drop constraint hub_actions_kind_check;
alter table public.hub_actions add constraint hub_actions_kind_check
  check (kind in ('task_done','task_add','task_postpone','task_irrelevant','payment_received','file_open','agent_start','step_approve','output_approve','output_reject','task_reopen','stage_set','inbox_replied','inbox_irrelevant'));
