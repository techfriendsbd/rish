import type { ReactNode } from "react";
import { AppShell, shellMetadata, shellViewport } from "@rish/core/shell";
import "@rish/core/styles.css";
import "@rish/core/fulfillment/styles.css";
import "@rish/core/finance/styles.css";
import "@rish/core/catalog/styles.css";
import "@rish/core/vendor/styles.css";
import "@rish/core/auth/styles.css";
import "./backoffice.css";

export const viewport = shellViewport;

export function generateMetadata() {
  return shellMetadata("backoffice");
}

export default function Layout({ children }: { children: ReactNode }) {
  return <AppShell app="backoffice">{children}</AppShell>;
}
