import Link from "next/link";
import { env } from "@/lib/env";
import { legal } from "@/lib/legal";

export const metadata = { title: "Contact us" };

export default function Contact() {
  const name = env.platformName();
  return (
    <>
      <h1>Contact us</h1>
      <p>For help with a booking, a payment or a refund, or for any question about {name}, reach us here. We usually reply within one working day.</p>

      <div className="card mt-6 space-y-3 text-[15px]">
        <div><div className="text-xs text-slate-500">Email</div><a className="font-medium" href={`mailto:${legal.email}`}>{legal.email}</a></div>
        {legal.phone && (
          <div><div className="text-xs text-slate-500">Phone / WhatsApp</div><a className="font-medium" href={`tel:${legal.phone.replace(/\s/g, "")}`}>{legal.phone}</a></div>
        )}
        <div><div className="text-xs text-slate-500">Address</div><div className="font-medium">{legal.address}</div></div>
        <div><div className="text-xs text-slate-500">Operated by</div><div className="font-medium">{legal.entity}</div></div>
        <div><div className="text-xs text-slate-500">Support hours</div><div className="font-medium">Monday to Saturday, 10 am – 7 pm IST</div></div>
      </div>

      <p>For a medical emergency, don&apos;t wait for us: call 112 or go to the nearest hospital.</p>
      <p>
        See also: <Link href="/refund-policy">refunds and cancellations</Link>, <Link href="/terms">terms</Link>,{" "}
        <Link href="/privacy">privacy</Link>.
      </p>
    </>
  );
}
