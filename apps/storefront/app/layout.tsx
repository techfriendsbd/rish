import Link from "next/link";
import { currentCartOwner } from "@rish/core/cart";
import { getCartCount } from "@rish/core/cart/service";
import { cartLabels, cartCopy } from "@rish/core/cart/copy";
import { CartIcon } from "@rish/core/cart/icon";
import { getPreferences } from "@rish/core/server-preferences";
import type { ReactNode } from "react";
import { AppShell, shellMetadata, shellViewport } from "@rish/core/shell";
import "@rish/core/styles.css";
import "@rish/core/catalog/styles.css";
import "@rish/core/vendor/styles.css";
import "@rish/core/auth/styles.css";
import "@rish/core/cart/styles.css";

export const viewport = shellViewport;

export function generateMetadata() {
  return shellMetadata("storefront");
}

export default async function Layout({ children }: { children: ReactNode }) {
  const [{ locale }, owner] = await Promise.all([getPreferences(), currentCartOwner()]);
  const count = await getCartCount(owner);
  const l = cartLabels(locale);
  return <AppShell app="storefront" headerAction={
    <Link href="/cart" className="cart-header-link" aria-label={l.cartCount(count)}>
      <CartIcon />
      <span className="cart-header-label">{cartCopy[locale].title}{" "}</span>
      <span className="cart-header-count">{l.number(count)}</span>
    </Link>
  }>{children}</AppShell>;
}
