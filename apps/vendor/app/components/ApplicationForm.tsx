"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { BusinessProfile } from "@rish/db/vendor-schema";
import type { Locale } from "@rish/core/i18n";
import { documentKinds, type DocumentMetadata, type DocumentPolicy, type VendorErrorCode } from "@rish/core/vendor/contracts";
import { vendorCopy } from "@rish/core/vendor/copy";

type ErrorInfo = { error: VendorErrorCode; fields?: string[] };
type TextField = Exclude<keyof BusinessProfile, "vendorType" | "payoutMethod">;

export function ApplicationForm({ locale, initial, files: initialFiles, policy, correction }: {
  locale: Locale; initial: BusinessProfile; files: DocumentMetadata[]; policy: DocumentPolicy; correction: boolean;
}) {
  const copy = vendorCopy[locale];
  const router = useRouter();
  const [profile, setProfile] = useState(initial);
  const [files, setFiles] = useState(initialFiles);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [fileErrors, setFileErrors] = useState<Partial<Record<typeof documentKinds[number], VendorErrorCode>>>({});
  const [feedback, setFeedback] = useState<"saved" | "uploaded" | null>(null);

  useEffect(() => {
    if (busy || !error?.fields?.length) return;
    const first = error.fields[0];
    const id = error.error === "document" ? "upload-" + first : "profile-" + first;
    document.getElementById(id)?.focus();
  }, [busy, error]);

  function field(name: TextField, max: number, multiline = false) {
    const id = "profile-" + name;
    const invalid = error?.fields?.includes(name);
    const props = {
      id, name, value: profile[name], maxLength: max, required: true, disabled: Boolean(busy),
      "aria-invalid": invalid || undefined, "aria-describedby": invalid ? id + "-error" : undefined,
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        setProfile(current => ({ ...current, [name]: event.target.value }));
      }
    };
    return <div className={"vendor-field" + (multiline ? " vendor-wide" : "")}>
      <label htmlFor={id}>{copy[name]}</label>
      {multiline ? <textarea {...props} rows={3} /> : <input {...props} type={name === "phone" ? "tel" : "text"} />}
      {invalid && <p id={id + "-error"} className="auth-error">{copy.errors.invalid}</p>}
    </div>;
  }

  async function save(event: FormEvent<HTMLFormElement>, submit: boolean) {
    event.preventDefault();
    if (busy) return;
    setBusy(submit ? "submit" : "draft");
    setError(null);
    setFeedback(null);
    try {
      const response = await fetch("/vendor/api/application" + (submit ? "/submit" : ""), {
        method: submit ? "POST" : "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(profile)
      });
      if (!response.ok) {
        const result = await response.json() as ErrorInfo;
        setError(result);
        return;
      }
      if (submit) router.refresh();
      else setFeedback("saved");
    } catch {
      setError({ error: "unavailable" });
    } finally { setBusy(""); }
  }

  async function upload(kind: typeof documentKinds[number], file: File) {
    if (busy) return;
    setBusy(kind);
    setFileErrors(current => ({ ...current, [kind]: undefined }));
    setFeedback(null);
    try {
      const response = await fetch("/vendor/api/application/documents/" + kind + "?name=" + encodeURIComponent(file.name), {
        method: "PUT", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file
      });
      if (!response.ok) {
        const result = await response.json();
        setFileErrors(current => ({ ...current, [kind]: result.error }));
        return;
      }
      const { document } = await response.json() as { document: DocumentMetadata };
      setFiles(current => [...current.filter(item => item.kind !== kind), document]);
      setError(current => {
        if (current?.error !== "document") return current;
        const fields = current.fields?.filter(field => field !== kind);
        return fields?.length ? { ...current, fields } : null;
      });
      setFeedback("uploaded");
    } catch {
      setFileErrors(current => ({ ...current, [kind]: "unavailable" }));
    } finally { setBusy(""); }
  }

  return <form className="vendor-form" noValidate onSubmit={event => {
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    void save(event, submitter?.getAttribute("value") !== "draft");
  }}>
    <section className="vendor-section">
      <h2>{copy.business}</h2>
      <div className="vendor-grid">
        {field("businessName", 160)}
        <div className="vendor-field">
          <label htmlFor="vendor-type">{copy.vendorType}</label>
          <select id="vendor-type" value={profile.vendorType} disabled={Boolean(busy)}
            onChange={event => setProfile(current => ({ ...current, vendorType: event.target.value as BusinessProfile["vendorType"] }))}>
            <option value="independent">{copy.independent}</option><option value="official">{copy.official}</option>
          </select>
        </div>
        {field("contactName", 120)}{field("phone", 40)}{field("address", 500, true)}
      </div>
    </section>
    <section className="vendor-section">
      <h2>{copy.payout}</h2>
      <div className="vendor-grid">
        <div className="vendor-field">
          <label htmlFor="payout-method">{copy.payoutMethod}</label>
          <select id="payout-method" value={profile.payoutMethod} disabled={Boolean(busy)}
            onChange={event => setProfile(current => ({ ...current, payoutMethod: event.target.value as BusinessProfile["payoutMethod"] }))}>
            <option value="bank">{copy.bank}</option><option value="wallet">{copy.wallet}</option>
          </select>
        </div>
        {field("payoutProvider", 120)}{field("payoutAccount", 100)}
      </div>
    </section>
    <section className="vendor-section">
      <h2>{copy.documents}</h2>
      <p className="vendor-muted">{copy.fileHint}</p>
      <ul className="vendor-file-list">
        {documentKinds.map(kind => {
          const file = files.find(item => item.kind === kind);
          const fileError = fileErrors[kind];
          const missing = error?.error === "document" && error.fields?.includes(kind);
          const message = fileError ? copy.errors[fileError] : missing && copy.errors.missingDocument;
          return <li key={kind}>
            <div className="vendor-line"><strong>{copy[kind]}</strong>
              <span className="vendor-muted">{policy[profile.vendorType].includes(kind) ? copy.required : copy.optional}</span></div>
            <div className="vendor-file-control">
              <input className="visually-hidden" id={"upload-" + kind} aria-label={copy[kind] + " · " + copy.upload}
                type="file" accept=".pdf,.jpg,.jpeg,.png" disabled={Boolean(busy)}
                aria-invalid={Boolean(message) || undefined} aria-describedby={message ? "error-" + kind : undefined}
                onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void upload(kind, file); }} />
              <label htmlFor={"upload-" + kind}>{busy === kind ? copy.uploading : file ? copy.replace : copy.upload}</label>
              {file ? <a className="auth-link" href={"/vendor/api/documents/" + file.id}><bdi>{file.name}</bdi></a>
                : <span className="vendor-muted">{copy.noFile}</span>}
            </div>
            {message && <p className="auth-error" id={"error-" + kind} role="alert">{copy[kind]} · {message}</p>}
          </li>;
        })}
      </ul>
    </section>
    {error && error.error !== "document" && <p className="auth-error" role="alert">{copy.errors[error.error] ?? copy.errors.unavailable}</p>}
    {feedback && <p role="status">{copy[feedback]}</p>}
    <div className="vendor-actions">
      <button className="auth-button auth-button-primary" type="submit" disabled={Boolean(busy)}>
        {busy === "submit" ? copy.saving : correction ? copy.resubmit : copy.submit}
      </button>
      <button className="auth-button auth-button-quiet" type="submit" value="draft" formNoValidate disabled={Boolean(busy)}>
        {busy === "draft" ? copy.saving : copy.saveDraft}
      </button>
    </div>
  </form>;
}
