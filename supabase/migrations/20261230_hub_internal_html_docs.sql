-- 30.12.2026: internal documents are HTML now (md_to_html.py). The private hub buckets accept text/html
-- next to what they already accepted. Read access is unchanged (hub admin only).
update storage.buckets set allowed_mime_types = array['application/pdf', 'text/html'] where id = 'hub-prep';
update storage.buckets set allowed_mime_types = array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'text/html'] where id = 'hub-files';
