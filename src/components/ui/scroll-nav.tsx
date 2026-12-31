"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** On a phone a row of tabs scrolls sideways: brings the current one into sight (horizontally only). */
export function useCurrentInSight(current: string) {
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = row.current;
    const link = nav?.querySelector<HTMLElement>("[aria-current]");
    if (nav && link && nav.scrollWidth > nav.clientWidth)
      // The nav is `relative`, so offsetLeft is measured from its own left edge.
      nav.scrollLeft = link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2;
  }, [current]);
  return row;
}

/** A named row of links that keeps its current link in sight. */
export function ScrollNav({
  label,
  current,
  className,
  children,
}: {
  label: string;
  current: string;
  className: string;
  children: ReactNode;
}) {
  const row = useCurrentInSight(current);
  return (
    <nav ref={row} aria-label={label} className={className}>
      {children}
    </nav>
  );
}
