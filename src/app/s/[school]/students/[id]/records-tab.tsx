import type { TenantContext } from "@/server/tenancy/service";
import { allowed } from "@/server/authz/permissions";
import { listStudentCards } from "@/server/cards/service";
import { db } from "@/server/db/client";
import { listPriorRecords, releaseBalance } from "@/server/passport/records";
import { listStudentDocuments } from "@/server/students/profile";
import { moneyFormatter } from "@/lib/money";
import { ENROLLED_STATUSES, type StudentStatus } from "@/lib/students";
import { LearnerRecords } from "./learner-records";
import { DocumentsSection, MedicalSection, PhotoSection } from "./profile-extras";
import { StudentCardSection } from "./student-card";

/** The Records tab of a student: papers and earlier schools, then the photo, the ID card and medical details. */
export async function RecordsTab({
  ctx,
  student,
}: {
  ctx: TenantContext;
  student: { id: string; fullName: string; status: StudentStatus; photo: boolean };
}) {
  const slug = ctx.tenant.slug;
  const timezone = ctx.tenant.timezone;
  const viewAll = allowed(ctx, "students.view_all");
  const canTransfer = allowed(ctx, "transfers.manage");
  const canManage = allowed(ctx, "students.manage");
  const [documents, prior, cards, owed] = await Promise.all([
    viewAll ? listStudentDocuments(db(), ctx, student.id) : null,
    viewAll ? listPriorRecords(db(), ctx, student.id) : [],
    allowed(ctx, "cards.manage") ? listStudentCards(db(), ctx, student.id) : null,
    canTransfer ? releaseBalance(db(), ctx, student.id) : null,
  ]);
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-6">
        {documents && (
          <DocumentsSection
            slug={slug}
            studentId={student.id}
            canManage={canManage}
            documents={documents}
            timezone={timezone}
          />
        )}
        <LearnerRecords
          prior={prior}
          downloadUrl={canTransfer ? `/s/${slug}/students/${student.id}/record` : null}
          timezone={timezone}
          owed={owed && owed > 0 ? moneyFormatter(ctx.tenant.currencyCode)(owed) : null}
        />
      </div>
      <div className="space-y-6">
        <PhotoSection slug={slug} studentId={student.id} hasPhoto={student.photo} canManage={canManage} />
        {cards && (
          <StudentCardSection
            slug={slug}
            studentId={student.id}
            name={student.fullName}
            enrolled={ENROLLED_STATUSES.includes(student.status)}
            cards={cards}
            timezone={timezone}
            taps={ctx.features.includes("transport")}
          />
        )}
        {allowed(ctx, "students.medical") && <MedicalSection slug={slug} studentId={student.id} />}
      </div>
    </div>
  );
}
