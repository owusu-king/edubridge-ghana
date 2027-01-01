import Link from "next/link";
import { buttonStyles } from "@/components/ui/button";
import { Section } from "@/components/ui/layout";
import { ActionButton } from "@/components/fees/finance-forms";
import { formatDate } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import {
  removeDocumentAction,
  removePhotoAction,
  uploadDocumentAction,
  uploadPhotoAction,
} from "./profile-actions";
import { UploadForm } from "./profile-controls";

/** The student's photograph, shown at the top of their page and on their ID card. */
export function PhotoSection({
  slug,
  studentId,
  hasPhoto,
  canManage,
}: {
  slug: string;
  studentId: string;
  hasPhoto: boolean;
  canManage: boolean;
}) {
  if (!canManage && !hasPhoto) return null;
  return (
    <Section title="Photo">
      {hasPhoto && (
        // eslint-disable-next-line @next/next/no-img-element -- private, access-checked route
        <img
          src={schoolPath(slug, `students/${studentId}/photo`)}
          alt="Student photograph"
          className="size-28 rounded-lg border border-line object-cover"
        />
      )}
      {canManage && (
        <div className="space-y-2">
          <UploadForm
            action={uploadPhotoAction.bind(null, slug, studentId)}
            label={hasPhoto ? "Replace the photo" : "Add a photo"}
            accept="image/png,image/jpeg,image/webp"
            submitLabel="Upload"
          />
          {hasPhoto && (
            <ActionButton
              action={removePhotoAction.bind(null, slug, studentId)}
              variant="danger-outline"
              label="Remove photo"
            />
          )}
        </div>
      )}
    </Section>
  );
}

/** Private papers (SIS-08): birth certificates, previous reports. */
export function DocumentsSection({
  slug,
  studentId,
  canManage,
  documents,
  timezone,
}: {
  slug: string;
  studentId: string;
  canManage: boolean;
  documents: { id: string; filename: string; sizeBytes: number; uploadedAt: Date; uploadedBy: string }[];
  timezone: string;
}) {
  return (
    <Section title="Documents" description="Private; downloads are recorded.">
      {documents.length > 0 ? (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface shadow-card">
          {documents.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <span className="min-w-0">
                <a
                  href={schoolPath(slug, `students/${studentId}/documents/${d.id}`)}
                  className="text-base break-words text-accent hover:underline"
                >
                  {d.filename}
                </a>
                <span className="block text-sm text-ink-3">
                  {Math.ceil(d.sizeBytes / 1024)} KB · {d.uploadedBy}, {formatDate(d.uploadedAt, timezone)}
                </span>
              </span>
              {canManage && (
                <ActionButton
                  action={removeDocumentAction.bind(null, slug, studentId, d.id)}
                  label="Remove"
                  variant="danger-outline"
                  ariaLabel={`Remove ${d.filename}`}
                />
              )}
            </li>
          ))}
        </ul>
      ) : (
        !canManage && <p className="text-base text-ink-3">None yet.</p>
      )}
      {canManage && (
        <UploadForm
          action={uploadDocumentAction.bind(null, slug, studentId)}
          label="Add a document (PDF, PNG or JPEG, 5 MB)"
          accept="application/pdf,image/png,image/jpeg"
          submitLabel="Upload"
        />
      )}
    </Section>
  );
}

/** The way to medical and emergency details (SIS-06), which have a page of their own because opening it is recorded. */
export function MedicalSection({ slug, studentId }: { slug: string; studentId: string }) {
  return (
    <Section title="Medical and emergency" description="Restricted; views are recorded.">
      <Link
        href={schoolPath(slug, `students/${studentId}/medical`)}
        className={buttonStyles("secondary", "sm")}
      >
        Open medical details
      </Link>
    </Section>
  );
}
