"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { Locale } from "@rish/core/i18n";

import { deletionCopy } from "./deletion-copy";

export function DeleteAccount({ locale }: { locale: Locale }) {
  const c = deletionCopy[locale], router = useRouter();
  const [confirm, setConfirm] = useState(false), [pending, setPending] = useState(false), [error, setError] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirm || pending) return;
    setPending(true); setError(false);
    try {
      const response = await fetch("/api/auth/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: true }) });
      if (!response.ok) throw new Error("Deletion failed");
      try { sessionStorage.clear(); } catch { /* Storage may be disabled. */ }
      router.replace("/sign-in?deleted=1"); router.refresh();
    } catch { setError(true); setPending(false); }
  }
  return <details className="account-delete"><summary>{c.title}</summary><p>{c.notice}</p>
    <form onSubmit={submit} aria-busy={pending || undefined}><label><input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)} disabled={pending} required />{c.confirm}</label>
      <button type="submit" disabled={!confirm || pending}>{pending ? c.pending : c.action}</button>{error && <p role="alert">{c.error}</p>}
    </form></details>;
}
