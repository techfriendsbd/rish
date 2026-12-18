import type { ReactNode } from "react";
import { AppShell, shellMetadata, shellViewport } from "@rish/core/shell";
import "@rish/core/styles.css";

export const viewport = shellViewport;

export function generateMetadata() {
  return shellMetadata("storefront");
}

export default function Layout({ children }: { children: ReactNode }) {
  return <AppShell app="storefront">{children}</AppShell>;
}
