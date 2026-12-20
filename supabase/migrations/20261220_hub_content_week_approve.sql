-- Applied to shift-up-cms on 2026-12-20 (migration name: hub_content_week_approve).
-- Weekly approval in /admin content area: one button approves the week's 🟡 posts.
-- hub-sync.mjs runs content_overdue.py --approve-week '[[P-ID, fingerprint], ...]' (approves only when the fingerprint still matches).
alter table public.hub_actions drop constraint hub_actions_kind_check;
alter table public.hub_actions add constraint hub_actions_kind_check
  check (kind in ('task_done','task_add','task_postpone','task_irrelevant','payment_received','file_open','agent_start','step_approve','output_approve','output_reject','task_reopen','stage_set','inbox_replied','inbox_irrelevant','phone_answer','social_plan_build','content_posted','content_not_posted','content_week_approve'));
