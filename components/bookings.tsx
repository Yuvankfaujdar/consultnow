import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { PrescriptionView } from "@/components/PrescriptionView";
import { startDate, type Rx } from "@/lib/prescription";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Empty, PayoutBadge, Section, StatusBadge } from "@/components/ui";
import {
  cancelBookingAction,
  completeBooking,
  releasePayoutAction,
  retrySetupAction,
  saveNotes,
} from "@/app/actions";
import { bookingUrl } from "@/lib/booking";
import { formatINR } from "@/lib/money";
import { canAddPhotos, MAX_PHOTOS, photoCountLabel } from "@/lib/photo-limits";
import { askForPhotosText, whatsappLink } from "@/lib/whatsapp";
import type { Booking, Doctor, Patient } from "@/lib/types";

type Row = Booking & { doctors: Pick<Doctor, "full_name" | "timezone"> | null };

export function BookingsTable({ rows, base, showDoctor, hideMoney }: { rows: Row[]; base: string; showDoctor?: boolean; hideMoney?: boolean }) {
  if (!rows.length) return <Empty>No consultations here yet.</Empty>;
  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <table className="table">
        <thead>
          <tr>
            <th>When</th>
            <th>Patient</th>
            {showDoctor && <th>Doctor</th>}
            <th>Consultation</th>
            {!hideMoney && <th className="text-right">Amount</th>}
            <th>Status</th>
            {showDoctor && <th>Payout</th>}
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((b) => {
            const tz = b.doctors?.timezone ?? "Asia/Kolkata";
            return (
              <tr key={b.id}>
                <td className="whitespace-nowrap">
                  <div className="font-medium">{formatInTimeZone(new Date(b.starts_at), tz, "EEE d MMM")}</div>
                  <div className="text-xs text-slate-500">{formatInTimeZone(new Date(b.starts_at), tz, "h:mm a")} · {b.minutes} min</div>
                </td>
                <td>
                  <div>{b.patient_name}</div>
                  <div className="text-xs text-slate-500">{b.patient_phone}</div>
                </td>
                {showDoctor && <td>{b.doctors?.full_name}</td>}
                <td>{b.type_name}</td>
                {!hideMoney && <td className="text-right tabular-nums">{formatINR(b.amount_paise)}</td>}
                <td><StatusBadge status={b.status} /></td>
                {showDoctor && <td><PayoutBadge status={b.payout_status} /></td>}
                <td className="text-right">
                  <Link className="link" href={`${base}/${b.id}`}>Open</Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function BookingDetail({
  b,
  doctor,
  patient,
  viewer,
  photos = [],
  rx = null,
}: {
  b: Booking;
  doctor: Doctor;
  patient: Patient;
  /** staff: clinic staff. No payment details, notes or cancelling. */
  viewer: "admin" | "doctor" | "staff";
  /** Links to the patient's photos. Only passed for the doctor. */
  photos?: string[];
  /** Whether there is a prescription. Never passed for clinic staff. */
  rx?: { draft: boolean; sent: Rx | null } | null;
}) {
  const tz = doctor.timezone;
  const live = b.status === "confirmed" || b.status === "completed";
  const hidden = (
    <input type="hidden" name="booking_id" value={b.id} />
  );

  return (
    <div className="grid items-start gap-5 lg:grid-cols-3">
      <div className="min-w-0 space-y-5 lg:col-span-2">
        <Section title="Consultation">
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Item k="Status" v={<StatusBadge status={b.status} />} />
            <Item k="When" v={`${formatInTimeZone(new Date(b.starts_at), tz, "EEEE d MMM yyyy, h:mm a")} (${b.minutes} min)`} />
            <Item k="Type" v={`${b.type_name}${b.pricing_mode === "per_minute" ? " · per minute" : ""}`} />
            <Item k="Doctor" v={doctor.full_name} />
            <Item
              k="Video call"
              v={b.meet_link ? <a className="link" href={b.meet_link} target="_blank" rel="noreferrer">{b.meet_link.replace("https://", "")}</a> : b.mode === "in_clinic" ? "In-clinic visit" : live ? "Not created yet" : "—"}
            />
            <Item k="Patient page" v={<a className="link" href={bookingUrl(b)} target="_blank" rel="noreferrer">Open</a>} />
            {b.cancel_reason && <Item k="Cancel reason" v={b.cancel_reason} />}
          </dl>
          {b.meet_link && live && (
            <a href={b.meet_link} target="_blank" rel="noreferrer" className="btn-primary mt-6">Join Google Meet</a>
          )}
        </Section>

        <Section title="Patient">
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Item k="Name" v={b.patient_name} />
            <Item k="Age / gender" v={[patient.age, patient.gender].filter(Boolean).join(" / ") || "—"} />
            <Item k="Phone" v={<a className="link" href={`tel:${b.patient_phone}`}>{b.patient_phone}</a>} />
            <Item k="Email" v={b.patient_email} />
            <div className="sm:col-span-2">
              <Item k="Reason for consultation" v={b.reason || "—"} />
            </div>
            <Item k="Teleconsultation consent" v={formatInTimeZone(new Date(b.consent_at), tz, "d MMM yyyy, h:mm a")} />
            {viewer === "staff" && (
              <Item k="Photos" v={b.photo_paths.length ? `${photoCountLabel(b.photo_paths.length)} sent. Only the doctor can open them.` : "None sent"} />
            )}
          </dl>
          {viewer !== "admin" && canAddPhotos(b) && b.photo_paths.length < MAX_PHOTOS && (
            <a href={whatsappLink(b.patient_phone, askForPhotosText(b.patient_name, bookingUrl(b)))} target="_blank" rel="noreferrer" className="btn-secondary mt-6">
              Ask for photos on WhatsApp
            </a>
          )}
        </Section>

        {photos.length > 0 && (
          <Section title="Photos from the patient" sub="Only you can see these. Tap one to open it full size.">
            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
              {photos.map((url, i) => (
                <a key={url} href={url} target="_blank" rel="noreferrer" className="aspect-square overflow-hidden rounded-xl bg-slate-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt={`Patient photo ${i + 1}`} className="h-full w-full object-cover" />
                </a>
              ))}
            </div>
          </Section>
        )}

        {viewer === "doctor" && rx && (live || rx.sent) && (
          <Section
            title="Prescription"
            sub={rx.sent ? `Sent ${formatInTimeZone(new Date(rx.sent.sent_at!), tz, "d MMM, h:mm a")}.` : rx.draft ? "You have a draft. The patient can't see it yet." : "Add medicines with clear instructions, sign it and send it to the patient."}
            action={<Link href={`/doctor/bookings/${b.id}/prescription`} className={rx.sent ? "btn-outline" : "btn-primary"}>{rx.sent ? "Open prescription" : rx.draft ? "Continue prescription" : "Write prescription"}</Link>}
          >
            {null}
          </Section>
        )}
        {viewer === "admin" && rx?.sent && (
          <Section title="Prescription" sub={`Signed by the doctor ${formatInTimeZone(new Date(rx.sent.sent_at!), tz, "d MMM yyyy, h:mm a")}. Diagnosis: ${rx.sent.content.diagnosis}`}>
            <div className="-mx-5"><PrescriptionView content={rx.sent.content} start={startDate(rx.sent.sent_at!, tz)} /></div>
          </Section>
        )}
        {viewer !== "staff" && b.prescription && (
          <Section title="Earlier prescription note" sub="Typed before prescriptions could be sent. The patient has not seen it.">
            <p className="whitespace-pre-wrap font-mono text-sm">{b.prescription}</p>
          </Section>
        )}

        {live && viewer !== "staff" && (
          <Section title="Clinical notes" sub="Visible only to the doctor and the platform admin.">
            <ActionForm action={saveNotes} className="space-y-4">
              {hidden}
              <div>
                <label className="label">Notes</label>
                <textarea name="doctor_notes" rows={5} className="input" defaultValue={b.doctor_notes} placeholder="History, findings, advice…" />
              </div>
              <Submit>Save notes</Submit>
            </ActionForm>
          </Section>
        )}
      </div>

      <div className="min-w-0 space-y-5">
        {viewer !== "staff" && (
        <Section title="Payment">
          <dl className="space-y-2 text-sm">
            <Row k="Patient paid" v={formatINR(b.amount_paise)} strong />
            <Row k="Platform commission" v={formatINR(b.platform_fee_paise)} />
            <Row k="Doctor's share" v={formatINR(b.doctor_share_paise)} />
            <div className="flex items-center justify-between pt-1"><dt className="text-slate-500">Payout</dt><dd><PayoutBadge status={b.payout_status} /></dd></div>
            {b.refund_status !== "none" && <Row k="Refund" v={b.refund_status} />}
            {viewer === "admin" && b.razorpay_payment_id && <Row k="Payment id" v={<code className="text-xs">{b.razorpay_payment_id}</code>} />}
          </dl>
        </Section>
        )}

        <Section title="Actions">
          <div className="space-y-4">
            {b.status === "confirmed" && (
              <ActionForm action={completeBooking}>
                {hidden}
                <Submit className="btn-secondary w-full">Mark consultation completed</Submit>
              </ActionForm>
            )}
            {viewer === "admin" && b.payout_status === "on_hold" && b.refund_status === "none" && (live || b.status === "cancelled") && (
              <ActionForm action={releasePayoutAction} confirm="Release the doctor's share now? It can't be refunded through this app after release.">
                {hidden}
                <Submit className="btn-primary w-full">Release doctor's share now</Submit>
                <p className="hint">Released automatically after the dispute window if you do nothing.</p>
              </ActionForm>
            )}
            {viewer === "admin" && b.payout_status === "manual" && !b.payout_id && b.refund_status === "none" && (
              <Link href="/admin/payouts" className="btn-secondary w-full">Pay the doctor from Payouts</Link>
            )}
            {viewer === "admin" && (!b.meet_link && b.status === "confirmed" && b.mode === "online" || (live && ["none", "failed"].includes(b.payout_status)) || b.refund_status === "failed") && (
              <ActionForm action={retrySetupAction}>
                {hidden}
                <Submit className="btn-secondary w-full" pendingText="Retrying…">Retry Meet link / transfer</Submit>
              </ActionForm>
            )}
            {viewer === "staff" && b.status === "confirmed" && (
              <p className="hint">To cancel or change this consultation, ask the doctor.</p>
            )}
            {viewer !== "staff" && (b.status === "confirmed" || b.status === "pending_payment") && (
              <ActionForm action={cancelBookingAction} confirm="Cancel this consultation? The patient will get a cancellation email." className="space-y-2 border-t border-line pt-4">
                {hidden}
                <label className="label">Cancel consultation</label>
                <input name="reason" className="input" placeholder="Reason (shown to patient)" />
                {b.razorpay_payment_id && b.payout_status !== "released" && viewer === "admin" && (
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="refund" defaultChecked /> Refund {formatINR(b.amount_paise)} to the patient
                  </label>
                )}
                {b.razorpay_payment_id && viewer === "doctor" && (
                  <p className="hint">The patient gets a full refund of {formatINR(b.amount_paise)}.</p>
                )}
                <Submit className="btn-danger w-full" pendingText="Cancelling…">Cancel consultation</Submit>
              </ActionForm>
            )}
          </div>
        </Section>
      </div>
    </div>
  );
}

function Item({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[13px] text-slate-500">{k}</dt>
      <dd className="mt-1 whitespace-pre-wrap font-medium">{v}</dd>
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-slate-500">{k}</dt>
      <dd className={`tabular-nums ${strong ? "font-semibold" : ""}`}>{v}</dd>
    </div>
  );
}
