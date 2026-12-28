import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.https://vdzguljdeprkxhyutjav.supabase.co;
const key = process.env.sb_publishable_7wPWxyDLSb1qtzTj4h293A_5jvy2UQx;

/** null when Supabase is not configured: the site still works, accounts and reviews are switched off. */
export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null;
