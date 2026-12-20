import { requireDoctor } from "@/lib/auth";
import { db, must } from "@/lib/supabase/admin";
import { addDays, todayIn } from "@/lib/slots";
import { formatINR } from "@/lib/money";
import { quote, type ConsultationType } from "@/lib/pricing";
import { AddPatientForm } from "./AddPatientForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add a patient" };

export default async function AddPatientPage() {
  const v = await requireDoctor();
  const [doctor, types] = await Promise.all([
    db().from("doctors").select("full_name, timezone, google_calendar_id").eq("id", v.doctorId).single(),
    db().from("consultation_types").select("*").eq("doctor_id", v.doctorId).order("is_active", { ascending: false }).order("sort_order").order("created_at"),
  ]);
  const d = must(doctor);
  const tz = d.timezone as string;
  const today = todayIn(tz);
  const list = (must(types) as ConsultationType[]).map((t) => {
    const q = quote(t);
    return { id: t.id, name: t.name, minutes: q.minutes, price: q.amountPaise, priceLabel: formatINR(q.amountPaise), hidden: !t.is_active };
  });
  return (
    <div className="mx-auto max-w-xl">
      <AddPatientForm
        types={list}
        tz={tz}
        days={[today, addDays(today, 1), addDays(today, 2), addDays(today, 3), addDays(today, 4), addDays(today, 5), addDays(today, 6)]}
        hasCalendar={!!d.google_calendar_id}
      />
    </div>
  );
}
