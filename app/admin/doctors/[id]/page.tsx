import Link from "next/link";
import { notFound } from "next/navigation";
import { db, must } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { googleConnection } from "@/lib/google";
import { ActionForm, Submit } from "@/components/ActionForm";
import { DoctorForm } from "@/components/DoctorForm";
import { TempPasswordForm } from "@/components/TempPasswordForm";
import { DoctorScheduleManager } from "@/components/manage";
import { StaffManager } from "@/components/StaffManager";
import { Badge, PageHeader, Section } from "@/components/ui";
import { inviteDoctorLogin, setupDoctorCalendar } from "@/app/actions";
import type { Doctor } from "@/lib/types";

export default async function DoctorPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; notes?: string }> }) {
  const { id } = await params;
  const { created, notes: rawNotes } = await searchParams;
  const notes = parseNotes(rawNotes);
  const doctor = must(await db().from("doctors").select("*").eq("id", id).maybeSingle()) as Doctor | null;
  if (!doctor) notFound();
  const [google, logins] = await Promise.all([
    googleConnection().catch(() => null),
    db().from("doctor_users").select("user_id", { count: "exact", head: true }).eq("doctor_id", id).eq("role", "owner"),
  ]);
  const url = `${env.appUrl()}/d/${doctor.slug}`;

  return (
    <>
      <PageHeader
        title={doctor.full_name}
        sub={doctor.specialization}
        action={<a href={url} target="_blank" rel="noreferrer" className="btn-secondary">View booking page ↗</a>}
      />
      {created && (
        <div className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <p className="font-medium">Doctor created. Share their booking page: <b>{url}</b></p>
          {notes.length > 0 && (
            <ul className="mt-2 space-y-1">
              {notes.map((x, i) => (
                <li key={i} className={x.ok ? "" : "text-red-700"}>{x.ok ? "✓" : "✗"} {x.text}</li>
              ))}
            </ul>
          )}
          {notes.some((x) => !x.ok) && <p className="mt-2">Fix what failed, then use the buttons below to retry.</p>}
        </div>
      )}

      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <Section title="1. Google calendar" sub="Consultations and Meet links are created here and shared with the doctor. Ask the doctor to click “Add this calendar” in Google’s sharing email, or the calendar won’t appear in their Google Calendar.">
          {doctor.google_calendar_id ? <Badge color="green">Calendar ready</Badge> : <Badge color="amber">Not created</Badge>}
          {google ? (
            <ActionForm action={setupDoctorCalendar} className="mt-3">
              <input type="hidden" name="doctor_id" value={doctor.id} />
              <Submit className="btn-secondary btn-sm" pendingText="Working…">{doctor.google_calendar_id ? "Re-share with doctor" : "Create calendar"}</Submit>
            </ActionForm>
          ) : (
            <p className="mt-3 text-sm text-slate-500"><Link className="link" href="/admin/settings">Connect Google</Link> first.</p>
          )}
        </Section>
        <Section title="2. Payouts" sub={doctor.razorpay_account_id ? "Automatic, through Razorpay Route." : "You pay this doctor yourself from the Payouts page."}>
          {doctor.razorpay_account_id ? (
            <Badge color="green">Route {doctor.razorpay_account_id}</Badge>
          ) : doctor.payout_upi_id || doctor.bank_account_number ? (
            <Badge color="green">{doctor.payout_upi_id ? `UPI ${doctor.payout_upi_id}` : "Bank details added"}</Badge>
          ) : (
            <Badge color="amber">Add UPI or bank details below</Badge>
          )}
          <p className="mt-3 text-sm text-slate-500">Commission: <b>{doctor.commission_bps / 100}%</b>. Edit below.</p>
        </Section>
        <Section title="3. Doctor login" sub="Lets the doctor see consultations and write notes.">
          {(logins.count ?? 0) > 0 ? <Badge color="green">Has login</Badge> : <Badge>No login yet</Badge>}
          {doctor.can_self_manage && <Badge color="blue">Can edit pricing & hours</Badge>}
          <ActionForm action={inviteDoctorLogin} className="mt-3">
            <input type="hidden" name="doctor_id" value={doctor.id} />
            <Submit className="btn-secondary btn-sm" pendingText="Sending…">{(logins.count ?? 0) > 0 ? "Resend invite" : "Send login invite"}</Submit>
          </ActionForm>
          <TempPasswordForm doctorId={doctor.id} email={doctor.email} />
        </Section>
      </div>

      <DoctorScheduleManager doctor={doctor} />

      <div className="mt-6">
        <h2 className="mb-3 text-lg font-semibold">Clinic staff</h2>
        <StaffManager doctorId={doctor.id} doctorName={doctor.full_name} doctorEmail={doctor.email} />
      </div>

      <div className="mt-6">
        <Section title="Profile & settings"><DoctorForm doctor={doctor} /></Section>
      </div>
    </>
  );
}

function parseNotes(raw?: string): { ok: boolean; text: string }[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x) => typeof x?.text === "string").map((x) => ({ ok: !!x.ok, text: String(x.text).slice(0, 300) })) : [];
  } catch {
    return [];
  }
}
