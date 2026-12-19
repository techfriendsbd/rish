import Link from "next/link";
import { Bell } from "lucide-react";
import { Suspense } from "react";
import { storefrontCopy } from "@rish/core/storefront/copy";
import { SearchField, StorefrontSearch } from "./components/StorefrontSearch";
import { Installable } from "./components/Installable";
import { StorefrontNav } from "./components/StorefrontNav";
import { currentCartOwner } from "@rish/core/cart";
import { getCartCount } from "@rish/core/cart/service";
import { cartLabels, cartCopy } from "@rish/core/cart/copy";
import { CartIcon } from "@rish/core/cart/icon";
import { getPreferences } from "@rish/core/server-preferences";
import type { ReactNode } from "react";
import { AppShell, shellMetadata, shellViewport } from "@rish/core/shell";
import "@rish/core/styles.css";
import "@rish/core/fulfillment/styles.css";
import "@rish/core/catalog/styles.css";
import "@rish/core/vendor/styles.css";
import "@rish/core/auth/styles.css";
import "@rish/core/cart/styles.css";

import "./storefront.css";

export const viewport = shellViewport;

export function generateMetadata() {
  return shellMetadata("storefront");
}

export default async function Layout({ children }: { children: ReactNode }) {
  const { locale } = await getPreferences();
  const count = await currentCartOwner().then(getCartCount).catch(error => {
    console.error("Unable to read storefront cart count", error instanceof Error ? error.name : "Unknown");
    return null;
  });
  const l = cartLabels(locale);
  const copy = storefrontCopy[locale];
  return <AppShell app="storefront"
    headerContent={<div className="store-mast-search"><Suspense fallback={<SearchField locale={locale} autocomplete={false} />}>
      <StorefrontSearch locale={locale} />
    </Suspense></div>}
    navigation={<StorefrontNav locale={locale} count={count} />}
    headerAction={<>
      <Link href="/notifications" className="store-icon-link" aria-label={copy.notifications} title={copy.notifications}>
        <Bell size={20} aria-hidden />
      </Link>
      <Link href="/cart" className="cart-header-link" aria-label={count === null ? copy.cart : l.cartCount(count)}>
        <CartIcon />
        <span className="cart-header-label">{cartCopy[locale].title}{" "}</span>
        {count !== null && <span className="cart-header-count">{l.number(count)}</span>}
      </Link>
    </>}><Installable />{children}</AppShell>;
}
