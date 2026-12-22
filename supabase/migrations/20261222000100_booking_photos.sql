-- Photos of the affected skin that patients add while booking. The bucket is private and has
-- no policies: only the server (service role) can write, and it hands the booking's doctor
-- short-lived signed links.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('booking-photos', 'booking-photos', false, 1048576, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg'];

alter table public.bookings add column if not exists photo_paths text[] not null default '{}';
