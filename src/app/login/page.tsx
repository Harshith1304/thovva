"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

function Form() {
  const router = useRouter();
  const next = useSearchParams().get("next") || "/me";
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<{ text: string; kind: "ok" | "err" | "info" } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true); setMsg(null);
    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setMsg({ text: "Wrong email or password.", kind: "err" });
      else router.push(next);
    } else {
      const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { display_name: name.trim() || email.split("@")[0] } } });
      if (error) setMsg({ text: error.message, kind: "err" });
      else if (data.session) router.push(next);
      else setMsg({ text: "Check your email and open the confirmation link, then sign in.", kind: "ok" });
    }
    setBusy(false);
  }

  if (!supabase) return <p className="msg info">Accounts are not switched on yet. Add the Supabase keys to .env.local and restart.</p>;
  return (
    <form className="card form" onSubmit={submit}>
      <div className="segmented">
        <button type="button" className={mode === "in" ? "active" : ""} onClick={() => setMode("in")}>Sign in</button>
        <button type="button" className={mode === "up" ? "active" : ""} onClick={() => setMode("up")}>Create account</button>
      </div>
      {mode === "up" && (
        <div className="field">
          <label htmlFor="n">Name shown on reviews</label>
          <input id="n" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" />
        </div>
      )}
      <div className="field">
        <label htmlFor="e">Email</label>
        <input id="e" type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
      </div>
      <div className="field">
        <label htmlFor="p">Password</label>
        <input id="p" type="password" required minLength={8} className="input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "in" ? "current-password" : "new-password"} />
        <small>At least 8 characters.</small>
      </div>
      <button className="btn primary" disabled={busy}>{mode === "in" ? "Sign in" : "Create account"}</button>
      {msg && <p className={`msg ${msg.kind}`} role="status">{msg.text}</p>}
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="section" style={{ maxWidth: 460, margin: "0 auto" }}>
      <h1 className="section-title" style={{ marginBottom: "0.4rem" }}>Welcome to Thovva</h1>
      <p className="muted" style={{ marginBottom: "1.2rem" }}>
        Sign in to save places, verify hours, write reviews, and track your edit requests.
      </p>
      <Suspense fallback={null}><Form /></Suspense>
    </div>
  );
}
