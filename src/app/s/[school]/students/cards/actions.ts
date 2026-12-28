"use server";

import { revalidatePath } from "next/cache";
import {
  blockCard,
  issueClassCards,
  issueStudentCard,
  openCardForWriting,
  recordCardWritten,
} from "@/server/cards/service";
import { db } from "@/server/db/client";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { toFormError, type FormState } from "@/web/forms";

/** Student ID cards (SID). */

type Ctx = Awaited<ReturnType<typeof requireTenant>>["ctx"];

async function run(
  slug: string,
  studentId: string | null,
  work: (ctx: Ctx) => Promise<string>,
  formData?: FormData,
): Promise<FormState> {
  const { ctx } = await requireTenant(slug);
  let message: string;
  try {
    message = await work(ctx);
  } catch (error) {
    return toFormError(error, formData);
  }
  revalidatePath(schoolPath(slug, "students/cards"));
  if (studentId) revalidatePath(schoolPath(slug, `students/${studentId}`));
  return { status: "success", message };
}

export async function issueClassCardsAction(slug: string, classId: string, _prev: FormState) {
  return run(slug, null, async (ctx) => {
    const count = await issueClassCards(db(), ctx, classId);
    return count === 0
      ? "Everyone in the class already has a card."
      : `${count} ${count === 1 ? "card" : "cards"} issued. Print them next.`;
  });
}

export async function issueStudentCardAction(slug: string, studentId: string, _prev: FormState) {
  return run(slug, studentId, async (ctx) => {
    await issueStudentCard(db(), ctx, studentId);
    return "Card issued. Print it next.";
  });
}

/** What to write to a student's NFC card (TAP-07). */
export async function openCardAction(slug: string, cardId: string): Promise<FormState<string>> {
  const { ctx } = await requireTenant(slug);
  try {
    return { status: "success", data: await openCardForWriting(db(), ctx, cardId) };
  } catch (error) {
    return toFormError(error);
  }
}

export async function recordCardAction(slug: string, studentId: string, cardId: string, locked: boolean) {
  return run(slug, studentId, async (ctx) => {
    await recordCardWritten(db(), ctx, cardId, locked === true);
    return locked ? "Card locked." : "Card written.";
  });
}

export async function blockCardAction(
  slug: string,
  studentId: string,
  cardId: string,
  _prev: FormState,
  formData: FormData,
) {
  return run(
    slug,
    studentId,
    async (ctx) => {
      const { replaced } = await blockCard(db(), ctx, cardId, Object.fromEntries(formData));
      return replaced ? "Card blocked and a new one issued. Print it next." : "Card blocked.";
    },
    formData,
  );
}
