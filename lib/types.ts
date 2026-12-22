export type Doctor = {
  id: string;
  slug: string;
  full_name: string;
  qualifications: string;
  specialization: string;
  registration_number: string;
  medical_council: string;
  experience_years: number | null;
  languages: string[];
  bio: string;
  photo_url: string | null;
  email: string;
  phone: string | null;
  timezone: string;
  google_calendar_id: string | null;
  razorpay_account_id: string | null;
  payout_upi_id: string | null;
  bank_account_name: string | null;
  bank_account_number: string | null;
  bank_ifsc: string | null;
  commission_bps: number;
  buffer_minutes: number;
  min_notice_minutes: number;
  booking_window_days: number;
  can_self_manage: boolean;
  is_active: boolean;
  deactivated_at: string | null;
  created_at: string;
};

/** Fields safe to show patients. */
export const PUBLIC_DOCTOR_FIELDS =
  "id, slug, full_name, qualifications, specialization, registration_number, medical_council, experience_years, languages, bio, photo_url, timezone, booking_window_days";

export type PublicDoctor = Pick<
  Doctor,
  | "id" | "slug" | "full_name" | "qualifications" | "specialization" | "registration_number"
  | "medical_council" | "experience_years" | "languages" | "bio" | "photo_url" | "timezone" | "booking_window_days"
>;

export type BookingStatus = "pending_payment" | "confirmed" | "completed" | "cancelled" | "expired";
export type PayoutStatus = "none" | "processing" | "on_hold" | "released" | "reversed" | "failed" | "manual";

export type Booking = {
  id: string;
  access_token: string;
  doctor_id: string;
  patient_id: string;
  patient_name: string;
  patient_email: string;
  patient_phone: string;
  consultation_type_id: string;
  type_name: string;
  pricing_mode: "slot" | "per_minute";
  minutes: number;
  starts_at: string;
  ends_at: string;
  blocked_until: string;
  amount_paise: number;
  platform_fee_paise: number;
  doctor_share_paise: number;
  status: BookingStatus;
  hold_expires_at: string | null;
  reason: string;
  photo_paths: string[];
  consent_at: string;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  paid_at: string | null;
  payout_status: PayoutStatus;
  razorpay_transfer_id: string | null;
  payout_id: string | null;
  refund_status: "none" | "processing" | "refunded" | "failed";
  razorpay_refund_id: string | null;
  google_event_id: string | null;
  meet_link: string | null;
  doctor_notes: string;
  prescription: string;
  cancel_reason: string;
  created_at: string;
  mode: "online" | "in_clinic";
  source: "patient" | "staff";
  created_by: string | null;
  queue_only: boolean;
  queue_date: string | null;
  queue_token: number | null;
  visit_status: VisitStatus;
  payment_method: "razorpay" | "desk" | "free";
  desk_paid_at: string | null;
};

export type VisitStatus = "booked" | "waiting" | "with_doctor" | "done" | "no_show";

export type Patient = {
  id: string;
  doctor_id: string;
  full_name: string;
  email: string;
  phone: string;
  age: number | null;
  gender: string | null;
};

export type DoctorPayout = {
  id: string;
  doctor_id: string;
  amount_paise: number;
  booking_count: number;
  period_from: string;
  period_to: string;
  method: "upi" | "bank" | "cash" | "other";
  reference: string;
  paid_on: string;
  note: string;
  created_at: string;
};

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
