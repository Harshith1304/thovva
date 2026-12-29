import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** null when Supabase is not configured: the site still works, accounts and reviews are switched off. */
export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key) : null;
