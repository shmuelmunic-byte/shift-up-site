-- הוחל ישירות על הפרויקט ב-17.12.2026 (בדיקת מערכת). הקובץ לתיעוד.
-- 1) מגבלות אורך על טבלאות שהציבור כותב אליהן (NOT VALID: שורות קיימות לא נבדקות ולא משתנות)
-- 2) מגבלת קצב: leads/subscribers עד 30 ב-10 דקות, אותו טלפון/מייל עד 3 בשעה; audit_results עד 100 ב-10 דקות
-- 3) מייל ההתראה על ליד חדש: escape ל-HTML בכל שדה מהטופס
-- 4) notify_new_lead: נסגרה להרצה ישירה (רק טריגר), search_path קבוע
-- 5) audit_stats נשארת ציבורית בכוונה (/audit מציג ממוצע ואחוזון, רק סיכומים)

alter table public.leads
  add constraint leads_name_len     check (name is null or char_length(name) <= 100) not valid,
  add constraint leads_phone_len    check (phone is null or char_length(phone) <= 25) not valid,
  add constraint leads_business_len check (business is null or char_length(business) <= 200) not valid,
  add constraint leads_message_len  check (message is null or char_length(message) <= 2000) not valid,
  add constraint leads_source_len   check (source is null or char_length(source) <= 80) not valid;

alter table public.subscribers
  add constraint subscribers_email_len check (email is null or char_length(email) <= 254) not valid,
  add constraint subscribers_first_name_len check (first_name is null or char_length(first_name) <= 100) not valid,
  add constraint subscribers_page_len check (page is null or char_length(page) <= 400) not valid,
  add constraint subscribers_source_len check (source is null or char_length(source) <= 80) not valid,
  add constraint subscribers_consent_text_len check (consent_text is null or char_length(consent_text) <= 3000) not valid;

alter table public.audit_results
  add constraint audit_results_score_range check (score is null or score between 0 and 100) not valid,
  add constraint audit_results_payload_size check (pg_column_size(answers) + coalesce(pg_column_size(cat_scores),0) + coalesce(pg_column_size(leaks),0) < 20000) not valid;

create or replace function public.public_insert_rate_limit() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare n_all int; n_same int;
begin
  if tg_table_name = 'leads' then
    select count(*) into n_all from public.leads where created_at > now() - interval '10 minutes';
    select count(*) into n_same from public.leads where new.phone is not null and phone = new.phone and created_at > now() - interval '1 hour';
    if n_all >= 30 or n_same >= 3 then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  elsif tg_table_name = 'subscribers' then
    select count(*) into n_all from public.subscribers where created_at > now() - interval '10 minutes';
    select count(*) into n_same from public.subscribers where new.email is not null and lower(email) = lower(new.email) and created_at > now() - interval '1 hour';
    if n_all >= 30 or n_same >= 3 then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  elsif tg_table_name = 'audit_results' then
    select count(*) into n_all from public.audit_results where created_at > now() - interval '10 minutes';
    if n_all >= 100 then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  end if;
  return new;
end $$;
revoke execute on function public.public_insert_rate_limit() from public, anon, authenticated;

create trigger trg_leads_rate_limit before insert on public.leads for each row execute function public.public_insert_rate_limit();
create trigger trg_subscribers_rate_limit before insert on public.subscribers for each row execute function public.public_insert_rate_limit();
create trigger trg_audit_results_rate_limit before insert on public.audit_results for each row execute function public.public_insert_rate_limit();

create or replace function public.html_esc(t text) returns text language sql immutable set search_path = pg_catalog as $$
  select replace(replace(replace(replace(replace(t, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;')
$$;
-- notify_new_lead: name/phone/business/message/source wrapped in public.html_esc(...) (patched in place, see project)

revoke execute on function public.notify_new_lead() from public, anon, authenticated;
alter function public.notify_new_lead() set search_path = public, pg_temp;
comment on function public.audit_stats(integer) is 'Public on purpose: /audit shows the average score and percentile. Returns aggregates only, no rows.';
