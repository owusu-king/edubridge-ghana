import { ActionButton } from "@/components/ui/action-forms";
import { StatusText } from "@/components/ui/badge";
import { Section } from "@/components/ui/layout";
import { CARD_BLOCK_REASON_LABELS } from "@/lib/cards";
import { formatDate } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import type { StudentCard } from "@/server/cards/service";
import { blockCardAction, issueStudentCardAction, openCardAction, recordCardAction } from "../cards/actions";
import { BlockCardDialog, PrintCards } from "../cards/card-controls";
import { WriteCard } from "../cards/write-card";

/** The student's ID card: issue, print or block it, and the cards they had before (SID). */
export function StudentCardSection({
  slug,
  studentId,
  name,
  enrolled,
  cards,
  timezone,
  taps,
}: {
  slug: string;
  studentId: string;
  name: string;
  /** Still at the school: only then can a card be issued or work. */
  enrolled: boolean;
  cards: StudentCard[];
  timezone: string;
  /** The school has Transport, whose staff read cards on the bus. */
  taps: boolean;
}) {
  const current = cards.find((c) => c.state !== "blocked");
  const blocked = cards.filter((c) => c.state === "blocked");
  return (
    <Section title="ID card">
      {current ? (
        <div className="space-y-3">
          <p className="text-base text-ink">
            {current.state === "left" ? (
              <StatusText tone="neutral">Not in use: the student has left</StatusText>
            ) : current.printedAt ? (
              <StatusText tone="positive">Printed {formatDate(current.printedAt, timezone)}</StatusText>
            ) : (
              <StatusText tone="caution">Not printed yet</StatusText>
            )}
            <span className="block text-sm text-ink-3">
              Issued {formatDate(current.issuedAt, timezone)} by {current.issuedBy}
            </span>
            {current.chipWrittenAt && (
              <span className="block text-sm text-ink-3">
                NFC card written {formatDate(current.chipWrittenAt, timezone)}
                {current.chipLockedAt && ", locked"}
              </span>
            )}
          </p>
          <div className="flex flex-wrap items-start gap-2">
            {current.state === "working" && (
              <PrintCards
                url={schoolPath(slug, "students/cards/print")}
                target={{ studentId }}
                title={`Print ${name}'s ID card`}
                size="sm"
              />
            )}
            {taps && current.state === "working" && (
              <WriteCard
                student={name}
                openCard={openCardAction.bind(null, slug, current.id)}
                record={recordCardAction.bind(null, slug, studentId, current.id)}
              />
            )}
            <BlockCardDialog
              action={blockCardAction.bind(null, slug, studentId, current.id)}
              student={name}
              canReplace={enrolled}
            />
          </div>
        </div>
      ) : enrolled ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-base text-ink-3">No card</p>
          <ActionButton action={issueStudentCardAction.bind(null, slug, studentId)} label="Issue a card" />
        </div>
      ) : (
        <p className="text-base text-ink-3">No card. The student has left the school.</p>
      )}
      {blocked.length > 0 && (
        <ul className="divide-y divide-line border-y border-line text-sm" aria-label="Blocked cards">
          {blocked.map((c) => (
            <li key={c.id} className="py-2 text-ink-2">
              Blocked {formatDate(c.blockedAt!, timezone)}: {CARD_BLOCK_REASON_LABELS[c.blockReason!]}
              <span className="block text-ink-3">
                {[c.blockNote, c.blockedBy && `by ${c.blockedBy}`].filter(Boolean).join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
