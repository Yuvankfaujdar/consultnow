-- Public bucket for doctor profile photos. Uploads go through the server (service role),
-- so no insert/update policies are needed; public read is served by the bucket flag.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('doctor-photos', 'doctor-photos', true, 2097152, array['image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg'];
