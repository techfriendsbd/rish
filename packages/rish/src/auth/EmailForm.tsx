"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { Locale } from "../i18n";
import type { EmailFlowState } from "./email-flow";
import { authCopy } from "./ui-copy";

export function AuthButton({
  variant = "primary", pendingLabel, children
}: {
  variant?: "primary" | "quiet" | "google";
  pendingLabel?: string;
  children: ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <button className={`auth-button auth-button-${variant}`} type="submit" disabled={pending}>
      {pending ? pendingLabel ?? children : children}
    </button>
  );
}

type EmailAction = (previous: EmailFlowState, data: FormData) => Promise<EmailFlowState>;

export function EmailForm({
  locale, pending, send, verify, change, development
}: {
  locale: Locale;
  pending: { email: string; expiresAt: Date } | null;
  send: EmailAction;
  verify: EmailAction;
  change: () => Promise<void>;
  development: boolean;
}) {
  const copy = authCopy[locale];
  const [email, setEmail] = useState("");
  const [sent, sendAction, isSending] = useActionState(send, {});
  const codeField = useRef<HTMLInputElement>(null);
  const challenge = pending?.expiresAt.getTime();
  const previous = useRef(challenge);
  useEffect(() => {
    if (challenge !== previous.current) codeField.current?.focus();
    previous.current = challenge;
  }, [challenge]);

  const sendError = sent.error ? copy.errors[sent.error] : undefined;
  if (!pending) {
    return (
      <form className="auth-form" action={sendAction} noValidate>
        <label htmlFor="auth-email">{copy.email}</label>
        <input id="auth-email" name="email" type="email" autoComplete="email" required maxLength={254}
          dir="ltr" value={email} onChange={event => setEmail(event.target.value)}
          aria-invalid={sent.error === "invalidEmail" || undefined} aria-describedby={sendError ? "auth-send-error" : undefined} />
        {sendError && <p id="auth-send-error" className="auth-error" role="alert">{sendError}</p>}
        {development && <p className="auth-message">{copy.developmentDelivery}</p>}
        <AuthButton pendingLabel={copy.sending}>{copy.send}</AuthButton>
      </form>
    );
  }

  return (
    <>
      <p className="auth-message">{development ? copy.developmentRecipient : copy.codeSent}
        <br /><bdi className="auth-address">{pending.email}</bdi>
      </p>
      {development && sent.developmentCode && (
        <p className="auth-dev" role="status">
          {copy.developmentCode} <bdi data-testid="development-code">{sent.developmentCode}</bdi>
        </p>
      )}
      <CodeForm key={challenge} copy={copy} verify={verify} field={codeField} />
      {sendError && <p className="auth-error" role="alert">{sendError}</p>}
      <div className="auth-recovery">
        <form action={sendAction}>
          <AuthButton variant="quiet" pendingLabel={copy.sending}>{copy.resend}</AuthButton>
        </form>
        <form action={change}>
          <button className="auth-button auth-button-quiet" disabled={isSending}>{copy.changeEmail}</button>
        </form>
      </div>
    </>
  );
}

function CodeForm({ copy, verify, field }: {
  copy: typeof authCopy.en;
  verify: EmailAction;
  field: React.RefObject<HTMLInputElement | null>;
}) {
  const [result, action] = useActionState(verify, {});
  const [code, setCode] = useState("");
  const error = result.error ? copy.errors[result.error] : undefined;

  return (
    <form className="auth-form" action={action} noValidate>
      <label htmlFor="auth-code">{copy.code}</label>
      <input id="auth-code" className="auth-code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code"
        maxLength={6} required dir="ltr" ref={field} value={code} onChange={event => setCode(event.target.value)}
        aria-invalid={Boolean(error) || undefined} aria-describedby={error ? "auth-code-error" : "auth-code-life"} />
      {error ? <p id="auth-code-error" className="auth-error" role="alert">{error}</p>
        : <p id="auth-code-life" className="auth-message">{copy.codeLifetime}</p>}
      <AuthButton pendingLabel={copy.verifying}>{copy.verify}</AuthButton>
    </form>
  );
}
