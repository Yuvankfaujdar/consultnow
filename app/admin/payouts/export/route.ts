import { requireAdmin } from "@/lib/auth";
import { doctorDues } from "@/lib/payouts";

export const dynamic = "force-dynamic";

const cell = (v: string | number | null) => {
  const s = String(v ?? "");
  // Quote, and neutralise spreadsheet formulas.
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

/** CSV of amounts ready to pay, for a bank bulk-transfer upload or your own records. */
export async function GET() {
  await requireAdmin();
  const dues = (await doctorDues()).filter((d) => d.duePaise > 0);
  const header = ["Doctor", "Amount (INR)", "Consultations", "UPI ID", "Account holder", "Account number", "IFSC", "Email", "Phone"];
  const lines = dues.map(({ doctor: d, due, duePaise }) =>
    [d.full_name, (duePaise / 100).toFixed(2), due.length, d.payout_upi_id, d.bank_account_name, d.bank_account_number, d.bank_ifsc, d.email, d.phone]
      .map(cell)
      .join(","),
  );
  const csv = [header.map(cell).join(","), ...lines].join("\r\n");
  const date = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="payouts-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
