"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useUser, useIsAdmin } from "@/lib/useUser";
import { supabase } from "@/lib/supabase";

export default function Header() {
  const path = usePathname();
  const { user } = useUser();
  const { admin } = useIsAdmin(user);
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const t = document.documentElement.dataset.theme;
    setDark(t ? t === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches);
  }, []);
  const flip = () => {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("thovva-theme", next); } catch {}
    setDark(!dark);
  };
  const cur = (p: string) => (path === p ? "page" : undefined);
  return (
    <header className="site-header">
      <Link href="/" className="brand" aria-label="Thovva home"><b>Thovva</b><span className="te" lang="te">తొవ్వ</span></Link>
      <nav className="nav" aria-label="Main">
        <Link href="/search" aria-current={cur("/search")}>Explore</Link>
        <Link href="/add" aria-current={cur("/add")}>Add a place</Link>
        {admin && <Link href="/admin" aria-current={cur("/admin")}>Admin</Link>}
        {user ? (
          <>
            <Link href="/me" aria-current={cur("/me")}>Saved and visited</Link>
            <button className="icon-btn" onClick={() => supabase?.auth.signOut()}>Sign out</button>
          </>
        ) : (
          <Link href="/login" aria-current={cur("/login")}>Sign in</Link>
        )}
        <button className="icon-btn" onClick={flip} aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}>{dark ? "Light" : "Dark"}</button>
      </nav>
    </header>
  );
}
