-- Allow consultations as short as 1 minute (was 5).
alter table public.consultation_types drop constraint if exists consultation_types_duration_minutes_check;
alter table public.consultation_types add constraint consultation_types_duration_minutes_check check (duration_minutes between 1 and 240);
