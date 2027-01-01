import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface FigureItem {
  label: string;
  value: ReactNode;
  /** The report the figure comes from. */
  href?: string;
  note?: ReactNode;
}

/** How a figure widens so the last row has no empty place: `i` of `n`, two across, or four on a laptop. */
function span(i: number, n: number): string {
  const across = Math.min(n, 4);
  const over = n % across;
  const lastRow = over > 0 && i === n - 1 ? across - over + 1 : 1;
  return cn(
    n % 2 === 1 && i === n - 1 && "col-span-2",
    lastRow === 1
      ? "lg:col-span-1"
      : lastRow === 2
        ? "lg:col-span-2"
        : lastRow === 3
          ? "lg:col-span-3"
          : "lg:col-span-4",
  );
}

/** Headline figures in one outlined panel, divided by hairlines. Each figure links to its report. */
export function Figures({ items, className }: { items: FigureItem[]; className?: string }) {
  return (
    <dl
      className={cn(
        // The hairlines are the panel showing between its cells, so they are right however the cells wrap.
        "panel grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line shadow-card",
        items.length === 1 && "lg:grid-cols-1",
        items.length === 3 && "lg:grid-cols-3",
        items.length >= 4 && "lg:grid-cols-4",
        className,
      )}
    >
      {items.map((item, i) => (
        <div key={item.label} className={cn("min-w-0 bg-surface px-5 py-4", span(i, items.length))}>
          <dt className="text-sm text-ink-3">{item.label}</dt>
          <dd className="mt-1">
            {item.href ? (
              <Link
                href={item.href as Route}
                className="font-display text-lg text-ink tabular-nums decoration-line-strong underline-offset-4 transition-colors hover:text-accent hover:underline sm:text-xl"
              >
                {item.value}
              </Link>
            ) : (
              <span className="font-display text-lg text-ink tabular-nums sm:text-xl">{item.value}</span>
            )}
            {item.note && <p className="mt-1 text-sm text-ink-3">{item.note}</p>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
