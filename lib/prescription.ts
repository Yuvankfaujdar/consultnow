import { z } from "zod";
import { formatInTimeZone } from "date-fns-tz";
import { addDays } from "./slots";

/** What a prescription holds, its rules, and the sentences patients read. Shared by the
 *  doctor's form, the patient's page and the PDF, so all three always say the same thing. */

export const TIMES = ["morning", "afternoon", "evening", "night"] as const;
export type TimeOfDay = (typeof TIMES)[number];
export const TIME_LABEL: Record<TimeOfDay, string> = { morning: "Morning", afternoon: "Afternoon", evening: "Evening", night: "Night" };

export const FREQUENCIES = { daily: "Every day", alternate: "Every other day", weekly: "Once a week" } as const;
export type Frequency = keyof typeof FREQUENCIES;
export const FOODS = { before: "Before food", after: "After food", any: "Any time" } as const;
export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const text = (max: number) => z.string().trim().max(max).default("");

export const itemSchema = z.object({
  name: z.string().trim().min(2, "Enter the medicine's name").max(160),
  form: z.string().trim().min(2, "Choose what kind of medicine it is, such as tablet or cream").max(40),
  strength: text(60),
  brands: z.array(z.string().trim().max(60)).max(12).default([]),
  /** The medicine list's note for the doctor. */
  caution: text(200),
  amount: z.string().trim().max(80),
  where: text(160),
  frequency: z.enum(["daily", "alternate", "weekly"]),
  /** 0 = Sunday. Only for once a week. */
  weekday: z.number().int().min(0).max(6).nullable().default(null),
  times: z.array(z.enum(TIMES)).max(4),
  food: z.enum(["before", "after", "any"]).default("any"),
  days: z.number().int().min(1).max(365).nullable(),
  onlyIf: text(120),
  extra: text(300),
});
export type RxItem = z.infer<typeof itemSchema>;

/** A draft may be half filled in; signing checks everything (see problems()). */
const draftItem = itemSchema.extend({ name: z.string().trim().max(160), form: z.string().trim().max(40) });

const fields = {
  diagnosis: text(300),
  advice: text(1500),
  /** Days until the patient should be seen again. */
  followUpDays: z.number().int().min(1).max(365).nullable().default(null),
  allergies: text(300),
  age: z.number().int().min(0).max(130).nullable().default(null),
  address: text(200),
};
export const draftSchema = z.object({ ...fields, items: z.array(draftItem).max(20) });
export const contentSchema = z.object({ ...fields, items: z.array(itemSchema).min(1, "Add at least one medicine").max(20) });
export type RxContent = z.infer<typeof draftSchema>;

export type RxSnapshot = {
  doctor: { name: string; qualifications: string; registration: string; council: string; clinicAddress: string; contact: string };
  patient: { name: string; age: number; gender: string | null; address: string };
  signaturePath: string;
  timezone: string;
  online: boolean;
};

export type Rx = {
  id: string;
  status: "draft" | "sent" | "replaced";
  content: RxContent;
  snapshot: RxSnapshot | null;
  sent_at: string | null;
  replaces_id: string | null;
};

export const rxNumber = (id: string) => `RX-${id.replace(/-/g, "").slice(0, 10).toUpperCase()}`;

/** A signature drawn on the 300 x 100 pad: only move and line commands, so it is safe to draw anywhere. */
export const SIGNATURE_RE = /^M\d{1,3}(\.\d)? \d{1,3}(\.\d)?([ML]\d{1,3}(\.\d)? \d{1,3}(\.\d)?)+$/;

// ---------------------------------------------------------------------------
// Kinds of medicine
// ---------------------------------------------------------------------------

type Kind = "swallow" | "drink" | "apply" | "wash" | "inject" | "other";

export function kindOf(form: string): Kind {
  const f = form.toLowerCase();
  if (/injection/.test(f)) return "inject";
  if (/vaginal|rectal|suppositor|soak/.test(f)) return "other"; // never "Take": a vaginal tablet isn't swallowed
  if (/tablet|capsule/.test(f)) return "swallow";
  if (/syrup|suspension|sachet/.test(f)) return "drink";
  if (/shampoo|soap|wash|cleanser/.test(f)) return f.includes("mouth") ? "other" : "wash";
  if (/cream|ointment|gel|lotion|serum|solution|oil|foam|lacquer|powder|paste|paint|spray|moistur|sunscreen|balm/.test(f)) return "apply";
  return "other";
}
const VERB: Record<Kind, string> = { swallow: "Take", drink: "Take", apply: "Apply", wash: "Use", inject: "Take", other: "Use" };

