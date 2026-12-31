import type { Metadata, Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth/auth-frame";
import { Alert } from "@/components/ui/alert";
import { safeRedirectPath } from "@/lib/format";
import { getCurrentUser } from "@/web/auth";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reset?: string }>;
}) {
  const { next, reset } = await searchParams;
  const target = next ? safeRedirectPath(next) : undefined;
  if (await getCurrentUser()) redirect((target ?? "/") as Route);

  return (
    <AuthFrame
      title="Sign in"
      aside={
        <>
          Parent or guardian?{" "}
          <Link href={"/p/login" as Route} className="font-medium text-accent hover:underline">
            Sign in with a code
          </Link>
        </>
      }
      footer={
        <Link href={"/trust" as Route} className="hover:text-ink hover:underline">
          Data protection
        </Link>
      }
    >
      {reset && (
        <Alert tone="positive" className="mb-5">
          Password changed. Sign in with the new one.
        </Alert>
      )}
      <SignInForm next={target} />
    </AuthFrame>
  );
}
