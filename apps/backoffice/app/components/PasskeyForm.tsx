"use client";

import { useState } from "react";
import { browserSupportsWebAuthn, startAuthentication, startRegistration, type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import type { Locale } from "@rish/core/i18n";
import type { StaffErrorCode } from "@rish/core/backoffice/contracts";
import { staffCopy } from "./copy";

type OptionResult<T> = { options: T; challengeId: string };

async function passkeyRequest<T>(data: unknown): Promise<T> {
  const response = await fetch("/backoffice/api/auth/passkey", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

export function PasskeyForm({ locale, activate = false }: { locale: Locale; activate?: boolean }) {
  const copy = staffCopy[locale];
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<StaffErrorCode | "unsupported" | "cancel">();

  async function submit() {
    setError(undefined);
    if (!browserSupportsWebAuthn()) { setError("unsupported"); return; }
    setPending(true);
    try {
      if (activate) {
        const invitation = window.location.hash.slice(1);
        if (!invitation) throw new Error("expired");
        const { options, challengeId } = await passkeyRequest<OptionResult<PublicKeyCredentialCreationOptionsJSON>>({
          action: "register-options", invitation
        });
        const response = await startRegistration({ optionsJSON: options });
        await passkeyRequest({ action: "register", challengeId, response });
      } else {
        const { options, challengeId } = await passkeyRequest<OptionResult<PublicKeyCredentialRequestOptionsJSON>>({ action: "sign-in-options" });
        const response = await startAuthentication({ optionsJSON: options });
        await passkeyRequest({ action: "sign-in", challengeId, response });
      }
      window.location.replace("/backoffice");
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      setError(Object.hasOwn(copy.errors, code) ? code as StaffErrorCode : "cancel");
      setPending(false);
    }
  }

  return <>
    <button className="auth-button auth-button-primary" type="button" onClick={submit} disabled={pending}>
      {pending ? copy.waiting : activate ? copy.enroll : copy.signIn}
    </button>
    {error && <p className="auth-error" role="alert">{error === "unsupported" || error === "cancel" ? copy[error] : copy.errors[error]}</p>}
    {activate
      ? <a className="auth-link" href="/backoffice/sign-in">{copy.backToSignIn}</a>
      : <><p className="auth-message">{copy.inviteHelp}</p><p className="auth-message">{copy.recovery}</p></>}
  </>;
}
