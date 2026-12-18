"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { checkoutCopy } from "@rish/core/checkout/copy";
import type { Locale } from "@rish/core/i18n";

export function PaymentActions({ orderId, locale, available, allowResume }: { orderId: string; locale: Locale; available: boolean; allowResume: boolean }) {
  const c = checkoutCopy[locale];
  const router = useRouter();
  const [busy, setBusy] = useState<"start" | "status" | null>(null);
  const [failed, setFailed] = useState(false);
  async function request(action: "start" | "status") {
    if (busy) return;
    setBusy(action);
    setFailed(false);
    try {
      const response = await fetch(`/api/payments/sslcommerz/${action}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId })
      });
      if (!response.ok) throw new Error("Payment request failed");
      const result = await response.json();
      if (action === "start" && result.url) { window.location.assign(result.url); return; }
      router.refresh();
    } catch { setFailed(true); router.refresh(); }
    finally { setBusy(null); }
  }
  return <>
    {!available ? <p className="cart-muted">{c.sandboxUnavailable}</p> : <div className="checkout-actions payment-actions">
      {allowResume && <button className="cart-button cart-primary" type="button" disabled={!!busy} onClick={() => void request("start")}>{busy === "start" ? c.openingPayment : c.resumePayment}</button>}
      <button className="cart-button" type="button" disabled={!!busy} onClick={() => void request("status")}>{busy === "status" ? c.checkingPayment : c.checkPayment}</button>
    </div>}
    {failed && <p className="cart-error" role="alert">{c.retry}</p>}
  </>;
}
