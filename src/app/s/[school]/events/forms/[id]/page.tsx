import type { ReactNode } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge, StatusText } from "@/components/ui/badge";
import { FilterForm, FilterSelect } from "@/components/ui/filters";
import { Facts, PageBar, PageHeader, Section } from "@/components/ui/layout";
import { ListCard, Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Views } from "@/components/ui/tabs";
import { Figures } from "@/components/overview/figures";
import { RowActionMenu } from "@/components/ui/row-menu";
import { db } from "@/server/db/client";
import { getConsentForm } from "@/server/events/consent";
import { formatCalendarDate, formatDateTime } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { allowed } from "@/server/authz/permissions";
import { requireTenant } from "@/web/auth";
import {
  cancelConsentAction,
  changeDeadlineAction,
  paperAnswerAction,
  remindConsentAction,
} from "../../actions";
import { CancelFormDialog, DeadlineDialog, PaperAnswerDialog, RemindDialog } from "../../event-controls";

export const metadata: Metadata = { title: "Consent form" };

/** One consent form: its wording, and each child's answer (teachers: their classes only). */
export default async function ConsentFormPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; id: string }>;
  searchParams: Promise<{ class?: string; view?: string }>;
}) {
  const [{ school, id }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "events.view")) notFound();
  if (!allowed(ctx, "consent.view")) notFound();
  const slug = ctx.tenant.slug;
  const form = await getConsentForm(db(), ctx, id, { classId: search.class });
  if (!form) notFound();
  const tz = ctx.tenant.timezone;
  const classId = form.classes.some((c) => c.id === search.class) ? search.class : undefined;

  const base = schoolPath(slug, `events/forms/${form.id}`);
  const view = search.view === "form" ? "form" : "answers";
  const { counts } = form;
  // The latest answer counts; all are kept, with who gave them.
  const inCard = (children: ReactNode) =>
    form.classes.length > 1 ? (
      <ListCard
        toolbar={
          <FilterForm action={base} label="Choose a class">
            <FilterSelect name="class" label="Class" value={classId ?? ""}>
              <option value="">Every class</option>
              {form.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </FilterSelect>
          </FilterForm>
        }
      >
        {children}
      </ListCard>
    ) : (
      <TableFrame>{children}</TableFrame>
    );

  return (
    <div className="space-y-6">
      <PageHeader
        level={2}
        back={{ href: schoolPath(slug, "events/forms"), label: "Consent forms" }}
        title={form.title}
        status={
          form.cancelled ? (
            <Badge tone="critical">Cancelled</Badge>
          ) : form.open ? (
            <Badge tone="accent">Taking answers</Badge>
          ) : (
            <Badge>Closed</Badge>
          )
        }
        description={`${form.audienceLabel} · answers until the end of ${formatCalendarDate(form.deadline)}`}
        actions={
          form.canManage && (
            <>
              {form.open && counts.waiting > 0 && form.canRemind && (
                <RemindDialog
                  action={remindConsentAction.bind(null, slug, form.id)}
                  waiting={counts.waiting}
                  smsPaused={ctx.billing.state === "limited"}
                />
              )}
              <RowActionMenu
                label={`More actions for ${form.title}`}
                size="md"
                items={[
                  {
                    label: "Change deadline",
                    dialog: (
                      <DeadlineDialog
                        action={changeDeadlineAction.bind(null, slug, form.id)}
                        deadline={form.deadline}
                      />
                    ),
                  },
                  {
                    label: "Cancel form",
                    danger: true,
                    dialog: (
                      <CancelFormDialog
                        action={cancelConsentAction.bind(null, slug, form.id)}
                        title={form.title}
                      />
                    ),
                  },
                ]}
              />
            </>
          )
        }
      />

      <PageBar>
        <Views
          label="Consent form"
          current={view}
          views={[
            { id: "answers", label: "Answers", href: base },
            { id: "form", label: "The form", href: `${base}?view=form` },
          ]}
        />
      </PageBar>

      {view === "form" && (
        <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
          <Section title="What families agree to">
            <p className="text-base whitespace-pre-line text-ink-2">{form.body}</p>
          </Section>
          <Section title="Details">
            <Facts
              items={[
                ...(form.event
                  ? [
                      { term: "Event", detail: form.event.title },
                      { term: "When", detail: form.event.when },
                    ]
                  : []),
                { term: "Sent by", detail: form.by },
                { term: "Sent", detail: formatDateTime(form.createdAt, tz) },
                {
                  term: "Families told",
                  detail: `${form.pushCount} by notification, ${form.smsCount} by SMS`,
                },
                ...(form.lastRemindedAt
                  ? [{ term: "Last told", detail: formatDateTime(form.lastRemindedAt, tz) }]
                  : []),
              ]}
            />
          </Section>
        </div>
      )}

      {view === "answers" && (
        <>
          <Figures
            items={[
              { label: "Yes", value: counts.yes },
              { label: "No", value: counts.no },
              { label: "Waiting", value: counts.waiting },
              { label: counts.children === 1 ? "Child" : "Children", value: counts.children },
            ]}
          />
          {form.children.length === 0 ? (
            <p className="text-base text-ink-3">No children on this form.</p>
          ) : (
            inCard(
              <Table>
                <caption className="sr-only">Answers for {form.title}</caption>
                <THead>
                  <tr>
                    <TH>Child</TH>
                    <TH className="hidden sm:table-cell">Class</TH>
                    <TH>Answer</TH>
                    <TH className="hidden md:table-cell">Given by</TH>
                    {form.canManage && <TH className="sr-only">Actions</TH>}
                  </tr>
                </THead>
                <TBody>
                  {form.children.map((c) => (
                    <TR key={c.studentId}>
                      <TD>
                        <span className="font-medium text-ink">{c.name}</span>
                        <span className="block text-sm text-ink-3">{c.admissionNumber}</span>
                      </TD>
                      <TD className="hidden sm:table-cell">{c.className ?? "No class"}</TD>
                      <TD>
                        {c.answer === "yes" ? (
                          <StatusText tone="positive">Yes</StatusText>
                        ) : c.answer === "no" ? (
                          <StatusText tone="critical">No</StatusText>
                        ) : (
                          <StatusText tone="neutral">Waiting</StatusText>
                        )}
                        {c.note && <span className="block text-sm text-ink-2">“{c.note}”</span>}
                        {c.changed && <span className="block text-sm text-ink-3">Answer changed</span>}
                      </TD>
                      <TD className="hidden text-sm text-ink-2 md:table-cell">
                        {c.answeredBy}
                        {c.answeredAt && (
                          <span className="block text-ink-3">{formatDateTime(c.answeredAt, tz)}</span>
                        )}
                      </TD>
                      {form.canManage && (
                        <TD className="text-right">
                          {c.guardians.length > 0 && (
                            <PaperAnswerDialog
                              action={paperAnswerAction.bind(null, slug, form.id, c.studentId)}
                              child={c.name}
                              guardians={c.guardians}
                            />
                          )}
                        </TD>
                      )}
                    </TR>
                  ))}
                </TBody>
              </Table>,
            )
          )}
        </>
      )}
    </div>
  );
}
