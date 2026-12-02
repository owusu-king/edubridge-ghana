"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Content that opens and closes smoothly (2026-12-01): its height grows from nothing to what it holds while it fades
 * in, and the reverse, instead of jumping. Closed, it is out of reach of the keyboard and assistive technology
 * (`inert`), but stays in the page, so a form's folded fields still submit. Reduced motion makes it instant
 * (globals.css).
 */
export function Collapse({
  open,
  id,
  className,
  children,
}: {
  open: boolean;
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      id={id}
      inert={!open}
      className={cn(
        "grid transition-[grid-template-rows] duration-250 ease-out",
        open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <div
          className={cn(
            // Visibility changes at the end of the fade, so closed content is truly hidden once it has gone.
            "transition-[opacity,visibility] duration-200 ease-out",
            open ? "visible opacity-100 delay-75" : "invisible opacity-0",
            className,
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
