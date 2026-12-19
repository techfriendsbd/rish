import { redirect } from "next/navigation";
import { getVerifiedVendorSession } from "@rish/core/auth";
import { getPreferences } from "@rish/core/server-preferences";
import { requireShop } from "@rish/core/vendor";
import { VendorError } from "@rish/core/vendor/contracts";
import { uuidSchema } from "@rish/core/vendor/http";
import { vendorCopy } from "@rish/core/vendor/copy";
import { catalogCopy } from "@rish/core/catalog/copy";
import { financeCopy } from "@rish/core/finance/copy";
import { fulfillmentCopy } from "@rish/core/fulfillment/copy";
import { ShopForm } from "../../components/ShopForm";

export default async function Shop({ params }: PageProps<"/shop/[id]">) {
  const [{ locale }, session, { id }] = await Promise.all([getPreferences(), getVerifiedVendorSession(), params]);
  if (!session) redirect("/verify-email");
  const copy = vendorCopy[locale];
  const shop = uuidSchema.safeParse(id).success ? await requireShop(session, id).catch(error => {
    if (error instanceof VendorError && error.code === "forbidden") return null;
    throw error;
  }) : null;
  return <section className="vendor-page">
    <a className="auth-link" href="/vendor/become-a-vendor">{copy.backToApplication}</a>
    <div className="vendor-header"><div><h1>{copy.shop}</h1>{shop && <p>{shop.name} · {copy.verified}{shop.official && " · " + copy.official}</p>}</div></div>
    {shop ? <><a className="auth-link" href={"/vendor/shop/" + shop.id + "/listings"}>{catalogCopy[locale].listings}</a> <a className="auth-link" href={"/vendor/shop/" + shop.id + "/orders"}>{fulfillmentCopy[locale].orders}</a> <a className="auth-link" href={"/vendor/shop/" + shop.id + "/earnings"}>{financeCopy[locale].earnings}</a><ShopForm locale={locale} shop={shop} /></> : <p>{copy.unavailableShop}</p>}
  </section>;
}
