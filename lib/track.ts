"use client";

import type { Mixpanel } from "mixpanel-browser";

/**
 * Browser-side Mixpanel events. Loaded separately so it never delays a page, and does
 * nothing without NEXT_PUBLIC_MIXPANEL_TOKEN. Same rule as lib/analytics.ts: no patient
 * details and nothing about their health.
 */

type Props = Record<string, string | number | boolean | null | undefined>;

const TOKEN = process.env.NEXT_PUBLIC_MIXPANEL_TOKEN?.trim();
const HOST = process.env.NEXT_PUBLIC_MIXPANEL_API_HOST?.trim() || "https://api.mixpanel.com";

let loading: Promise<Mixpanel | null> | null = null;

function load() {
  if (!TOKEN || typeof window === "undefined") return Promise.resolve(null);
  return (loading ??= import("mixpanel-browser/dist/mixpanel-core.cjs.js")
    .then((m) => {
      const mp = m.default as unknown as Mixpanel;
      mp.init(TOKEN, {
        api_host: HOST,
        persistence: "localStorage",
        ip: false,
        autocapture: false,
        track_pageview: false,
        record_sessions_percent: 0,
        // Addresses can hold a patient's private booking link (/b/…).
        save_referrer: false,
        property_blacklist: ["$current_url", "$referrer", "$initial_referrer"],
      });
      return mp;
    })
    .catch(() => null));
}

const run = (fn: (mp: Mixpanel) => void) =>
  void load().then((mp) => {
    try {
      if (mp) fn(mp);
    } catch {
      // Analytics must never get in the user's way.
    }
  });

export function track(name: string, props: Props = {}) {
  run((mp) => mp.track(name, props));
}

/** Ties this browser to a signed-in doctor, staff member or admin. */
export function identify(userId: string, profile?: Props) {
  run((mp) => {
    const current = mp.get_property("$user_id");
    if (current !== userId) {
      // Don't mix this person with whoever used the browser before.
      mp.reset();
      mp.identify(userId);
    }
    if (profile) mp.people.set(profile);
  });
}

/** After signing out, later visits from this browser are anonymous again. */
export function forgetUser() {
  run((mp) => {
    if (mp.get_property("$user_id")) mp.reset();
  });
}

/** This visitor's anonymous id, or undefined if it isn't ready quickly, they opted out or they're signed in. */
export async function anonymousId(): Promise<string | undefined> {
  const mp = await Promise.race([load(), new Promise<null>((r) => setTimeout(() => r(null), 800))]);
  try {
    if (!mp || mp.has_opted_out_tracking() || mp.get_property("$user_id")) return undefined;
    const id = mp.get_property("$device_id");
    return typeof id === "string" ? id : undefined;
  } catch {
    return undefined;
  }
}

/** Razorpay's own short code for a failed attempt, e.g. "payment_cancelled". */
export function paymentErrorCode(r: unknown) {
  const e = (r as { error?: { reason?: string; code?: string } } | null)?.error;
  return e?.reason ?? e?.code ?? "unknown";
}
