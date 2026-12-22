export type ConsultationType = {
  id: string;
  doctor_id: string;
  name: string;
  description: string;
  pricing_mode: "slot" | "per_minute";
  duration_minutes: number | null;
  price_paise: number | null;
  per_minute_paise: number | null;
  min_minutes: number | null;
  max_minutes: number | null;
  minute_step: number;
  is_active: boolean;
  sort_order: number;
};

/** Durations a patient can choose for this consultation type. */
export function minuteOptions(t: ConsultationType): number[] {
  if (t.pricing_mode === "slot") return [t.duration_minutes!];
  // The minimum, then round steps (1, 5, 10, 15 … for min 1, step 5), then the maximum.
  const lo = t.min_minutes!, hi = t.max_minutes!;
  const step = Math.max(1, t.minute_step);
  const out = [lo];
  for (let m = Math.floor(lo / step) * step + step; m < hi; m += step) out.push(m);
  if (hi > lo) out.push(hi);
  return out;
}

/**
 * Price for a consultation. For per-minute types the patient picks a duration up
 * front and pays for it in advance (prepaid minutes).
 */
export function quote(t: ConsultationType, requestedMinutes?: number) {
  if (t.pricing_mode === "slot") {
    return { minutes: t.duration_minutes!, amountPaise: t.price_paise! };
  }
  const minutes = requestedMinutes ?? t.min_minutes!;
  if (!minuteOptions(t).includes(minutes)) {
    throw new Error(`Choose between ${t.min_minutes} and ${t.max_minutes} minutes`);
  }
  return { minutes, amountPaise: t.per_minute_paise! * minutes };
}

export function describePrice(t: ConsultationType, fmt: (p: number) => string) {
  if (t.pricing_mode === "slot") return `${fmt(t.price_paise!)} · ${t.duration_minutes} min`;
  return `${fmt(t.per_minute_paise!)}/min · ${t.min_minutes}–${t.max_minutes} min`;
}
