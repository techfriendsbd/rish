"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { permissions, superadminEmail, type StaffErrorCode, type StaffView } from "@rish/core/backoffice/contracts";
import { formatDate, type Locale } from "@rish/core/i18n";
import { staffCopy } from "./copy";

type Feedback = { error?: StaffErrorCode; delivery?: "failed" | "sent" | "development"; developmentLink?: string };
const dateOptions = { dateStyle: "medium", timeStyle: "short" } as const;

function useStaffMutation() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();

  async function mutate(path: string, method: "POST" | "PATCH", body: unknown) {
    setFeedback(undefined);
    setPending(true);
    try {
      const response = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) {
        setFeedback({ error: result.error });
        return false;
      }
      setFeedback({ delivery: result.delivery, developmentLink: result.developmentLink });
      router.refresh();
      return true;
    } catch {
      setFeedback({ error: "unavailable" });
      return false;
    } finally {
      setPending(false);
    }
  }

  return { mutate, pending, feedback };
}

function MutationFeedback({ locale, feedback }: { locale: Locale; feedback?: Feedback }) {
  if (!feedback) return null;
  const copy = staffCopy[locale];
  if (feedback.error) return <p className="auth-error" role="alert">{copy.errors[feedback.error] ?? copy.errors.unavailable}</p>;
  if (feedback.delivery === "failed") return <p className="auth-error" role="alert">{copy.deliveryFailed}</p>;
  return <div className="bo-feedback" role="status">
    <p>{feedback.delivery === "sent" ? copy.sent : copy.saved}</p>
    {feedback.developmentLink && <a className="auth-link" href={feedback.developmentLink} data-testid="development-invite">{copy.development}</a>}
  </div>;
}

function PermissionFields({ locale, assigned = [], disabled }: { locale: Locale; assigned?: string[]; disabled: boolean }) {
  const copy = staffCopy[locale];
  return <fieldset className="bo-permission-fields" disabled={disabled}>
    <legend>{copy.permissionsTitle}</legend>
    {permissions.map(permission => <label key={permission} className="bo-checkbox">
      <input type="checkbox" name="permissions" value={permission} defaultChecked={assigned.includes(permission)} />
      <span>{copy.permissions[permission]}</span>
    </label>)}
  </fieldset>;
}

function CreateStaff({ locale }: { locale: Locale }) {
  const copy = staffCopy[locale];
  const { mutate, pending, feedback } = useStaffMutation();
  const [invalidEmail, setInvalidEmail] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const emailInput = form.elements.namedItem("email") as HTMLInputElement;
    if (!emailInput.validity.valid) {
      setInvalidEmail(true);
      emailInput.focus();
      return;
    }
    setInvalidEmail(false);
    const data = new FormData(form);
    const success = await mutate("/backoffice/api/staff", "POST", { email: data.get("email"), permissions: data.getAll("permissions") });
    if (success) form.reset();
  }

  return <section className="bo-create" id="invite-form" aria-labelledby="create-title">
    <h2 id="create-title">{copy.createTitle}</h2>
    <form className="bo-form auth-form" onSubmit={submit} noValidate>
      <label htmlFor="staff-email">{copy.email}</label>
      <input id="staff-email" name="email" type="email" autoComplete="off" required maxLength={254} disabled={pending}
        aria-invalid={invalidEmail} aria-describedby={invalidEmail ? "staff-email-error" : undefined} onChange={() => setInvalidEmail(false)} />
      {invalidEmail && <p className="auth-error" role="alert" id="staff-email-error">{copy.invalidEmail}</p>}
      <PermissionFields locale={locale} disabled={pending} />
      <button className="auth-button auth-button-primary" disabled={pending}>{pending ? copy.saving : copy.invite}</button>
      <p className="auth-message">{copy.inviteNote}</p>
      <MutationFeedback locale={locale} feedback={feedback} />
    </form>
  </section>;
}

