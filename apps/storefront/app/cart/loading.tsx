import { getPreferences } from "@rish/core/server-preferences";
import { cartCopy } from "@rish/core/cart/copy";

export default async function Loading() {
  const { locale } = await getPreferences();
  return <section className="cart-page" aria-busy="true">
    <header className="cart-page-header"><h1>{cartCopy[locale].title}</h1></header>
    <div className="cart-placeholder" aria-hidden="true" />
  </section>;
}
