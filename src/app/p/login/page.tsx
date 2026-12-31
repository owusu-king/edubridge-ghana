import type { Metadata, Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth/auth-frame";
import { getParentSession, parentNext } from "@/web/parent-auth";
import { RequestCodeForm } from "./request-code-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function ParentLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const target = parentNext(next);
  if (await getParentSession()) redirect(target as Route);
  return (
    <AuthFrame
      title="Parent sign in"
      intro="We text a code to the number your child's school has for you."
      aside={
        <>
          School staff?{" "}
          <Link href="/login" className="font-medium text-accent hover:underline">
            Sign in here
          </Link>
        </>
      }
    >
      <RequestCodeForm next={target === "/p" ? undefined : target} />
    </AuthFrame>
  );
}
