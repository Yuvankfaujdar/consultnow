-- Clinic staff (added by a doctor or the admin) and admin team members.

-- A doctor login is either the doctor ('owner') or someone from their clinic ('staff').
alter table public.doctor_users
  add column role       text not null default 'owner' check (role in ('owner', 'staff')),
  add column full_name  text not null default '',
  add column email      text not null default '',
  add column added_by   uuid;

-- Admin team members. The main admins come from the ADMIN_EMAILS setting and are not
-- stored here, so nobody can remove them from inside the app.
create table public.admin_users (
  user_id     uuid primary key,                         -- auth.users.id
  email       text not null unique,
  full_name   text not null default '',
  added_by    uuid,
  created_at  timestamptz not null default now()
);
alter table public.admin_users enable row level security;
