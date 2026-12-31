import type { ReactNode } from "react";
import { PageBar, PageHeader } from "@/components/ui/layout";
import { Views } from "@/components/ui/tabs";
import { schoolPath } from "@/lib/routes";
import { termQuery } from "@/web/terms";

/** The top of a class's subject: its marks, and the comments printed beside them, are two views of one thing. */
export function SubjectHeader({
  slug,
  cls,
  subject,
  term,
  view,
  facts,
  actions,
}: {
  slug: string;
  cls: { id: string; name: string };
  subject: { id: string; name: string };
  term: { id: string; label: string };
  view: "marks" | "comments";
  facts?: string;
  actions?: ReactNode;
}) {
  const q = termQuery(term.id);
  const base = schoolPath(slug, `assessment/${cls.id}/subjects/${subject.id}`);
  return (
    <>
      <PageHeader
        level={2}
        back={{ href: `${schoolPath(slug, `assessment/${cls.id}`)}${q}&view=marks`, label: cls.name }}
        title={subject.name}
        description={[cls.name, term.label, facts].filter(Boolean).join(" · ")}
        help="Each student is graded out of 100, rounded, once every part has a mark. Comments are printed on the report card with the subject teacher's name. Both lock when the card is published."
      />
      <PageBar actions={actions}>
        <Views
          label={subject.name}
          views={[
            { id: "marks", label: "Marks", href: `${base}${q}` },
            { id: "comments", label: "Comments", href: `${base}/comments${q}` },
          ]}
          current={view}
        />
      </PageBar>
    </>
  );
}
