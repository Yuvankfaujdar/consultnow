-- Deactivated doctors keep all their data, but their booking page and logins stop working.
alter table public.doctors add column if not exists deactivated_at timestamptz;
