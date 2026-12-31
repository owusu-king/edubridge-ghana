import { balanceLinkUrl } from "@/server/notifications/templates";
import type { TenantContext } from "@/server/tenancy/service";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { listConcessions } from "@/server/fees/concessions";
import { getStudentAccount } from "@/server/fees/ledger";
import { hasOpeningBalance, suggestedAsOf } from "@/server/fees/opening-balances";
import { getPaymentPlan } from "@/server/fees/payment-plans";
import { listRefunds } from "@/server/fees/refunds";
import { getReminderState } from "@/server/fees/reminders";
import { listFeeItems, listStudentFeeOptions } from "@/server/fees/structure";
import { listMobileMoneyRequests, mobileMoneySetup } from "@/server/mobile-money/requests";
import type { GuardianLink } from "@/server/students/guardians";
import { feeReminderMessage, feeReminderSms, whatsappLink } from "@/lib/fee-messages";
import { todayIn } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { schoolPath } from "@/lib/routes";
import { FeeAccount } from "./fee-account";
import { FinanceExtras } from "./finance-extras";

/** The Fees tab of a student: their account, and what is agreed about it. Needs `fees.view`, checked by the page. */
export async function FeesTab({
  ctx,
  student,
  guardians,
}: {
  ctx: TenantContext;
  student: { id: string; firstName: string; fullName: string };
  guardians: GuardianLink[];
}) {
  const canManage = allowed(ctx, "fees.manage");
  const [account, concessions, feeItems, plan, requests, reminder, feeOptions, refunds, opened] =
    await Promise.all([
      getStudentAccount(db(), ctx, student.id),
      listConcessions(db(), ctx, student.id),
      canManage ? listFeeItems(db(), ctx) : [],
      getPaymentPlan(db(), ctx, student.id),
      listMobileMoneyRequests(db(), ctx, student.id),
      getReminderState(db(), ctx, student.id),
      listStudentFeeOptions(db(), ctx, student.id),
      listRefunds(db(), ctx, { studentId: student.id }),
      canManage ? hasOpeningBalance(db(), ctx, student.id) : true,
    ]);
  if (!account) return null;
  // Offer an opening balance only to finance staff, and only while the student has none.
  const openingAsOf = opened ? undefined : await suggestedAsOf(db(), ctx);
  const slug = ctx.tenant.slug;
  const currency = ctx.tenant.currencyCode;
  const contact = reminder?.contact;
  return (
    <div className="space-y-6">
      <FeeAccount
        currency={currency}
        slug={slug}
        account={account}
        canManage={canManage}
        canRecordPayment={allowed(ctx, "payments.record")}
        today={todayIn(ctx.tenant.timezone)}
        openingAsOf={openingAsOf}
        concessions={concessions}
        feeItems={feeItems.filter((i) => i.status === "active").map((i) => ({ value: i.id, label: i.name }))}
        plan={plan}
        outreach={{
          statementHref: schoolPath(slug, `students/${student.id}/statement`),
          familyStatementHref: guardians.some((g) => g.otherStudents.length > 0)
            ? schoolPath(slug, `students/${student.id}/family-statement`)
            : null,
          reminder:
            allowed(ctx, "fees.remind") && account.balancePesewas > 0 && reminder && contact?.phone
              ? {
                  contactName: contact.name,
                  phone: formatPhone(contact.phone),
                  remindedToday: reminder.remindedToday,
                  smsPreview: feeReminderSms({
                    schoolName: ctx.tenant.name,
                    studentFirstName: student.firstName,
                    balancePesewas: account.balancePesewas,
                    link: balanceLinkUrl("…"),
                  }),
                  whatsappHref: whatsappLink(
                    contact.phone,
                    feeReminderMessage({
                      schoolName: ctx.tenant.name,
                      studentName: student.fullName,
                      balancePesewas: account.balancePesewas,
                    }),
                  ),
                }
              : null,
        }}
        mobileMoney={{
          ...mobileMoneySetup(ctx),
          requests,
          // Primary contact first; the dialog suggests the first number.
          phones: [...guardians]
            .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
            .flatMap((g) => (g.phone ? [{ name: g.fullName, phone: formatPhone(g.phone) }] : [])),
          timeZone: ctx.tenant.timezone,
        }}
      />
      <FinanceExtras
        currency={currency}
        slug={slug}
        studentId={student.id}
        balancePesewas={account.balancePesewas}
        options={feeOptions}
        refunds={refunds}
        canManage={canManage}
        canRefund={allowed(ctx, "fees.refund")}
        pendingDiscounts={concessions.filter((c) => c.status === "pending").length}
      />
    </div>
  );
}
