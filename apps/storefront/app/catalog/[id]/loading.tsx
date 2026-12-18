import { getPreferences } from "@rish/core/server-preferences";
import { detailCopy } from "../../components/detail-copy";

export default async function Loading() {
  const { locale } = await getPreferences();
  return <div className="store-state" role="status">{detailCopy[locale].loading}</div>;
}
