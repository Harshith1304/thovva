"use client";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "./supabase";

export function useUser() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => { setUser(data.user); setLoading(false); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => setUser(session?.user ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);
  return { user, loading, configured: Boolean(supabase) };
}

export const displayName = (u: User) => (u.user_metadata?.display_name as string) || (u.email ? u.email.split("@")[0] : "Resident");

export function useIsAdmin(user: User | null) {
  const [admin, setAdmin] = useState(false);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    if (!supabase || !user) { setAdmin(false); setChecked(Boolean(supabase) ? !user : true); return; }
    supabase.from("admins").select("user_id").eq("user_id", user.id).maybeSingle().then(({ data }) => { setAdmin(Boolean(data)); setChecked(true); });
  }, [user]);
  return { admin, checked };
}