function StaffRow({ locale, staff }: { locale: Locale; staff: StaffView }) {
  const copy = staffCopy[locale];
  const { mutate, pending, feedback } = useStaffMutation();
  const [confirm, setConfirm] = useState(false);
  const path = "/backoffice/api/staff/" + staff.accountId;
  const superadmin = staff.email === superadminEmail;
  const expired = staff.status === "invited" && staff.invitationExpiresAt && new Date(staff.invitationExpiresAt) <= new Date();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await mutate(path, "PATCH", { action: "permissions", permissions: new FormData(event.currentTarget).getAll("permissions") });
  }

  return <li className="bo-staff-row">
    <div className="bo-staff-identity">
      <h3><bdi>{staff.email}</bdi></h3>
      <span className={staff.status === "disabled" || expired ? "bo-status bo-status-danger" : "bo-status"}>
        {expired ? copy.expiredInvite : copy[staff.status]}
      </span>
    </div>
    {superadmin ? <p className="bo-muted">{copy.superadmin} · {copy.fullAccess}</p> :
      <>
        <p className="bo-muted">{staff.permissions.length
          ? staff.permissions.map(permission => copy.permissions[permission as keyof typeof copy.permissions] ?? permission).join(" · ")
          : copy.noPermissions}</p>
        {staff.status === "invited" && <div className="bo-invitation-dates">
          <p>{staff.invitationSentAt
            ? <>{copy.invitationSent} <time dateTime={new Date(staff.invitationSentAt).toISOString()}>{formatDate(new Date(staff.invitationSentAt), locale, dateOptions)}</time></>
            : copy.awaitingDelivery}</p>
          {staff.invitationExpiresAt && <p>{copy.invitationExpires} <time dateTime={new Date(staff.invitationExpiresAt).toISOString()}>{formatDate(new Date(staff.invitationExpiresAt), locale, dateOptions)}</time></p>}
        </div>}
        <details className="bo-edit">
          <summary>{copy.edit}<span className="visually-hidden"> {staff.email}</span></summary>
          <form className="bo-form" onSubmit={save}>
            <PermissionFields key={staff.permissions.join(",")} locale={locale} assigned={staff.permissions} disabled={pending} />
            <button className="auth-button bo-button-secondary" disabled={pending}>{pending ? copy.saving : copy.save}</button>
          </form>
          <div className="bo-row-actions">
            {staff.status === "invited" && <button className="auth-button bo-button-secondary" type="button" disabled={pending} onClick={() => mutate(path, "PATCH", { action: "resend" })}>{copy.resend}</button>}
            {staff.status === "disabled" ? (
              <button className="auth-button bo-button-secondary" type="button" disabled={pending} onClick={() => mutate(path, "PATCH", { action: "reinvite" })}>{copy.reinvite}</button>
            ) : (
              <button className="auth-button bo-button-danger" type="button" disabled={pending} onClick={() => setConfirm(true)}>{copy.disable}</button>
            )}
          </div>
          {confirm && <div className="bo-confirm">
            <p>{copy.disableConfirm}</p>
            <div className="bo-row-actions">
              <button className="auth-button bo-button-danger" disabled={pending} onClick={async () => { await mutate(path, "PATCH", { action: "disable" }); setConfirm(false); }}>{copy.confirmDisable}</button>
              <button className="auth-button auth-button-quiet" disabled={pending} onClick={() => setConfirm(false)}>{copy.cancelAction}</button>
            </div>
          </div>}
          <MutationFeedback locale={locale} feedback={feedback} />
        </details>
      </>}
  </li>;
}

export function StaffManager({ locale, staff }: { locale: Locale; staff: StaffView[] }) {
  const copy = staffCopy[locale];
  const [creating, setCreating] = useState(staff.length <= 1);
  return <>
    <div className="bo-heading bo-manager-heading">
      <h1>{copy.staff}</h1>
      <button className={`auth-button ${creating ? "bo-button-secondary" : "auth-button-primary"}`} type="button"
        aria-expanded={creating} onClick={() => setCreating(open => !open)}>{creating ? copy.closeInvite : copy.createTitle}</button>
    </div>
    <div className={creating ? "bo-staff-grid" : "bo-directory-only"}>
      {creating && <CreateStaff locale={locale} />}
      <section aria-labelledby="directory-title">
        <h2 id="directory-title">{copy.directory}</h2>
        {staff.length ? <ul className="bo-directory">{staff.map(row => <StaffRow key={row.accountId} locale={locale} staff={row} />)}</ul>
          : <p className="bo-muted">{copy.noStaff}</p>}
      </section>
    </div>
  </>;
}
