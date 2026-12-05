import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireAdmin } from "@/lib/auth";
import { completeGoogleConnect } from "@/lib/google";
import { env } from "@/lib/env";

export async function GET(req: Request) {
  await requireAdmin();
  const u = new URL(req.url);
  const store = await cookies();
  const expected = store.get("g_state")?.value;
  store.delete("g_state");
  const back = (msg: string) => NextResponse.redirect(`${env.appUrl()}/admin/settings?google=${encodeURIComponent(msg)}`);
  if (!expected || u.searchParams.get("state") !== expected) return back("State mismatch, please try again");
  const code = u.searchParams.get("code");
  if (!code) return back(u.searchParams.get("error") ?? "Google did not return a code");
  try {
    await completeGoogleConnect(code);
    return back("connected");
  } catch (e) {
    return back((e as Error).message);
  }
}
