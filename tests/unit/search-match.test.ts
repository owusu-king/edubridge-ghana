import { describe, expect, it } from "vitest";
import { rankMatches } from "@/components/shell/search-match";

const pages = [
  { label: "Fee reports", context: "Fees" },
  { label: "School fees", context: "Finance" },
  { label: "Fees" },
  { label: "Owing", context: "Fees", keywords: "debtors arrears" },
  { label: "Coffee orders" },
];
const labels = (query: string) => rankMatches(pages, query).map((p) => p.label);

describe("search matches", () => {
  it("puts names that start with the words first, then a word inside, then other words", () => {
    expect(labels("fee")).toEqual(["Fee reports", "Fees", "School fees", "Coffee orders", "Owing"]);
  });

  it("finds a page by another name for it, and needs every word", () => {
    expect(labels("debtors")).toEqual(["Owing"]);
    expect(labels("fees owing")).toEqual(["Owing"]);
    expect(labels("fees nothing")).toEqual([]);
  });

  it("ignores accents and capitals, and finds nothing for nothing", () => {
    expect(rankMatches([{ label: "Akósua" }], "AKOSUA")).toHaveLength(1);
    expect(labels("  ")).toEqual([]);
  });
});
