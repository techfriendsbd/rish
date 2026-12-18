import type { Locale } from "@rish/core/i18n";
import { formatDate } from "@rish/core/i18n";
import { applicationStatuses, queueOptions } from "@rish/core/vendor/contracts";
import { vendorCopy } from "@rish/core/vendor/copy";
import { reviewQueue } from "@rish/core/vendor/review";

export async function VendorQueue({ locale, token, query, directory = false }: {
  locale: Locale; token: string | undefined; query: Record<string, string | string[] | undefined>; directory?: boolean;
}) {
  const copy = vendorCopy[locale];
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) if (typeof value === "string") params.set(name, value);
  const options = queueOptions(params);
  if (directory) options.status = "accepted";
  const { rows, hasMore } = await reviewQueue(token, options);
  const path = directory ? "/backoffice/vendors" : "/backoffice/applications";
  function pageLink(page: number) {
    const values = new URLSearchParams(params);
    values.set("page", String(page));
    return path + "?" + values;
  }

  return <>
    <div className="vendor-header"><h1>{directory ? copy.directory : copy.queue}</h1></div>
    <form action={path} className="vendor-filters">
      <div className="vendor-field">
        <label htmlFor="vendor-search">{copy.searchLabel}</label>
        <input id="vendor-search" name="q" type="search" defaultValue={options.query} maxLength={160} />
      </div>
      {!directory && <div className="vendor-field">
        <label htmlFor="application-status">{copy.status}</label>
        <select id="application-status" name="status" defaultValue={options.status ?? ""}>
          <option value="">{copy.all}</option>
          {applicationStatuses.filter(status => status !== "draft").map(status => <option key={status} value={status}>{copy[status]}</option>)}
        </select>
      </div>}
      <div className="vendor-field">
        <label htmlFor="submission-order">{copy.order}</label>
        <select id="submission-order" name="order" defaultValue={options.order}>
          <option value="oldest">{copy.oldest}</option><option value="newest">{copy.newest}</option>
        </select>
      </div>
      <button className="auth-button auth-button-primary">{copy.filter}</button>
    </form>
    {rows.length ? <ul className="vendor-queue">{rows.map(row => <li key={row.id}>
      <div className="vendor-line">
        <h2><a className="auth-link" href={"/backoffice/applications/" + row.id}>{directory ? row.shopName : row.businessName}</a></h2>
        <strong className="bo-status">{copy[row.status]}</strong>
      </div>
      <p><bdi>{row.email}</bdi></p>
      <p className="vendor-muted">{copy.submission} {row.submission.toLocaleString(locale)} · {row.submittedAt && formatDate(row.submittedAt, locale, { dateStyle: "medium", timeStyle: "short" })}</p>
      <p className="vendor-muted">{directory ? copy.shopId : copy.applicationId} · <bdi>{directory ? row.shopId : row.id}</bdi></p>
    </li>)}</ul> : <p className="vendor-muted">{directory ? copy.noResults : copy.empty}</p>}
    <nav className="vendor-actions" aria-label={directory ? copy.directory : copy.queue}>
      {options.page > 1 && <a className="auth-link" href={pageLink(options.page - 1)}>{copy.previous}</a>}
      {hasMore && <a className="auth-link" href={pageLink(options.page + 1)}>{copy.next}</a>}
    </nav>
  </>;
}
