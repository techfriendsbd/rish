"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function StorefrontRetry({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <button type="button" className="store-secondary" aria-disabled={pending}
    onClick={() => { if (!pending) startTransition(() => router.refresh()); }}>
    {pending ? pendingLabel : label}
  </button>;
}
