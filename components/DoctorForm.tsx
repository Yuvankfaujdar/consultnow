import { ActionForm, Submit } from "@/components/ActionForm";
import { saveDoctor } from "@/app/actions";
import type { Doctor } from "@/lib/types";

function F({ label, hint, children, wide }: { label: string; hint?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <label className="label">{label}</label>
      {children}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function DoctorForm({ doctor }: { doctor?: Doctor }) {
  const d = doctor;
  return (
    <ActionForm action={saveDoctor} className="space-y-8">
      {d && <input type="hidden" name="id" value={d.id} />}

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold text-slate-900">Shown to patients</legend>
        <F label="Full name"><input name="full_name" className="input" defaultValue={d?.full_name} placeholder="Dr. Asha Rao" required /></F>
        <F label="Specialisation"><input name="specialization" className="input" defaultValue={d?.specialization} placeholder="General Physician" /></F>
        <F label="Qualifications"><input name="qualifications" className="input" defaultValue={d?.qualifications} placeholder="MBBS, MD (General Medicine)" /></F>
        <F label="Experience (years)"><input name="experience_years" type="number" min={0} className="input" defaultValue={d?.experience_years ?? ""} /></F>
        <F label="Registration number" hint="Required on the doctor's page under India's Telemedicine Practice Guidelines.">
          <input name="registration_number" className="input" defaultValue={d?.registration_number} placeholder="KMC-123456" required />
        </F>
        <F label="Medical council"><input name="medical_council" className="input" defaultValue={d?.medical_council} placeholder="Karnataka Medical Council" required /></F>
        <F label="Languages" hint="Comma separated"><input name="languages" className="input" defaultValue={d?.languages.join(", ")} placeholder="English, Hindi, Kannada" /></F>
        <F label="Photo URL"><input name="photo_url" type="url" className="input" defaultValue={d?.photo_url ?? ""} placeholder="https://…" /></F>
        <F label="About" wide><textarea name="bio" rows={3} className="input" defaultValue={d?.bio} /></F>
        <F label="Booking page link" hint="Letters, numbers and dashes. Leave empty to create one from the name.">
          <div className="flex items-center"><span className="mr-2 text-sm text-slate-500">/d/</span><input name="slug" className="input" defaultValue={d?.slug} placeholder="dr-asha-rao" /></div>
        </F>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold text-slate-900">Private</legend>
        <F label="Email" hint="Gets calendar invites and the login invite. Use the doctor's Google account if they have one.">
          <input name="email" type="email" className="input" defaultValue={d?.email} required />
        </F>
        <F label="Phone"><input name="phone" className="input" defaultValue={d?.phone ?? ""} /></F>
        <F label="Your commission (%)" hint="Kept by you from each payment. The rest goes to the doctor.">
          <input name="commission_percent" inputMode="decimal" className="input" defaultValue={d ? d.commission_bps / 100 : 15} />
        </F>
        <F label="UPI ID for payouts" hint="Where you send the doctor's share.">
          <input name="payout_upi_id" className="input" defaultValue={d?.payout_upi_id ?? ""} placeholder="drasharao@okhdfcbank" />
        </F>
        <F label="Bank account holder"><input name="bank_account_name" className="input" defaultValue={d?.bank_account_name ?? ""} /></F>
        <F label="Bank account number"><input name="bank_account_number" className="input" defaultValue={d?.bank_account_number ?? ""} inputMode="numeric" /></F>
        <F label="IFSC"><input name="bank_ifsc" className="input" defaultValue={d?.bank_ifsc ?? ""} placeholder="HDFC0001234" /></F>
        <F label="Razorpay Route linked account (optional)" hint="Leave empty to pay this doctor yourself from the Payouts page. Fill it only if you later switch to automatic Razorpay Route payouts.">
          <input name="razorpay_account_id" className="input" defaultValue={d?.razorpay_account_id ?? ""} placeholder="acc_XXXXXXXXXXXX" />
        </F>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-4">
        <legend className="mb-3 text-sm font-semibold text-slate-900">Booking rules</legend>
        <F label="Gap between consultations (min)"><input name="buffer_minutes" type="number" min={0} max={120} className="input" defaultValue={d?.buffer_minutes ?? 5} /></F>
        <F label="Minimum notice (min)" hint="120 = can't book within 2 hours"><input name="min_notice_minutes" type="number" min={0} className="input" defaultValue={d?.min_notice_minutes ?? 120} /></F>
        <F label="Bookable days ahead"><input name="booking_window_days" type="number" min={1} max={365} className="input" defaultValue={d?.booking_window_days ?? 30} /></F>
        <F label="Timezone"><input name="timezone" className="input" defaultValue={d?.timezone ?? "Asia/Kolkata"} /></F>
      </fieldset>

      {!d && (
        <>
          <fieldset className="grid gap-4 sm:grid-cols-3">
            <legend className="mb-1 text-sm font-semibold text-slate-900">First consultation</legend>
            <p className="-mt-1 mb-2 text-sm text-slate-500 sm:col-span-3">Leave the price empty to add consultations later. You can add per-minute pricing and more types on the next page.</p>
            <F label="Name"><input name="first_name" className="input" defaultValue="Online consultation" /></F>
            <F label="Slot length (minutes)"><input name="first_duration" type="number" min={5} max={240} className="input" defaultValue={15} /></F>
            <F label="Price (₹)"><input name="first_price" inputMode="decimal" className="input" placeholder="500" /></F>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="mb-1 text-sm font-semibold text-slate-900">Weekly hours (optional)</legend>
            <p className="-mt-1 text-sm text-slate-500">Patients can only book inside these hours. Leave empty to set them later.</p>
            <div className="flex flex-wrap gap-4">
              {DAYS.map((label, wd) => (
                <label key={label} className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" name="hours_days" value={wd} defaultChecked={wd >= 1 && wd <= 6} /> {label}
                </label>
              ))}
            </div>
            <input name="hours" className="input max-w-md" placeholder="10:00-13:00, 17:00-20:00" />
          </fieldset>
        </>
      )}

      <div className="flex flex-wrap gap-6">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_active" defaultChecked={d?.is_active ?? true} /> Accepting bookings</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="can_self_manage" defaultChecked={d?.can_self_manage ?? true} /> Doctor can edit their own pricing, consultations, hours and time off</label>
      </div>

      <div>
        <Submit pendingText={d ? "Saving…" : "Creating and sending invites…"}>{d ? "Save doctor" : "Create doctor"}</Submit>
        {!d && <p className="hint mt-2">Creating the doctor also creates their Google calendar and emails them a login invite.</p>}
      </div>
    </ActionForm>
  );
}
