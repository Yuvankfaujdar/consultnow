-- Clinic queue: staff add in-clinic and video patients, and move each visit along.

alter table public.bookings
  add column mode           text not null default 'online' check (mode in ('online', 'in_clinic')),
  add column source         text not null default 'patient' check (source in ('patient', 'staff')),
  add column created_by     uuid,
  -- Walk-in "next in line": no fixed slot, so it doesn't block online bookings.
  add column queue_only     boolean not null default false,
  add column queue_date     date,
  add column queue_token    int,
  add column visit_status   text not null default 'booked'
                            check (visit_status in ('booked', 'waiting', 'with_doctor', 'done', 'no_show')),
  -- How a staff-added visit is paid: razorpay (online or payment link), desk (cash/UPI to the clinic), free.
  add column payment_method text not null default 'razorpay' check (payment_method in ('razorpay', 'desk', 'free')),
  add column desk_paid_at   timestamptz;

create unique index bookings_queue_token_key on public.bookings (doctor_id, queue_date, queue_token) where queue_token is not null;
create index on public.bookings (doctor_id, queue_date);
create index on public.patients (doctor_id, phone);

alter table public.bookings drop constraint no_double_booking;
alter table public.bookings add constraint no_double_booking exclude using gist (
  doctor_id with =,
  tstzrange(starts_at, blocked_until, '[)') with &&
) where (status in ('pending_payment', 'confirmed', 'completed') and not queue_only);

-- Gives every live booking of a doctor's day a token number, in time order, once.
-- Serialised per doctor and day so two screens never hand out the same number.
create or replace function public.assign_queue_tokens(p_doctor_id uuid, p_date date, p_from timestamptz, p_to timestamptz)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next int;
  r record;
begin
  perform pg_advisory_xact_lock(hashtext(p_doctor_id::text || p_date::text));
  select coalesce(max(queue_token), 0) + 1 into v_next
    from bookings where doctor_id = p_doctor_id and queue_date = p_date;
  for r in
    select id from bookings
     where doctor_id = p_doctor_id and queue_token is null
       and status in ('pending_payment', 'confirmed', 'completed')
       and starts_at >= p_from and starts_at < p_to
     order by queue_only, starts_at, created_at
  loop
    update bookings set queue_date = p_date, queue_token = v_next where id = r.id;
    v_next := v_next + 1;
  end loop;
end $$;
revoke all on function public.assign_queue_tokens(uuid, date, timestamptz, timestamptz) from public, anon, authenticated;
