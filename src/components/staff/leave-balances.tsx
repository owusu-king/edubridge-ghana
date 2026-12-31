import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";

/** What is left of each kind of leave this year, one line each. */
export function LeaveBalances({
  balances,
}: {
  balances: {
    leaveTypeId: string;
    name: string;
    allowed: number | null;
    taken: number;
    left: number | null;
  }[];
}) {
  return (
    <TableFrame>
      <Table>
        <caption className="sr-only">Leave allowances</caption>
        <THead>
          <tr>
            <TH>Leave</TH>
            <TH numeric>Taken</TH>
            <TH numeric>Left</TH>
          </tr>
        </THead>
        <TBody>
          {balances.map((b) => (
            <TR key={b.leaveTypeId}>
              <TD className="text-ink">{b.name}</TD>
              <TD numeric>{b.taken}</TD>
              <TD numeric>
                {b.left === null ? (
                  <span className="text-ink-3">No limit</span>
                ) : (
                  <>
                    <span className="font-medium text-ink">{b.left}</span> of {b.allowed}
                  </>
                )}
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </TableFrame>
  );
}
