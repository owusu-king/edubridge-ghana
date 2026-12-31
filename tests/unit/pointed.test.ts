import { describe, expect, it } from "vitest";
import type { ShellArea } from "@/components/shell/navigation";
import { pointedMatches } from "@/components/shell/pointed";
import { FEATURES } from "@/lib/plan";
import type { Role } from "@/server/authz/permissions";

const school = (roles: Role[]): ShellArea => ({
  kind: "school",
  school: { slug: "kpone-ridge", name: "Kpone Ridge" },
  schools: [],
  roles,
  features: [...FEATURES],
});
const student = "/s/kpone-ridge/students/00000000-0000-4000-8000-000000000001";
const abena = { name: "Abena Asante", href: student };

describe("what a pointed-at part of the page offers", () => {
  it("offers the parts of a student's page the person may open", () => {
    const owner = pointedMatches(abena, school(["owner"]));
    expect(owner.map((m) => m.label)).toEqual(["Abena Asante", "Fees", "Messages", "Records"]);
    expect(owner[1]!.href).toBe(`${student}?view=fees`);
    expect(pointedMatches(abena, school(["teacher"])).map((m) => m.label)).not.toContain("Fees");
  });

  it("offers any other link as it is, and nothing for plain words", () => {
    const receipt = { name: "R000003", href: "/s/kpone-ridge/fees/receipts/1" };
    expect(pointedMatches(receipt, school(["owner"])).map((m) => m.href)).toEqual([receipt.href]);
    expect(pointedMatches({ name: "Basic 4A", href: null }, school(["owner"]))).toEqual([]);
  });

  it("does not take another school's student for this school's", () => {
    const other = { name: "Someone", href: student.replace("kpone-ridge", "other-school") };
    expect(pointedMatches(other, school(["owner"]))).toHaveLength(1);
  });
});
