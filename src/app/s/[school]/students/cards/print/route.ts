import { z } from "zod";
import { CARD_LAYOUTS, CARD_PRINT_CHOICES } from "@/lib/cards";
import { allowed } from "@/server/authz/permissions";
import { readCardPrint, recordPrinted } from "@/server/cards/service";
import { db } from "@/server/db/client";
import { DomainError } from "@/server/errors";
import { requireTenant } from "@/web/auth";
import { renderCardsPdf } from "@/web/pdf/id-cards";
import { pdfResponse } from "@/web/pdf/response";

export const dynamic = "force-dynamic";

const printRequest = z.object({
  classId: z.string().uuid().optional(),
  studentId: z.string().uuid().optional(),
  which: z.enum(CARD_PRINT_CHOICES),
  layout: z.enum(CARD_LAYOUTS),
});

/**
 * Makes the print file for a class's or a student's cards (SID-02). POST, because it records that the cards were
 * printed; requests from other sites are refused.
 */
export async function POST(request: Request, { params }: { params: Promise<{ school: string }> }) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== new URL(request.url).host)
    return new Response("Forbidden", { status: 403 });
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "cards.manage")) return new Response("Not found", { status: 404 });
  const asked = printRequest.safeParse(Object.fromEntries(await request.formData()));
  const target = !asked.success
    ? null
    : asked.data.classId
      ? { classId: asked.data.classId }
      : asked.data.studentId
        ? { studentId: asked.data.studentId }
        : null;
  if (!asked.success || !target) return new Response("Choose which cards to print.", { status: 400 });
  try {
    const print = await readCardPrint(db(), ctx, target, asked.data.which);
    const pdf = await renderCardsPdf(print, asked.data.layout);
    await recordPrinted(db(), ctx, print);
    const response = pdfResponse(pdf, `id-cards-${print.label}.pdf`);
    // Said when the file downloads, before anyone pays to print cards with an empty box.
    response.headers.set("X-Cards-Without-Photo", String(print.cards.filter((c) => !c.photo).length));
    return response;
  } catch (error) {
    if (error instanceof DomainError) return new Response(error.message, { status: 409 });
    throw error;
  }
}
