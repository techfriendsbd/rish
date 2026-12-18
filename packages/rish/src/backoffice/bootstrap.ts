import { activationLink, backofficeOrigin } from "./config.ts";
import { bootstrapSuperadmin } from "./staff-store.ts";
import { StaffError } from "./contracts.ts";

const origin = backofficeOrigin();
const args = process.argv.slice(2);
if (!origin || (args.length && (args.length !== 1 || args[0] !== "--recover"))) {
  console.error("Usage: pnpm backoffice:bootstrap [--recover] with RISH_BACKOFFICE_ORIGIN configured");
  process.exit(2);
}
try {
  const { token, row } = await bootstrapSuperadmin(args[0] === "--recover");
  console.log(`Private, single-use invitation for ${row.email} (24 hours):\n${activationLink(origin, token)}`);
} catch (error) {
  console.error(error instanceof StaffError && error.code === "conflict"
    ? "The designated account already exists. Use --recover only for deliberate access recovery."
    : "Could not initialize the designated account.");
  process.exit(1);
}
process.exit(0);
