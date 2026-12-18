export const testAddress = {
  name: "Checkout fixture", email: "checkout@example.invalid", phone: "01700000000",
  division: "Dhaka", district: "Dhaka", area: "Test thana", addressLine: "Designated test address"
};

import { connectDatabase } from "../packages/db/src/client";
import { cleanupCartFixture, createCartFixture } from "./cart-fixtures";

export async function cleanupCheckoutFixture(fixture: Awaited<ReturnType<typeof createCartFixture>>, guests: string[]) {
  const db = connectDatabase(1);
  try {
    await db.begin(async tx => {
      // Only delete orders/quotes belonging to this designated fixture.
      await tx`delete from rish_order.orders where address->>'email' = ${fixture.tag + "@example.invalid"}`;
      await tx`delete from rish_order.quotes where request->'address'->>'email' = ${fixture.tag + "@example.invalid"}`;
    });
  } finally { await db.end(); }
  await cleanupCartFixture(fixture, guests);
}
