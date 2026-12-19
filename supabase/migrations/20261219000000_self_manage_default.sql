-- Doctors can edit their own pricing, consultations, hours and time off unless the admin turns it off.
alter table public.doctors alter column can_self_manage set default true;
