import { date, index, integer, pgSchema, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { orders } from "./order-schema.ts";

export const observability = pgSchema("rish_observability");
const time = (name: string) => timestamp(name, { withTimezone: true });

// Tab-local, short-lived identifiers. No credential, address, search query or IP is stored.
export const journeyEvents = observability.table("journey_events", {
  journeyId: uuid("journey_id").notNull(), stage: text().$type<"search" | "product" | "cart">().notNull(),
  occurredAt: time("occurred_at").defaultNow().notNull()
}, table => [primaryKey({ columns: [table.journeyId, table.stage] }), index().on(table.occurredAt)]);

export const journeyOrders = observability.table("journey_orders", {
  journeyId: uuid("journey_id").notNull(), orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  occurredAt: time("occurred_at").defaultNow().notNull()
}, table => [primaryKey({ columns: [table.journeyId, table.orderId] }), index().on(table.occurredAt)]);

// Counts are request outcomes, separate from validated payment attempt outcomes.
export const commerceCounters = observability.table("commerce_counters", {
  day: date().notNull(), operation: text().notNull(), outcome: text().notNull(), count: integer().notNull().default(1),
  alertCount: integer("alert_count").notNull().default(0), lastAt: time("last_at").defaultNow().notNull()
}, table => [primaryKey({ columns: [table.day, table.operation, table.outcome] })]);
