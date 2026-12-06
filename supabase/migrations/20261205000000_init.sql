-- ConsultNow: initial schema
-- Money is stored in paise (integer). Times are timestamptz (UTC); doctor timezone is per doctor.

create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------------
-- Doctors
-- ---------------------------------------------------------------------------
create table public.doctors (
  id                   uuid primary key default gen_random_uuid(),
  slug                 text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  full_name            text not null,
  qualifications       text not null default '',          -- e.g. "MBBS, MD (General Medicine)"
  specialization       text not null default '',
  registration_number  text not null,                      -- required by Telemedicine Practice Guidelines
  medical_council      text not null,                      -- e.g. "Karnataka Medical Council"
  experience_years     int check (experience_years >= 0),
  languages            text[] not null default '{}',
  bio                  text not null default '',
  photo_url            text,
  email                text not null,                      -- receives calendar invites
  phone                text,
  timezone             text not null default 'Asia/Kolkata',
  google_calendar_id   text,                               -- secondary calendar in the platform Google account
  razorpay_account_id  text,                               -- Razorpay Route linked account (acc_xxx)
  commission_bps       int not null default 1500 check (commission_bps between 0 and 10000), -- 1500 = 15%
  buffer_minutes       int not null default 5  check (buffer_minutes between 0 and 120),
  min_notice_minutes   int not null default 120 check (min_notice_minutes >= 0),
  booking_window_days  int not null default 30 check (booking_window_days between 1 and 365),
  can_self_manage      boolean not null default false,     -- lets the doctor edit pricing/availability
  is_active            boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Consultation types: either a fixed slot price, or a per-minute price
-- ---------------------------------------------------------------------------
create table public.consultation_types (
  id                 uuid primary key default gen_random_uuid(),
  doctor_id          uuid not null references public.doctors(id) on delete cascade,
  name               text not null,
  description        text not null default '',
  pricing_mode       text not null check (pricing_mode in ('slot', 'per_minute')),
  -- slot mode
  duration_minutes   int check (duration_minutes between 5 and 240),
  price_paise        int check (price_paise >= 0),
  -- per-minute mode
  per_minute_paise   int check (per_minute_paise >= 0),
  min_minutes        int check (min_minutes between 1 and 240),
  max_minutes        int check (max_minutes between 1 and 240),
  minute_step        int not null default 5 check (minute_step between 1 and 60),
  is_active          boolean not null default true,
  sort_order         int not null default 0,
  created_at         timestamptz not null default now(),
  constraint slot_fields check (
    pricing_mode <> 'slot' or (duration_minutes is not null and price_paise is not null)
  ),
  constraint per_minute_fields check (
    pricing_mode <> 'per_minute' or (
      per_minute_paise is not null and min_minutes is not null and max_minutes is not null
      and max_minutes >= min_minutes
    )
  )
);
create index on public.consultation_types (doctor_id);

-- ---------------------------------------------------------------------------
-- Weekly availability (in the doctor's local time) and time off
-- ---------------------------------------------------------------------------
create table public.availability_rules (
  id          uuid primary key default gen_random_uuid(),
  doctor_id   uuid not null references public.doctors(id) on delete cascade,
  weekday     smallint not null check (weekday between 0 and 6), -- 0 = Sunday
  start_time  time not null,
  end_time    time not null,
  check (end_time > start_time)
);
create index on public.availability_rules (doctor_id);

create table public.time_off (
  id          uuid primary key default gen_random_uuid(),
  doctor_id   uuid not null references public.doctors(id) on delete cascade,
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  reason      text not null default '',
  check (ends_at > starts_at)
);
create index on public.time_off (doctor_id, starts_at);

-- ---------------------------------------------------------------------------
-- Patients (scoped to a doctor's practice)
-- ---------------------------------------------------------------------------
create table public.patients (
  id          uuid primary key default gen_random_uuid(),
  doctor_id   uuid not null references public.doctors(id) on delete cascade,
  full_name   text not null,
  email       text not null,
  phone       text not null,
  age         int check (age between 0 and 130),
  gender      text check (gender in ('female', 'male', 'other', 'undisclosed')),
  created_at  timestamptz not null default now()
);
create index on public.patients (doctor_id, email);  -- email stored lower-case

-- ---------------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------------
create table public.bookings (
  id                    uuid primary key default gen_random_uuid(),
  access_token          text not null unique default replace(gen_random_uuid()::text, '-', ''),
  doctor_id             uuid not null references public.doctors(id),
  patient_id            uuid not null references public.patients(id),
  -- Contact details as entered for this booking (the public form never edits patient records).
  patient_name          text not null,
  patient_email         text not null,
  patient_phone         text not null,
  consultation_type_id  uuid not null references public.consultation_types(id),
  type_name             text not null,                 -- snapshot
  pricing_mode          text not null check (pricing_mode in ('slot', 'per_minute')),
  minutes               int not null check (minutes > 0),
  starts_at             timestamptz not null,
  ends_at               timestamptz not null,
  blocked_until         timestamptz not null,          -- ends_at + doctor buffer at booking time
  amount_paise          int not null check (amount_paise >= 0),
  platform_fee_paise    int not null check (platform_fee_paise >= 0),
  doctor_share_paise    int not null check (doctor_share_paise >= 0),
  status                text not null default 'pending_payment'
                        check (status in ('pending_payment', 'confirmed', 'completed', 'cancelled', 'expired')),
  hold_expires_at       timestamptz,
  reason                text not null default '',      -- patient's reason for consultation
  consent_at            timestamptz not null,          -- teleconsultation consent
  razorpay_order_id     text unique,
  razorpay_payment_id   text unique,
  paid_at               timestamptz,
  payout_status         text not null default 'none'
                        check (payout_status in ('none', 'processing', 'on_hold', 'released', 'reversed', 'failed', 'manual')),
  razorpay_transfer_id  text,
  refund_status         text not null default 'none' check (refund_status in ('none', 'processing', 'refunded', 'failed')),
  razorpay_refund_id    text,
  google_event_id       text,
  meet_link             text,
  doctor_notes          text not null default '',
  prescription          text not null default '',
  cancel_reason         text not null default '',
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (ends_at > starts_at),
  check (blocked_until >= ends_at),
  check (platform_fee_paise + doctor_share_paise = amount_paise),
  -- No two live bookings may overlap for the same doctor.
  constraint no_double_booking exclude using gist (
    doctor_id with =,
    tstzrange(starts_at, blocked_until, '[)') with &&
  ) where (status in ('pending_payment', 'confirmed', 'completed'))
);
create index on public.bookings (doctor_id, starts_at);
create index on public.bookings (status, hold_expires_at);
create index on public.bookings (doctor_id, status, patient_email);

-- ---------------------------------------------------------------------------
-- Logins: links Supabase auth users to doctors. Admins are set via ADMIN_EMAILS env.
-- ---------------------------------------------------------------------------
create table public.doctor_users (
  user_id     uuid primary key,                         -- auth.users.id
  doctor_id   uuid not null references public.doctors(id) on delete cascade,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Webhook idempotency and app settings (Google tokens etc.)
-- ---------------------------------------------------------------------------
create table public.payment_events (
  id          text primary key,                         -- Razorpay event id
  event       text not null,
  payload     jsonb not null,
  created_at  timestamptz not null default now()
);

create table public.app_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger doctors_touch before update on public.doctors
  for each row execute function public.touch_updated_at();
create trigger bookings_touch before update on public.bookings
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security: every table is locked. All reads and writes go through the
-- Next.js server using the service-role key, after the server checks who is asking.
-- This keeps commission, payout and patient data out of the public API entirely.
-- ---------------------------------------------------------------------------
alter table public.doctors            enable row level security;
alter table public.consultation_types enable row level security;
alter table public.availability_rules enable row level security;
alter table public.time_off           enable row level security;
alter table public.patients           enable row level security;
alter table public.bookings           enable row level security;
alter table public.doctor_users       enable row level security;
alter table public.payment_events     enable row level security;
alter table public.app_settings       enable row level security;

-- ---------------------------------------------------------------------------
-- Rate limiting for the public booking endpoint (fixed window, atomic)
-- ---------------------------------------------------------------------------
create table public.rate_limits (
  key           text primary key,
  window_start  timestamptz not null,
  hits          int not null
);
alter table public.rate_limits enable row level security;

create or replace function public.hit_rate_limit(p_key text, p_max int, p_window_seconds int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hits int;
begin
  insert into public.rate_limits as r (key, window_start, hits)
  values (p_key, now(), 1)
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning hits into v_hits;
  return v_hits <= p_max;
end $$;

revoke execute on function public.hit_rate_limit(text, int, int) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.hit_rate_limit(text, int, int) to service_role;
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.hit_rate_limit(text, int, int) from anon, authenticated;
  end if;
end $$;
