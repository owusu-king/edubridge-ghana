import { FilterForm, FilterSelect } from "@/components/ui/filters";
import type { Route } from "next";
import type { TermOption } from "@/web/terms";

/**
 * Chooses the term and campus a page shows (OVR-01), at once and without leaving the open tab. Either
 * list is left out when there is only one choice.
 */
export function ScopePicker({
  action,
  view,
  terms,
  termId,
  campuses,
  campusId,
}: {
  action: Route;
  /** The open tab, if the page has tabs: kept while the term or campus changes. */
  view?: string;
  terms: TermOption[];
  termId: string | null;
  campuses: { id: string; name: string }[];
  campusId: string | null;
}) {
  return (
    <FilterForm action={action} label="Choose what to show">
      {view && <input type="hidden" name="view" value={view} />}
      {terms.length > 1 && termId && (
        <FilterSelect name="term" label="Term" value={termId} className="max-sm:basis-full sm:min-w-52">
          {terms.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
              {t.isCurrent ? " (current)" : ""}
            </option>
          ))}
        </FilterSelect>
      )}
      {campuses.length > 1 && (
        <FilterSelect name="campus" label="Campus" value={campusId ?? ""}>
          <option value="">All campuses</option>
          {campuses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </FilterSelect>
      )}
    </FilterForm>
  );
}
