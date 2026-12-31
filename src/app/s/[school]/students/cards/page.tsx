import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { IdCard } from "lucide-react";
import { ActionButton } from "@/components/ui/action-forms";
import { Alert } from "@/components/ui/alert";
import { StatusText } from "@/components/ui/badge";
import { FilterForm, FilterSelect } from "@/components/ui/filters";
import { EmptyState, PageBar, PageHeader } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { allowed } from "@/server/authz/permissions";
import { getClassCards, hasCardPhone } from "@/server/cards/service";
import { db } from "@/server/db/client";
import { listClassOptions } from "@/server/students/service";
import type { CardPhoto } from "@/lib/cards";
import { formatDate } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { blockCardAction, issueClassCardsAction, openCardAction, recordCardAction } from "./actions";
import { BlockCardMenu, PrintCards } from "./card-controls";
import { WriteCard } from "./write-card";

export const metadata: Metadata = { title: "ID cards" };

/** Whether the student's photo can go on a card. On a phone it is shown under the name, so the table fits. */
function PhotoState({ photo }: { photo: CardPhoto }) {
  if (photo === "ready") return "Ready";
  if (photo === "missing") return <StatusText tone="caution">No photo</StatusText>;
  return (
    <>
      <StatusText tone="caution">Cannot be printed</StatusText>
      <span className="block text-sm text-ink-3">Upload it again as JPEG or PNG</span>
    </>
  );
}

/** Students' ID cards, a class at a time (SID-01): who has one, who needs a photo first, and the print file. */
export default async function StudentCardsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ class?: string }>;
}) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "cards.manage")) notFound();
  const slug = ctx.tenant.slug;
  const [classes, hasPhone] = await Promise.all([listClassOptions(db(), ctx), hasCardPhone(db(), ctx)]);
  const asked = (await searchParams).class;
  const classId = classes.some((c) => c.id === asked) ? asked! : (classes[0]?.id ?? null);
  const list = classId ? await getClassCards(db(), ctx, classId) : null;
  const students = list?.students ?? [];
  const working = students.filter((s) => s.card);
  const without = students.length - working.length;
  const fresh = working.filter((s) => !s.card!.printedAt).length;
  // Taps are part of the Transport add-on (D-ID-1).
  const taps = ctx.features.includes("transport");
  const noPhoto = students.filter((s) => s.photo !== "ready").length;

  return (
    <div className="space-y-6">
      <PageHeader title="ID cards" back={{ href: schoolPath(slug, "students"), label: "Students" }} />

      {!hasPhone && (
        <Alert tone="info">
          Lost cards ask the finder to call the school, but no phone number is set.{" "}
          {allowed(ctx, "school.settings.manage") ? (
            <Link href={schoolPath(slug, "settings")} className="font-medium underline">
              Add it in Settings
            </Link>
          ) : (
            "Ask the Proprietor or Administrator to add it in Settings"
          )}{" "}
          before printing.
        </Alert>
      )}

      {!list ? (
        <EmptyState icon={<IdCard />} title="No classes" description="Set up classes first." />
      ) : (
        <>
          <PageBar
            actions={
              <>
                {working.length > 0 && (
                  <PrintCards
                    url={schoolPath(slug, "students/cards/print")}
                    target={{ classId: list.classId }}
                    title={`Print ID cards for ${list.className}`}
                    counts={{ fresh, all: working.length }}
                    variant={without === 0 && fresh > 0 ? "primary" : "secondary"}
                  />
                )}
                {without > 0 && (
                  <ActionButton
                    action={issueClassCardsAction.bind(null, slug, list.classId)}
                    label={`Issue ${without} ${without === 1 ? "card" : "cards"}`}
                    variant="primary"
                    size="md"
                  />
                )}
              </>
            }
          >
            <FilterForm action={schoolPath(slug, "students/cards")} label="Choose class">
              <FilterSelect name="class" label="Class" value={list.classId}>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </FilterSelect>
            </FilterForm>
            <p className="text-sm text-ink-3 tabular-nums">
              {working.length} of {students.length} have a card
            </p>
          </PageBar>
          {taps && working.length > 0 && (
            <p className="text-sm text-ink-2">
              Bus scanners read the printed code. For tap cards, open this page in Chrome on an Android phone
              with NFC and choose Write.
            </p>
          )}
          {noPhoto > 0 && (
            <p className="text-sm text-ink-2">
              {noPhoto} {noPhoto === 1 ? "student needs" : "students need"} a photo. Without one the card has
              an empty box.
            </p>
          )}
          {students.length === 0 ? (
            <EmptyState
              icon={<IdCard />}
              title="No students this term"
              description="Place students in this class first."
            />
          ) : (
            <TableFrame>
              <Table>
                <caption className="sr-only">ID cards, {list.className}</caption>
                <THead>
                  <tr>
                    <TH>Student</TH>
                    <TH className="hidden sm:table-cell">Photo</TH>
                    <TH>Card</TH>
                    <TH>
                      <span className="sr-only">Actions</span>
                    </TH>
                  </tr>
                </THead>
                <TBody>
                  {students.map((s) => (
                    <TR key={s.studentId}>
                      <TD>
                        <Link
                          href={schoolPath(slug, `students/${s.studentId}`)}
                          className="font-medium text-ink hover:underline"
                        >
                          {s.name}
                        </Link>
                        <span className="block font-mono text-xs text-ink-3">{s.admissionNumber}</span>
                        {s.photo !== "ready" && (
                          <span className="mt-1 block text-sm sm:hidden">
                            <PhotoState photo={s.photo} />
                          </span>
                        )}
                      </TD>
                      <TD className="hidden sm:table-cell">
                        <PhotoState photo={s.photo} />
                      </TD>
                      <TD>
                        {s.card ? (
                          <>
                            {s.card.printedAt ? (
                              <StatusText tone="positive">Printed</StatusText>
                            ) : (
                              <StatusText tone="caution">Not printed yet</StatusText>
                            )}
                            <span className="block text-sm text-ink-3">
                              {s.card.printedAt
                                ? formatDate(s.card.printedAt, ctx.tenant.timezone)
                                : `Issued ${formatDate(s.card.issuedAt, ctx.tenant.timezone)}`}
                            </span>
                            {s.card.chipWrittenAt && (
                              <span className="block text-sm text-ink-3">NFC card written</span>
                            )}
                          </>
                        ) : (
                          <span className="text-ink-3">No card</span>
                        )}
                      </TD>
                      <TD className="w-px text-right">
                        {s.card && (
                          <div className="flex items-center justify-end gap-1.5">
                            {taps && (
                              <WriteCard
                                student={s.name}
                                openCard={openCardAction.bind(null, slug, s.card.id)}
                                record={recordCardAction.bind(null, slug, s.studentId, s.card.id)}
                              />
                            )}
                            <BlockCardMenu
                              action={blockCardAction.bind(null, slug, s.studentId, s.card.id)}
                              student={s.name}
                            />
                          </div>
                        )}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableFrame>
          )}
        </>
      )}
    </div>
  );
}
