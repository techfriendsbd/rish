"use client";

import { useState, type FormEvent } from "react";
import { validStaffPassword, type StaffErrorCode } from "@rish/core/backoffice/contracts";
import type { Locale } from "@rish/core/i18n";
import { staffCopy } from "./copy";

type OtpRequest = { challenge: string; developmentCode?: string };

async function authRequest<T>(data: unknown): Promise<T> {
  const response = await fetch("/backoffice/api/auth/password", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

export function PasswordForm({ locale, activate = false }: { locale: Locale; activate?: boolean }) {
  const copy = staffCopy[locale];
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [code, setCode] = useState("");
  const [otp, setOtp] = useState<OtpRequest>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<StaffErrorCode | "passwordPolicy" | "passwordMismatch">();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    if (activate && !validStaffPassword(password, false)) { setError("passwordPolicy"); return; }
    if (activate && confirmation !== password) { setError("passwordMismatch"); return; }
    setPending(true);
    try {
      if (activate) {
        const invitation = window.location.hash.slice(1);
        if (!invitation) throw new Error("expired");
        await authRequest({ action: "activate", invitation, password });
        window.location.replace("/backoffice/sign-in");
      } else if (otp) {
        await authRequest({ action: "otp", email, challenge: otp.challenge, code });
        window.location.replace("/backoffice");
      } else {
        setOtp(await authRequest<OtpRequest>({ action: "password", email, password }));
        setPassword("");
      }
    } catch (e) {
      const reason = e instanceof Error ? e.message : "";
      setError(Object.hasOwn(copy.errors, reason) ? reason as StaffErrorCode : "unavailable");
    } finally {
      setPending(false);
    }
  }

  return <>
    <form className="auth-form" onSubmit={submit}>
      {otp ? <>
        <p className="auth-message">{copy.otpSent}</p>
        <label htmlFor="staff-otp">{copy.otp}</label>
        <input id="staff-otp" className="auth-code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}"
          maxLength={6} value={code} onChange={event => setCode(event.target.value)} required disabled={pending} />
        {otp.developmentCode && <p className="auth-dev" data-testid="development-otp">{copy.developmentOtp} <bdi>{otp.developmentCode}</bdi></p>}
      </> : <>
        {!activate && <>
          <label htmlFor="staff-email">{copy.email}</label>
          <input id="staff-email" type="email" autoComplete="username" value={email}
            onChange={event => setEmail(event.target.value)} required disabled={pending} />
        </>}
        <label htmlFor="staff-password">{copy.password}</label>
        <input id="staff-password" type="password" autoComplete={activate ? "new-password" : "current-password"}
          maxLength={activate ? 8 : 12} value={password} onChange={event => setPassword(event.target.value)} required disabled={pending} />
        {activate && <>
          <p className="auth-message">{copy.passwordPolicy}</p>
          <label htmlFor="staff-password-confirm">{copy.confirmPassword}</label>
          <input id="staff-password-confirm" type="password" autoComplete="new-password" maxLength={8}
            value={confirmation} onChange={event => setConfirmation(event.target.value)} required disabled={pending} />
        </>}
      </>}
      <button className="auth-button auth-button-primary" type="submit" disabled={pending}>
        {pending ? copy.waiting : activate ? copy.enroll : otp ? copy.verifyOtp : copy.signIn}
      </button>
      {error && <p className="auth-error" role="alert">{error === "passwordPolicy" || error === "passwordMismatch" ? copy[error] : copy.errors[error]}</p>}
    </form>
    {activate ? <a className="auth-link" href="/backoffice/sign-in">{copy.backToSignIn}</a> : otp ?
      <button type="button" className="auth-button auth-button-quiet" disabled={pending} onClick={() => { setOtp(undefined); setCode(""); setError(undefined); }}>
        {copy.restartSignIn}
      </button> : <><p className="auth-message">{copy.inviteHelp}</p><p className="auth-message">{copy.recovery}</p></>}
  </>;
}
