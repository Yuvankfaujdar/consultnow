import "server-only";
import { db, must } from "@/lib/supabase/admin";

export async function getSetting<T>(key: string): Promise<T | null> {
  const row = must(await db().from("app_settings").select("value").eq("key", key).maybeSingle());
  return (row?.value as T) ?? null;
}

export async function setSetting(key: string, value: unknown) {
  if (value === null) {
    must(await db().from("app_settings").delete().eq("key", key));
    return;
  }
  must(await db().from("app_settings").upsert({ key, value, updated_at: new Date().toISOString() }));
}
