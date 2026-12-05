import "server-only";
import { google, type calendar_v3 } from "googleapis";
import { env } from "@/lib/env";
import { getSetting, setSetting } from "@/lib/settings";

/**
 * One Google account (the platform owner's) is connected once. For each doctor the
 * platform creates a separate calendar in that account and shares it with the doctor.
 * Every booking becomes an event on the doctor's calendar with an "open" Google Meet,
 * so the doctor and patient can join without anyone admitting them.
 */
export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/calendar",
  "https://www.googleapis.com/auth/meetings.space.created",
];

type GoogleSetting = { refresh_token: string; email: string; connected_at: string };

function oauth() {
  return new google.auth.OAuth2(env.googleClientId(), env.googleClientSecret(), `${env.appUrl()}/api/google/callback`);
}

export function googleAuthUrl(state: string) {
  return oauth().generateAuthUrl({
    access_type: "offline",
    prompt: "consent", // always return a refresh token
    scope: GOOGLE_SCOPES,
    state,
    include_granted_scopes: true,
  });
}

export async function completeGoogleConnect(code: string) {
  const client = oauth();
  const { tokens } = await client.getToken(code);
  if (!tokens.refresh_token) throw new Error("Google did not return a refresh token. Remove the app's access at myaccount.google.com/permissions and connect again.");
  client.setCredentials(tokens);
  const info = await google.oauth2({ version: "v2", auth: client }).userinfo.get();
  const value: GoogleSetting = {
    refresh_token: tokens.refresh_token,
    email: info.data.email ?? "",
    connected_at: new Date().toISOString(),
  };
  await setSetting("google", value);
  return value;
}

export async function googleConnection() {
  const s = await getSetting<GoogleSetting>("google");
  return s ? { email: s.email, connectedAt: s.connected_at } : null;
}

export async function disconnectGoogle() {
  await setSetting("google", null);
}

async function authed() {
  const s = await getSetting<GoogleSetting>("google");
  if (!s?.refresh_token) throw new Error("Google is not connected. Connect it in Admin → Settings.");
  const client = oauth();
  client.setCredentials({ refresh_token: s.refresh_token });
  return client;
}

async function calendar() {
  return google.calendar({ version: "v3", auth: await authed() });
}

export async function createDoctorCalendar(doctor: { full_name: string; email: string; timezone: string }) {
  const cal = await calendar();
  const created = await cal.calendars.insert({
    requestBody: {
      summary: `${doctor.full_name} – Online consultations`,
      description: `Consultations booked through ${env.platformName()}.`,
      timeZone: doctor.timezone,
    },
  });
  const calendarId = created.data.id!;
  await shareCalendar(calendarId, doctor.email);
  return calendarId;
}

/** Lets the doctor see the calendar in their own Google Calendar (read-only). */
export async function shareCalendar(calendarId: string, email: string) {
  const cal = await calendar();
  await cal.acl.insert({
    calendarId,
    sendNotifications: true,
    requestBody: { role: "reader", scope: { type: "user", value: email } },
  });
}

/** Meet space anyone with the link can join without knocking. */
async function createOpenMeetSpace() {
  const client = await authed();
  const { token } = await client.getAccessToken();
  const res = await fetch("https://meet.googleapis.com/v2/spaces", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ config: { accessType: "OPEN", entryPointAccess: "ALL" } }),
  });
  if (!res.ok) throw new Error(`Could not create Google Meet (${res.status}): ${await res.text()}`);
  return (await res.json()) as { name: string; meetingUri: string; meetingCode: string };
}

export type ConsultEventInput = {
  calendarId: string;
  bookingId: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  doctor: { full_name: string; email: string };
  patient: { full_name: string; email: string };
  typeName: string;
  statusUrl: string;
};

export async function createConsultEvent(i: ConsultEventInput) {
  const cal = await calendar();
  const space = await createOpenMeetSpace();
  const description = [
    `${i.typeName} with ${i.doctor.full_name}`,
    `Patient: ${i.patient.full_name}`,
    ``,
    `Join the video call: ${space.meetingUri}`,
    `Booking details: ${i.statusUrl}`,
    ``,
    `Please join from a quiet, private place. This is not for emergencies — in an emergency call 112.`,
  ].join("\n");

  const base: calendar_v3.Schema$Event = {
    summary: `Online consultation: ${i.patient.full_name} with ${i.doctor.full_name}`,
    description,
    location: space.meetingUri,
    start: { dateTime: i.startsAt, timeZone: i.timezone },
    end: { dateTime: i.endsAt, timeZone: i.timezone },
    attendees: [
      { email: i.doctor.email, displayName: i.doctor.full_name },
      { email: i.patient.email, displayName: i.patient.full_name },
    ],
    guestsCanSeeOtherGuests: false,
    guestsCanInviteOthers: false,
    guestsCanModify: false,
    reminders: { useDefault: false, overrides: [{ method: "email", minutes: 60 }, { method: "popup", minutes: 10 }] },
    extendedProperties: { private: { bookingId: i.bookingId } },
  };

  let event;
  try {
    event = await cal.events.insert({
      calendarId: i.calendarId,
      sendUpdates: "all",
      conferenceDataVersion: 1,
      requestBody: {
        ...base,
        conferenceData: {
          conferenceId: space.meetingCode,
          conferenceSolution: { key: { type: "hangoutsMeet" } },
          entryPoints: [{ entryPointType: "video", uri: space.meetingUri, label: space.meetingUri.replace("https://", "") }],
        },
      },
    });
  } catch {
    // Fallback: the Meet link is still in the location and description of the invite.
    event = await cal.events.insert({ calendarId: i.calendarId, sendUpdates: "all", requestBody: base });
  }
  return { eventId: event.data.id!, meetLink: space.meetingUri };
}

/** Finds an event already created for a booking (so a retry never sends a second invite). */
export async function findConsultEvent(calendarId: string, bookingId: string) {
  const cal = await calendar();
  const res = await cal.events.list({
    calendarId,
    privateExtendedProperty: [`bookingId=${bookingId}`],
    showDeleted: false,
    maxResults: 1,
  });
  const ev = res.data.items?.[0];
  if (!ev?.id) return null;
  const meetLink =
    ev.conferenceData?.entryPoints?.find((e) => e.entryPointType === "video")?.uri ??
    ev.hangoutLink ??
    (ev.location?.startsWith("https://meet.google.com/") ? ev.location : null);
  return { eventId: ev.id, meetLink: meetLink ?? null };
}

export async function cancelConsultEvent(calendarId: string, eventId: string) {
  const cal = await calendar();
  await cal.events.delete({ calendarId, eventId, sendUpdates: "all" });
}
