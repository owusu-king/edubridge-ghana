"use client";

import { useState, type JSXElementConstructor } from "react";
import { StatementRangeDialog } from "@/components/fees/statement-range-dialog";
import { ActionMenu, RowMenu, type RowMenuItem } from "@/components/ui/row-menu";
import {
  AddConcessionDialog,
  AdjustmentDialog,
  OpeningBalanceDialog,
  PaymentPlanDialog,
} from "./account-controls";
import { SmsReminderDialog } from "./reminder-controls";

type Props<T extends JSXElementConstructor<never>> = Omit<
  T extends JSXElementConstructor<infer P> ? P : never,
  "open" | "onOpenChange"
>;

/** A dialog opened from a menu: which one is open, and how to close it. */
function useMenuDialog<T extends string>() {
  const [dialog, setDialog] = useState<T | null>(null);
  return {
    show: (which: T) => () => setDialog(which),
    props: (which: T) => ({
      open: dialog === which,
      onOpenChange: (open: boolean) => {
        if (!open) setDialog(null);
      },
    }),
  };
}

/** The statement, whole or for chosen dates, and the family's when brothers or sisters share a guardian. */
export function StatementMenu({
  href,
  familyHref,
  today,
}: {
  href: string;
  familyHref?: string | null;
  today: string;
}) {
  const dialog = useMenuDialog<"period">();
  return (
    <>
      <ActionMenu
        label="Statement"
        items={[
          { label: "Download statement", download: href },
          { label: "Statement for a period", onSelect: dialog.show("period") },
          ...(familyHref ? [{ label: "Family statement", download: familyHref }] : []),
        ]}
      />
      <StatementRangeDialog href={href} today={today} {...dialog.props("period")} />
    </>
  );
}

/** Reminding the family: an SMS the school pays for (once a day, confirmed first), or the person's own WhatsApp. */
export function RemindMenu({
  sms,
  whatsappHref,
}: {
  /** Null when one was already sent today. */
  sms: Props<typeof SmsReminderDialog> | null;
  whatsappHref: string;
}) {
  const dialog = useMenuDialog<"sms">();
  return (
    <>
      <ActionMenu
        label="Remind"
        items={[
          sms
            ? { label: "Send SMS reminder", onSelect: dialog.show("sms") }
            : { label: "SMS reminder sent today", disabled: true },
          { label: "WhatsApp reminder", external: whatsappHref },
        ]}
      />
      {sms && <SmsReminderDialog {...sms} {...dialog.props("sms")} />}
    </>
  );
}

/** Changes to the account that are not payments, behind its "⋯". Each is offered only when it applies. */
export function AccountMenu({
  name,
  adjustment,
  concession,
  plan,
  openingBalance,
}: {
  name: string;
  adjustment: Props<typeof AdjustmentDialog>;
  concession?: Props<typeof AddConcessionDialog>;
  plan?: Props<typeof PaymentPlanDialog>;
  openingBalance?: Props<typeof OpeningBalanceDialog>;
}) {
  const dialog = useMenuDialog<"adjustment" | "concession" | "plan" | "opening">();
  const items: RowMenuItem[] = [
    { label: "Add charge or credit", onSelect: dialog.show("adjustment") },
    ...(concession ? [{ label: "Add scholarship or discount", onSelect: dialog.show("concession") }] : []),
    ...(plan ? [{ label: "Agree a payment plan", onSelect: dialog.show("plan") }] : []),
    ...(openingBalance ? [{ label: "Set opening balance", onSelect: dialog.show("opening") }] : []),
  ];
  return (
    <>
      <RowMenu label={`More actions for ${name}'s account`} items={items} size="md" />
      <AdjustmentDialog {...adjustment} {...dialog.props("adjustment")} />
      {concession && <AddConcessionDialog {...concession} {...dialog.props("concession")} />}
      {plan && <PaymentPlanDialog {...plan} {...dialog.props("plan")} />}
      {openingBalance && <OpeningBalanceDialog {...openingBalance} {...dialog.props("opening")} />}
    </>
  );
}
