"use client";

import { traceJourney } from "../components/journey";
import { useActionState, useEffect, type ReactNode } from "react";
import { cartCopy } from "@rish/core/cart/copy";
import type { Locale } from "@rish/core/i18n";
import { changeCart, type CartIntent } from "./actions";

export function CartForm({ intent, locale, label, children, primary = false, disabled = false, statusLabel, actionLabel }:
  { intent: CartIntent; locale: Locale; label: string; children?: ReactNode; primary?: boolean; disabled?: boolean;
    statusLabel?: string; actionLabel?: string }) {
  const [state, action, pending] = useActionState(changeCart.bind(null, intent), {});
  const c = cartCopy[locale];
  useEffect(() => { if (state.saved && intent.action === "add") traceJourney("cart"); }, [state.saved, intent.action]);
  return (
    <form action={action} className="cart-form" aria-busy={pending || undefined}
      onSubmit={event => { if (pending) event.preventDefault(); }}>
      <fieldset disabled={disabled}>
        <legend className="visually-hidden">{actionLabel ?? label}</legend>
        {children}
        <button className={primary ? "cart-button cart-primary" : "cart-button"} type="submit" aria-label={pending ? undefined : actionLabel} aria-disabled={pending || undefined}>
          {pending ? c.pending : label}
        </button>
      </fieldset>
      {state.error && <p role="alert" className="cart-error">{c.errors[state.error]}</p>}
      {state.saved && statusLabel && <p role="status" className="cart-muted">{statusLabel}</p>}
    </form>
  );
}
