import { redirect } from "next/navigation";
import { getVerifiedVendorSession, signOutApp } from "@rish/core/auth";
import { getPreferences } from "@rish/core/server-preferences";
import { getOwnApplication, ownShop } from "@rish/core/vendor";
import { blankProfile, documentPolicy, editable } from "@rish/core/vendor/contracts";
import { catalogCopy } from "@rish/core/catalog/copy";
import { vendorCopy } from "@rish/core/vendor/copy";
import { DocumentList, History, ProfileDetails } from "@rish/core/vendor/ui";
import { ApplicationForm } from "../components/ApplicationForm";

async function signOutVendor() {
  "use server";
  await signOutApp("vendor");
  redirect("/verify-email");
}

export default async function BecomeAVendor() {
  const [{ locale }, session] = await Promise.all([getPreferences(), getVerifiedVendorSession()]);
  if (!session) redirect("/verify-email");
  const copy = vendorCopy[locale];
  const data = await getOwnApplication(session);
  const status = data?.application.status ?? "draft";
  const shop = status === "accepted" ? await ownShop(session) : null;
  const lastDecision = data?.history.filter(event => event.kind !== "submitted").at(-1);

  return <section className="auth-screen vendor-page" aria-labelledby="vendor-title">
    <div className="vendor-header">
      <div><h1 id="vendor-title">{copy.become}</h1>
        <p className="vendor-muted">{copy.verifiedEmail} · <bdi>{session.email}</bdi></p></div>
      <form action={signOutVendor}><button className="auth-button auth-button-quiet">{copy.signOut}</button></form>
    </div>
    {status !== "draft" && <section className="vendor-state" aria-label={copy.status}>
      <strong>{copy[status]}</strong>
      <p>{copy[status + "Detail" as "submittedDetail" | "correctionsDetail" | "acceptedDetail" | "declinedDetail"]}</p>
      {["corrections", "accepted", "declined"].includes(status) && lastDecision?.reason && <p className="vendor-reason">{lastDecision.reason}</p>}
      {shop?.suspendedAt && <><strong>{catalogCopy[locale].suspendedAccess}</strong>{shop.suspensionReason && <p>{shop.suspensionReason}</p>}</>}
      {shop && !shop.suspendedAt && <a className="auth-button auth-button-primary" href={"/vendor/shop/" + shop.id}>{copy.openShop}</a>}
    </section>}
    {editable(status) ? <ApplicationForm key={data?.application.submission ?? 0} locale={locale}
      initial={data?.application.profile ?? blankProfile} files={data?.files ?? []} policy={documentPolicy()}
      correction={status === "corrections"} /> : data && <>
      <section className="vendor-section"><h2>{copy.business}</h2><ProfileDetails locale={locale} profile={data.application.profile} /></section>
      <section className="vendor-section"><h2>{copy.documents}</h2><DocumentList locale={locale} files={data.files} prefix="/vendor/api/documents/" /></section>
    </>}
    {data && <History locale={locale} history={data.history} />}
  </section>;
}