export const takesFood = (form: string) => ["swallow", "drink"].includes(kindOf(form));
export const goesOnSkin = (form: string) => ["apply", "wash"].includes(kindOf(form));

/** Filled in for creams. A dose to swallow is always the doctor's own entry. */
export function defaultAmount(form: string) {
  return kindOf(form) === "apply" && /cream|ointment|gel|lotion/i.test(form) ? "A thin layer" : "";
}
export function amountChoices(form: string) {
  const unit = /tablet/i.test(form) ? "tablet" : /capsule/i.test(form) ? "capsule" : "";
  if (unit) return [`1 ${unit}`, `2 ${unit}s`];
  return /syrup|suspension/i.test(form) ? ["5 ml", "10 ml"] : [];
}

/** Medicines that are dangerous if taken daily by mistake. */
export const weeklyOnly = (i: Pick<RxItem, "name" | "caution">) => /methotrexate/i.test(i.name) || /once a week only/i.test(i.caution);

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

/** First and last day, counting the first. Weekly medicines start on their weekday. */
export function itemDates(i: Pick<RxItem, "days">, start: string) {
  return { from: start, to: i.days ? addDays(start, i.days - 1) : null };
}
const dayMonth = (d: string, f = "d MMMM") => formatInTimeZone(new Date(`${d}T12:00:00Z`), "UTC", f);
export const startDate = (sentAt: string | Date, tz: string) => formatInTimeZone(new Date(sentAt), tz, "yyyy-MM-dd");

export function daysText(n: number) {
  if (n % 7 === 0) return n === 7 ? "1 week" : `${n / 7} weeks`;
  return n === 1 ? "1 day" : `${n} days`;
}

/** How many times it is used between the first and last day. */
export function doseCount(i: Pick<RxItem, "frequency" | "weekday" | "times" | "days">, start: string) {
  if (!i.days) return null;
  let on = i.days;
  if (i.frequency === "alternate") on = Math.ceil(i.days / 2);
  if (i.frequency === "weekly") {
    if (i.weekday === null) return null;
    const first = (i.weekday - new Date(`${start}T12:00:00Z`).getUTCDay() + 7) % 7;
    on = first >= i.days ? 0 : Math.floor((i.days - 1 - first) / 7) + 1;
  }
  return on * i.times.length;
}

/** "14 tablets", when it can be worked out exactly. */
export function quantity(i: RxItem, start: string) {
  if (i.onlyIf) return null;
  const m = /^(\d+(?:\.5)?) (tablet|capsule)s?$/i.exec(i.amount);
  const doses = doseCount(i, start);
  if (!m || !doses) return null;
  const n = Math.ceil(Number(m[1]) * doses);
  return `${n} ${m[2].toLowerCase()}${n === 1 ? "" : "s"}`;
}

// ---------------------------------------------------------------------------
// Sentences for the patient
// ---------------------------------------------------------------------------

const lower = (x: string) => (/^[A-Z][a-z]|^A /.test(x) ? x[0].toLowerCase() + x.slice(1) : x);
const stop = (x: string) => (/[.!?]$/.test(x) ? x : `${x}.`);
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const AT: Record<TimeOfDay, string> = { morning: "in the morning", afternoon: "in the afternoon", evening: "in the evening", night: "at night" };

export const itemTitle = (i: Pick<RxItem, "name" | "form" | "strength">) =>
  [i.name, i.name.toLowerCase().includes(i.form.toLowerCase()) ? "" : i.form, /^as labelled$/i.test(i.strength) ? "" : i.strength].filter(Boolean).join(" ");

/** e.g. "Take 1 tablet once a day, at night, after food." */
export function howToUse(i: RxItem) {
  const times = TIMES.filter((t) => i.times.includes(t));
  const often =
    i.frequency === "weekly"
      ? `once a week, every ${DAY_NAMES[i.weekday ?? 0]}`
      : i.frequency === "alternate"
        ? "every other day"
        : times.length
          ? ["once a day", "twice a day", "3 times a day", "4 times a day"][times.length - 1]
          : "";
  const main = [VERB[kindOf(i.form)], lower(i.amount) || (i.where ? "" : "it"), lower(i.where)].filter(Boolean).join(" ");
  const parts = [
    `${main}${often ? `${i.where ? "," : ""} ${often}` : ""}`,
    list(times.map((t) => AT[t])),
    i.food === "any" || !takesFood(i.form) ? "" : `${i.food} food`,
  ].filter(Boolean);
  return `${parts.join(", ")}.${i.onlyIf ? ` Only if needed: ${stop(lower(i.onlyIf))}` : ""}`;
}

