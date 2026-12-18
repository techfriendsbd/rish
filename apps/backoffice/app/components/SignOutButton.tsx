"use client";

import { useState } from "react";
import type { Locale } from "@rish/core/i18n";
import { staffCopy } from "./copy";

export function SignOutButton({ locale }: { locale: Locale }) {
  const copy = staffCopy[locale];
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  async function signOut() {
    setPending(true);
    setError(false);
    try {
      const response = await fetch("/backoffice/api/auth/sign-out", { method: "POST" });
      if (!response.ok) throw new Error();
      window.location.replace("/backoffice/sign-in");
    } catch {
      setPending(false);
      setError(true);
    }
  }
  return <div>
    <button className="auth-button auth-button-quiet" type="button" onClick={signOut} disabled={pending}>{pending ? copy.saving : copy.signOut}</button>
    {error && <p className="auth-error" role="alert">{copy.errors.unavailable}</p>}
  </div>;
}
