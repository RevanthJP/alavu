// Server-only. Supabase when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set; in-memory otherwise (dev only).
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import type { CheckIn } from "./types";

const WINDOW_MS = 30 * 60 * 1000;
let sb: SupabaseClient | null | undefined;
function supabase() {
  if (sb === undefined) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    sb = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
  }
  return sb;
}
export const checkinBackend = () => (supabase() ? "supabase" : "memory");

type Row = CheckIn & { shop: string; consumed: boolean };
const mem: Row[] = [];

export async function addCheckin(shop: string, name: string, phone: string, consent: boolean): Promise<void> {
  const db = supabase();
  if (db) {
    const { error } = await db.from("checkins").insert({ shop, name, phone, consent });
    if (error) throw new Error(error.message);
    return;
  }
  mem.push({ id: crypto.randomUUID(), shop, name, phone, consent, at: new Date().toISOString(), consumed: false });
}

export async function listCheckins(shop: string): Promise<CheckIn[]> {
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  const db = supabase();
  if (db) {
    const { data, error } = await db
      .from("checkins")
      .select("id,name,phone,consent,created_at")
      .eq("shop", shop)
      .eq("consumed", false)
      .gte("created_at", since)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => ({ id: r.id, name: r.name, phone: r.phone, consent: r.consent, at: r.created_at }));
  }
  return mem
    .filter((r) => r.shop === shop && !r.consumed && r.at >= since)
    .reverse()
    .map(({ id, name, phone, consent, at }) => ({ id, name, phone, consent, at }));
}

export async function consumeCheckin(shop: string, id: string): Promise<void> {
  const db = supabase();
  if (db) {
    const { error } = await db.from("checkins").update({ consumed: true }).eq("shop", shop).eq("id", id);
    if (error) throw new Error(error.message);
    return;
  }
  const r = mem.find((x) => x.shop === shop && x.id === id);
  if (r) r.consumed = true;
}
