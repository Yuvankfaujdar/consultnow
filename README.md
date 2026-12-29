# ConsultNow

An online consultation platform you can offer to individual doctors.

- **Patients** open a doctor's page (`/d/dr-asha-rao`), choose a consultation and a time, enter their details and pay by UPI, card or net banking. They get a Google Calendar invite with a Google Meet link by email, plus a booking page with a "Join" button.
- **You (the admin)** add doctors and set each one's pricing, weekly hours, time off and your commission. You see every consultation and payment, and you can release payouts or cancel and refund.
- **Doctors** sign in to see upcoming consultations, join calls, write notes, and sign and send prescriptions. When you turn on "can edit pricing and hours", they also manage their own pricing and hours.

## How the money moves

1. The patient pays into **your** Razorpay account (Orders API + Checkout).
2. Each payment is split on paper into your commission and the doctor's share. Your commission is set per doctor.
3. The doctor's share becomes payable `PAYOUT_HOLD_HOURS` (24 by default) after the consultation ends, which leaves time to deal with a complaint or refund.
4. On the **Payouts** page you see what each doctor is owed, with their UPI ID or bank details. Pay them daily or weekly by UPI or bank transfer, then click **Mark as paid** and enter the UTR. Consultations can never be paid twice, and the doctor sees the payment in their panel. **Download CSV for bank** gives you a file for bulk transfers.
5. If you cancel and refund a consultation before paying the doctor, it drops off what you owe them.

*Optional, later:* Razorpay Route can pay doctors automatically. Add a doctor's linked account id (`acc_…`) on their page and their shares go through Route instead.

**Check with your CA or a lawyer:** collecting money for doctors and paying it on to them can count as payment aggregation under RBI rules. The usual alternative is to sell the consultations as your own service and pay doctors as your service providers, which has GST and TDS consequences. Get advice on which structure fits before you go live.

## Pricing options

Each doctor can have several consultation types:

- **Fixed price per slot**, e.g. "General consultation, 15 min, ₹500".
- **Price per minute**, e.g. "₹30/min, 10–30 min in 5-minute steps". The patient picks how long they need and pays in advance (prepaid minutes).

Slots are generated from the doctor's weekly hours, minus time off, existing bookings, the gap between consultations and the minimum notice. The database refuses overlapping bookings for the same doctor, so two patients can never get the same time. An unpaid booking holds its slot for 15 minutes.

## Google Meet setup (one account, a calendar per doctor)

You connect **your** Google account once. For each doctor the app creates a calendar in your account ("Dr X – Online consultations") and shares it read-only with the doctor, so it shows up in their own Google Calendar. Each booking creates an event on that calendar, invites the doctor and the patient (Google sends the emails), and attaches a Meet that is **open**: both can join directly, with nobody needed to let them in.

Only you ever sign in to Google, so the app doesn't need Google's verification review.

---

## Setup (about an hour)

### 1. Supabase
1. Create a project at supabase.com (Mumbai region is closest).
2. SQL editor → paste and run `supabase/migrations/20261205000000_init.sql`.
3. Authentication → Providers → Email: keep it on. Under **URL configuration** set Site URL to your app URL and add `https://YOUR-APP/auth/callback` to Redirect URLs.
4. Project settings → API: copy the URL, the `anon` key and the `service_role` key.
5. Authentication → Users → **Add user** with your email and a password. This is your admin login (your email must also be in `ADMIN_EMAILS`).

### 2. Google
1. console.cloud.google.com → new project → enable **Google Calendar API** and **Google Meet REST API**.
2. OAuth consent screen → External → fill in the app name and your email → **Publish app** (otherwise Google disconnects you after 7 days).
3. Credentials → Create credentials → OAuth client ID → Web application. Authorised redirect URI: `https://YOUR-APP/api/google/callback`.
4. Copy the client id and secret.

### 3. Razorpay
1. API keys (start with **test mode**).
2. Webhooks → URL `https://YOUR-APP/api/razorpay/webhook`, events `payment.authorized`, `payment.captured`, `order.paid` → copy the secret.
3. Payment capture → automatic.
4. Add each doctor's UPI ID or bank details on their page in the admin panel, so you know where to send their payouts.

