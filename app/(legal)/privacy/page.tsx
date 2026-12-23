import Link from "next/link";
import { env } from "@/lib/env";
import { legal } from "@/lib/legal";

export const metadata = { title: "Privacy policy" };

export default function Privacy() {
  const name = env.platformName();
  return (
    <>
      <h1>Privacy policy</h1>
      <p>
        This policy explains how {legal.entity}, which runs {name} at {legal.website}, collects and uses personal data. We follow the
        Digital Personal Data Protection Act, 2023 and the Information Technology Act, 2000.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>From patients:</strong> name, age, phone number, email, the reason for the consultation you type in, any photos you add, and the booking details (doctor, time, type and amount).</li>
        <li><strong>From doctors and clinic staff:</strong> name, email, professional details shown on the booking page, and payout details.</li>
        <li><strong>Clinical notes and prescriptions</strong> written by the doctor after a consultation.</li>
        <li><strong>How the service is used:</strong> which steps of booking are completed, the type of device and browser, and a random ID. This never includes your name, contact details, reason for visiting, notes or photos.</li>
        <li><strong>Payment information:</strong> Razorpay processes your payment. We receive a payment reference and status, never your full card, UPI PIN or bank login.</li>
      </ul>

      <h2>Why we use it</h2>
      <ul>
        <li>To book your consultation, share your details with the doctor you chose, and send you the confirmation and video link.</li>
        <li>To take payment, issue refunds and pay doctors their share.</li>
        <li>To keep records the law requires, including consultation records under the Telemedicine Practice Guidelines.</li>
        <li>To understand where people get stuck while booking, and fix it.</li>
        <li>To answer your questions and keep the service secure.</li>
      </ul>
      <p>We do not sell your data or use it for advertising.</p>

      <h2>Who we share it with</h2>
      <ul>
        <li><strong>Your doctor and their clinic staff</strong>, for your consultation. Staff can&apos;t see your photos, clinical notes or payment amounts.</li>
        <li><strong>Service providers</strong> who run parts of the service for us: Razorpay (payments), Google (calendar invites and Meet video calls), Supabase (database and photo storage), Vercel (hosting) and Mixpanel (usage statistics, stored in the United States).</li>
        <li><strong>Authorities</strong>, when the law requires it.</li>
      </ul>

      <h2>How long we keep it</h2>
      <p>
        We keep booking and payment records for as long as tax and medical-record laws require, and delete or anonymise data we no longer
        need.
      </p>

      <h2>Security</h2>
      <p>
        Data is encrypted in transit, access is limited to people who need it, and clinical notes are never included in emails or calendar
        invites.
      </p>

      <h2>Your rights</h2>
      <p>
        You can ask to see, correct or delete your personal data, or withdraw your consent, by writing to us at{" "}
        <a href={`mailto:${legal.email}`}>{legal.email}</a>. Some records may need to be kept by law even after you ask for deletion.
      </p>

      <h2>Grievance officer</h2>
      <p>
        {legal.ownerName}, {legal.address}. Email: <a href={`mailto:${legal.email}`}>{legal.email}</a>
        {legal.phone ? <>. Phone: {legal.phone}</> : null}. We reply within 7 days.
      </p>

      <h2>Changes</h2>
      <p>We&apos;ll post any changes on this page. See also our <Link href="/terms">terms of use</Link>.</p>
    </>
  );
}
