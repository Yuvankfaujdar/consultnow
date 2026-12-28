import { fromZonedTime, formatInTimeZone } from "date-fns-tz";

export type AvailabilityRule = { weekday: number; start_time: string; end_time: string };
export type Interval = { start: Date; end: Date };

const MIN = 60_000;

/** Weekday (0 = Sunday) of a calendar date written as YYYY-MM-DD. */
export function weekdayOf(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
}

/** Today's date (YYYY-MM-DD) in a timezone. */
export function todayIn(tz: string, now = new Date()) {
  return formatInTimeZone(now, tz, "yyyy-MM-dd");
}

export function addDays(date: string, days: number) {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12));
  return dt.toISOString().slice(0, 10);
}

/** Converts a wall-clock time on a date in `tz` to a UTC Date. */
export function zoned(date: string, time: string, tz: string) {
  const t = time.length === 5 ? `${time}:00` : time.slice(0, 8);
  return fromZonedTime(`${date}T${t}`, tz);
}

function overlaps(a: Interval, b: Interval) {
  return a.start < b.end && b.start < a.end;
}

export type SlotOptions = {
  date: string; // YYYY-MM-DD in the doctor's timezone
  tz: string;
  rules: AvailabilityRule[];
  busy: Interval[]; // existing bookings (incl. their buffer) and time off
  durationMinutes: number;
  bufferMinutes: number;
  minNoticeMinutes: number;
  bookingWindowDays: number;
  now?: Date;
  stepMinutes?: number;
};

/** Start times (UTC) that can be booked on `date`. */
export function generateSlots(o: SlotOptions): Date[] {
  const now = o.now ?? new Date();
  const today = todayIn(o.tz, now);
  if (o.date < today || o.date > addDays(today, o.bookingWindowDays)) return [];

  // Start times every 5–15 minutes, so very short consultations don't flood the picker.
  const step = o.stepMinutes ?? Math.min(15, Math.max(5, o.durationMinutes));
  const earliest = new Date(now.getTime() + o.minNoticeMinutes * MIN);
  const wd = weekdayOf(o.date);
  const out = new Map<number, Date>();

  for (const r of o.rules.filter((r) => r.weekday === wd)) {
    const winStart = zoned(o.date, r.start_time, o.tz);
    const winEnd = zoned(o.date, r.end_time, o.tz);
    for (let t = winStart.getTime(); t + o.durationMinutes * MIN <= winEnd.getTime(); t += step * MIN) {
      const start = new Date(t);
      if (start < earliest) continue;
      const blocked: Interval = {
        start,
        end: new Date(t + (o.durationMinutes + o.bufferMinutes) * MIN),
      };
      if (o.busy.some((b) => overlaps(blocked, b))) continue;
      out.set(t, start);
    }
  }
  return [...out.values()].sort((a, b) => a.getTime() - b.getTime());
}

/** Dates from today to the end of the booking window that have at least one time to book. */
export function datesWithSlots(o: Omit<SlotOptions, "date">): string[] {
  const now = o.now ?? new Date();
  const today = todayIn(o.tz, now);
  return Array.from({ length: o.bookingWindowDays + 1 }, (_, i) => addDays(today, i)).filter(
    (date) => generateSlots({ ...o, now, date }).length > 0,
  );
}
