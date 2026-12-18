import Link from "next/link";
import { ShellNotFound } from "@rish/core/shell";
import { getPreferences } from "@rish/core/server-preferences";
import { fulfillmentCopy } from "@rish/core/fulfillment/copy";

export default async function NotFound() {
  const { locale } = await getPreferences();
  return <div><ShellNotFound app="storefront" /><p><Link href="/orders">{fulfillmentCopy[locale].recover}</Link></p></div>;
}
