import { describe, expect, it } from "vitest";
import {
  contentSchema, datesText, doseCount, howLong, howToUse, itemProblems, itemTitle, kindOf, patientWarnings, prescriptionMessage,
  problems, quantity, SIGNATURE_RE, takesFood, type RxContent, type RxItem,
} from "../lib/prescription";

const START = "2026-12-28"; // Monday
const tablet: RxItem = {
  name: "Cetirizine", form: "tablet", strength: "10 mg", brands: [], caution: "May cause sleepiness", amount: "1 tablet", where: "",
  frequency: "daily", weekday: null, times: ["night"], food: "after", days: 5, onlyIf: "", extra: "",
};
const cream: RxItem = {
  ...tablet, name: "Luliconazole", form: "cream", strength: "1%", caution: "", amount: "A thin layer", where: "On the patch and 2 cm around it", food: "any", days: 14,
};
const mtx: RxItem = { ...tablet, name: "Methotrexate", strength: "7.5 mg", caution: "ONCE A WEEK only. Not in pregnancy. Blood tests needed", frequency: "weekly", weekday: 0, days: 28 };
const rx = (items: RxItem[], x: Partial<RxContent> = {}): RxContent => ({ diagnosis: "Ringworm", advice: "", followUpDays: null, allergies: "", age: 29, address: "", items, ...x });

describe("what the patient reads", () => {
  it("tablets and creams", () => {
    expect(howToUse(tablet)).toBe("Take 1 tablet once a day, at night, after food.");
    expect(howToUse(cream)).toBe("Apply a thin layer on the patch and 2 cm around it, once a day, at night.");
    expect(howToUse({ ...tablet, times: ["night", "morning"], food: "any" })).toBe("Take 1 tablet twice a day, in the morning and at night.");
    expect(howToUse({ ...tablet, times: [], onlyIf: "when itching", food: "any" })).toBe("Take 1 tablet. Only if needed: when itching.");
    expect(howToUse(mtx)).toBe("Take 1 tablet once a week, every Sunday, at night, after food.");
  });
  it("end dates count the first day", () => {
    expect(howLong(tablet, START)).toBe("For 5 days, until 1 January.");
    expect(howLong(cream, START)).toBe("For 2 weeks, until 10 January.");
    expect(datesText(tablet, START)).toBe("5 days, 28 Dec 2026 to 1 Jan 2027");
  });
  it("never tells a patient to take a vaginal tablet or a soak by mouth", () => {
    expect(kindOf("vaginal tablet")).toBe("other");
    expect(howToUse({ ...tablet, form: "vaginal tablet" })).toMatch(/^Use 1 tablet/);
    expect(takesFood("soak")).toBe(false);
    expect(kindOf("mouthwash")).toBe("other");
  });
  it("passes on warnings that matter to patients, not the doctor's own notes", () => {
    expect(patientWarnings(tablet)).toEqual(["It may make you sleepy. Do not drive after taking it."]);
    expect(patientWarnings({ ...tablet, caution: "Check G6PD first" })).toEqual([]);
    expect(patientWarnings(mtx)[0]).toMatch(/only once a week/);
  });
  it("names medicines", () => {
    expect(itemTitle(tablet)).toBe("Cetirizine tablet 10 mg");
    expect(itemTitle({ ...cream, strength: "as labelled" })).toBe("Luliconazole cream");
  });
  it("keeps health details out of the WhatsApp message", () => {
    const m = prescriptionMessage("Riya", "Dr. A", "https://x.in/b/1/prescription");
    expect(m).toContain("https://x.in/b/1/prescription");
    expect(m).not.toMatch(/tablet|cream|diagnos/i);
  });
});

describe("quantities", () => {
  it("counts doses", () => {
    expect(quantity(tablet, START)).toBe("5 tablets");
    expect(quantity({ ...tablet, amount: "2 tablets", times: ["morning", "night"] }, START)).toBe("20 tablets");
    expect(doseCount({ ...tablet, frequency: "alternate", days: 7 }, START)).toBe(4);
    expect(quantity(mtx, START)).toBe("4 tablets");
    expect(doseCount({ ...mtx, days: 7, weekday: 1 }, START)).toBe(1);
  });
  it("says nothing when it can't be sure", () => {
    expect(quantity(cream, START)).toBeNull();
    expect(quantity({ ...tablet, onlyIf: "when itching" }, START)).toBeNull();
    expect(quantity({ ...tablet, amount: "Half a tablet" }, START)).toBeNull();
  });
});

describe("what must be right before signing", () => {
  it("accepts a complete prescription", () => {
    expect(problems(rx([tablet, cream, mtx]))).toEqual([]);
    expect(contentSchema.safeParse(rx([tablet])).success).toBe(true);
  });
  it("refuses methotrexate every day, even typed by hand", () => {
    expect(problems(rx([{ ...mtx, frequency: "daily", caution: "" }])).join()).toMatch(/once a week only/);
  });
  it("needs age, diagnosis, dose, time and duration", () => {
    expect(problems(rx([], { age: null, diagnosis: "" }))).toHaveLength(3);
    expect(itemProblems({ ...tablet, amount: "", times: [], days: null })).toEqual(["say how much to take.", "choose when to use it.", "choose for how long."]);
    expect(problems(rx([{ ...tablet, days: null }]))).toEqual(["Cetirizine: choose for how long."]);
    expect(problems(rx([{ ...mtx, weekday: null }])).join()).toMatch(/day of the week/);
  });
  it("catches the same medicine twice", () => {
    expect(problems(rx([tablet, tablet])).join()).toMatch(/twice/);
  });
});

it("accepts only drawn signatures", () => {
  expect(SIGNATURE_RE.test("M10 20.5L30 40L31 42M50 50L60 60")).toBe(true);
  expect(SIGNATURE_RE.test('M1 1"/><script>')).toBe(false);
  expect(SIGNATURE_RE.test("M1 1")).toBe(false);
});
