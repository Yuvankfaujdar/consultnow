"use client";

import { useEffect } from "react";
import { identify, track } from "@/lib/track";

/** Ties the browser to the signed-in user on admin and doctor pages. */
export function IdentifyUser({ id, userType, doctorId }: { id: string; userType: "admin" | "doctor" | "staff"; doctorId?: string }) {
  useEffect(() => {
    identify(id, { user_type: userType, ...(doctorId ? { doctor_id: doctorId } : {}) });
  }, [id, userType, doctorId]);
  return null;
}

/** Records the confirmation page, and again when its status changes. */
export function TrackBookingStatus({ status }: { status: string }) {
  useEffect(() => track("Booking Status Viewed", { status }), [status]);
  return null;
}

export function VideoCallLink(props: React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a {...props} onClick={() => track("Video Call Clicked")} />;
}
