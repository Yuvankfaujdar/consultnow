import { unlock } from "@/lib/prescriptions";

/**
 * A plain form post with a redirect. As a server action that sets a cookie, this sometimes left
 * the patient on "Opening…" although the digits were right.
 */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const page = `/b/${encodeURIComponent(token)}/prescription`;
  let error: string | null;
  try {
    error = await unlock(token, String((await req.formData()).get("digits") ?? "").trim());
  } catch (e) {
    console.error("prescription unlock failed", (e as Error).message);
    error = "failed";
  }
  return new Response(null, { status: 303, headers: { Location: error ? `${page}?error=${error}` : page } });
}
