import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EyeOff, Lock, MessageSquareText } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/layout";
import { allowed } from "@/server/authz/permissions";
import { aiAvailability } from "@/server/ai/gateway";
import { assistantStatus, listAssistantQueries } from "@/server/assistant/service";
import { db } from "@/server/db/client";
import { formatDateTime } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { askAssistantAction } from "./actions";
import { AssistantWorkspace, type PastQuestion, type SuggestionGroup } from "./workspace";

export const metadata: Metadata = { title: "Assistant" };

/**
 * The school assistant (AI): questions answered from the school's own records, within what the person may
 * see, with every question recorded. Leaders see everyone's questions (as with the audit log). Redesigned
 * 2026-12-02: a composer, answers as a conversation with their checks and sources, starting questions by topic.
 */
export default async function AssistantPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "assistant.use")) notFound();
  const slug = ctx.tenant.slug;
  const everyone = allowed(ctx, "audit.view");
  const [history, status] = await Promise.all([
    listAssistantQueries(db(), ctx, { everyone }),
    assistantStatus(db(), ctx),
  ]);
  const availability = status.platform && status.school ? await aiAvailability(db(), ctx, "assistant") : null;
  const off = !status.platform
    ? "AI is not switched on for EduBridge yet."
    : !status.school
      ? `The Proprietor has not turned the assistant on for this school${allowed(ctx, "assistant.manage") ? " (Settings, Assistant)" : ""}.`
      : availability && !availability.available
        ? availability.message
        : null;

  // Starting questions for the parts of the school this person can see.
  const suggestions: SuggestionGroup[] = [
    ...(allowed(ctx, "fees.view")
      ? [
          {
            topic: "Fees",
            questions: ["How much have we collected this term?", "Which families owe the most?"],
          },
        ]
      : []),
    ...(allowed(ctx, "attendance.take")
      ? [
          {
            topic: "Attendance",
            questions: [
              "Which classes have the highest absenteeism this term?",
              "Which students are absent most often?",
            ],
          },
        ]
      : []),
    ...(allowed(ctx, "assessment.enter")
      ? [
          {
            topic: "Results",
            questions: [
              "Which students have declining results?",
              "Which teachers have not finished entering marks?",
            ],
          },
        ]
      : []),
    ...(allowed(ctx, "staff.view")
      ? [{ topic: "People", questions: ["Who is on leave this week?", "How many staff do we have?"] }]
      : []),
    ...(allowed(ctx, "inventory.view") || allowed(ctx, "library.view")
      ? [
          {
            topic: "Operations",
            questions: [
              ...(allowed(ctx, "inventory.view") ? ["Which stock items are running low?"] : []),
              ...(allowed(ctx, "library.view") ? ["How many library books are overdue?"] : []),
            ],
          },
        ]
      : []),
  ];

  const past: PastQuestion[] = history.map((q) => ({
    id: q.id,
    question: q.question,
    answer: q.answer,
    status: q.status,
    when: formatDateTime(q.createdAt, ctx.tenant.timezone),
    ...(everyone ? { by: `${q.askedBy}${q.bySupport ? " (EduBridge support)" : ""}` } : {}),
    read: q.tools.map((t) => t.name.replace(/_/g, " ")),
    uncheckedFigures: q.uncheckedFigures,
  }));

  return (
    <div className="space-y-8">
      <PageHeader
        title="Assistant"
        description="Ask about the school in plain words. Answers come from the records you can see."
        bordered={false}
      />
      <ul className="-mt-4 flex flex-wrap gap-2 text-xs text-ink-2" aria-label="How the assistant works">
        <li className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1">
          <Lock aria-hidden="true" className="size-3.5 text-ink-3" />
          Read-only: it never changes anything
        </li>
        {(status.deidentified || !status.shareNames) && (
          <li className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1">
            <EyeOff aria-hidden="true" className="size-3.5 text-ink-3" />
            Names stay private: the AI sees references
          </li>
        )}
      </ul>
      {off ? (
        <EmptyState
          icon={<MessageSquareText />}
          title="The assistant is not on"
          description={`${off} Insights shows the same figures.`}
          action={
            <Link href={schoolPath(slug, "insights") as Route} className={buttonStyles("secondary")}>
              Open Insights
            </Link>
          }
        />
      ) : (
        <AssistantWorkspace
          action={askAssistantAction.bind(null, slug)}
          schoolPath={schoolPath(slug)}
          suggestions={suggestions.filter((g) => g.questions.length > 0)}
          history={past}
          everyone={everyone}
        />
      )}
    </div>
  );
}
