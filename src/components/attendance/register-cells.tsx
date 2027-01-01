import { StatusText } from "@/components/ui/badge";
import { TD } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";

export interface RegisterRow {
  marked: number;
  /** Absent or excused. */
  away: number;
  late: number;
  takenBy: string | null;
  updatedAt: Date;
}

/** A class's register on the day's list: whether it is taken, how many are away, and by whom. */
export function RegisterCells({
  students,
  register,
  timeZone,
}: {
  students: number;
  register: RegisterRow | null;
  timeZone: string;
}) {
  return (
    <>
      <TD>
        {!register ? (
          <StatusText tone="neutral">Not taken</StatusText>
        ) : register.marked < students ? (
          <StatusText tone="caution">
            {register.marked} of {students} marked
          </StatusText>
        ) : (
          <StatusText tone="positive">Taken</StatusText>
        )}
      </TD>
      <TD className="hidden tabular-nums sm:table-cell">
        {register ? register.away : "—"}
        {register && register.late ? (
          <span className="text-sm text-ink-3"> · {register.late} late</span>
        ) : null}
      </TD>
      <TD className="hidden md:table-cell">
        {register ? (
          <>
            {register.takenBy ?? "—"}
            <span className="block text-sm text-ink-3">{formatDateTime(register.updatedAt, timeZone)}</span>
          </>
        ) : (
          <span className="text-ink-3">—</span>
        )}
      </TD>
    </>
  );
}
