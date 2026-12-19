import { formatDate, formatNumber, formatTaka, type Locale } from "../i18n";
import { fulfillmentCopy } from "../fulfillment/copy";
import { financeCopy } from "./copy";
import type { LedgerRow, vendorEarnings, staffFinance } from "./service";
import { MatchCollection, ParcelFinanceActions, PreparePayout, RecordCollection, ReviewException } from "./actions";
import type { ReactNode } from "react";

type VendorView = Awaited<ReturnType<typeof vendorEarnings>>;
type FinanceView = Awaited<ReturnType<typeof staffFinance>>;
type VendorRow = VendorView["rows"][number];
const date = (value: Date, locale: Locale) => formatDate(new Date(value), locale, { dateStyle: "medium", timeStyle: "short" });
const calendar = (value: string, locale: Locale) => formatDate(new Date(value + "T00:00:00+06:00"), locale);
const rate = (bps: number, locale: Locale) => formatNumber(bps / 100, locale, { maximumFractionDigits: 2 }) + "%";

export function FinanceSummary({ summary, schedule, locale }: { summary: VendorView["summary"]; schedule: VendorView["schedule"]; locale: Locale }) {
  const c = financeCopy[locale], money = (value: number) => formatTaka(value, locale);
  return <section className="finance-summary">
    <dl className="finance-balances"><div><dt>{c.eligible}</dt><dd>{money(summary.eligiblePoisha)}</dd></div>
      <div><dt>{c.held}</dt><dd>{money(summary.heldPoisha)}</dd></div><div><dt>{c.prepared}</dt><dd>{money(summary.preparedPoisha)}</dd></div></dl>
    <p className="finance-muted">{c.nextCutoff} <strong>{calendar(schedule.nextCutoff, locale)}</strong></p>
    <dl className="finance-totals">
      {([[c.gross, summary.grossPoisha], [c.shopDiscount, summary.shopDiscountPoisha], [c.funding, summary.platformFundingPoisha],
        [c.commission, summary.commissionPoisha], [c.fees, summary.feesPoisha], [c.collected, summary.collectedPoisha],
        [c.refund, summary.refundPoisha], [c.refunded, summary.refundRecordedPoisha], [c.reversal, summary.reversalPoisha],
        [c.adjustments, summary.adjustmentPoisha], [c.net, summary.netPoisha]] as const)
        .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{money(value)}</dd></div>)}
    </dl>
  </section>;
}

