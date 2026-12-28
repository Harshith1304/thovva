"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useUser, useIsAdmin } from "@/lib/useUser";
import { supabase } from "@/lib/supabase";
import { IconBookmark, IconCompass, IconHome, IconMoon, IconPlus, IconShield, IconSun, IconUser } from "./Icons";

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
    <>
      <header className="site-header">
        <div className="inner">
          <Link href="/" className="brand" aria-label="Thovva home">
            <span className="brand-mark" aria-hidden="true">
              <span className="te" style={{ fontSize: "0.95rem", fontWeight: 800, lineHeight: 1 }}>తొ</span>
            </span>
            <b>Thovva</b>
            <span className="te" lang="te">తొవ్వ</span>
          </Link>

          <nav className="nav" aria-label="Main">
            <Link href="/search" aria-current={cur("/search")}><IconCompass size={16} /> Explore</Link>
            <Link href="/add" aria-current={cur("/add")}><IconPlus size={16} /> Add place</Link>
            {admin && (
              <Link href="/admin" className="nav-admin" aria-current={cur("/admin")}>
                <IconShield size={16} /> Admin
              </Link>
            )}
            <span className="nav-divider" aria-hidden="true" />
            {user ? (
              <>
                <Link href="/me" aria-current={cur("/me")}><IconBookmark size={16} /> Saved</Link>
                <button className="icon-btn" onClick={() => supabase?.auth.signOut()}>Sign out</button>
              </>
            ) : (
              <Link href="/login" aria-current={cur("/login")}><IconUser size={16} /> Sign in</Link>
            )}
            <button
              className="icon-btn round"
              onClick={flip}
              aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
              title={dark ? "Light theme" : "Dark theme"}
            >
              {dark ? <IconSun size={16} /> : <IconMoon size={16} />}
            </button>
          </nav>

          <button
            className="icon-btn round"
            style={{ display: "none" }}
            id="mob-theme-hidden"
            aria-hidden="true"
            onClick={flip}
          />
        </div>
      </header>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        <Link href="/" aria-current={cur("/")}><IconHome size={20} /><span>Home</span></Link>
        <Link href="/search" aria-current={cur("/search")}><IconCompass size={20} /><span>Explore</span></Link>
        <Link href="/add" aria-current={cur("/add")}><IconPlus size={20} /><span>Add</span></Link>
        {admin ? (
          <Link href="/admin" aria-current={cur("/admin")}><IconShield size={20} /><span>Admin</span></Link>
        ) : (
          <Link href={user ? "/me" : "/login"} aria-current={cur(user ? "/me" : "/login")}>
            {user ? <IconBookmark size={20} /> : <IconUser size={20} />}
            <span>{user ? "Saved" : "Sign in"}</span>
          </Link>
        )}
      </nav>
    </>
  );
}
