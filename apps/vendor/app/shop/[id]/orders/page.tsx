import { redirect } from "next/navigation";
import { getVerifiedVendorSession } from "@rish/core/auth";
import { vendorParcels } from "@rish/core/fulfillment";
import { fulfillmentCopy } from "@rish/core/fulfillment/copy";
import { ParcelPanel } from "@rish/core/fulfillment/ui";
import { getPreferences } from "@rish/core/server-preferences";
import { VendorError } from "@rish/core/vendor/contracts";
import { uuidSchema } from "@rish/core/vendor/http";
import { catalogCopy } from "@rish/core/catalog/copy";

export default async function Page({ params }: PageProps<"/shop/[id]/orders">) {
  const [{ locale }, session, { id }] = await Promise.all([getPreferences(), getVerifiedVendorSession(), params]);
  if (!session) redirect("/verify-email");
  const c = fulfillmentCopy[locale];
  const data = uuidSchema.safeParse(id).success ? await vendorParcels(session, id).catch(error => {
    if (error instanceof VendorError && error.code === "forbidden") return null;
    throw error;
  }) : null;
  return <section className="vendor-page fulfillment-page">
    <a href={"/vendor/shop/" + id} className="auth-link">{catalogCopy[locale].backShop}</a>
    <header className="fulfillment-page-heading"><h1>{c.orders}</h1>{data && <p>{data.shop.name}</p>}</header>
    {data ? <>{data.parcels.length ? data.parcels.map(detail => <ParcelPanel key={detail.parcel.id} detail={detail}
      locale={locale} role="vendor" endpoint={`/vendor/api/shops/${id}/parcels/${detail.parcel.id}`} />) : <p>{c.emptyParcels}</p>}</> : <p>{c.forbidden}</p>}
  </section>;
}