### 4. Deploy to Vercel
1. Push this folder to a GitHub repo and import it into Vercel.
2. Add the environment variables from `.env.example`.
3. Deploy. `vercel.json` schedules the daily maintenance job; Vercel sends `CRON_SECRET` with it automatically.

### 5. First run
1. Open `/login`, sign in, then go to **Settings → Connect Google account**. You'll see Google's "unverified app" warning; click *Advanced → Go to app*.
2. **Doctors → Add doctor**: fill in the profile (the registration number is shown to patients, as India's telemedicine guidelines require), your commission and their UPI or bank details for payouts.
3. On the doctor's page: **Create calendar**, add a **consultation type**, set **weekly hours**, then **Send login invite**.
4. Open the doctor's booking link and make a test booking with Razorpay test card `4111 1111 1111 1111` or UPI `success@razorpay`.

## Local development

```bash
cp .env.example .env.local   # fill it in
npm install
npm run dev                  # http://localhost:3000
npm test                     # pricing, money and slot tests
```

For Google, also add `http://localhost:3000/api/google/callback` as a redirect URI. Razorpay webhooks can't reach localhost; the browser confirmation still works without them, or use a tunnel such as ngrok.

## Project map

| Path | What it is |
|---|---|
| `supabase/migrations/` | Database schema, double-booking guard, row-level security |
| `lib/slots.ts`, `lib/pricing.ts`, `lib/money.ts` | Slot generation, per-slot and per-minute pricing, commission split (unit tested) |
| `lib/booking.ts` | Holds, payment confirmation, Meet creation, transfers, cancellations, daily job |
| `lib/razorpay.ts`, `lib/google.ts` | Razorpay and Google integrations |
| `app/d/[slug]` | Doctor's public booking page |
| `app/b/[token]` | Patient's booking status page (private link) |
| `app/b/[token]/prescription` | Patient's prescription and its PDF (asks for the last 4 digits of their number) |
| `lib/prescription.ts` | What a prescription must contain and the sentences patients read (unit tested) |
| `app/admin` | Admin panel |
| `app/doctor` | Doctor panel |
| `app/api` | Slots, booking, payment verification, webhook, Google connect, cron |

## Security notes

- Every database table has row-level security on with no public policies. The browser never queries the database directly; all reads and writes go through the server, which checks who is asking first. Commission, payout and patient data are never exposed to the public API.
- Payments are confirmed only after checking Razorpay's signature **and** fetching the payment from Razorpay to compare the order and amount. The webhook is signature-checked and de-duplicated.
- Clinical notes and prescriptions are kept out of emails and calendar invites.
- A sent prescription is locked by the database. A correction is a new one that replaces it, and the old one is kept. Clinic staff can't open prescriptions from their login.
- The booking endpoint is rate-limited per IP and per email, and one contact can hold at most two unpaid slots per doctor. If bots become a problem, add a captcha such as Cloudflare Turnstile.
- Every money step (confirming a payment, transferring the doctor's share, releasing it, refunding) claims the booking row atomically, so the browser callback, the webhook and the daily job can never act twice. Before retrying, they check Razorpay for a transfer or refund that already went through.
- The daily job also reconciles: if a patient paid but both the browser callback and the webhook were missed, it finds the payment on the Razorpay order and confirms or refunds the booking.

## Cancellations

- **Doctor cancels:** the patient is always fully refunded, and the doctor's held share is pulled back.
- **Admin cancels:** the admin chooses whether to refund. Cancelling *without* a refund (for example, the patient didn't show up) keeps the doctor's share, which is released as normal.
- A payment that arrives for a booking that was already cancelled, or for a slot someone else took after the 15-minute hold expired, is refunded automatically.

## Known limits / next steps

- **Per-minute billing is prepaid.** Charging for the exact minutes used would need call-duration tracking: the Meet API offers participant session times, or an in-app video SDK.
- **No patient self-reschedule or cancel yet.** Patients reply to the invite; the admin or doctor cancels and refunds from the panel.
- **Email is via Google Calendar invites only.** For branded confirmation and receipt emails (and WhatsApp reminders), add a provider such as Resend or the WhatsApp Business API.
- **No GST invoices yet.** Your commission is taxable income, so talk to your CA about invoicing.
- Before going live: add a privacy policy, terms and refund policy (Razorpay requires them on the site), and review India's DPDP Act obligations for health data.
