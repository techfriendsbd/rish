import type { workloadReport } from "@rish/core/marketplace/reports";
import { cartCopy } from "@rish/core/cart/copy";
import { formatNumber, type Locale } from "@rish/core/i18n";

const copy = { en: { title: "Marketplace measures · last 30 days", search: "Search to product", product: "Product to cart", cart: "Cart to placed order", multi: "Multi-shop orders", delivery: "Delivered by promised date", returns: "Returned parcels", cod: "Doorstep COD refusals", data: "Browser journeys are tab-local. Placed orders include COD and validated online payments. Rates use observed records; a blank denominator means no data.", payment: "Payment attempts by method and status", alerts: "Checkout and payment request outcomes", count: "Requests", alert: "Alerts", disputes: "Dispute reporting awaits the claims workflow.", empty: "No records in this period." },
  bn: { title: "মার্কেটপ্লেসের পরিমাপ · গত ৩০ দিন", search: "সার্চ থেকে পণ্য", product: "পণ্য থেকে কার্ট", cart: "কার্ট থেকে স্থাপিত অর্ডার", multi: "একাধিক দোকানের অর্ডার", delivery: "প্রতিশ্রুত তারিখের মধ্যে ডেলিভারি", returns: "ফেরত পার্সেল", cod: "ডেলিভারির সময় ক্যাশ অন ডেলিভারি প্রত্যাখ্যান", data: "ব্রাউজারের প্রতিটি ট্যাবের যাত্রা আলাদা। স্থাপিত অর্ডারে ক্যাশ অন ডেলিভারি ও যাচাইকৃত অনলাইন পেমেন্ট রয়েছে। কোনো রেকর্ড না থাকলে হার দেখানো হয় না।", payment: "পদ্ধতি ও অবস্থা অনুযায়ী পেমেন্ট প্রচেষ্টা", alerts: "চেকআউট ও পেমেন্ট অনুরোধের ফলাফল", count: "অনুরোধ", alert: "সতর্কতা", disputes: "বিরোধের প্রতিবেদন দাবি নিষ্পত্তির কার্যপ্রবাহের অপেক্ষায় রয়েছে।", empty: "এই সময়ে কোনো রেকর্ড নেই।" } };

type Metrics = NonNullable<Awaited<ReturnType<typeof workloadReport>>["operations"]>["metrics"];
const operationLabels = { en: { "checkout.quote": "Checkout quote", "checkout.place": "Order placement", "payment.start": "Hosted payment session", "payment.notification": "Payment callback" },
  bn: { "checkout.quote": "চেকআউট কোট", "checkout.place": "অর্ডার স্থাপন", "payment.start": "হোস্টেড পেমেন্ট সেশন", "payment.notification": "পেমেন্ট কলব্যাক" } };
const outcomeLabels = { en: { failed: "Failed", cancelled: "Cancelled", exception: "Reconciliation exception", unavailable: "Unavailable", pending: "Pending", paid: "Paid", expired: "Expired" },
  bn: { failed: "ব্যর্থ", cancelled: "বাতিল", exception: "হিসাব মেলানোর সমস্যা", unavailable: "অনুপলব্ধ", pending: "অপেক্ষমাণ", paid: "পরিশোধিত", expired: "মেয়াদ শেষ" } };
export function LaunchMetrics({ metrics, locale }: { metrics: Metrics; locale: Locale }) {
  const c = copy[locale], n = (value: number) => formatNumber(value, locale, { maximumFractionDigits: 1 });
  const { journey, orders, delivery } = metrics;
  const rates = [[c.search, journey.search_products, journey.searches], [c.product, journey.product_carts, journey.products], [c.cart, journey.cart_orders, journey.carts],
    [c.multi, orders.multi_shop, orders.placed], [c.delivery, delivery.on_time, delivery.delivered], [c.returns, delivery.returned, delivery.delivered], [c.cod, delivery.cod_refused, delivery.cod_shipped]] as const;
  const label = (outcome: string) => outcome in outcomeLabels[locale] ? outcomeLabels[locale][outcome as keyof typeof outcomeLabels.en] : outcome.replace("http_", "HTTP ");
  return <section className="market-section"><h2>{c.title}</h2><p className="bo-muted">{c.data}</p><dl className="market-metrics">{rates.map(([name, numerator, denominator]) => <div key={name}><dt>{name}</dt><dd>{denominator ? `${n(numerator / denominator * 100)}%` : "—"}<small className="market-ratio">{n(numerator)} / {n(denominator)}</small></dd></div>)}</dl>
    <h3>{c.payment}</h3>{!metrics.payments.length && <p>{c.empty}</p>}<ul className="market-report-list">{metrics.payments.map(row => <li key={row.method + row.status}><span>{cartCopy[locale].payments[row.method as keyof typeof cartCopy.en.payments] ?? row.method}</span><span>{label(row.status)}</span><strong>{n(row.attempts)}</strong></li>)}</ul>
    <h3>{c.alerts}</h3>{!metrics.signals.length && <p>{c.empty}</p>}<ul className="market-report-list">{metrics.signals.map(row => <li key={row.operation + row.outcome}><span>{operationLabels[locale][row.operation as keyof typeof operationLabels.en]} · {label(row.outcome)}</span><span>{c.count} · {n(row.count)}</span><span>{c.alert} · {n(row.alerts)}</span></li>)}</ul>
    <p className="bo-muted">{c.disputes}</p></section>;
}
