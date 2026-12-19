import { sql } from "drizzle-orm";
import type { IdentityTransaction } from "../auth/identity-store";
import { commerceCounters } from "@rish/db/observability-schema";

export async function launchMetrics(tx: IdentityTransaction) {
  const [journey] = await tx.execute<{ searches: number; search_products: number; products: number; product_carts: number; carts: number; cart_orders: number }>(sql`
    with stages as (select journey_id, bool_or(stage='search') search, bool_or(stage='product') product, bool_or(stage='cart') cart
      from rish_observability.journey_events where occurred_at >= now()-interval '30 days' group by journey_id),
    purchases as (select distinct j.journey_id from rish_observability.journey_orders j join rish_order.orders o on o.id=j.order_id
      where j.occurred_at>=now()-interval '30 days' and o.status='placed')
    select count(*) filter(where search)::int searches, count(*) filter(where search and product)::int search_products,
      count(*) filter(where product)::int products, count(*) filter(where product and cart)::int product_carts,
      count(*) filter(where cart)::int carts, count(*) filter(where cart and purchases.journey_id is not null)::int cart_orders
    from stages left join purchases using(journey_id)`);
  const [orders] = await tx.execute<{ placed: number; multi_shop: number }>(sql`
    select count(*)::int placed, count(*) filter(where (select count(*) from rish_order.sub_orders p where p.order_id=o.id)>1)::int multi_shop
    from rish_order.orders o where status='placed' and created_at>=now()-interval '30 days'`);
  const [delivery] = await tx.execute<{ delivered: number; on_time: number; returned: number; cod_shipped: number; cod_refused: number }>(sql`
    select count(*) filter(where p.delivered_at is not null)::int delivered,
      count(*) filter(where ((p.delivered_at at time zone 'Asia/Dhaka')::date <= (p.delivery_dates->>1)::date))::int on_time,
      count(*) filter(where p.fulfillment_state='returned')::int returned,
      count(*) filter(where o.payment_method='cod' and p.shipped_at is not null)::int cod_shipped,
      count(*) filter(where exists(select 1 from rish_order.parcel_events e where e.parcel_id=p.id and e.reason_code='cod_refusal'))::int cod_refused
    from rish_order.sub_orders p join rish_order.orders o on o.id=p.order_id where o.status='placed' and o.created_at>=now()-interval '30 days'`);
  const payments = await tx.execute<{ method: string; status: string; attempts: number }>(sql`
    select method,status,count(*)::int attempts from rish_order.payment_attempts where created_at>=now()-interval '30 days'
    group by method,status order by method,status`);
  const signals = await tx.select({ operation: commerceCounters.operation, outcome: commerceCounters.outcome,
    count: sql<number>`sum(${commerceCounters.count})::integer`.mapWith(Number),
    alerts: sql<number>`sum(${commerceCounters.alertCount})::integer`.mapWith(Number) }).from(commerceCounters)
    .where(sql`${commerceCounters.day} >= (now() at time zone 'UTC')::date - 29`).groupBy(commerceCounters.operation, commerceCounters.outcome)
    .orderBy(commerceCounters.operation, commerceCounters.outcome);
  return { journey, orders, delivery, payments: [...payments], signals };
}
