"use client";

import { House, LayoutGrid, Tag, ShoppingCart, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cartLabels } from "@rish/core/cart/copy";
import type { Locale } from "@rish/core/i18n";
import { storefrontCopy } from "@rish/core/storefront/copy";

export function StorefrontNav({ locale, count }: { locale: Locale; count: number | null }) {
  const path = usePathname();
  const copy = storefrontCopy[locale];
  const links = [
    { href: "/", label: copy.home, Icon: House, active: path === "/" },
    { href: "/catalog", label: copy.categories, Icon: LayoutGrid, active: path?.startsWith("/catalog") || path === "/search" },
    { href: "/deals", label: copy.deals, Icon: Tag, active: path === "/deals" },
    { href: "/cart", label: copy.cart, Icon: ShoppingCart, active: path === "/cart" },
    { href: "/sign-in", label: copy.account, Icon: UserRound, active: path === "/sign-in" }
  ];
  return <nav className="store-nav" aria-label={copy.navigation}>
    {links.map(({ href, label, Icon, active }) => <Link key={href} href={href}
      aria-current={active ? "page" : undefined} aria-label={href === "/cart" && count !== null ? (count > 99 ? `${label} ${cartLabels(locale).number(99)}+ · ${cartLabels(locale).cartCount(count)}` : cartLabels(locale).cartCount(count)) : undefined}>
      <span className="store-nav-icon"><Icon size={20} aria-hidden /></span>
      <span>{label}</span>
      {href === "/cart" && !!count && <span className="store-nav-count" aria-hidden>{cartLabels(locale).number(Math.min(count, 99))}{count > 99 && "+"}</span>}
    </Link>)}
  </nav>;
}
