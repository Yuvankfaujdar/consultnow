# ConsultNow — open points

Things still to do before real patients and doctors use the platform.
Ask Claude "What are the open points?" to get this list. Last updated: 10 Dec 2026.

## Waiting on you (the owner)

- [ ] **Email for doctor invites and password resets.** Supabase's built-in email only reaches
      people on your Supabase team (2 emails an hour), so doctors won't receive invites yet.
      Fix: sign up with an email provider (e.g. Resend or Brevo), verify your domain, and enter its
      SMTP details in Supabase → Authentication → Emails → SMTP Settings.
      Until then: test with your own email, or ask Claude for a "temporary password" login option.
- [ ] **Razorpay test keys.** Add `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in Vercel
      (consultnow-2sll → Settings → Environment Variables), then Redeploy. Pay won't open without them.
- [ ] **Razorpay webhook.** After the keys: add the webhook (URL and events are on Admin → Settings)
      and put its secret in `RAZORPAY_WEBHOOK_SECRET`.
- [ ] **Google connection (Meet links + calendars).** Follow "One-time Google Cloud setup" on
      Admin → Settings, add `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` in Vercel, redeploy,
      then click Connect Google account. Use the ConsultNow Google account that will own the
      doctors' calendars.
- [ ] **Website policies for Razorpay approval.** Terms, privacy, refund/cancellation and contact pages.
      Send Claude your business name, address and support email and they'll be added.
- [ ] **Legal / tax structure.** Collecting patients' money and paying doctors may count as payment
      aggregation under RBI rules. Confirm with your CA (marketplace vs. selling consultations as your
      own service; GST and TDS).
- [ ] **Change your ConsultNow admin password** (it was shared in a chat).
- [ ] **Turn on two-factor login in Vercel** (Vercel is prompting for it).
- [ ] **Delete the duplicate Vercel project `consultnow`.** The live one is `consultnow-2sll`.
- [ ] **Decide whether the GitHub repo should be private** (it's public now; it holds no secrets).

## Product follow-ups (Claude can build)

- [ ] Optional "create login with temporary password" for doctors (no email needed).
- [ ] Optionally send the login invite automatically when a doctor is added.
- [ ] Branded confirmation/receipt emails and WhatsApp reminders (needs an email/WhatsApp provider).
- [ ] Patients rescheduling or cancelling themselves (today: admin or doctor cancels and refunds).
- [ ] Doctor's personal Google Calendar busy times are not checked; doctors add Time off instead.
      Reading them automatically needs Google's app review (weeks).
- [ ] Per-minute consultations are prepaid by chosen duration, not metered.
- [ ] GST invoices for your commission.

## Limits to keep in mind

- Google Calendar: don't create more than about 60 calendars in a short period (a few hours'
  cool-down if you do), and don't share with ~750 people in a short period. There's no published
  cap on the total number of calendars. With many doctors, add them in batches.
- Every booking sends calendar invites to patients from the ConsultNow Google account. Google
  limits invitations to outside guests (the exact number isn't published). At high volume, a
  Google Workspace account gets higher limits than a free Gmail account.
