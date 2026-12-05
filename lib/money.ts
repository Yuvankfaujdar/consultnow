/** All money is handled in paise (integers) to avoid rounding errors. */

export function splitAmount(amountPaise: number, commissionBps: number) {
  if (!Number.isInteger(amountPaise) || amountPaise < 0) throw new Error("Invalid amount");
  if (!Number.isInteger(commissionBps) || commissionBps < 0 || commissionBps > 10000) {
    throw new Error("Invalid commission");
  }
  const platformFeePaise = Math.round((amountPaise * commissionBps) / 10000);
  return { platformFeePaise, doctorSharePaise: amountPaise - platformFeePaise };
}

export function formatINR(paise: number) {
  const rupees = paise / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

/** "499" or "499.50" (rupees, from a form) -> paise */
export function rupeesToPaise(input: string | number): number {
  const n = typeof input === "number" ? input : Number(String(input).replace(/[,\s₹]/g, ""));
  if (!Number.isFinite(n) || n < 0) throw new Error("Enter a valid amount");
  return Math.round(n * 100);
}

export function paiseToRupeesInput(paise: number | null | undefined) {
  if (paise == null) return "";
  return (paise / 100).toString();
}

/** commission percent ("15" or "12.5") <-> basis points */
export function percentToBps(input: string | number) {
  const n = Number(input);
  if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error("Commission must be 0–100%");
  return Math.round(n * 100);
}
