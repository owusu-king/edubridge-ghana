"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { besideField, Field, Input, Select } from "@/components/ui/field";
import { SchoolName } from "@/components/shell/school-name";
import { contrastRatio, isAccessibleAccent } from "@/lib/branding";
import { isNameLead, nameLeadChoices, schoolNameLines } from "@/lib/school-name";
import type { FormState } from "@/web/forms";
import { FormMessage } from "@/components/ui/toast";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

function Message({ state }: { state: FormState }) {
  if (state.status === "idle" || !state.message) return null;
  return <FormMessage state={state} />;
}

/** The school's accent colour, with a live readability check (WCAG AA). */
export function BrandColorForm({ action, color }: { action: Action; color: string | null }) {
  const [state, formAction, pending] = useActionState(action, { status: "idle" } as FormState);
  const [value, setValue] = useState(color ?? "#24467a");
  const ok = isAccessibleAccent(value);
  return (
    <form action={formAction} className="max-w-xl space-y-4">
      <Message state={state} />
      <div className="flex flex-wrap items-start gap-4">
        <label className="space-y-1.5 text-sm font-medium text-ink">
          <span className="block">Accent colour</span>
          <input
            type="color"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="h-control w-16 cursor-pointer rounded-md border border-line-strong bg-surface"
            aria-label="Pick the accent colour"
          />
        </label>
        <Field label="Hex code" error={state.fieldErrors?.brandColor}>
          {(p) => (
            <Input
              {...p}
              name="brandColor"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              maxLength={7}
              className="w-32 font-mono"
            />
          )}
        </Field>
        <span
          className={`${besideField} inline-flex h-control items-center rounded-md px-4 text-sm font-medium text-[#fff]`}
          style={{ background: /^#[0-9a-f]{6}$/i.test(value) ? value : "#24467a" }}
        >
          Example button
        </span>
      </div>
      <p className={ok ? "text-sm text-ink-3" : "text-sm text-critical"}>
        {/^#[0-9a-f]{6}$/i.test(value)
          ? `Contrast with white ${contrastRatio(value, "#ffffff")}:1 ${ok ? "(readable)" : "(too light: needs 4.5:1)"}`
          : "Enter a colour like #24467a."}
      </p>
      <div className="flex gap-3">
        <Button type="submit" variant="secondary" pending={pending} disabled={!ok}>
          Save colour
        </Button>
        <Button type="submit" variant="ghost" name="brandColor" value="" onClick={() => setValue("#24467a")}>
          Use EduBridge blue
        </Button>
      </div>
    </form>
  );
}

/** Which words of the school's name are large at the top of the sidebar, shown as they will look. */
export function NameLeadForm({ action, name, lead }: { action: Action; name: string; lead: string | null }) {
  const [state, formAction, pending] = useActionState(action, { status: "idle" } as FormState);
  const [value, setValue] = useState(lead && isNameLead(name, lead) ? lead : "");
  return (
    <form action={formAction} className="max-w-xl space-y-4">
      <Message state={state} />
      <div className="w-46 rounded-lg border border-line bg-frame px-4.5 py-4">
        <SchoolName name={name} lead={value} />
      </div>
      <Field label="Large words" error={state.fieldErrors?.nameLead}>
        {(p) => (
          <Select {...p} name="nameLead" value={value} onChange={(e) => setValue(e.target.value)}>
            <option value="">Automatic ({schoolNameLines(name).lead})</option>
            {nameLeadChoices(name).map((choice) => (
              <option key={choice} value={choice}>
                {choice}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Button type="submit" variant="secondary" pending={pending}>
        Save name
      </Button>
    </form>
  );
}

export function AdmissionFormatForm({
  action,
  prefix,
  digits,
}: {
  action: Action;
  prefix: string;
  digits: number;
}) {
  const [state, formAction, pending] = useActionState(action, { status: "idle" } as FormState);
  const [p, setP] = useState(prefix);
  const [d, setD] = useState(String(digits));
  const n = Math.min(8, Math.max(3, Number(d) || 4));
  return (
    <form action={formAction} className="max-w-xl space-y-4">
      <Message state={state} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Prefix" optional error={state.fieldErrors?.admissionPrefix}>
          {(props) => (
            <Input
              {...props}
              name="admissionPrefix"
              value={p}
              onChange={(e) => setP(e.target.value)}
              maxLength={10}
              placeholder="e.g. KR/"
            />
          )}
        </Field>
        <Field label="Digits" error={state.fieldErrors?.admissionDigits}>
          {(props) => (
            <Input
              {...props}
              name="admissionDigits"
              type="number"
              min={3}
              max={8}
              value={d}
              onChange={(e) => setD(e.target.value)}
            />
          )}
        </Field>
      </div>
      <p className="text-sm text-ink-3">
        Next:{" "}
        <span className="font-mono">
          {p}
          {"1".padStart(n, "0")}
        </span>
        . Existing numbers stay.
      </p>
      <Button type="submit" variant="secondary" pending={pending}>
        Save
      </Button>
    </form>
  );
}
