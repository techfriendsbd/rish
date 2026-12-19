"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { formatTaka, type Locale } from "@rish/core/i18n";
import { marketplaceCopy } from "./MarketplaceCopy";

export function MarketplaceForm({ locale, endpoint, editable, payload, children, onSaved }: {
  locale: Locale; endpoint: "settings" | "campaigns"; editable: boolean;
  payload: () => Record<string, unknown>; children: ReactNode; onSaved?: (data: { id: string }) => void;
}) {
  const c = marketplaceCopy[locale], router = useRouter();
  const [reason, setReason] = useState(""), [pending, setPending] = useState(false), [feedback, setFeedback] = useState<string>();
  const [failed, setFailed] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editable || pending) return;
    setPending(true); setFeedback(undefined);
    try {
      const response = await fetch(`/backoffice/api/${endpoint}`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload(), reason }) });
      const data = await response.json();
      if (!response.ok) {
        setFailed(true); setFeedback(data.error === "invalid" ? c.invalid : data.error === "conflict" ? c.conflict : data.error === "forbidden" ? c.forbidden : c.unavailable);
      } else {
        setFailed(false); setFeedback(c.saved); setReason(""); onSaved?.(data); router.refresh();
      }
    } catch { setFailed(true); setFeedback(c.unavailable); }
    finally { setPending(false); }
  }
  return <form onSubmit={submit} className="market-form"><fieldset disabled={!editable || pending}>
    {children}
    {editable && <div className="market-save"><label>{c.reason}<textarea value={reason} onChange={e => setReason(e.target.value)} required maxLength={500} rows={2} /></label>
      <button className="bo-button" disabled={pending}>{pending ? c.saving : c.save}</button></div>}
  </fieldset>{!editable && <p className="bo-muted">{c.readOnly}</p>}
    {feedback && <p role={failed ? "alert" : "status"} className={failed ? "market-error" : "bo-feedback"}>{feedback}</p>}
  </form>;
}

export function NumberField({ label, value, change, max, locale, money = false, step = 1 }: {
  label: string; value: number; change: (value: number) => void; max: number; locale: Locale; money?: boolean; step?: number;
}) {
  return <label>{label}<input aria-label={label} type="number" required min={0} max={max} step={step} value={Number.isFinite(value) ? value : ""} onChange={e => change(e.target.valueAsNumber)} />
    {money && Number.isSafeInteger(value) && <small className="bo-muted">{formatTaka(value, locale)}</small>}</label>;
}
