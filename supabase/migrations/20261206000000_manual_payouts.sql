-- Manual payouts: the platform collects every payment and pays doctors itself
-- (daily or weekly, by UPI or bank transfer), recording each batch here.

alter table public.doctors
  add column payout_upi_id        text,
  add column bank_account_name    text,
  add column bank_account_number  text,
  add column bank_ifsc            text;

create table public.doctor_payouts (
  id             uuid primary key default gen_random_uuid(),
  doctor_id      uuid not null references public.doctors(id),
  amount_paise   int not null check (amount_paise > 0),
  booking_count  int not null check (booking_count > 0),
  period_from    timestamptz not null,
  period_to      timestamptz not null,
  method         text not null default 'bank' check (method in ('upi', 'bank', 'cash', 'other')),
  reference      text not null default '',         -- UTR / UPI reference
  paid_on        date not null,
  note           text not null default '',
  created_at     timestamptz not null default now()
);
create index on public.doctor_payouts (doctor_id, paid_on desc);
alter table public.doctor_payouts enable row level security;

alter table public.bookings add column payout_id uuid references public.doctor_payouts(id);
create index on public.bookings (doctor_id, payout_status) where payout_status = 'manual';

-- Records one payout for a set of bookings, all or nothing. Only bookings that are
-- still owed are included, so a booking can never be paid twice.
create or replace function public.record_manual_payout(
  p_doctor_id uuid,
  p_booking_ids uuid[],
  p_method text,
  p_reference text,
  p_paid_on date,
  p_note text
) returns public.doctor_payouts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payout public.doctor_payouts;
  v_amount int;
  v_count int;
  v_from timestamptz;
  v_to timestamptz;
begin
  -- Lock the owed rows so two admins can't pay the same bookings at once.
  select coalesce(sum(doctor_share_paise), 0), count(*), min(starts_at), max(starts_at)
    into v_amount, v_count, v_from, v_to
  from (
    select doctor_share_paise, starts_at from public.bookings
    where id = any(p_booking_ids)
      and doctor_id = p_doctor_id
      and payout_status = 'manual'
      and payout_id is null
      and refund_status = 'none'
      and status in ('confirmed', 'completed', 'cancelled')
      and doctor_share_paise > 0
    for update
  ) owed;

  if v_count = 0 then
    raise exception 'Nothing left to pay for these consultations';
  end if;

  insert into public.doctor_payouts (doctor_id, amount_paise, booking_count, period_from, period_to, method, reference, paid_on, note)
  values (p_doctor_id, v_amount, v_count, v_from, v_to, p_method, coalesce(p_reference, ''), p_paid_on, coalesce(p_note, ''))
  returning * into v_payout;

  update public.bookings
     set payout_status = 'released',
         payout_id = v_payout.id,
         status = case when status = 'confirmed' then 'completed' else status end
   where id = any(p_booking_ids)
     and doctor_id = p_doctor_id
     and payout_status = 'manual'
     and payout_id is null
     and refund_status = 'none'
     and status in ('confirmed', 'completed', 'cancelled')
     and doctor_share_paise > 0;

  return v_payout;
end $$;

revoke execute on function public.record_manual_payout(uuid, uuid[], text, text, date, text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.record_manual_payout(uuid, uuid[], text, text, date, text) to service_role;
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.record_manual_payout(uuid, uuid[], text, text, date, text) from anon, authenticated;
  end if;
end $$;
