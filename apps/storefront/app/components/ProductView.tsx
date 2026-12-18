"use client";

import { useEffect } from "react";

export function ProductView({ id }: { id: string }) {
  useEffect(() => {
    void fetch(`/api/catalog/views?id=${id}`, { method: "POST", keepalive: true }).catch(() => {});
  }, [id]);
  return null;
}
