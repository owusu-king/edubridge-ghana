import { ForbiddenError } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { DomainError } from "@/server/errors";
import { getRiderPhoto } from "@/server/transport/trips";
import { requireTenant } from "@/web/auth";

export const dynamic = "force-dynamic";

/** The photo of a child on this route, for staff on the bus (TRN-10). Never kept on the phone. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ school: string; routeId: string; studentId: string }> },
) {
  const { school, routeId, studentId } = await params;
  const { ctx } = await requireTenant(school);
  try {
    const file = await getRiderPhoto(db(), ctx, routeId, studentId);
    if (!file) return new Response("Not found", { status: 404 });
    return new Response(new Uint8Array(file.content), {
      headers: {
        "Content-Type": file.mime,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof DomainError || error instanceof ForbiddenError)
      return new Response("Not found", { status: 404 });
    throw error;
  }
}
