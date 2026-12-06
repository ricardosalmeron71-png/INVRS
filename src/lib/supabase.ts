"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Public values: the publishable key only allows what the database's row-level security permits
// (each signed-in user can read and write only their own rows).
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://likyehpzkinuouvgkbui.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable__Uynj-ZCwJccCVU1xGIsyQ_8blhljag";

let client: SupabaseClient | null = null;
export function supabase() {
  if (!client) client = createClient(SUPABASE_URL, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  return client;
}

export const STATE_TABLE = "invrs_user_state";
