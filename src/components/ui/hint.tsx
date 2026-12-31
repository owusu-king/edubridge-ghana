"use client";

import { CircleQuestionMark } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/**
 * Help kept behind a small "?" beside a heading, so pages carry figures and not paragraphs. Opened by a click or tap
 * (never by hovering, which touch screens cannot do); closed by Escape, or by clicking elsewhere. The panel is placed
 * under the nearest `relative` parent (the heading's row), so it never runs off a phone's screen.
 *
 * Only for explanation. Warnings about money, privacy or anything that cannot be undone stay on the page.
 */
export function Hint({ about, children }: { about: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <span ref={root}>
      <button
        type="button"
        aria-label={`About ${about}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        // The icon is small; the area that takes a tap is not.
        className="relative inline-flex size-5 items-center justify-center rounded-full text-ink-3 transition-colors before:absolute before:-inset-2.5 hover:text-ink"
      >
        <CircleQuestionMark aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
      </button>
      <span
        id={id}
        role="status"
        className={
          open
            ? "absolute top-full left-0 z-20 mt-1.5 block w-[min(20rem,calc(100vw-2rem))] animate-menu-in rounded-lg border border-line bg-raised px-3.5 py-3 text-sm font-normal text-ink-2 shadow-overlay"
            : "hidden"
        }
      >
        {open && children}
      </span>
    </span>
  );
}
