import { describe, expect, it } from "vitest";
import { splitAmount, rupeesToPaise, formatINR, percentToBps } from "../lib/money";
import { quote, minuteOptions, type ConsultationType } from "../lib/pricing";
import { generateSlots, weekdayOf } from "../lib/slots";
import { canAddPhotos } from "../lib/photo-limits";
import { whatsappLink } from "../lib/whatsapp";

const base: ConsultationType = {
  id: "t", doctor_id: "d", name: "x", description: "", pricing_mode: "slot",
  duration_minutes: 15, price_paise: 50000, per_minute_paise: null,
  min_minutes: null, max_minutes: null, minute_step: 5, is_active: true, sort_order: 0,
};

describe("money", () => {
  it("splits so the parts always add up", () => {
    expect(splitAmount(50000, 1500)).toEqual({ platformFeePaise: 7500, doctorSharePaise: 42500 });
    for (const [a, b] of [[99999, 1250], [1, 3333], [0, 1500], [12345, 10000]]) {
      const s = splitAmount(a, b);
      expect(s.platformFeePaise + s.doctorSharePaise).toBe(a);
    }
  });
  it("parses rupees", () => {
    expect(rupeesToPaise("499.5")).toBe(49950);
    expect(rupeesToPaise("₹1,000")).toBe(100000);
    expect(() => rupeesToPaise("-1")).toThrow();
    expect(percentToBps("12.5")).toBe(1250);
  });
  it("formats INR", () => {
    expect(formatINR(150000)).toContain("1,500");
  });
});

describe("pricing", () => {
  it("prices slots", () => {
    expect(quote(base)).toEqual({ minutes: 15, amountPaise: 50000 });
  });
  it("prices per minute", () => {
    const t = { ...base, pricing_mode: "per_minute" as const, per_minute_paise: 2000, min_minutes: 10, max_minutes: 30, minute_step: 5 };
    expect(minuteOptions(t)).toEqual([10, 15, 20, 25, 30]);
    expect(quote(t, 20)).toEqual({ minutes: 20, amountPaise: 40000 });
    expect(() => quote(t, 12)).toThrow();
    expect(() => quote(t, 35)).toThrow();
  });
});

describe("slots", () => {
  const tz = "Asia/Kolkata";
  const date = "2026-12-10"; // Thursday
  const now = new Date("2026-12-09T00:00:00Z");
  const opts = {
    date, tz, now,
    rules: [{ weekday: 4, start_time: "10:00:00", end_time: "11:00:00" }],
    busy: [], durationMinutes: 15, bufferMinutes: 0, minNoticeMinutes: 120, bookingWindowDays: 30,
  };
  const ist = (d: Date) => d.toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" });

  it("knows weekdays", () => expect(weekdayOf(date)).toBe(4));

  it("generates slots in the doctor's timezone", () => {
    expect(generateSlots(opts).map(ist)).toEqual(["10:00", "10:15", "10:30", "10:45"]);
  });

  it("respects buffer at the end of window only for blocking, not for fitting", () => {
    expect(generateSlots({ ...opts, bufferMinutes: 5 }).map(ist)).toEqual(["10:00", "10:15", "10:30", "10:45"]);
  });

  it("skips busy times including buffer", () => {
    const busy = [{ start: new Date("2026-12-10T04:45:00Z"), end: new Date("2026-12-10T05:05:00Z") }]; // 10:15–10:35 IST
    expect(generateSlots({ ...opts, busy }).map(ist)).toEqual(["10:00", "10:45"]);
  });

  it("drops a slot whose buffer runs into a booking", () => {
    const busy = [{ start: new Date("2026-12-10T04:45:00Z"), end: new Date("2026-12-10T05:00:00Z") }]; // 10:15–10:30
    expect(generateSlots({ ...opts, busy, bufferMinutes: 5 }).map(ist)).toEqual(["10:30", "10:45"]);
  });

  it("enforces minimum notice", () => {
    const late = new Date("2026-12-10T03:00:00Z"); // 08:30 IST, +2h = 10:30
    expect(generateSlots({ ...opts, now: late }).map(ist)).toEqual(["10:30", "10:45"]);
  });

  it("returns nothing outside the booking window or on other weekdays", () => {
    expect(generateSlots({ ...opts, bookingWindowDays: 0 })).toEqual([]);
    expect(generateSlots({ ...opts, date: "2026-12-11" })).toEqual([]);
  });

  it("fits per-minute durations", () => {
    expect(generateSlots({ ...opts, durationMinutes: 25 }).map(ist)).toEqual(["10:00", "10:15", "10:30"]);
  });
});

describe("adding photos after booking", () => {
  const end = "2027-01-04T10:15:00Z";
  const at = (iso: string) => new Date(iso).getTime();
  const b = { status: "confirmed", visit_status: "booked", mode: "online", ends_at: end } as const;

  it("is open from confirmation until a video call is over", () => {
    expect(canAddPhotos(b, at("2027-01-01T00:00:00Z"))).toBe(true);
    expect(canAddPhotos(b, at("2027-01-04T10:40:00Z"))).toBe(true);
    expect(canAddPhotos(b, at("2027-01-04T10:46:00Z"))).toBe(false);
  });
  it("stays open for clinic patients still waiting in a late queue", () => {
    const visit = { ...b, mode: "in_clinic", visit_status: "waiting" } as const;
    expect(canAddPhotos(visit, at("2027-01-04T14:00:00Z"))).toBe(true);
    expect(canAddPhotos(visit, at("2027-01-05T10:00:00Z"))).toBe(false);
  });
  it("is closed when the booking is unpaid, cancelled or already seen", () => {
    const now = at("2027-01-04T09:00:00Z");
    for (const status of ["pending_payment", "cancelled", "expired", "completed"] as const) expect(canAddPhotos({ ...b, status }, now)).toBe(false);
    for (const visit_status of ["done", "no_show"] as const) expect(canAddPhotos({ ...b, visit_status }, now)).toBe(false);
  });
});

describe("whatsappLink", () => {
  it("adds 91 to Indian numbers and keeps other country codes", () => {
    expect(whatsappLink("98765 43210", "Hi")).toBe("https://wa.me/919876543210?text=Hi");
    expect(whatsappLink("+44 7700 900123", "a&b")).toBe("https://wa.me/447700900123?text=a%26b");
  });
});
