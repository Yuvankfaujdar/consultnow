import "server-only";
import path from "node:path";
import PDFDocument from "pdfkit";
import { formatInTimeZone } from "date-fns-tz";
import { datesText, followUpText, howToUse, itemTitle, patientWarnings, quantity, rxNumber, startDate, type Rx } from "@/lib/prescription";

const font = (w: "Regular" | "Bold") => path.join(process.cwd(), "assets/fonts", `NotoSansDevanagari-${w}.ttf`);
const GREEN = "#0E7C66";
const INK = "#1C1917";
const GREY = "#57534E";
const RULE = "#D6D3D1";

/** The signed prescription as an A4 PDF, for the pharmacy. */
export function prescriptionPdf(rx: Rx): Promise<Buffer> {
  const s = rx.snapshot!;
  const c = rx.content;
  const start = startDate(rx.sent_at!, s.timezone);
  const doc = new PDFDocument({ size: "A4", margins: { top: 44, bottom: 56, left: 48, right: 48 }, font: font("Regular"), bufferPages: true, info: { Title: `Prescription ${rxNumber(rx.id)}`, Author: s.doctor.name } });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (d: Buffer) => chunks.push(d));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  doc.registerFont("r", font("Regular")).registerFont("b", font("Bold"));
  const L = 48;
  const W = doc.page.width - 96;
  const bottom = doc.page.height - 56;
  const room = (h: number) => { if (doc.y + h > bottom) doc.addPage(); };
  const rule = (color = RULE, w = 0.7) => { doc.moveTo(L, doc.y).lineTo(L + W, doc.y).lineWidth(w).strokeColor(color).stroke(); doc.fillColor(INK); };
  /** "Label: value" on one flowing line. */
  const pair = (label: string, value: string, x = L, y = doc.y, width = W) => {
    doc.font("b").fontSize(10.5).fillColor(INK).text(`${label}: `, x, y, { width, continued: true }).font("r").text(value || "Not given");
  };

  // Doctor
  const top = doc.y;
  doc.font("b").fontSize(17).fillColor(INK).text(s.doctor.name, L, top, { width: W * 0.58 });
  doc.font("r").fontSize(10.5);
  if (s.doctor.qualifications) doc.text(s.doctor.qualifications, { width: W * 0.58 });
  doc.text(`Reg. no. ${s.doctor.registration}, ${s.doctor.council}`, { width: W * 0.58 });
  const leftEnd = doc.y;
  const right = [s.doctor.clinicAddress, s.doctor.contact].filter(Boolean).join("\n");
  if (right) doc.text(right, L + W * 0.62, top + 4, { width: W * 0.38, align: "right" });
  doc.y = Math.max(leftEnd, doc.y) + 10;
  rule(GREEN, 1.5);
  doc.y += 12;

  // Patient
  const half = W / 2 - 8;
  const row = (a: [string, string], b: [string, string]) => {
    const y = doc.y;
    pair(a[0], a[1], L, y, half);
    const end = doc.y;
    pair(b[0], b[1], L + half + 16, y, half);
    doc.y = Math.max(end, doc.y) + 3;
  };
  row(["Patient", s.patient.name], ["Date", formatInTimeZone(new Date(rx.sent_at!), s.timezone, "d MMM yyyy")]);
  row(["Age and gender", [`${s.patient.age} years`, s.patient.gender].filter(Boolean).join(", ")], ["Prescription no.", rxNumber(rx.id)]);
  row(["Address", s.patient.address], ["Allergies", c.allergies]);
  doc.y += 6;
  pair("Diagnosis", c.diagnosis);
  doc.y += 10;
  doc.font("b").fontSize(16).text("Rx", L);
  doc.y += 4;

  // Medicines
  c.items.forEach((i, n) => {
    const how = [howToUse(i), i.extra, ...patientWarnings(i)].filter(Boolean).join(" ");
    const total = quantity(i, start);
    const dates = `${datesText(i, start)}${total ? ` (${total})` : ""}`;
    const w = W - 24;
    const title = itemTitle(i).toUpperCase();
    room(doc.font("b").fontSize(11.5).heightOfString(title, { width: w }) + doc.font("r").fontSize(10.5).heightOfString(how, { width: w }) + 44);
    rule();
    const y = doc.y + 8;
    doc.font("b").fontSize(11.5).fillColor(INK).text(`${n + 1}.`, L, y).text(title, L + 24, y, { width: w });
    doc.font("r").fontSize(10.5).text(how, L + 24, doc.y + 2, { width: w });
    pair("Duration", dates, L + 24, doc.y + 2, w);
    doc.y += 8;
  });
  rule();
  doc.y += 10;

  if (c.advice) { room(50); pair("Advice", c.advice); doc.y += 4; }
  if (c.followUpDays) { room(30); pair("Follow-up", followUpText(c.followUpDays, start)); }

  // Signature
  room(112);
  const y = Math.max(doc.y + 16, bottom - 100);
  const sx = L + W - 170;
  doc.save().translate(sx, y).scale(170 / 300).path(s.signaturePath).lineWidth(3.6).lineCap("round").lineJoin("round").strokeColor("#1E3A8A").stroke().restore();
  doc.moveTo(sx, y + 62).lineTo(L + W, y + 62).lineWidth(0.7).strokeColor(INK).stroke();
  doc.font("r").fontSize(10).fillColor(INK).text(s.doctor.name, sx, y + 66, { width: 170, align: "center" });
  doc.fillColor(GREY).text(
    `${s.online ? "This prescription was given after a teleconsultation. " : ""}Signed electronically on ${formatInTimeZone(new Date(rx.sent_at!), s.timezone, "d MMM yyyy, h:mm a")}.`,
    L, y + 48, { width: W - 200 },
  );

  // Page numbers matter: a pharmacist must know when a page is missing.
  const pages = doc.bufferedPageRange().count;
  if (pages > 1) {
    for (let p = 0; p < pages; p++) {
      doc.switchToPage(p);
      doc.page.margins.bottom = 0;
      doc.font("r").fontSize(9).fillColor(GREY).text(`${rxNumber(rx.id)}, ${s.patient.name}. Page ${p + 1} of ${pages}`, L, doc.page.height - 34, { width: W, align: "center" });
    }
  }
  doc.end();
  return done;
}

export const pdfResponse = async (rx: Rx) =>
  new Response(new Uint8Array(await prescriptionPdf(rx)), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Prescription-${rxNumber(rx.id)}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
