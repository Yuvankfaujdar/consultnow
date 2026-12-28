import { notFound } from "next/navigation";
import { formatInTimeZone } from "date-fns-tz";
import { startDate } from "@/lib/prescription";
import { bookingByToken, isStaff, isUnlocked, sentPrescription, UNLOCK_ERRORS } from "@/lib/prescriptions";
import { Logo } from "@/components/icons";
import { PrescriptionView } from "@/components/PrescriptionView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your prescription", robots: { index: false }, referrer: "no-referrer" as const };

export default async function PatientPrescription({ params, searchParams }: {
  params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  const b = await bookingByToken(token);
  if (!b) notFound();
  const rx = await sentPrescription(b.id);
  if (!rx?.snapshot || !rx.sent_at) notFound();
  const s = rx.snapshot;

  if (!(await isUnlocked(b))) {
    const staff = await isStaff();
    const { error } = await searchParams;
    const problem = error && (Object.hasOwn(UNLOCK_ERRORS, error) ? UNLOCK_ERRORS[error as keyof typeof UNLOCK_ERRORS] : UNLOCK_ERRORS.failed);
    return (
      <Shell>
        <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.02em]">Your prescription</h1>
        {staff ? (
          <p className="text-[15px] text-slate-700">Clinic staff can&apos;t open prescriptions. Ask the doctor.</p>
        ) : (
          <form method="post" action={`/b/${token}/prescription/open`} className="space-y-4 rounded-card bg-white p-5">
            <div>
              <label className="label" htmlFor="digits">Last 4 digits of the mobile number used for this booking</label>
              <input id="digits" name="digits" className="input h-[54px] text-center text-2xl tracking-[0.4em]" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="off" required />
              <p className="hint">This keeps your prescription private if the link is shared.</p>
            </div>
            {problem && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{problem}</p>}
            <button className="btn-primary min-h-[50px] w-full">Open prescription</button>
          </form>
        )}
      </Shell>
    );
  }

  return (
    <Shell>
      <div>
        <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.02em]">Your prescription</h1>
        <p className="mt-1.5 text-[15px] leading-normal text-slate-600">
          From {s.doctor.name} for {s.patient.name}, {formatInTimeZone(new Date(rx.sent_at), s.timezone, "d MMM yyyy")}
        </p>
      </div>
      {rx.replaces_id && <p className="rounded-2xl bg-[#FFF7ED] px-4 py-3 text-[15px] leading-normal text-[#7C2D12]">Your doctor corrected this prescription. Follow this one, and don&apos;t use any earlier copy.</p>}
      <PrescriptionView content={rx.content} start={startDate(rx.sent_at, s.timezone)} />
      <a href={`/b/${token}/prescription/pdf`} className="btn-primary min-h-[54px] w-full text-base">Download for the pharmacy (PDF)</a>
      <p className="text-center text-sm leading-relaxed text-slate-600">Rash, swelling or trouble breathing after a medicine? Stop taking it and go to the nearest hospital.</p>
      <a href={`/b/${token}`} className="text-center text-sm font-semibold text-brand-600">Your booking</a>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-5 px-5 py-6">
      <Logo />
      {children}
    </main>
  );
}
