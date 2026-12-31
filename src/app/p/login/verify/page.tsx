import type { Metadata, Route } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth/auth-frame";
import { buttonStyles } from "@/components/ui/button";
import { db } from "@/server/db/client";
import { pendingCodePhone } from "@/server/parents/sign-in";
import { maskPhone } from "@/lib/phone";
import { getParentSession, parentNext } from "@/web/parent-auth";
import { PARENT_CODE_COOKIE } from "@/web/session-cookie";
import { VerifyCodeForm } from "./verify-code-form";

export const metadata: Metadata = { title: "Enter your code" };

export default async function ParentVerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const target = parentNext(next);
  if (await getParentSession()) redirect(target as Route);
  const requestId = (await cookies()).get(PARENT_CODE_COOKIE)?.value;
  const phone = requestId ? await pendingCodePhone(db(), requestId) : null;
  const again = (target === "/p" ? "/p/login" : `/p/login?next=${encodeURIComponent(target)}`) as Route;
  if (!phone)
    return (
      <AuthFrame title="Enter your code" intro="This code has expired or been used.">
        <Link href={again} className={buttonStyles("primary", "md", "h-11 w-full")}>
          New code
        </Link>
      </AuthFrame>
    );
  return (
    <AuthFrame
      title="Enter your code"
      intro={
        <>
          If a school has <span>{maskPhone(phone)}</span> on file, we have texted it a 6-digit code. It works
          for 10 minutes.
        </>
      }
    >
      <VerifyCodeForm next={target === "/p" ? undefined : target} again={again} />
    </AuthFrame>
  );
}