/** e.g. "For 5 days, until 1 January." */
export function howLong(i: RxItem, start: string) {
  const { to } = itemDates(i, start);
  return i.days && to ? `For ${daysText(i.days)}, until ${dayMonth(to)}.` : "";
}

/** The list's notes are written for doctors. These are the ones a patient has to act on, in plain words. */
export function patientWarnings(i: Pick<RxItem, "name" | "caution">): string[] {
  const c = i.caution.toLowerCase();
  const out: string[] = [];
  if (weeklyOnly(i)) out.push("Take this only once a week. Taking it every day is dangerous.");
  if (/sleepi/.test(c)) out.push("It may make you sleepy. Do not drive after taking it.");
  if (/pregnan/.test(c)) out.push("Do not use this if you are pregnant or could be pregnant. Tell the doctor first.");
  if (/not for face or folds/.test(c)) out.push("Do not use it on the face, underarms or groin unless the doctor told you to.");
  if (/don't stop suddenly/.test(c)) out.push("Do not stop it suddenly without asking the doctor.");
  if (/not to swallow/.test(c)) out.push("For soaking only. Do not swallow it.");
  if (/empty stomach/.test(c)) out.push("Take it on an empty stomach.");
  if (/before breakfast/.test(c)) out.push("Take it before breakfast.");
  if (/stains skin/.test(c)) out.push("It can stain skin and clothes.");
  if (/urine orange/.test(c)) out.push("It can turn urine orange.");
  return out;
}

export function followUpText(days: number, start: string) {
  return `See the doctor again after ${daysText(days)}, around ${dayMonth(addDays(start, days))}.`;
}

export const datesText = (i: RxItem, start: string) => {
  const { from, to } = itemDates(i, start);
  return i.days && to ? `${daysText(i.days)}, ${dayMonth(from, "d MMM yyyy")} to ${dayMonth(to, "d MMM yyyy")}` : "";
};

// ---------------------------------------------------------------------------
// What must be right before a doctor can sign
// ---------------------------------------------------------------------------

/** What is still missing or unsafe in one medicine, in the order the form asks for it. */
export function itemProblems(i: RxItem): string[] {
  const out: string[] = [];
  if (i.name.length < 2) out.push("enter the name.");
  if (i.form.length < 2) out.push("choose what kind of medicine it is.");
  if (takesFood(i.form) && !i.amount) out.push("say how much to take.");
  else if (!i.amount && !i.where) out.push("say how much to use.");
  if (weeklyOnly(i) && i.frequency !== "weekly") out.push("this is taken once a week only. Change how often.");
  if (i.frequency === "weekly" && i.weekday === null) out.push("choose the day of the week.");
  if (!i.times.length && !i.onlyIf) out.push("choose when to use it.");
  if (i.frequency === "weekly" && i.times.length > 1) out.push("choose one time of day for a once-a-week medicine.");
  if (!i.days) out.push("choose for how long.");
  else if (i.frequency === "weekly" && i.days < 7) out.push("a once-a-week medicine needs at least 1 week.");
  return out;
}

/** Everything that stops the doctor from signing. */
export function problems(c: RxContent): string[] {
  const out: string[] = [];
  if (c.diagnosis.trim().length < 2) out.push("Add the diagnosis.");
  if (c.age === null) out.push("Add the patient's age.");
  if (!c.items.length) out.push("Add at least one medicine.");
  c.items.forEach((i, n) => itemProblems(i).forEach((x) => out.push(`${i.name || `Medicine ${n + 1}`}: ${x}`)));
  const names = c.items.map((i) => itemTitle(i).toLowerCase());
  names.forEach((x, n) => {
    if (x && names.indexOf(x) !== n) out.push(`${itemTitle(c.items[n])} is on the list twice.`);
  });
  return [...new Set(out)];
}

/** Names no medicine or condition: WhatsApp previews show on a locked phone. */
export const prescriptionMessage = (patient: string, doctor: string, url: string) =>
  `Hello ${patient}, your prescription from ${doctor} is ready: ${url}\nTo open it, enter the last 4 digits of the mobile number used for your booking.`;
