"use client";

import { traceJourney } from "./journey";
import { useEffect } from "react";

export function ProductView({ id }: { id: string }) {
  useEffect(() => {
    traceJourney("product");
    void fetch(`/api/catalog/views?id=${id}`, { method: "POST", keepalive: true }).catch(() => {});
  }, [id]);
  return null;
}
