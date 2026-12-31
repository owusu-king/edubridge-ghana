import type { Route } from "next";
import type { ReactNode } from "react";
import { FilterForm, FilterSelect } from "@/components/ui/filters";
import type { TermOption } from "@/web/terms";

/** Chooses the term a page shows, at once. `children` are other choices made with it (whose lessons). */
export function TermPicker({
  action,
  view,
  terms,
  termId,
  children,
}: {
  action: Route;
  /** The page's open view, kept while the term changes. */
  view?: string;
  terms: TermOption[];
  termId: string;
  children?: ReactNode;
}) {
  return (
    <FilterForm action={action} label="Choose what to show">
      {view && <input type="hidden" name="view" value={view} />}
      <FilterSelect name="term" label="Term" value={termId} className="max-sm:basis-full sm:min-w-52">
        {terms.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
            {t.isCurrent ? " (current)" : ""}
          </option>
        ))}
      </FilterSelect>
      {children}
    </FilterForm>
  );
}
