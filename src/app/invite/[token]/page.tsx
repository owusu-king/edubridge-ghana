import type { Metadata, Route } from "next";
import Link from "next/link";
import { AuthFrame } from "@/components/auth/auth-frame";
import { Button, buttonStyles } from "@/components/ui/button";
import { PASSWORD_MIN_LENGTH } from "@/server/auth/password";
import { ROLE_LABELS } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { findInvitation } from "@/server/invitations/service";
import { getCurrentUser } from "@/web/auth";
import { signOut } from "@/app/actions/sign-out";
import { acceptInvitationAction } from "./actions";
import { AcceptForm, NewAccountForm } from "./accept-form";

export const metadata: Metadata = { title: "Invitation", referrer: "no-referrer" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [invitation, user] = await Promise.all([findInvitation(db(), token), getCurrentUser()]);

  if (!invitation) {
    return (
      <AuthFrame
        title="Invitation unavailable"
        intro="This link is invalid, used or expired. Ask the person who invited you for a new one."
      />
    );
  }

  const roles = invitation.roles.map((r) => ROLE_LABELS[r]).join(", ");
  const intro = (
    <p>
      Join <strong>{invitation.schoolName}</strong> as {roles}.
    </p>
  );
  const action = acceptInvitationAction.bind(null, token, invitation.schoolSlug);

  if (user && user.email.toLowerCase() === invitation.email.toLowerCase()) {
    return (
      <AuthFrame title="Join your school" intro={intro}>
        <AcceptForm action={action} />
      </AuthFrame>
    );
  }

  if (user) {
    return (
      <AuthFrame title="Different account" intro={intro}>
        <p className="mb-5 text-center text-sm text-balance break-words text-ink-2">
          This invitation is for <strong>{invitation.email}</strong>, but you are signed in as {user.email}.
          Sign out, then open this link again.
        </p>
        <form action={signOut}>
          <Button type="submit" variant="danger-outline" className="w-full">
            Sign out
          </Button>
        </form>
      </AuthFrame>
    );
  }

  if (invitation.accountExists) {
    return (
      <AuthFrame title="Sign in to accept" intro={intro}>
        <p className="mb-5 text-center text-sm text-balance break-words text-ink-2">
          You have an EduBridge account as <strong>{invitation.email}</strong>.
        </p>
        <Link
          href={`/login?next=${encodeURIComponent(`/invite/${token}`)}` as Route}
          className={buttonStyles("primary", "md", "w-full")}
        >
          Sign in
        </Link>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title="Create your account" intro={intro}>
      <NewAccountForm action={action} email={invitation.email} minLength={PASSWORD_MIN_LENGTH} />
    </AuthFrame>
  );
}
