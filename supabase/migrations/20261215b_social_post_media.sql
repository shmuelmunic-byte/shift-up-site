-- נכס לכל פרסום: מה חסר, מי מכין, ומצב האישור של הנכס (15.12.2026)
alter table public.social_posts
  add column if not exists media_need    text,
  add column if not exists media_owner   text,
  add column if not exists media_status  text not null default 'none',
  add column if not exists media_note    text,
  add column if not exists media_version int  not null default 0;

alter table public.social_posts drop constraint if exists social_posts_media_owner_check;
alter table public.social_posts add constraint social_posts_media_owner_check
  check (media_owner is null or media_owner in ('designer','video-editor','shmuel'));

alter table public.social_posts drop constraint if exists social_posts_media_status_check;
alter table public.social_posts add constraint social_posts_media_status_check
  check (media_status in ('none','needed','in_progress','review','changes','approved'));

-- פרסום שצריך נכס לא נכנס לתזמון/פרסום לפני שהנכס אושר
alter table public.social_posts drop constraint if exists social_posts_media_ready_check;
alter table public.social_posts add constraint social_posts_media_ready_check
  check (status not in ('scheduled','published') or media_status in ('none','approved'));

create index if not exists social_posts_media_status_idx on public.social_posts (media_status);
