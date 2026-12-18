"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Locale } from "@rish/core/i18n";
import { vendorCopy } from "@rish/core/vendor/copy";
import type { Review, VendorErrorCode } from "@rish/core/vendor/contracts";

export function ReviewForm({ locale, id, submission, canDecide }: {
  locale: Locale; id: string; submission: number; canDecide: boolean;
}) {
  const copy = vendorCopy[locale];
  const router = useRouter();
  const [action, setAction] = useState<Review["action"]>("note");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<VendorErrorCode | null>(null);
  const [feedback, setFeedback] = useState<"saved" | "notificationFailed" | null>(null);
  return <form className="vendor-form vendor-review-form" noValidate onSubmit={async event => {
    event.preventDefault();
    if (busy) return;
    if (!reason.trim()) { setError("invalid"); document.getElementById("review-reason")?.focus(); return; }
    setBusy(true); setError(null); setFeedback(null);
    try {
      const response = await fetch("/backoffice/api/applications/" + id, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason, submission })
      });
      const result = await response.json();
      if (!response.ok) { setError(result.error); if (result.error === "invalid") document.getElementById("review-reason")?.focus(); return; }
      setFeedback(result.notified === false ? "notificationFailed" : "saved");
      setReason(""); setAction("note"); router.refresh();
    } catch { setError("unavailable"); }
    finally { setBusy(false); }
  }}>
    <div className="vendor-field">
      <label htmlFor="review-action">{copy.action}</label>
      <select id="review-action" value={action} disabled={busy} onChange={event => setAction(event.target.value as Review["action"])}>
        <option value="note">{copy.note}</option>
        {canDecide && <><option value="corrections">{copy.request}</option>
          <option value="accepted">{copy.accept}</option><option value="declined">{copy.decline}</option></>}
      </select>
    </div>
    <div className="vendor-field">
      <label htmlFor="review-reason">{action === "note" ? copy.reviewNote : copy.reason}</label>
      <textarea id="review-reason" required maxLength={2000} rows={5} value={reason}
        disabled={busy} aria-invalid={error === "invalid" || undefined} aria-describedby="review-help" onChange={event => setReason(event.target.value)} />
      <p className="vendor-muted" id="review-help">{action === "note" ? copy.noteHelp : copy.decisionHelp}</p>
    </div>
    {error && <p className="auth-error" role="alert">{copy.errors[error] ?? copy.errors.unavailable}</p>}
    {feedback && <p role="status">{copy[feedback]}</p>}
    <div className="vendor-actions"><button className="auth-button auth-button-primary" disabled={busy}>
      {busy ? copy.saving : action === "note" ? copy.addNote : copy.confirm}
    </button></div>
  </form>;
}
