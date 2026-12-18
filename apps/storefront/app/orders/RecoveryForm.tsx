"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Locale } from "@rish/core/i18n";
import { fulfillmentCopy } from "@rish/core/fulfillment/copy";

const recoveryKey = "rish-order-recovery";
function clearRecovery() {
  try { sessionStorage.removeItem(recoveryKey); } catch { /* Storage may be disabled. */ }
}
export function RecoveryForm({ locale }: { locale: Locale }) {
  const c = fulfillmentCopy[locale];
  const router = useRouter();
  const [orderId, setOrderId] = useState("");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [developmentCode, setDevelopmentCode] = useState("");
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(recoveryKey) ?? "null");
      if (saved && typeof saved.orderId === "string" && typeof saved.email === "string" && typeof saved.token === "string" && saved.expiresAt > Date.now()) {
        // Restore an in-progress challenge in this tab. Email codes are never saved.
        requestAnimationFrame(() => {
          setOrderId(saved.orderId);
          setEmail(saved.email);
          setToken(saved.token);
        });
      } else clearRecovery();
    } catch { clearRecovery(); }
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(false);
    setPending(true);
    try {
      const input = token ? { action: "verify", orderId, token, code: data.get("code") } : { action: "send", orderId, email };
      const response = await fetch("/api/orders/recover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
      const result = await response.json();
      if (!response.ok) { setError(true); return; }
      if (result.orderId) { clearRecovery(); router.push("/checkout/orders/" + result.orderId); }
      else {
        setToken(result.token);
        setDevelopmentCode(result.developmentCode ?? "");
        try { sessionStorage.setItem(recoveryKey, JSON.stringify({ orderId, email, token: result.token, expiresAt: Date.now() + 10 * 60_000 })); }
        catch { /* Storage may be disabled. */ }
      }
    } catch { setError(true); }
    finally { setPending(false); }
  }
  return <section className="fulfillment-recovery"><h2>{c.recover}</h2><p>{c.recoveryHelp}</p>
    <form onSubmit={submit} className="fulfillment-form">
      <label>{c.orderId}<input value={orderId} onChange={event => setOrderId(event.target.value.trim())} required maxLength={36} readOnly={!!token} /></label>
      <label>{c.email}<input value={email} onChange={event => setEmail(event.target.value)} type="email" autoComplete="email" required readOnly={!!token} /></label>
      {token && <><p role="status">{c.sent}</p>
        {developmentCode && <output aria-label="Development fixture code">{developmentCode}</output>}
        <label>{c.code}<input name="code" autoComplete="one-time-code" inputMode="numeric" maxLength={6} required /></label></>}
      <button type="submit" className="fulfillment-button" disabled={pending}>{pending ? c.saving : token ? c.verify : c.send}</button>
      {token && <button type="button" className="fulfillment-button secondary" onClick={() => { clearRecovery(); setToken(""); setError(false); setDevelopmentCode(""); }} disabled={pending}>{c.send}</button>}
      {error && <p role="alert" className="fulfillment-error">{c.recoveryError}</p>}
    </form>
  </section>;
}
