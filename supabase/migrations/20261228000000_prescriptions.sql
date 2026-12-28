-- Prescriptions a doctor writes, signs and sends to the patient.
-- As with every other table, row-level security is on with no policies: only the server reads
-- and writes, after checking who is asking.
create table if not exists public.prescriptions (
  id           uuid primary key default gen_random_uuid(),
  booking_id   uuid not null references public.bookings(id),
  doctor_id    uuid not null references public.doctors(id),
  -- draft: only the doctor sees it. sent: signed, locked, the patient sees it.
  -- replaced: signed, locked, superseded by a corrected one.
  status       text not null default 'draft' check (status in ('draft', 'sent', 'replaced')),
  -- What the doctor wrote (lib/prescription.ts).
  content      jsonb not null,
  -- The doctor's and patient's details and the signature as they were when it was signed.
  snapshot     jsonb,
  sent_at      timestamptz,
  replaces_id  uuid references public.prescriptions(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint signed_is_complete check (status = 'draft' or (snapshot is not null and sent_at is not null))
);
create unique index if not exists prescriptions_one_draft on public.prescriptions (booking_id) where status = 'draft';
create unique index if not exists prescriptions_one_sent on public.prescriptions (booking_id) where status = 'sent';
create index if not exists prescriptions_doctor on public.prescriptions (doctor_id);
alter table public.prescriptions enable row level security;

-- A signed prescription is a medical record: it can't be changed or deleted, only marked replaced.
create or replace function public.lock_signed_prescription() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.status = 'draft' then
    if tg_op = 'DELETE' then return old; end if;
    new.updated_at := now();
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'sent' and new.status = 'replaced'
     and (to_jsonb(new) - 'status') = (to_jsonb(old) - 'status') then
    return new;
  end if;
  raise exception 'A sent prescription can''t be changed. Send a corrected one instead.';
end $$;
drop trigger if exists prescriptions_lock on public.prescriptions;
create trigger prescriptions_lock before update or delete on public.prescriptions
  for each row execute function public.lock_signed_prescription();

-- Signs and sends in one step. p_replaces is the sent prescription the doctor was correcting
-- (null for the first), so two open windows can't silently overwrite each other.
create or replace function public.send_prescription(
  p_booking_id uuid, p_doctor_id uuid, p_content jsonb, p_snapshot jsonb, p_sent_at timestamptz, p_replaces uuid
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_current uuid;
  v_id uuid;
begin
  perform 1 from bookings
    where id = p_booking_id and doctor_id = p_doctor_id and status in ('confirmed', 'completed') for update;
  if not found then raise exception 'This consultation can''t have a prescription'; end if;
  select id into v_current from prescriptions where booking_id = p_booking_id and status = 'sent';
  if v_current is distinct from p_replaces then
    raise exception 'A prescription was already sent from another window. Reload the page.';
  end if;
  update prescriptions set status = 'replaced' where id = v_current;
  delete from prescriptions where booking_id = p_booking_id and status = 'draft';
  insert into prescriptions (booking_id, doctor_id, status, content, snapshot, sent_at, replaces_id)
    values (p_booking_id, p_doctor_id, 'sent', p_content, p_snapshot, p_sent_at, v_current)
    returning id into v_id;
  return v_id;
end $$;
revoke all on function public.send_prescription(uuid, uuid, jsonb, jsonb, timestamptz, uuid) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.send_prescription(uuid, uuid, jsonb, jsonb, timestamptz, uuid) from anon, authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.send_prescription(uuid, uuid, jsonb, jsonb, timestamptz, uuid) to service_role;
  end if;
end $$;

-- What is printed on a doctor's prescriptions besides their public profile. Kept apart from
-- "doctors" so the signature never travels with the profile.
create table if not exists public.doctor_letterheads (
  doctor_id       uuid primary key references public.doctors(id) on delete cascade,
  signature_path  text not null check (length(signature_path) between 10 and 20000), -- SVG path, 300 x 100
  clinic_address  text not null default '',
  contact         text not null default '',
  updated_at      timestamptz not null default now()
);
alter table public.doctor_letterheads enable row level security;

-- Prescriptions a doctor saved to start from next time. No patient details.
create table if not exists public.prescription_templates (
  id          uuid primary key default gen_random_uuid(),
  doctor_id   uuid not null references public.doctors(id) on delete cascade,
  name        text not null check (length(name) between 2 and 60),
  content     jsonb not null,
  created_at  timestamptz not null default now()
);
create unique index if not exists prescription_templates_name on public.prescription_templates (doctor_id, lower(name));
alter table public.prescription_templates enable row level security;
