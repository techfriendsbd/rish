import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import googleLogo from "../branding/google-g.png";
import type { Locale } from "../i18n";
import { AuthButton, EmailForm } from "./EmailForm";
import type { EmailFlowState } from "./email-flow";
import { authCopy } from "./ui-copy";
import "./auth.css";

export { authCopy };

type FormAction = () => Promise<void>;
type EmailAction = (previous: EmailFlowState, data: FormData) => Promise<EmailFlowState>;
type PendingEmail = { email: string; expiresAt: Date } | null;

export function AuthScreen({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <section className="auth-screen" aria-labelledby="auth-title">
      <div className="auth-heading">
        <h1 id="auth-title">{title}</h1>
        {intro && <p>{intro}</p>}
      </div>
      <div className="auth-content">{children}</div>
    </section>
  );
}

export function VerificationScreen({
  locale, send, verify, change, pending, delivery, google, guest, notice
}: {
  locale: Locale;
  send: EmailAction;
  verify: EmailAction;
  change: FormAction;
  pending: PendingEmail;
  delivery: "development" | "smtp" | null;
  google?: FormAction;
  guest?: FormAction;
  notice?: keyof typeof authCopy.en.errors;
}) {
  const copy = authCopy[locale];
  const title = pending ? copy.codeTitle : guest ? copy.signIn : copy.vendorTitle;
  const customerIntro = google ? copy.customerIntro : copy.customerEmailIntro;
  const intro = pending || !delivery ? undefined : guest ? customerIntro : copy.vendorIntro;
  const fallback = guest ? google ? "unavailable" : "signInUnavailable" : "unavailable";
  return (
    <AuthScreen title={title} intro={intro}>
      {notice && <p className="auth-error" role="alert">{copy.errors[notice]}</p>}
      {(delivery || pending) ? (
        <EmailForm locale={locale} pending={pending} send={send} verify={verify} change={change}
          development={delivery === "development"} />
      ) : <p className="auth-message">{copy.errors[fallback]}</p>}
      {google && !pending && (
        <form action={google}>
          <AuthButton variant="google" pendingLabel={copy.googlePending}>
            <Image src={googleLogo} alt="" width={20} height={20} />
            {copy.google}
          </AuthButton>
        </form>
      )}
      {guest && (
        <form className="auth-alternative" action={guest}>
          <AuthButton variant="quiet" pendingLabel={copy.guestPending}>{copy.guest}</AuthButton>
        </form>
      )}
    </AuthScreen>
  );
}

export function AccountScreen({
  locale, email, signOut, vendor = false, children
}: {
  locale: Locale;
  email: string | null;
  signOut: FormAction;
  vendor?: boolean;
  children?: ReactNode;
}) {
  const copy = authCopy[locale];
  return (
    <AuthScreen title={vendor ? copy.becomeVendor : copy.account} intro={vendor ? copy.vendorNext : undefined}>
      {vendor && <p className="auth-message">{copy.verified}</p>}
      {email && <p className="auth-address"><bdi>{email}</bdi></p>}
      <form action={signOut}>
        <AuthButton variant="quiet" pendingLabel={copy.signingOut}>{copy.signOut}</AuthButton>
      </form>
      {children}
      {!vendor && <Link className="auth-link" href="/">{copy.shop}</Link>}
    </AuthScreen>
  );
}
