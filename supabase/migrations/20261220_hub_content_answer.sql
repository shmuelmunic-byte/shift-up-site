-- Applied to shift-up-cms on 2026-12-20 (migration name: hub_content_answer).
-- "עבר המועד, עלה? כן/לא" in /admin content area. hub-sync.mjs runs content_overdue.py --answer [P-ID] yes|no.
-- The lists themselves come from hub_metrics key='content' (no schema change).
alter table public.hub_actions drop constraint hub_actions_kind_check;
alter table public.hub_actions add constraint hub_actions_kind_check
  check (kind in ('task_done','task_add','task_postpone','task_irrelevant','payment_received','file_open','agent_start','step_approve','output_approve','output_reject','task_reopen','stage_set','inbox_replied','inbox_irrelevant','phone_answer','social_plan_build','content_posted','content_not_posted'));
