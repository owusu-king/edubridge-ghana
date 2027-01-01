"use client";

import { useMemo, useState, useSyncExternalStore, type ComponentProps } from "react";
import { Alert } from "@/components/ui/alert";
import {
  demoRegistersText,
  findDemoRegister,
  onDemoRegisters,
  saveDemoRegister,
  type DemoMark,
  type DemoRegister,
} from "@/lib/demo-registers";
import type { QueuedMark } from "@/lib/offline-queue";
import { RegisterCells } from "./register-cells";
import { RegisterGrid, type RegisterStudent } from "./register-screen";

const useDemoRegisters = () => useSyncExternalStore(onDemoRegisters, demoRegistersText, () => null);

/** The register screen in a demo visit: it works as in a real school, but saves only in this browser. */
export function DemoRegisterScreen({
  classId,
  date,
  lock,
  students,
}: {
  classId: string;
  date: string;
  lock: string | null;
  students: RegisterStudent[];
}) {
  const text = useDemoRegisters();
  const saved = useMemo(() => findDemoRegister(text, classId, date), [text, classId, date]);
  const [outcome, setOutcome] = useState<"saved" | "blocked" | null>(null);
  const shown = useMemo(
    () =>
      students.map((s) => {
        const mine = saved?.marks[s.id];
        return mine
          ? {
              ...s,
              mark: { ...mine, version: s.mark?.version ?? 0, by: "You", at: new Date(saved!.savedAt) },
            }
          : s;
      }),
    [students, saved],
  );

  async function save(changed: QueuedMark[]) {
    const marks: Record<string, DemoMark> = {};
    for (const s of shown) if (s.mark) marks[s.id] = { status: s.mark.status, reason: s.mark.reason };
    for (const m of changed) marks[m.studentId] = { status: m.status, reason: m.reason ?? null };
    const kept = saveDemoRegister(classId, date, marks);
    setOutcome(kept ? "saved" : "blocked");
    return kept;
  }

  return (
    <div className="space-y-4">
      {outcome === "saved" && (
        <Alert tone="positive">Register saved on this device. The demo school itself does not change.</Alert>
      )}
      {outcome === "blocked" && (
        <Alert tone="critical">Not saved: this browser does not allow sites to keep data.</Alert>
      )}
      <RegisterGrid
        key={saved?.savedAt ?? "none"}
        students={shown}
        lock={lock}
        queued={undefined}
        conflictIds={NO_CONFLICTS}
        busy={false}
        onSave={save}
      />
    </div>
  );
}

const NO_CONFLICTS = new Set<string>();

function countsOf(register: DemoRegister) {
  const marks = Object.values(register.marks);
  return {
    marked: marks.length,
    away: marks.filter((m) => m.status === "absent" || m.status === "excused").length,
    late: marks.filter((m) => m.status === "late").length,
  };
}

/** A class on the day's list, with the register this visitor saved in place of the school's. */
export function DemoRegisterCells({
  classId,
  date,
  ...row
}: { classId: string; date: string } & ComponentProps<typeof RegisterCells>) {
  const saved = findDemoRegister(useDemoRegisters(), classId, date);
  const register = saved
    ? { ...countsOf(saved), takenBy: "You", updatedAt: new Date(saved.savedAt) }
    : row.register;
  return <RegisterCells {...row} register={register} />;
}

/** "3 of 11 class registers taken", counting the ones this visitor saved. */
export function DemoTakenCount({
  date,
  classes,
}: {
  date: string;
  classes: { id: string; students: number; marked: number }[];
}) {
  const text = useDemoRegisters();
  const taken = classes.filter((c) => {
    const saved = findDemoRegister(text, c.id, date);
    return c.students > 0 && (saved ? countsOf(saved).marked : c.marked) >= c.students;
  }).length;
  return (
    <>
      {taken} of {classes.length} class registers taken
    </>
  );
}
