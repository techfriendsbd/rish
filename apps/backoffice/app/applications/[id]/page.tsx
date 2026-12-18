import { notFound, redirect } from "next/navigation";
import { getBackofficeSession, staffToken } from "@rish/core/backoffice";
import { allows, StaffError } from "@rish/core/backoffice/contracts";
import { getPreferences } from "@rish/core/server-preferences";
import { reviewApplication } from "@rish/core/vendor/review";
import { uuidSchema } from "@rish/core/vendor/http";
import { vendorCopy } from "@rish/core/vendor/copy";
import { ProfileDetails, DocumentList, History } from "@rish/core/vendor/ui";
import { AccessFrame, PermissionDenied } from "../../components/AccessFrame";
import { ReviewForm } from "../../components/ReviewForm";

export default async function ReviewPage({ params }: PageProps<"/applications/[id]">) {
  const [{ locale }, principal, { id }] = await Promise.all([getPreferences(), getBackofficeSession(), params]);
  if (!principal) redirect("/sign-in");
  if (!allows(principal, "vendor.application.read")) return <AccessFrame locale={locale} principal={principal} current="applications"><PermissionDenied locale={locale} /></AccessFrame>;
  if (!uuidSchema.safeParse(id).success) notFound();
  const result = await reviewApplication(await staffToken(), id).catch(error => {
    if (error instanceof StaffError && error.code === "missing") return null;
    throw error;
  });
  if (!result) notFound();
  const { application, profile, files, historyFiles, history, shop, mayOpen, mayDecide } = result;
  const copy = vendorCopy[locale];
  return <AccessFrame locale={locale} principal={principal} current="applications">
    <a className="auth-link" href="/backoffice/applications">{copy.back}</a>
    <div className="vendor-header">
      <div><h1>{profile.businessName}</h1><p><bdi>{application.email}</bdi></p>
        <p className="vendor-muted">{copy.applicationId} · <bdi>{application.id}</bdi></p></div>
      <strong className="bo-status">{copy[application.status]} · {copy.submission} {application.submission.toLocaleString(locale)}</strong>
    </div>
    {shop && <section className="vendor-section">
      <h2>{copy.shop}</h2>
      <dl className="vendor-details">
        <div><dt>{copy.name}</dt><dd>{shop.name}</dd></div>
        <div><dt>{copy.shopId}</dt><dd>{shop.id}</dd></div>
        <div><dt>{copy.accountId}</dt><dd>{shop.accountId} · <bdi>{application.email}</bdi></dd></div>
        <div><dt>{copy.status}</dt><dd>{copy.verified}{shop.official && " · " + copy.official}</dd></div>
      </dl>
    </section>}
    <div className="vendor-review-grid">
      <section className="vendor-section"><h2>{copy.business}</h2><ProfileDetails locale={locale} profile={profile} /></section>
      <section className="vendor-section"><h2>{copy.documents}</h2>
        {mayOpen ? <DocumentList locale={locale} files={files} prefix="/backoffice/api/vendor-documents/" /> : <p>{copy.fileRestricted}</p>}
      </section>
    </div>
    <section className="vendor-section">
      <h2>{copy.review}</h2>
      {mayDecide ? <ReviewForm key={application.submission} locale={locale} id={id} submission={application.submission}
        canDecide={application.status === "submitted"} /> : <p>{copy.noDecision}</p>}
    </section>
    <History locale={locale} history={history} reviewer historyFiles={historyFiles} />
  </AccessFrame>;
}
