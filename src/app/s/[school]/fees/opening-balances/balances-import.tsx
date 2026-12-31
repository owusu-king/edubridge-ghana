"use client";

import type { Route } from "next";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Download, Upload } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { FormError } from "@/components/ui/toast";
import { Button, buttonStyles } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-field";
import { Field, Input } from "@/components/ui/field";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useFormAction } from "@/components/ui/use-form-action";
import { Section } from "@/components/ui/layout";
import { formatMoney } from "@/lib/money";
import type { ParsedFile } from "@/server/imports/students";
import type { FormState } from "@/web/forms";
import type { CheckedFile, ImportResult } from "./actions";

export function BalancesImport({
  currency,
  check,
  runImport,
  defaultAsOf,
  accountsHref,
}: {
  /** The school's currency (ISO 4217). */
  currency: string;
  check: (prev: FormState<CheckedFile>, formData: FormData) => Promise<FormState<CheckedFile>>;
  runImport: (parsed: ParsedFile, asOf: string) => Promise<ImportResult>;
  defaultAsOf: string;
  accountsHref: Route;
}) {
  const { state, pending, onSubmit } = useFormAction<CheckedFile>(check);
  const [asOf, setAsOf] = useState(defaultAsOf);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [importing, startImport] = useTransition();
  const checked = state.status === "success" ? state.data : undefined;

  if (result?.ok) {
    return (
      <div className="space-y-4">
        <Alert tone="positive">
          {result.imported} opening {result.imported === 1 ? "balance" : "balances"} recorded.
        </Alert>
        <Link href={accountsHref} className={buttonStyles("primary")}>
          View accounts
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        <p className="text-base text-ink-2">
          Columns: <strong className="font-medium text-ink">Admission number</strong> and{" "}
          <strong className="font-medium text-ink">Balance</strong>. Write credits as -120, (120) or 120 CR.{" "}
          <a
            href="/templates/opening-balances.csv"
            download
            className="inline-flex items-center gap-1 text-accent hover:underline"
          >
            <Download aria-hidden="true" className="size-4" />
            Template
          </a>
        </p>
        <FormError state={state} />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Spreadsheet (.xlsx or .csv)" error={state.fieldErrors?.file}>
            {(p) => <Input {...p} name="file" type="file" accept=".xlsx,.csv" required />}
          </Field>
          <Field label="Balances as of" description="Usually the day before the term began.">
            {(p) => <DateInput {...p} value={asOf} onValue={setAsOf} required />}
          </Field>
        </div>
        <Button type="submit" variant={checked ? "secondary" : "primary"} pending={pending}>
          <Upload aria-hidden="true" />
          Check file
        </Button>
      </form>

      {checked && (
        <Section title={checked.fileName}>
          <ul className="space-y-1 text-base text-ink-2">
            <li>
              <span className="font-medium text-ink">{checked.check.ready.length}</span> ready:{" "}
              {formatMoney(checked.check.owedPesewas, currency)} owed,{" "}
              {formatMoney(checked.check.creditPesewas, currency)} in credit.
            </li>
            {checked.check.alreadySet > 0 && (
              <li>{checked.check.alreadySet} already have an opening balance and stay as they are.</li>
            )}
            {checked.check.zero > 0 && <li>{checked.check.zero} zero balances skipped.</li>}
            {checked.check.problems.length > 0 && (
              <li>{checked.check.problems.length} rows with problems skipped. Fix them and check again.</li>
            )}
          </ul>
          {checked.check.problems.length > 0 && (
            <TableFrame>
              <Table>
                <caption className="sr-only">Rows with problems</caption>
                <THead>
                  <tr>
                    <TH numeric>Row</TH>
                    <TH>Column</TH>
                    <TH>Problem</TH>
                  </tr>
                </THead>
                <TBody>
                  {checked.check.problems.slice(0, 200).map((p, i) => (
                    <TR key={`${p.row}-${i}`}>
                      <TD numeric>{p.row}</TD>
                      <TD className="whitespace-nowrap text-ink">{p.field}</TD>
                      <TD>{p.message}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableFrame>
          )}
          {result && !result.ok && <Alert tone="critical">{result.message}</Alert>}
          {checked.check.ready.length > 0 && (
            <Button
              pending={importing}
              onClick={() =>
                startImport(async () => {
                  setResult(await runImport(checked.parsed, asOf));
                })
              }
            >
              Record {checked.check.ready.length} {checked.check.ready.length === 1 ? "balance" : "balances"}
            </Button>
          )}
        </Section>
      )}
    </div>
  );
}
