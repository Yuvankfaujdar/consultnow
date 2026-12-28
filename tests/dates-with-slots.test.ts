import { describe, expect, it } from "vitest";
import { datesWithSlots } from "../lib/slots";

describe("datesWithSlots", () => {
  const opts = {
    tz: "Asia/Kolkata", now: new Date("2026-12-09T00:00:00Z"),
    rules: [{ weekday: 4, start_time: "10:00:00", end_time: "11:00:00" }], // Thursdays
    busy: [], durationMinutes: 15, bufferMinutes: 0, minNoticeMinutes: 120, bookingWindowDays: 14,
  };

  it("lists only the days the doctor works", () => {
    expect(datesWithSlots(opts)).toEqual(["2026-12-10", "2026-12-17"]);
    expect(datesWithSlots({ ...opts, rules: [] })).toEqual([]);
  });

  it("leaves out a fully booked day", () => {
    const busy = [{ start: new Date("2026-12-10T04:30:00Z"), end: new Date("2026-12-10T05:30:00Z") }]; // 10:00–11:00 IST
    expect(datesWithSlots({ ...opts, busy })).toEqual(["2026-12-17"]);
  });

  it("leaves out a day that is too soon to book", () => {
    expect(datesWithSlots({ ...opts, now: new Date("2026-12-10T04:00:00Z") })).toEqual(["2026-12-17", "2026-12-24"]);
  });
});
