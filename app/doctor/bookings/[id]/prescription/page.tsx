import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatInTimeZone } from "date-fns-tz";
import { bookingUrl } from "@/lib/booking";
import { prescriptionMessage, rxNumber, startDate } from "@/lib/prescription";
import { canPrescribe, currentPrescriptions, editorData, ownBooking } from "@/lib/prescriptions";
import { todayIn } from "@/lib/slots";
import { whatsappLink } from "@/lib/whatsapp";
import { PrescriptionView } from "@/components/PrescriptionView";
import { Notice, PageHeader, Section } from "@/components/ui";
import { Editor } from "./Editor";

export const metadata = { title: "Prescription" };

export default async function PrescriptionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string; sent?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const own = await ownBooking(id);
  if (!own) notFound();
  const { b } = own;
  const { draft, sent } = await currentPrescriptions(b.id);
  if (!sent && !canPrescribe(b)) redirect(`/doctor/bookings/${b.id}`);
  const here = `/doctor/bookings/${b.id}/prescription`;
  const back = <Link href={`/doctor/bookings/${b.id}`} className="mb-3 inline-flex text-sm font-semibold text-brand-600">← Back to consultation</Link>;

  if (sent?.snapshot && sent.sent_at && !sp.edit) {
    const s = sent.snapshot;
    const wa = whatsappLink(b.patient_phone, prescriptionMessage(s.patient.name, s.doctor.name, `${bookingUrl(b)}/prescription`));
    return (
      <>
        {back}
        <PageHeader title={`Prescription for ${s.patient.name}`} sub={`${rxNumber(sent.id)} · Signed ${formatInTimeZone(new Date(sent.sent_at), s.timezone, "EEE d MMM yyyy, h:mm a")}`} />
        <div className="grid items-start gap-5 lg:grid-cols-3">
          <div className="min-w-0 space-y-4 lg:col-span-2">
            <section className="card text-[15px]"><strong>Diagnosis:</strong> {sent.content.diagnosis}</section>
            <PrescriptionView content={sent.content} start={startDate(sent.sent_at, s.timezone)} />
          </div>
          <div className="min-w-0 space-y-5">
            <Section title={sp.sent ? "Signed. Now tell the patient." : "Send to the patient"} sub="WhatsApp opens with the message ready, and you press send. The prescription is also on the patient's booking page.">
              <div className="flex flex-col gap-2.5">
                <a href={wa} target="_blank" rel="noreferrer" className="btn-primary w-full">{sp.sent ? "Open WhatsApp" : "Send on WhatsApp again"}</a>
                <a href={`${here}/pdf`} target="_blank" rel="noreferrer" className="btn-outline w-full">Open the PDF</a>
              </div>
            </Section>
            {canPrescribe(b) && (
              <Section title="Something wrong?" sub="A sent prescription is locked. Send a corrected one and it takes this one's place on the patient's page. Tell the patient too, in case they saved the old PDF.">
                <Link href={`${here}?edit=1`} className="btn-secondary w-full">{draft ? "Continue the correction" : "Write a corrected one"}</Link>
              </Section>
            )}
          </div>
        </div>
      </>
    );
  }
  if (!canPrescribe(b)) redirect(here);

  const d = await editorData(b);
  const tz = d.doctor.timezone;
  return (
    <>
      {back}
      <PageHeader title={`Prescription for ${b.patient_name}`} sub={[d.patient.gender && d.patient.gender !== "undisclosed" ? d.patient.gender : "", b.mode === "online" ? "Video consultation" : "Clinic visit", formatInTimeZone(new Date(b.starts_at), tz, "EEE d MMM yyyy")].filter(Boolean).join(" · ").replace(/^./, (x) => x.toUpperCase())} />
      {sent && <div className="mb-5"><Notice tone="amber" title="You are correcting a prescription you already sent">The patient keeps seeing the earlier one until you sign and send this.</Notice></div>}
      <Editor
        bookingId={b.id}
        initial={draft?.content ?? sent?.content ?? { diagnosis: "", items: [], advice: "", followUpDays: null, allergies: "", age: d.patient.age, address: d.last?.content.address ?? "" }}
        replaces={sent?.id ?? null}
        today={todayIn(tz)}
        medicines={d.medicines}
        templates={d.templates}
        letterhead={d.letterhead}
        last={d.last && { on: formatInTimeZone(new Date(d.last.sent_at), tz, "d MMM yyyy"), content: d.last.content }}
        reason={b.reason}
        videoNotice={b.mode === "online" ? (d.firstVisit ? "first" : "later") : null}
        patientName={b.patient_name}
      />
    </>
  );
}
