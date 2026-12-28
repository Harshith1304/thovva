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
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true); setMsg(null);
    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setMsg({ text: "Wrong email or password.", err: true }); else router.push(next);
    } else {
      const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { display_name: name.trim() || email.split("@")[0] } } });
      if (error) setMsg({ text: error.message, err: true });
      else if (data.session) router.push(next);
      else setMsg({ text: "Check your email and open the confirmation link, then sign in." });
    }
    setBusy(false);
  }

  if (!supabase) return <p className="msg">Accounts are not switched on yet. Add the Supabase keys to .env.local and restart.</p>;
  return (
    <form className="form" onSubmit={submit}>
      {mode === "up" && <div className="field"><label htmlFor="n">Name shown on reviews</label><input id="n" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" /></div>}
      <div className="field"><label htmlFor="e">Email</label><input id="e" type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></div>
      <div className="field"><label htmlFor="p">Password</label><input id="p" type="password" required minLength={8} className="input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "in" ? "current-password" : "new-password"} /><small>At least 8 characters.</small></div>
      <div className="actions" style={{ margin: 0 }}>
        <button className="btn" disabled={busy}>{mode === "in" ? "Sign in" : "Create account"}</button>
        <button type="button" className="btn quiet" onClick={() => setMode(mode === "in" ? "up" : "in")}>{mode === "in" ? "I need an account" : "I already have an account"}</button>
      </div>
      {msg && <p className={`msg${msg.err ? " err" : ""}`} role="status">{msg.text}</p>}
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="section">
      <h1 className="section-title">Sign in</h1>
      <p className="muted" style={{ marginBottom: "1.2rem", maxWidth: "46ch" }}>An account lets you write reviews, vote, save places and mark where you have been.</p>
      <Suspense fallback={null}><Form /></Suspense>
    </div>
  );
}
