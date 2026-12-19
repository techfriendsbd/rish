import { pgSchema } from "drizzle-orm/pg-core";

export const foundation = pgSchema("rish_foundation");

export * from "./identity-schema.ts";

export * from "./backoffice-schema.ts";

export * from "./vendor-schema.ts";

export * from "./catalog-schema.ts";

export * from "./cart-schema.ts";

export * from "./storefront-schema.ts";

export * from "./order-schema.ts";

export * from "./finance-schema.ts";

export * from "./observability-schema.ts";
