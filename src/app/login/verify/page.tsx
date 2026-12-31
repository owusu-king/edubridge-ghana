import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth/auth-frame";
import { safeRedirectPath } from "@/lib/format";
import { MFA_COOKIE } from "@/web/session-cookie";
import { VerifyForm } from "./verify-form";

export const metadata: Metadata = { title: "Two-step verification" };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (!(await cookies()).get(MFA_COOKIE)) redirect("/login");
  const { next } = await searchParams;
  return (
    <AuthFrame title="Two-step verification">
      <VerifyForm next={next ? safeRedirectPath(next) : undefined} />
    </AuthFrame>
  );
}
