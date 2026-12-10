# ConsultNow — open points

Things still to do before real patients and doctors use the platform.
Ask Claude "What are the open points?" to get this list. Last updated: 10 Dec 2026.

## Waiting on you (the owner)

- [ ] **Email for doctor invites and password resets.** Supabase's built-in email only reaches
      people on your Supabase team (2 emails an hour), so doctors won't receive invites yet.
      Fix: sign up with an email provider (e.g. Resend or Brevo), verify your domain, and enter its
      SMTP details in Supabase → Authentication → Emails → SMTP Settings.
      Until then: use "Create login with a temporary password" on the doctor's page.
- [ ] **Razorpay test keys.** Add `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in Vercel
      (consultnow-2sll → Settings → Environment Variables), then Redeploy. Pay won't open without them.
- [ ] **Razorpay webhook.** After the keys: add the webhook (URL and events are on Admin → Settings)
      and put its secret in `RAZORPAY_WEBHOOK_SECRET`.
- [ ] **Google connection (Meet links + calendars).** Done: Google Cloud project "Consult Now"
      (consult-now-517317) with Calendar + Meet APIs, consent screen, OAuth client "ConsultNow web",
      `GOOGLE_CLIENT_ID` in Vercel. Left: paste `GOOGLE_CLIENT_SECRET` into Vercel, redeploy,
      then Admin → Settings → Connect Google account.
- [ ] **Publish the Google app.** It's in Testing mode, so the Google connection expires every
      7 days (reconnect from Admin → Settings). To publish: add a home page, privacy policy and
      terms on your own domain in Google Cloud → Google Auth Platform → Branding, then Audience →
      Publish app. Only test users (yuvankfaujdar@gmail.com) can connect until then; add the
      ConsultNow Google account under Audience → Test users if it's a different address.
- [ ] **Delete the extra Google Cloud project "ConsultNow"** (created by mistake, empty).
- [ ] **Reduce the risk of the Razorpay key having no IP whitelist.** The test key was created
      without one because Vercel's servers don't have fixed IP addresses, so anyone holding both the
      key ID and secret could use them from anywhere (create orders, refunds). Options to decide on
      before the live key:
      1. Give the app fixed outgoing IPs: Vercel offers static IPs on paid plans (check current
         plan and price), or send Razorpay calls through a small server with a fixed IP. Then
         whitelist those IPs in Razorpay.
      2. Whatever you choose, also: keep the secret only in Vercel (marked Secret), turn on
         two-factor login for Razorpay, Vercel and GitHub, give as few people as possible access to
         those accounts, set up Razorpay email alerts, and rotate the key if anyone who had access leaves.
- [ ] **Live payments: get the ConsultNow site approved in Razorpay.** Your approved site is
      ultraflex.in. Add the ConsultNow site (needs the policy pages below), then create live keys
      and a live webhook and swap them into Vercel.
- [ ] **Buy your own domain** (e.g. consultnow.in) and connect it to Vercel. Needed for Razorpay
      website approval, for publishing the Google app, and for sending email from your own address.
- [ ] **Ask Razorpay support about the business category.** Your account is verified for UltraFlex;
      ask whether online medical consultations can run under it or need separate business details.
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

- [x] "Create login with a temporary password" for doctors (no email needed). Done 10 Dec.
- [x] Clinic staff (added by the doctor or admin) and admin team members. Done 11 Dec.
- [ ] Once email is live: "Send invite by email" for staff and team members instead of a temporary password.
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
