"use client";

import type { Route } from "next";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { axisCedis, niceTicks } from "@/lib/dashboard";
import { formatMoney } from "@/lib/money";

export interface Column {
  key: string;
  /** Under the column: "8 Sept". */
  label: string;
  /** In the tip and for screen readers: "8 Sept – 14 Sept". */
  title: string;
  /** What is counted so far, in minor units. */
  value: number;
  /** What is still expected on top of it: a lighter, dashed part with its range as a thin line. */
  expected?: { likely: number; low: number; high: number } | null;
  /** Where a click on the column leads. */
  href?: string;
}

/** How wide a label under a column is, with air around it, in pixels. */
const LABEL = 54;
/** The narrowest plot of each step: any phone, a card of 28rem, a card of 42rem. */
const PLOTS = [230, 370, 590] as const;

/** Whether the label of column `i` is written, for each width the card can have: as many as fit. */
function labelClass(i: number, count: number): string {
  const [small, medium, large] = PLOTS.map((plot) => i % Math.ceil((LABEL * count) / plot) === 0);
  return cn(
    small ? "block" : "hidden",
    medium ? "@md:block" : "@md:hidden",
    large ? "@2xl:block" : "@2xl:hidden",
  );
}

/**
 * Money as columns from one baseline (2026-12-28, after makolaRev's reports): labelled weeks, clean ticks, the highest column named.
 * The pointer picks the column under it anywhere across the plot: a soft band slides to it, the others step back and
 * the tip stands over it. Sizes are all in percent, so it is right before the page's script has run and at any width.
 * The figures are also in a table beside or behind every chart.
 */
