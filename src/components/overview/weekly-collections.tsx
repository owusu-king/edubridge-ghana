"use client";

import { ChartColumn, Table2 } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";
import { ColumnChart } from "@/components/charts/column-chart";
import { Section } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatMoney } from "@/lib/money";

export interface ChartWeek {
  from: string;
  to: string;
  /** "3 Nov – 9 Nov" */
  label: string;
  totalPesewas: number;
  /** The payments report for that week. */
  href: string;
}

/**
 * Money collected per week, as a section of its own: a chart whose columns open that week's payments, or the same
 * figures as a table.
 */
export function WeeklyCollections({
  title,
  currency,
  weeks,
  caption,
}: {
  title: string;
  currency: string;
  weeks: ChartWeek[];
  caption: string;
}) {
  const [asTable, setAsTable] = useState(false);
  const Icon = asTable ? ChartColumn : Table2;
  const switchTo = asTable ? "Show as a chart" : "Show as a table";
  return (
    <Section
      title={title}
      aside={
        <button
          type="button"
          onClick={() => setAsTable(!asTable)}
          aria-label={switchTo}
          title={switchTo}
          className="-my-1 grid size-control-sm place-items-center rounded-md text-ink-3 transition-colors hover:bg-subtle hover:text-ink"
        >
          <Icon aria-hidden="true" className="size-4" strokeWidth={1.75} />
        </button>
      }
    >
      {asTable ? (
        <TableFrame>
          <Table>
            <caption className="sr-only">{caption}</caption>
            <THead>
              <tr>
                <TH>Week</TH>
                <TH numeric>Collected</TH>
              </tr>
            </THead>
            <TBody>
              {weeks.map((w) => (
                <TR key={w.from}>
                  <TD>
                    <Link href={w.href as Route} className="text-ink hover:text-accent hover:underline">
                      {w.label}
                    </Link>
                  </TD>
                  <TD numeric>{formatMoney(w.totalPesewas, currency)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableFrame>
      ) : (
        <ColumnChart
          currency={currency}
          label={caption}
          empty="Nothing collected yet"
          columns={weeks.map((w) => ({
            key: w.from,
            label: w.label.split(" – ")[0]!,
            title: w.label,
            value: w.totalPesewas,
            href: w.href,
          }))}
        />
      )}
    </Section>
  );
}
