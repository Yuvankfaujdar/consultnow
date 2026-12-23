"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/Spinner";
import { paymentErrorCode, track } from "@/lib/track";

type Checkout = { key: string; orderId: string; amount: number; name: string; description: string; prefill: Record<string, string> };

function loadRazorpay() {
  return new Promise<boolean>((resolve) => {
    if (window.Razorpay) return resolve(true);
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

/** Pays for a video consultation the clinic booked and sent as a link. */
export function PayLinkButton({ checkout, label }: { checkout: Checkout; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function pay() {
    setErr("");
    setBusy(true);
    const paying = { amount: checkout.amount / 100, via: "clinic_link" };
    if (!(await loadRazorpay()) || !window.Razorpay) {
      setBusy(false);
      track("Booking Error Shown", { stage: "payment_window" });
      return setErr("Couldn't load the payment window. Check your connection.");
    }
    const rzp = new window.Razorpay({
      key: checkout.key,
      order_id: checkout.orderId,
      amount: checkout.amount,
      currency: "INR",
      name: checkout.name,
      description: checkout.description,
      prefill: checkout.prefill,
      theme: { color: "#0E7C66" },
      handler: async (r: Record<string, string>) => {
        await fetch("/api/public/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(r) }).catch(() => null);
        router.refresh();
      },
      modal: { ondismiss: () => { track("Payment Dismissed", paying); setBusy(false); } },
    });
    rzp.on("payment.failed", (r) => {
      track("Payment Failed", { ...paying, error_code: paymentErrorCode(r) });
      setErr("Payment failed. You can try again with another method.");
    });
    track("Payment Opened", paying);
    rzp.open();
  }

  return (
    <div className="flex flex-col gap-2.5">
      <button type="button" onClick={pay} disabled={busy} className="btn-primary w-full rounded-[14px] py-4 text-base">
        {busy ? <><Spinner /> Opening payment…</> : label}
      </button>
      {err && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{err}</p>}
      <p className="text-center text-xs text-slate-500">UPI, cards or net banking · Secured by Razorpay</p>
    </div>
  );
}