export function ColumnChart({
  columns,
  currency,
  label,
  empty,
}: {
  columns: Column[];
  currency: string;
  /** What is plotted, for screen readers. */
  label: string;
  /** Said in the plot when every column is empty. */
  empty: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  // The last column shown, kept while the tip fades so it does not jump on its way out.
  const [last, setLast] = useState(0);
  const pick = (i: number) => {
    setActive(i);
    setLast(i);
  };
  const leave = (i: number) => setActive((a) => (a === i ? null : a));

  const money = (minor: number) => formatMoney(minor, currency);
  const height = (c: Column) => c.value + (c.expected?.likely ?? 0);
  /** The top of everything drawn for a column, its range included: the tip stands over it. */
  const reach = (c: Column) => c.value + (c.expected?.high ?? 0);
  const max = Math.max(0, ...columns.map(reach));
  const ticks = niceTicks(max, 4, currency);
  const top = ticks[ticks.length - 1] || 1;
  const compact = top >= 1_000_000;
  const axis = ticks.map((t) => axisCedis(t, compact, currency));
  const widest = axis.reduce((a, b) => (b.length > a.length ? b : a), "");
  const pct = (minor: number) => `${(minor / top) * 100}%`;
  const n = columns.length;
  const centre = (i: number) => `${((i + 0.5) / n) * 100}%`;

  const peakValue = Math.max(0, ...columns.map((c) => c.value));
  const peak = peakValue > 0 ? columns.findIndex((c) => c.value === peakValue) : -1;
  const shown = columns[Math.min(last, n - 1)];
  const shownAt = Math.min(last, n - 1);
  // A column too tall for the tip to stand over has it beside, on the side with room.
  const tall = shown ? (reach(shown) / top) * 100 > 70 : false;
  const right = shownAt < n / 2;

  return (
    <figure className="@container">
      <figcaption className="sr-only">{label}</figcaption>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 pt-6">
        <div aria-hidden="true" className="relative h-52 text-right text-xs text-ink-3 tabular-nums">
          {/* Gives the axis the width of its longest label. */}
          <span className="invisible whitespace-nowrap">{widest}</span>
          {ticks.map((t, i) => (
            <span
              key={t}
              className="absolute right-0 translate-y-1/2 whitespace-nowrap"
              style={{ bottom: pct(t) }}
            >
              {axis[i]}
            </span>
          ))}
        </div>
        <div className="relative h-52 min-w-0">
          {n > 0 && (
            <span
              aria-hidden="true"
              className={cn(
                "absolute -top-2 bottom-0 rounded-t-md bg-subtle transition-[left,opacity] duration-200 ease-out",
                active === null && "opacity-0",
              )}
              style={{ left: `${(shownAt / n) * 100}%`, width: `${100 / n}%` }}
            />
          )}
          {ticks.map((t) => (
            <span
              key={t}
              aria-hidden="true"
              className={cn("absolute inset-x-0 h-px", t === 0 ? "bg-line-strong" : "bg-line")}
              style={{ bottom: pct(t) }}
            />
          ))}
          {max === 0 && (
            <p className="absolute inset-0 grid place-items-center text-sm text-ink-3">{empty}</p>
          )}
          <ol className="absolute inset-0 flex items-end">
            {columns.map((c, i) => (
              <li key={c.key} className="h-full min-w-0 flex-1">
                <Slot
                  column={c}
                  name={`${c.title}: ${describe(c, money)}`}
                  onPick={() => pick(i)}
                  onLeave={() => leave(i)}
                >
                  <Marks column={c} pct={pct} dim={active !== null && active !== i} />
                </Slot>
              </li>
            ))}
          </ol>
          {peak >= 0 && (
            <span
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute text-xs font-semibold whitespace-nowrap text-ink tabular-nums transition-opacity",
                "-translate-x-1/2",
                active !== null && "opacity-0",
              )}
              style={{
                bottom: `calc(${pct(height(columns[peak]!))} + 4px)`,
                // Never over the axis or the card's edge.
                left: `clamp(2.5rem, ${centre(peak)}, calc(100% - 2.5rem))`,
              }}
            >
              {money(peakValue)}
            </span>
          )}
          {shown && (
            <div
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute z-10 w-max max-w-52 rounded-md border border-line bg-raised px-2.5 py-2 text-xs text-ink-3 shadow-popover transition-[left,bottom,opacity] duration-200 ease-out",
                tall ? (right ? "ml-5" : "-ml-5 -translate-x-full") : "-translate-x-1/2",
                active === null && "opacity-0",
              )}
              style={
                tall
                  ? { left: centre(shownAt), bottom: "58%" }
                  : {
                      left: `clamp(5.5rem, ${centre(shownAt)}, calc(100% - 5.5rem))`,
                      bottom: `calc(${pct(reach(shown))} + 10px)`,
                    }
              }
            >
              <strong className="block text-base font-semibold text-ink tabular-nums">
                {shown.expected ? `${money(height(shown))} expected` : money(shown.value)}
              </strong>
              <span className="block whitespace-nowrap">{shown.title}</span>
              {shown.expected && (
                <span className="block">
                  {shown.value > 0 && <>{money(shown.value)} collected so far. </>}
                  Forecast {money(shown.value + shown.expected.low)} to{" "}
                  {money(shown.value + shown.expected.high)}
                </span>
              )}
            </div>
          )}
        </div>
        <div aria-hidden="true" className="relative col-start-2 mt-2 h-4 text-xs text-ink-3">
          {columns.map((c, i) => (
            <span
              key={c.key}
              className={cn(
                "absolute whitespace-nowrap tabular-nums transition-colors",
                // The first and last stay inside the card.
                n > 6 && i === 0 ? "" : "-translate-x-1/2",
                active === i && "font-medium text-ink",
                labelClass(i, n),
              )}
              style={{ left: n > 6 && i === 0 ? 0 : centre(i) }}
            >
              {c.label}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}

function describe(c: Column, money: (minor: number) => string): string {
  if (!c.expected) return money(c.value);
  const { likely, low, high } = c.expected;
  return [
    c.value > 0 ? `${money(c.value)} collected` : null,
    `${money(likely)} expected (forecast, ${money(low)} to ${money(high)})`,
  ]
    .filter(Boolean)
    .join(", ");
}

/** One column's share of the plot: all of it answers the pointer, not only the column. */
function Slot({
  column,
  name,
  onPick,
  onLeave,
  children,
}: {
  column: Column;
  name: string;
  onPick: () => void;
  onLeave: () => void;
  children: ReactNode;
}) {
  const shared = {
    "aria-label": name,
    onPointerEnter: onPick,
    onPointerLeave: onLeave,
    onFocus: onPick,
    onBlur: onLeave,
    className:
      "relative flex size-full flex-col items-center justify-end rounded-sm px-px outline-none focus-visible:outline-2 focus-visible:outline-accent",
  };
  return column.href ? (
    <Link href={column.href as Route} {...shared}>
      {children}
    </Link>
  ) : (
    <div role="img" tabIndex={0} {...shared}>
      {children}
    </div>
  );
}

function Marks({ column, pct, dim }: { column: Column; pct: (minor: number) => string; dim: boolean }) {
  const { value, expected } = column;
  const fade = cn("transition-opacity duration-200", dim && "opacity-45");
  return (
    <>
      {expected && expected.high > 0 && (
        <span
          aria-hidden="true"
          className={cn("absolute z-[1] w-px bg-ink-2", fade)}
          style={{
            bottom: pct(value + expected.low),
            height: `max(1px, ${pct(expected.high - expected.low)})`,
          }}
        />
      )}
      {expected && expected.likely > 0 && (
        <span
          aria-hidden="true"
          className={cn(
            "block w-[70%] max-w-6 min-w-1 rounded-t-[4px] border border-b-0 border-dashed border-series bg-series/15",
            value > 0 && "mb-0.5",
            fade,
          )}
          style={{ height: `max(2px, ${pct(expected.likely)})` }}
        />
      )}
      {value > 0 && (
        <span
          aria-hidden="true"
          className={cn(
            "block w-[70%] max-w-6 min-w-1 bg-series",
            !expected?.likely && "rounded-t-[4px]",
            fade,
          )}
          style={{ height: `max(2px, ${pct(value)})` }}
        />
      )}
    </>
  );
}
