"use client";

import { journeyId } from "../components/journey";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { addressSchema, type CheckoutSource, type CheckoutRequest } from "@rish/core/checkout/contracts";
import type { CheckoutQuote, CheckoutView, PlacementResult } from "@rish/core/checkout";
import { checkoutCopy } from "@rish/core/checkout/copy";
import { divisions, districtId } from "@rish/core/checkout/geography";
import { cartCopy, cartLabels } from "@rish/core/cart/copy";
import { paymentMethod } from "@rish/core/cart/contracts";
import { formatDate, type Locale } from "@rish/core/i18n";
import { CheckoutSummary } from "./Summary";

type Address = CheckoutRequest["address"];
type Step = "address" | "delivery" | "payment";
export type Draft = { address: Address; speed: CheckoutRequest["speed"]; payment: CheckoutRequest["payment"]; step: Step; quote: CheckoutQuote | null };
type Errors = Partial<Record<keyof Address, true>>;
const steps: Step[] = ["address", "delivery", "payment"];

export function CheckoutForm({ source, preview, locale, accountKey, email, back, gatewayAvailable, retryDraft, retryId }: {
  source: CheckoutSource; preview: CheckoutView; locale: Locale; accountKey: string; email: string; back: string; gatewayAvailable: boolean; retryDraft?: Draft; retryId?: string;
}) {
  const c = checkoutCopy[locale], cart = cartCopy[locale], l = cartLabels(locale);
  const router = useRouter();
  const key = "rish-checkout:" + accountKey + ":" + (source.intent === "cart" ? "cart" : source.selection.offerId + ":" + source.selection.quantity) + (retryId ? ":retry:" + retryId : "");
  const district = divisions.flatMap(division => division.districts.map(([en]) => ({ division: division.en, district: en })))
    .find(row => districtId(row.district) === preview.pricing.input.area);
  const [draft, setDraft] = useState<Draft>(retryDraft ?? {
    address: { name: "", email, phone: "", division: district?.division ?? "", district: district?.district ?? "", area: "", addressLine: "" },
    speed: preview.pricing.input.speed, payment: preview.pricing.input.payment, step: "address", quote: null
  });
  const [errors, setErrors] = useState<Errors>({});
  const [notice, setNotice] = useState<"changed" | "expired" | "unavailable" | "retry" | null>(null);
  const [expiredQuoteId, setExpiredQuoteId] = useState<string | null>(null);
  const [busy, setBusy] = useState<"quote" | "place" | null>(null);
  const working = useRef(false);
  const sectionRefs = useRef<Partial<Record<Step, HTMLElement | null>>>({});
  const restored = useRef(false);

  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    // The tab-local draft survives reloads and preference changes. Clear it when placement succeeds.
    try {
      const raw = sessionStorage.getItem(key);
      if (raw) {
        const saved = JSON.parse(raw) as Draft;
        requestAnimationFrame(() => setDraft({ ...saved, address: { ...saved.address, email: email || saved.address.email } }));
      }
    } catch { /* A browser with disabled storage still supports checkout. */ }
  }, [key, email]);

  function save(next: Draft) {
    setDraft(next);
    try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* storage may be disabled */ }
  }

  const quote = draft.quote;
  const view = quote ?? preview;
  const delivery = quote?.pricing;
  const expired = !!quote && expiredQuoteId === quote.id;
  useEffect(() => {
    if (!quote) return;
    const delay = Math.max(0, new Date(quote.expiresAt).getTime() - Date.now());
    const timer = setTimeout(() => setExpiredQuoteId(quote.id), delay);
    return () => clearTimeout(timer);
  }, [quote]);

  function go(step: Step, next = draft) {
    save({ ...next, step });
    if (step !== draft.step && window.matchMedia("(max-width: 53.99rem)").matches) {
      requestAnimationFrame(() => {
        sectionRefs.current[step]?.focus({ preventScroll: true });
        document.querySelector(".checkout-steps")?.scrollIntoView({ block: "start" });
      });
    }
  }

  function changeAddress(field: keyof Address, value: string) {
    const address = { ...draft.address, [field]: value, ...(field === "division" ? { district: "" } : {}) };
    save({ ...draft, address, quote: null });
    setErrors(previous => ({ ...previous, [field]: undefined }));
    setNotice(null);
  }
  function validate(address: Address) {
    const result = addressSchema.safeParse(address);
    if (!result.success) {
      const fields = Object.fromEntries(result.error.issues.map(issue => [issue.path[0], true])) as Errors;
      setErrors(fields);
      go("address");
      requestAnimationFrame(() => document.getElementById("checkout-" + Object.keys(fields)[0])?.focus());
      return null;
    }
    setErrors({});
    return result.data;
  }

  async function refresh(next: Draft, step: Step = next.step) {
    if (working.current) return;
    const address = validate(next.address);
    if (!address) return;
    working.current = true;
    setBusy("quote");
    setNotice(null);
    save({ ...next, quote: null });
    try {
      const response = await fetch("/api/checkout/quote", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source, address, speed: next.speed, payment: next.payment })
      });
      if (!response.ok) throw new Error("Quote request failed");
      const fresh: CheckoutQuote = await response.json();
      go(step, { ...next, address, quote: fresh });
    } catch {
      setNotice("retry");
    } finally { setBusy(null); working.current = false; }
  }

  async function place() {
    if (!quote || working.current || !quote.ready || (draft.payment !== "cod" && !gatewayAvailable)) return;
    working.current = true;
    setBusy("place");
    setNotice(null);
    try {
      const journey = journeyId();
      const response = await fetch("/api/checkout/place", {
        method: "POST", headers: { "Content-Type": "application/json", ...(journey ? { "X-Rish-Journey": journey } : {}) }, body: JSON.stringify({ quoteId: quote.id })
      });
      const result: PlacementResult = await response.json();
      if ("orderId" in result && response.ok) {
        try { sessionStorage.removeItem(key); } catch { /* storage may be disabled */ }
        if (draft.payment !== "cod") {
          try {
            const session = await fetch("/api/payments/sslcommerz/start", {
              method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId: result.orderId })
            });
            if (session.ok) {
              const { url } = await session.json();
              if (url) { window.location.assign(url); return; }
            }
          } catch { /* The pending receipt provides recovery after a connection error. */ }
        }
        router.push("/checkout/orders/" + result.orderId);
        router.refresh();
        return;
      }
      if ("quote" in result) {
        save({ ...draft, quote: result.quote });
        setNotice(result.error);
      } else if ("error" in result && result.error === "missing") {
        save({ ...draft, quote: null });
        setNotice("expired");
      } else setNotice("retry");
    } catch { setNotice("retry"); }
    finally { working.current = false; setBusy(null); }
  }

  const fieldLabels: Record<keyof Address, string> = {
    name: c.recipient, email: c.email, phone: c.phone, division: c.division, district: c.district, area: c.area, addressLine: c.addressLine
  };
  const fieldError = (field: keyof Address) => field === "email" ? c.invalidEmail : field === "phone" ? c.invalidPhone : c.required;
  const fieldProps = (field: keyof Address) => ({
    id: "checkout-" + field, name: field, value: draft.address[field],
    "aria-invalid": errors[field] || undefined, "aria-describedby": errors[field] ? "checkout-error-" + field : undefined,
    required: true, disabled: !!busy, onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => changeAddress(field, event.target.value)
  });
  function field(field: keyof Address, control: React.ReactNode, wide = false) {
    return <div className={"checkout-field" + (wide ? " checkout-wide" : "")}>
      <label htmlFor={"checkout-" + field}>{fieldLabels[field]}</label>{control}
      {errors[field] && <p id={"checkout-error-" + field} className="cart-error" role="alert">{fieldError(field)}</p>}
    </div>;
  }
  const deliveryReason = (speed: Draft["speed"]) => speed === "standard" ? delivery?.standardReason : delivery?.expressReason;
  const paymentReason = (method: Draft["payment"]) => quote?.paymentReasons[method];
  const paymentMessage = (method: Draft["payment"]) => paymentReason(method) === "disabled" ? cart.paymentUnavailable :
    paymentReason(method) === "orderLimit" ? (method === "cod" ? cart.codLimit : c.sandboxAmount) : cart.codUnavailable;
  const selectDivision = divisions.find(division => division.en === draft.address.division);
  const showSelection = view.lines.length > 0 || !!quote;
  const submitAddress = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void refresh(draft, "delivery"); };
  const canContinue = !!quote && !delivery?.deliveryReason && !busy && !expired;

  return <>
    {!showSelection && <p>{source.intent === "cart" ? c.empty : c.invalidSelection} <Link href={back}>{c.back}</Link></p>}
    <div className="checkout-layout" hidden={!showSelection}>
      <div className="checkout-main" aria-busy={!!busy}>
        <ol className="checkout-steps" aria-label={c.title}>{steps.map(step => <li key={step} aria-current={draft.step === step ? "step" : undefined}>
          <button type="button" disabled={!!busy || (step !== "address" && !quote) || (step === "payment" && !!delivery?.deliveryReason)}
            onClick={() => go(step)}>{c[step]}</button>
        </li>)}</ol>
        <section className={"checkout-panel" + (draft.step === "address" ? " is-current" : "")} aria-labelledby="checkout-address-heading"
          tabIndex={-1} ref={element => { sectionRefs.current.address = element; }}>
          <h2 id="checkout-address-heading">{c.address}</h2>
          <form className="checkout-main" noValidate onSubmit={submitAddress}>
            <div className="checkout-fields">
              {field("name", <input {...fieldProps("name")} autoComplete="shipping name" maxLength={120} />)}
              {field("phone", <input {...fieldProps("phone")} type="tel" autoComplete="shipping tel" inputMode="tel" maxLength={24} />)}
              {field("email", <input {...fieldProps("email")} type="email" autoComplete="email" maxLength={254}
                readOnly={!!email} onBlur={() => {
                  if (!draft.address.email) return;
                  const result = addressSchema.safeParse(draft.address);
                  if (!result.success && result.error.issues.some(issue => issue.path[0] === "email")) setErrors(previous => ({ ...previous, email: true }));
                }} />, true)}
              {field("division", <select {...fieldProps("division")} autoComplete="shipping address-level1">
                <option value="">{c.choose}</option>{divisions.map(division => <option key={division.en} value={division.en}>{division[locale]}</option>)}
              </select>)}
              {field("district", <select {...fieldProps("district")} disabled={!!busy || !selectDivision} autoComplete="shipping address-level2">
                <option value="">{c.choose}</option>{selectDivision?.districts.map(([en, bn]) => <option key={en} value={en}>{locale === "en" ? en : bn}</option>)}
              </select>)}
              {field("area", <input {...fieldProps("area")} autoComplete="shipping address-level3" maxLength={120} />, true)}
              {field("addressLine", <textarea {...fieldProps("addressLine")} autoComplete="shipping street-address" maxLength={500} />, true)}
            </div>
            <div className="checkout-actions"><button className={quote ? "cart-button" : "cart-button cart-primary"} disabled={!!busy} type="submit">
              {busy === "quote" ? c.updating : quote ? c.update : c.nextDelivery}
            </button></div>
          </form>
        </section>
        <section className={"checkout-panel" + (draft.step === "delivery" ? " is-current" : "")} aria-labelledby="checkout-delivery-heading"
          tabIndex={-1} ref={element => { sectionRefs.current.delivery = element; }}>
          <h2 id="checkout-delivery-heading">{c.delivery}</h2>
          <fieldset className="checkout-options" disabled={!!busy || !quote}>
            <legend className="visually-hidden">{cart.speed}</legend>
            {(["standard", "express"] as const).map(speed => <label className="checkout-option" key={speed}>
              <input type="radio" name="speed" value={speed} checked={draft.speed === speed} disabled={!!deliveryReason(speed)}
                onChange={() => void refresh({ ...draft, speed })} />
              <span><strong>{cart[speed]}</strong>
                {deliveryReason(speed) && <small>{deliveryReason(speed) === "area" ? cart.areaUnavailable : speed === "standard" ? cart.standardUnavailable : cart.expressUnavailable}</small>}
              </span>
            </label>)}
          </fieldset>
          <div className="checkout-actions checkout-mobile-only"><button type="button" className="cart-button" onClick={() => go("address")} disabled={!!busy}>{c.back}</button>
            <button type="button" className="cart-button cart-primary" onClick={() => go("payment")} disabled={!canContinue}>{busy === "quote" ? c.updating : c.nextPayment}</button></div>
        </section>
        <section className={"checkout-panel" + (draft.step === "payment" ? " is-current" : "")} aria-labelledby="checkout-payment-heading"
          tabIndex={-1} ref={element => { sectionRefs.current.payment = element; }}>
          <h2 id="checkout-payment-heading">{c.payment}</h2>
          <fieldset className="checkout-options" disabled={!!busy || !quote || !!delivery?.deliveryReason}>
            <legend className="visually-hidden">{cart.payment}</legend>
            {paymentMethod.options.filter(method => method === "online" || method === "cod" || paymentReason(method) !== "disabled" && !!quote).map(method =>
              <label className="checkout-option" key={method}>
                <input type="radio" name="payment" value={method} checked={draft.payment === method} disabled={!!paymentReason(method) || (method !== "cod" && !gatewayAvailable)}
                  onChange={() => void refresh({ ...draft, payment: method })} />
                <span><strong>{cart.payments[method]}</strong>{method !== "cod" && !gatewayAvailable ? <small>{c.sandboxUnavailable}</small> : paymentReason(method) ? <small>{paymentMessage(method)}</small> :
                  method === "online" ? <small>{c.sandboxHint}</small> : null}</span>
              </label>)}
          </fieldset>
          {quote && <p className="cart-muted">{c.quoteValid} · {formatDate(new Date(quote.expiresAt), locale, { hour: "numeric", minute: "2-digit" })}</p>}
          {!quote && !busy && <p className="cart-muted">{c.staleAddress}</p>}
        </section>
        {notice === "retry" && draft.step !== "payment" && <p className="checkout-mobile-only cart-error" role="alert">{c.retry}</p>}
        {(expired || !quote) && draft.step === "delivery" && <button type="button" className="checkout-mobile-only cart-button" disabled={!!busy} onClick={() => void refresh(draft)}>{c.update}</button>}
      </div>
      <CheckoutSummary view={view} locale={locale} quoted={!!quote} buyNow={source.intent === "buy-now"}>
        <div className={"checkout-confirm" + (draft.step === "payment" ? " is-current" : "") + (!quote && !notice ? " no-quote" : "")}>
          {notice && <p className="checkout-notice" role="alert">{c[notice]}</p>}
          {expired && <p className="checkout-notice" role="alert">{c.expiredLocal}</p>}
          {quote && !quote.ready && notice !== "unavailable" && <p className="cart-error">{c.unavailable}</p>}
          <div className="checkout-actions">
            <button type="button" className="cart-button checkout-mobile-only" onClick={() => go("delivery")} disabled={!!busy}>{c.back}</button>
            {expired || !quote || !quote.ready ?
              <button type="button" className="cart-button cart-primary" disabled={!!busy} onClick={() => void refresh(draft)}>{busy === "quote" ? c.updating : c.update}</button> :
              <button type="button" className="cart-button cart-primary" disabled={!!busy || !quote.ready || (draft.payment !== "cod" && !gatewayAvailable)}
                onClick={() => void place()}>{busy === "place" ? draft.payment === "cod" ? c.placing : c.openingPayment : `${draft.payment === "cod" ? c.place : c.pay} · ${quote.pricing.totalPoisha === null ? c.disabled : l.taka(quote.pricing.totalPoisha)}`}</button>}
          </div>
        </div>
      </CheckoutSummary>
    </div>
  </>;
}