function Table({ headers, children, label, numbers = [] }: { headers: string[]; children: ReactNode; label: string; numbers?: string[] }) {
  return <div className="finance-table-wrap"><table className="finance-table" aria-label={label}>
    <thead><tr>{headers.map(header => <th key={header} scope="col" className={numbers.includes(header) ? "finance-number" : undefined}>{header}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table></div>;
}

function Cell({ label, children, numeric = false }: { label: string; children: ReactNode; numeric?: boolean }) {
  return <td data-label={label} className={numeric ? "finance-number" : undefined}>{children}</td>;
}

function Allocation({ row, locale, staffRow, editable }: { row: VendorRow | LedgerRow; locale: Locale; staffRow?: LedgerRow; editable: boolean }) {
  const c = financeCopy[locale], a = row.amounts;
  const fields = [[c.expected, a.customerTotalPoisha], [c.shopDiscount, a.shopDiscountPoisha], [c.funding, a.platformFundingPoisha],
    [c.deliveryFees, a.deliveryFeesPoisha], [c.processingFee, a.processingFeePoisha], [c.collected, a.collectedPoisha],
    [c.refunded, a.refundRecordedPoisha], [c.reversal, a.reversalPoisha], [c.adjustments, a.adjustmentPoisha]] as const;
  return <details className="finance-allocation"><summary>{c.details}</summary>
    <dl>{fields.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{formatTaka(value, locale)}</dd></div>)}</dl>
    <p className="finance-muted">{c.policy} · {c[row.policySource as keyof Pick<typeof c, "checkout" | "legacy_confirmed" | "legacy_estimate">]}</p>
    <p>{c.commissionRates}</p><ul className="finance-compact-list">{row.commissionLines.map(line => <li key={line.offerId}>
      <bdi>{line.offerId}</bdi> · {rate(line.rateBps, locale)} · {formatTaka(line.commissionPoisha, locale)}</li>)}</ul>
    {row.adjustments.length > 0 && <><p>{c.adjustments}</p><ul className="finance-compact-list">{row.adjustments.map((change, index) =>
      <li key={index}>{formatTaka(change.amountPoisha, locale)} · {change.reason} · {date(change.createdAt, locale)}</li>)}</ul></>}
    {row.refund && <p>{c.refund} · {fulfillmentCopy[locale].refundStates[row.refund.status]}</p>}
    {staffRow && <>{staffRow.paymentReference && <p>{c.paymentReference} · <bdi>{staffRow.paymentReference}</bdi></p>}
      {staffRow.refund?.reference && <p>{c.refundRef} · <bdi>{staffRow.refund.reference}</bdi></p>}
      {staffRow.events.length > 0 && <details><summary>{c.sourceEvents}</summary><ul className="finance-compact-list">{staffRow.events.map(event =>
        <li key={event.id}>{fulfillmentCopy[locale].actions[event.kind as keyof typeof fulfillmentCopy.en.actions]} · {date(event.createdAt, locale)} · <bdi>{event.id}</bdi></li>)}</ul></details>}
      {editable && <ParcelFinanceActions locale={locale} row={staffRow} />}</>}
  </details>;
}

export function EarningsTable({ rows, locale, staff = false, editable = false, orderAccess = false }: {
  rows: (LedgerRow | VendorRow)[]; locale: Locale; staff?: boolean; editable?: boolean; orderAccess?: boolean;
}) {
  const c = financeCopy[locale];
  if (!rows.length) return <p>{c.noResults}</p>;
  return <Table label={c.ledger} headers={[c.parcel, c.gross, c.commission, c.fees, c.refund, c.net, c.status]} numbers={[c.gross, c.commission, c.fees, c.refund, c.net]}>
    {rows.map(row => {
      const a = row.amounts;
      const staffRow = staff ? row as LedgerRow : undefined;
      return <tr key={row.parcelId}>
        <Cell label={c.parcel}><div className="finance-source">{staff && <strong>{row.shopName}</strong>}
          <span className="finance-id">{row.parcelId}</span>
          <span className="finance-muted">{c.order} · <bdi>{row.orderId}</bdi></span>
          {!staff && <a href={`/vendor/shop/${row.shopId}/orders`}>{fulfillmentCopy[locale].orders}</a>}
          {staff && orderAccess && <a href={"/backoffice/orders/" + row.orderId}>{c.viewOrder}</a>}
          <Allocation row={row} locale={locale} staffRow={staffRow} editable={editable} />
        </div></Cell>
        <Cell numeric label={c.gross}>{formatTaka(a.grossPoisha, locale)}</Cell>
        <Cell numeric label={c.commission}>{formatTaka(a.commissionPoisha, locale)}</Cell>
        <Cell numeric label={c.fees}>{formatTaka(a.deliveryFeesPoisha + a.processingFeePoisha, locale)}</Cell>
        <Cell numeric label={c.refund}>{formatTaka(a.refundPoisha, locale)}</Cell>
        <Cell numeric label={c.net}><strong>{formatTaka(a.netPoisha, locale)}</strong></Cell>
        <Cell label={c.status}><div className="finance-status">
          <strong className={row.balanceState === "review" ? "finance-warning" : "finance-state"}>{c.balance[row.balanceState]}</strong>
          <span>{fulfillmentCopy[locale].statuses[row.fulfillmentState]}</span>
          {row.eligibleAt && <small>{c.eligibility} · {date(row.eligibleAt, locale)}</small>}
          {row.issues.length > 0 && <ul className="finance-issues">{row.issues.map(issue => <li key={issue}>{c.issues[issue]}</li>)}</ul>}
        </div></Cell>
      </tr>;
    })}
  </Table>;
}

export function PaymentTables({ data, locale, editable }: { data: FinanceView; locale: Locale; editable: boolean }) {
  const c = financeCopy[locale];
  return <>
    <section className="finance-section"><h2>{c.payments}</h2>
      {data.payments.length ? <Table label={c.payments} headers={[c.order, c.amount, c.status, c.reference]} numbers={[c.amount]}>
        {data.payments.map(p => <tr key={p.id}>
          <Cell label={c.order}><span className="finance-id">{p.orderId}</span></Cell>
          <Cell label={c.amount} numeric><div className="finance-source"><span>{formatTaka(p.amountPoisha, locale)}</span>
            {p.amountPoisha !== p.expectedPoisha || p.currency !== p.expectedCurrency ? <small className="finance-warning">{c.expected} · {formatTaka(p.expectedPoisha, locale)}</small> : null}</div></Cell>
          <Cell label={c.status}><div className="finance-status"><strong>{c.paymentStatus[p.status]}</strong>
            {p.validatedAt && <small>{date(p.validatedAt, locale)}</small>}</div></Cell>
          <Cell label={c.reference}><div className="finance-source"><bdi>{p.providerReference}</bdi>
            {p.validationId && <small>{c.validation} · <bdi>{p.validationId}</bdi></small>}
            {p.bankTransactionId && <small>{c.bankReference} · <bdi>{p.bankTransactionId}</bdi></small>}</div></Cell>
        </tr>)}</Table> : <p>{c.noPayments}</p>}
    </section>
    <section className="finance-section"><h2>{c.exception}</h2>{data.exceptions.length ? <Table label={c.exception} headers={[c.reference, c.status, c.note, c.action]}>
      {data.exceptions.map(({ exception, review, orderId }) => <tr key={exception.id}>
        <Cell label={c.reference}><div className="finance-source"><bdi>{exception.reference}</bdi>{orderId && <small>{c.order} · {orderId}</small>}
          {exception.validationId && <small>{c.validation} · {exception.validationId}</small>}
          {exception.observation.bankTransactionId && <small>{c.bankReference} · {exception.observation.bankTransactionId}</small>}
          {exception.observation.amountPoisha != null && <small>{formatTaka(exception.observation.amountPoisha, locale)} · {exception.observation.currency}</small>}
          <small>{date(exception.createdAt, locale)}</small></div></Cell>
        <Cell label={c.status}><div className="finance-status"><strong className={review ? undefined : "finance-warning"}>{review ? c.reviewed : c.open}</strong>
          <span>{c.paymentIssues[exception.reason as keyof typeof c.paymentIssues] ?? exception.reason}</span></div></Cell>
        <Cell label={c.note}>{review?.note ?? "—"}</Cell>
        <Cell label={c.action}>{editable && !review && <ReviewException locale={locale} id={exception.id} />}</Cell>
      </tr>)}</Table> : <p>{c.noExceptions}</p>}</section>
  </>;
}

export function CollectionTables({ data, locale, editable }: { data: FinanceView; locale: Locale; editable: boolean }) {
  const c = financeCopy[locale];
  const rows = data.collections;
  return <section className="finance-section"><h2>{c.cod}</h2>
    {editable && <RecordCollection locale={locale} />}
    {rows.length ? <Table label={c.cod} headers={[c.reference, c.amount, c.matched, c.date, c.action]} numbers={[c.amount]}>
      {rows.map(row => <tr key={row.id}>
        <Cell label={c.reference}><div className="finance-source"><strong>{row.provider}</strong><bdi>{row.reference}</bdi></div></Cell>
        <Cell label={c.amount} numeric>{formatTaka(row.amountPoisha, locale)}</Cell>
        <Cell label={c.matched}>{row.parcelId ? <div className="finance-source"><strong>{row.shopName}</strong><span className="finance-id">{row.parcelId}</span>
          <small>{c.order} · {row.orderId}</small></div> : <span className="finance-warning">{c.unmatched}</span>}</Cell>
        <Cell label={c.date}>{date(row.recordedAt, locale)}</Cell>
        <Cell label={c.action}>{editable && <MatchCollection locale={locale} id={row.id} parcelId={row.parcelId} />}</Cell>
      </tr>)}</Table> : <p>{c.noCollections}</p>}
    <h2>{c.ledger}</h2><EarningsTable rows={data.rows.filter(row => row.paymentMethod === "cod")} locale={locale} staff editable={editable} />
  </section>;
}

export function PayoutHistory({ runs, locale, staff = false, editable = false }: { runs: VendorView["runs"]; locale: Locale; staff?: boolean; editable?: boolean }) {
  const c = financeCopy[locale];
  if (!runs.length) return <p>{c.noRuns}</p>;
  const headers: string[] = [c.cutoff, c.parcels, c.net, c.status];
  if (staff) headers.push(c.action);
  return <Table label={c.payouts} headers={headers} numbers={[c.parcels, c.net]}>{runs.map(run =>
    <tr key={run.id}>
      <Cell label={c.cutoff}><div className="finance-source"><strong>{calendar(run.cutoff, locale)}</strong><small>{calendar(run.periodStart, locale)} – {calendar(run.cutoff, locale)}</small></div></Cell>
      <Cell numeric label={c.parcels}>{formatNumber(run.parcels, locale)}</Cell>
      <Cell numeric label={c.net}><strong>{formatTaka(run.netPoisha, locale)}</strong></Cell>
      <Cell label={c.status}><div className="finance-status"><strong className={run.stale ? "finance-warning" : "finance-state"}>{run.stale ? c.stale : c.runStatus}</strong>
        <small>{date(run.preparedAt, locale)}</small></div></Cell>
      {staff && <Cell label={c.action}>{run.stale ? editable && <PreparePayout refresh cutoff={run.cutoff} locale={locale} /> :
        <a href={"/backoffice/api/finance/payouts/" + run.id + "/export"}>{c.export}</a>}</Cell>}
    </tr>)}</Table>;
}
