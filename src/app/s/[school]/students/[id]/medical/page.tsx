import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/layout";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { getStudent } from "@/server/students/service";
import { getStudentMedical } from "@/server/students/profile";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { saveMedicalAction } from "../profile-actions";
import { MedicalForm } from "../profile-controls";

export const metadata: Metadata = { title: "Medical information" };

/** SIS-06: restricted to the Proprietor, Head teacher and Administrator; opening this page is recorded. */
export default async function MedicalPage({ params }: { params: Promise<{ school: string; id: string }> }) {
  const { school, id } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "students.medical")) notFound();
  const student = await getStudent(db(), ctx, id);
  if (!student) notFound();
  const medical = await getStudentMedical(db(), ctx, id);
  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: schoolPath(ctx.tenant.slug, `students/${id}`), label: student.fullName }}
        title="Medical and emergency information"
        description="Seen only by the Proprietor, Head teacher and Administrator. Every view and change is recorded."
      />
      <MedicalForm
        action={saveMedicalAction.bind(null, ctx.tenant.slug, id)}
        values={medical ? { ...medical, updatedAt: null } : {}}
      />
    </div>
  );
}
