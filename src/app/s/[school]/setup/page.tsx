import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, FileSpreadsheet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { PageBar, PageHeader } from "@/components/ui/layout";
import { Views } from "@/components/ui/tabs";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { getSetupProgress } from "@/server/setup/progress";
import { cn } from "@/lib/cn";
import { isSetupPath, OPTIONAL_STEPS, type SetupPath } from "@/lib/setup";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { stepHref, stepInfo, whoCan } from "@/web/setup-steps";

export const metadata: Metadata = { title: "Setup guide" };

const PATHS: { path: SetupPath; label: string }[] = [
  { path: "fresh", label: "Starting fresh" },
  { path: "switch", label: "Moving from another system" },
];

/** What to take out of the old system before starting (the import pages accept these columns). */
const BRING = [
  {
    title: "Your student list",
    body: "One row per student: admission number, name, sex, date of birth, class, and a guardian's name, phone and relationship.",
    template: "/templates/students-import.csv",
  },
  {
    title: "What each family owes",
    body: "Admission number and balance owed, or paid ahead, on the day you switched.",
    template: "/templates/opening-balances.csv",
  },
  {
    title: "Your staff list",
    body: "One row per person. Only names are needed; add phone, email, position, department, employment type and start date if you have them.",
    template: "/templates/staff-import.csv",
  },
];

/**
 * The setup guide: the steps to get a school running, ticked off from its records. A school moving from another
 * system follows the same steps in the order an import needs, with what to bring from the old system first
 * (2026-11-19).
 */
export default async function SetupGuidePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ path?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  const path: SetupPath = isSetupPath(search.path) ? search.path : "fresh";
  const progress = await getSetupProgress(db(), ctx, path);
  if (!progress) notFound();
  const slug = ctx.tenant.slug;
  const optional = (s: (typeof progress.applicable)[number]) => OPTIONAL_STEPS.includes(s);
  const next = progress.applicable.find((s) => progress.steps[s].status !== "done" && !optional(s));
  const required = progress.applicable.filter((s) => !optional(s));

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: schoolPath(slug), label: "Home" }}
        title="Setup guide"
        help="Steps tick off by themselves as your records show they are done."
      />

      <PageBar>
        <Views
          label="Which guide"
          current={path}
          views={PATHS.map((p) => ({
            id: p.path,
            label: p.label,
            href: `${schoolPath(slug, "setup")}${p.path === "switch" ? "?path=switch" : ""}`,
          }))}
        />
        <p className="text-sm text-ink-3">
          {progress.done} of {progress.required} steps done
          {progress.complete ? ". Your school is set up." : ""}
        </p>
      </PageBar>

      {path === "switch" && (
        <section
          aria-labelledby="bring-heading"
          className="rounded-lg border border-line bg-surface p-5 shadow-card sm:p-6"
        >
          <h2 id="bring-heading" className="text-md font-semibold text-ink">
            Bring from your old system
          </h2>
          <p className="mt-1 max-w-2xl text-base text-ink-2">
            Export these lists. Keep the old system until your first EduBridge term is billed and checked.
          </p>
          <ul className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {BRING.map((b) => (
              <li key={b.title} className="flex gap-3">
                <FileSpreadsheet aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-accent" />
                <div className="min-w-0">
                  <p className="text-base font-medium text-ink">{b.title}</p>
                  <p className="mt-1 text-sm text-ink-2">{b.body}</p>
                  <a
                    href={b.template}
                    download
                    className="mt-2 inline-block text-sm text-accent hover:underline"
                  >
                    Download the template
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div>
        <div
          role="img"
          aria-label={`${progress.done} of ${progress.required} steps done`}
          className="flex gap-0.5"
        >
          {required.map((s) => (
            <span
              key={s}
              className={cn(
                "h-1.5 flex-1 first:rounded-l-full last:rounded-r-full",
                progress.steps[s].status === "done" ? "bg-positive" : "bg-subtle",
              )}
            />
          ))}
        </div>
      </div>

      <ol className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface shadow-card">
        {progress.applicable.map((step, i) => {
          const info = stepInfo(step, path);
          const state = progress.steps[step];
          const done = state.status === "done";
          const isNext = step === next;
          const permitted = allowed(ctx, info.permission);
          return (
            <li
              key={step}
              aria-current={isNext ? "step" : undefined}
              className={cn(
                "relative grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4 gap-y-3 px-4 py-4 sm:grid-cols-[2rem_minmax(0,1fr)_auto] sm:gap-x-5 sm:px-6",
                isNext && "bg-subtle/60",
              )}
            >
              {isNext && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-0.5 bg-accent" />}
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-8 items-center justify-center rounded-full text-sm font-semibold tabular-nums ring-1 ring-inset",
                  done
                    ? "bg-positive-soft text-positive ring-positive/30"
                    : isNext
                      ? "bg-surface text-accent ring-accent"
                      : "bg-surface text-ink-3 ring-line-strong",
                )}
              >
                {done ? <Check className="size-4" /> : i + 1}
              </span>
              <div className="min-w-0 space-y-1 pt-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h2 className="text-md font-semibold text-ink">
                    {info.title}
                    <span className="sr-only">
                      {done ? " (done)" : state.status === "started" ? " (started)" : " (to do)"}
                    </span>
                  </h2>
                  {isNext && <Badge tone="accent">Next</Badge>}
                  {optional(step) && !done && <Badge>If you need it</Badge>}
                </div>
                {!done && <p className="text-base text-ink-2">{info.why}</p>}
                <p className="flex items-start gap-1.5 text-sm text-ink-3">
                  {done && <Check aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-positive" />}
                  <span>{state.detail}</span>
                </p>
                {step === "teachers" &&
                  path === "switch" &&
                  allowed(ctx, "staff.manage") &&
                  ctx.campusIds === null && (
                    <p className="text-sm">
                      <Link href={schoolPath(slug, "staff/import")} className="text-accent hover:underline">
                        Import your staff list
                      </Link>
                    </p>
                  )}
                {step === "teachers" && allowed(ctx, "academics.manage") && (
                  <p className="text-sm">
                    <Link href={schoolPath(slug, "classes")} className="text-accent hover:underline">
                      Choose class teachers under Classes
                    </Link>
                  </p>
                )}
              </div>
              <div className="col-start-2 sm:col-start-auto sm:justify-self-end">
                {permitted ? (
                  <Link
                    href={stepHref(slug, step) as Route}
                    className={buttonStyles(isNext ? "primary" : "secondary", isNext ? "md" : "sm")}
                  >
                    {info.action}
                  </Link>
                ) : (
                  <p className="max-w-48 text-sm text-ink-3">The {whoCan(info.permission)} does this.</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
