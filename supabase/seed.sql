-- Optional demo data: one doctor with two consultation types and weekday hours.
-- Run in the Supabase SQL editor after the migration. Change the email to a real one you can check.
with d as (
  insert into public.doctors (slug, full_name, qualifications, specialization, registration_number, medical_council,
                              experience_years, languages, bio, email, commission_bps)
  values ('dr-asha-rao', 'Dr. Asha Rao', 'MBBS, MD (General Medicine)', 'General Physician', 'KMC-123456',
          'Karnataka Medical Council', 12, array['English', 'Hindi', 'Kannada'],
          'Fever, infections, diabetes, BP and general health concerns. Follow-ups and report reviews.',
          'doctor@example.com', 1500)
  returning id
), t as (
  insert into public.consultation_types (doctor_id, name, description, pricing_mode, duration_minutes, price_paise, sort_order)
  select id, 'General consultation', 'New symptoms, follow-ups and report reviews', 'slot', 15, 50000, 0 from d
  returning doctor_id
), m as (
  insert into public.consultation_types (doctor_id, name, description, pricing_mode, per_minute_paise, min_minutes, max_minutes, minute_step, sort_order)
  select id, 'Talk to the doctor (per minute)', 'Pay only for the time you need', 'per_minute', 3000, 10, 30, 5, 1 from d
  returning doctor_id
)
insert into public.availability_rules (doctor_id, weekday, start_time, end_time)
select d.id, wd, s::time, e::time
from d,
     (values (1), (2), (3), (4), (5), (6)) as days(wd),
     (values ('10:00', '13:00'), ('18:00', '20:00')) as hrs(s, e);
