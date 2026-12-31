"use client";

import { useId } from "react";
import { DateInput } from "@/components/ui/date-field";

/**
 * Downloads a statement for a date range (FIN-12). A plain form: the dates go to the statement address as ?from=&to= and
 * the PDF opens.
 */
export function StatementRangeForm({ href, today }: { href: string; today: string }) {
  const id = useId();
  return (
    <details className="group text-sm">
      <summary className="inline-flex h-control-sm cursor-pointer items-center rounded-md px-2.5 font-medium text-ink-2 hover:bg-subtle hover:text-ink">
        Statement for a period
      </summary>
      <form
        action={href}
        method="get"
        target="_blank"
        className="mt-2 flex flex-wrap items-end gap-3 px-2.5 pb-1"
      >
        <div className="w-40 space-y-1">
          <label htmlFor={`${id}-from`} className="block text-ink-2">
            From
          </label>
          <DateInput id={`${id}-from`} name="from" max={today} required />
        </div>
        <div className="w-40 space-y-1">
          <label htmlFor={`${id}-to`} className="block text-ink-2">
            To
          </label>
          <DateInput id={`${id}-to`} name="to" max={today} defaultValue={today} required />
        </div>
        <button
          type="submit"
          className="inline-flex h-control items-center rounded-md border border-line-strong bg-surface px-3 font-medium text-ink hover:bg-subtle"
        >
          Download
        </button>
      </form>
    </details>
  );
}
