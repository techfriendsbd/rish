import { redirect } from "next/navigation";
import { getVerifiedVendorSession } from "@rish/core/auth";
import { vendorCatalog } from "@rish/core/catalog";
import { catalogCopy } from "@rish/core/catalog/copy";
import { getPreferences } from "@rish/core/server-preferences";
import { VendorError } from "@rish/core/vendor/contracts";
import { uuidSchema } from "@rish/core/vendor/http";
import { Listings } from "../../../components/Listings";

export default async function Page({ params }: PageProps<"/shop/[id]/listings">) {
  const [{ locale }, session, { id }] = await Promise.all([getPreferences(), getVerifiedVendorSession(), params]);
  if (!session) redirect("/verify-email");
  const c = catalogCopy[locale];
  const data = uuidSchema.safeParse(id).success ? await vendorCatalog(session, id).catch(error => {
    if (error instanceof VendorError && error.code === "forbidden") return null;
    throw error;
  }) : null;
  return <section className="catalog-page">
    <header><a className="auth-link" href={"/vendor/shop/" + id}>{c.backShop}</a>
      <h1>{c.listings}</h1>{data && <p className="vendor-muted">{data.shop.name}</p>}</header>
    {data ? <Listings data={data} locale={locale} /> : <p>{c.forbidden}</p>}
  </section>;
}
