import { describe, expect, it } from "vitest";
import { isNameLead, nameLeadChoices, schoolNameLines } from "@/lib/school-name";

const lines = (name: string, chosen?: string | null) => {
  const { lead, rest } = schoolNameLines(name, chosen);
  return [lead, rest];
};

describe("school name as a logotype", () => {
  it("sets the school's own name large and the kind of school small", () => {
    expect(lines("Kpone Ridge International School")).toEqual(["Kpone Ridge", "International School"]);
    expect(lines("Asante Hills Academy (Demo)")).toEqual(["Asante Hills", "Academy (Demo)"]);
    expect(lines("Achimota School")).toEqual(["Achimota", "School"]);
    expect(lines("St. Augustine's College")).toEqual(["St. Augustine's", "College"]);
    expect(lines("Akropong Presbyterian Training College")).toEqual([
      "Akropong Presbyterian",
      "Training College",
    ]);
    expect(lines("Our Lady of Apostles Senior High School, Cape Coast")).toEqual([
      "Our Lady of Apostles",
      "Senior High School, Cape Coast",
    ]);
  });

  it("keeps a name whole when it starts with the kind, or has none", () => {
    expect(lines("Academy of Christ the King")).toEqual(["Academy of Christ the King", ""]);
    expect(lines("The School of St. Jude")).toEqual(["The School of St. Jude", ""]);
    expect(lines("Bright Futures")).toEqual(["Bright Futures", ""]);
    expect(lines("International Community School")).toEqual(["International Community", "School"]);
  });

  it("loses no words however the name is split", () => {
    const name = "Little  Angels Educational Complex";
    for (const lead of [null, ...nameLeadChoices(name)])
      expect(lines(name, lead).filter(Boolean).join(" ")).toBe("Little Angels Educational Complex");
  });

  it("uses the school's choice until the name no longer starts with it", () => {
    expect(lines("Tema Prep International School", "Tema Prep")).toEqual([
      "Tema Prep",
      "International School",
    ]);
    expect(lines("Sunrise School", "Tema Prep")).toEqual(["Sunrise", "School"]);
    expect(isNameLead("Achimota School", "Achi")).toBe(false);
    expect(isNameLead("Achimota School", "")).toBe(false);
  });

  it("offers every whole-word split, none ending in a joining word", () => {
    expect(nameLeadChoices("Our Lady of Mercy School")).toEqual([
      "Our",
      "Our Lady",
      "Our Lady of Mercy",
      "Our Lady of Mercy School",
    ]);
  });
});
