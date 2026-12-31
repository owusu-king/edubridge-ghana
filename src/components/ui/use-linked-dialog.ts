"use client";

import type { Route } from "next";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

/**
 * A dialog that a link can open (`?add=1`), for the quick actions in search. Closing it takes the word out of the
 * address, so a reload does not open it again and the same link works a second time. It closes at once, before the
 * address changes: a payment form must never stay on screen after it has been recorded.
 */
export function useLinkedDialog(param: string) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const linked = params.get(param) === "1";
  const [open, setOpen] = useState(linked);
  const [seen, setSeen] = useState(linked);
  if (linked !== seen) {
    setSeen(linked);
    if (linked) setOpen(true);
  }
  return {
    open,
    onOpenChange: (next: boolean) => {
      setOpen(next);
      if (next || !linked) return;
      const rest = new URLSearchParams(params);
      rest.delete(param);
      const query = rest.toString();
      router.replace((query ? `${pathname}?${query}` : pathname) as Route, { scroll: false });
    },
  };
}
