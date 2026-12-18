import { and, eq, isNull } from "drizzle-orm";
import { offers } from "@rish/db/catalog-schema";
import { shops } from "@rish/db/vendor-schema";

export const publicOfferCondition = and(eq(offers.status, "approved"), isNull(shops.suspendedAt));
