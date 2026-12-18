"use client";

import { cloneElement, useId, useState, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import type { Locale } from "../i18n";
import { formatNumber } from "../i18n";
import type { SpecField, SpecValue, SpecValues } from "@rish/db/catalog-schema";
import { catalogCopy } from "./copy";

export function Field({ label, hint, children }: {
  label: string; hint?: string; children: ReactElement<{ id?: string; "aria-describedby"?: string }>;
}) {
  const id = useId();
  const hintId = hint ? id + "-hint" : undefined;
  return <div className="vendor-field">
    <label htmlFor={id}>{label}</label>
    {cloneElement(children, { id, "aria-describedby": hintId })}
    {hint && <small id={hintId} className="vendor-muted">{hint}</small>}
  </div>;
}

export function SpecInput({ field, locale, value, onChange, required = field.required }: {
  field: SpecField; locale: Locale; value: SpecValue | undefined; onChange: (value: SpecValue | undefined) => void; required?: boolean;
}) {
  const c = catalogCopy[locale];
  return <Field label={field.label[locale] + (field.unit ? " (" + field.unit + ")" : "")} hint={field.help[locale]}>
    {field.type === "choice" || field.type === "boolean" ? <select required={required}
      value={value === undefined ? "" : String(value)} onChange={event => onChange(event.target.value === "" ? undefined : field.type === "boolean" ? event.target.value === "true" : event.target.value)}>
      <option value="">{c.select}</option>
      {field.type === "boolean" ? <><option value="true">{c.yes}</option><option value="false">{c.no}</option></> :
        field.options.map(option => <option key={option}>{option}</option>)}
    </select> : <input required={required} type={field.type === "number" ? "number" : "text"} step={field.type === "number" ? "any" : undefined}
      maxLength={field.type === "text" ? 500 : undefined} value={typeof value === "boolean" ? String(value) : value ?? ""} onChange={event => onChange(event.target.value === "" ? undefined :
        field.type === "number" ? event.target.valueAsNumber : event.target.value)} />}
  </Field>;
}

export function SpecEditor({ fields, locale, values, onChange, partial = false }: {
  fields: SpecField[]; locale: Locale; values: SpecValues; onChange: (value: SpecValues) => void; partial?: boolean;
}) {
  const groups = new Map<string, SpecField[]>();
  for (const field of fields) {
    const group = field.group[locale];
    groups.set(group, [...(groups.get(group) ?? []), field]);
  }
  return <>{Array.from(groups).map(([group, fields]) => <fieldset className="catalog-group" key={group}>
    <legend>{group}</legend><div className="vendor-grid">{fields.map(field => <SpecInput key={field.key} field={field} locale={locale}
      required={!partial && field.required} value={values[field.key]} onChange={value => {
        const next = { ...values };
        if (value === undefined) delete next[field.key]; else next[field.key] = value;
        onChange(next);
      }} />)}</div>
  </fieldset>)}</>;
}

export function displaySpec(value: SpecValue | undefined | null, locale: Locale) {
  if (value === undefined || value === null) return "—";
  return typeof value === "boolean" ? catalogCopy[locale][value ? "yes" : "no"] :
    typeof value === "number" ? formatNumber(value, locale, { maximumFractionDigits: 12 }) : value;
}

export function SpecList({ fields, locale, values }: { fields: SpecField[]; locale: Locale; values: SpecValues }) {
  return <dl className="vendor-details">{fields.filter(field => Object.hasOwn(values, field.key)).map(field => <div key={field.key}>
    <dt>{field.label[locale]}</dt><dd>{displaySpec(values[field.key], locale)} {field.unit}</dd>
  </div>)}</dl>;
}

export function useCatalogMutation(url: string) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ code: string; fields?: string[] }>();
  async function submit(data: unknown, onSuccess?: () => void) {
    setPending(true);
    setFeedback(undefined);
    try {
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const result = await response.json();
      if (!response.ok) setFeedback({ code: result.error ?? "unavailable", fields: result.fields });
      else { setFeedback({ code: "saved" }); onSuccess?.(); router.refresh(); }
    } catch { setFeedback({ code: "unavailable" }); }
    finally { setPending(false); }
  }
  return { submit, pending, feedback };
}

export function Feedback({ locale, feedback, pending }: { locale: Locale; feedback?: { code: string; fields?: string[] }; pending: boolean }) {
  const c = catalogCopy[locale];
  return <p className={feedback && feedback.code !== "saved" ? "catalog-error" : "vendor-muted"} role="status">
    {pending ? c.saving : feedback ? ((c[feedback.code as keyof typeof c] ?? c.unavailable) +
      (feedback.fields?.length ? " " + feedback.fields.join(", ") : "")) : ""}
  </p>;
}
