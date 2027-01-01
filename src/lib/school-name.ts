/**
 * A school's name set as a logotype: its own name large, the kind of school small beneath it ("Kpone Ridge", then
 * "International School"). The split is worked out from the words; a school can choose its own large words instead.
 */

/** Words that say what kind of school it is, as opposed to which school. */
const KIND =
  /^(international|schools?|academy|college|senior|junior|high|secondary|technical|vocational|training|grammar|boarding|shs|jhs|preparatory|prep|primary|basic|nursery|kindergarten|cr[eè]che|montessori|educational|complex|institute)$/i;
/** Words that cannot stand at the end of the large line, or alone in it. */
const SMALL = /^(the|a|an|of|for|and|&|at|in|to)$/i;

export interface SchoolNameLines {
  lead: string;
  rest: string;
}

const wordsOf = (name: string) => name.trim().split(/\s+/).filter(Boolean);

/** Whether `lead` is the whole first words of `name`. A renamed school's old choice no longer is, and is ignored. */
export function isNameLead(name: string, lead: string): boolean {
  const full = wordsOf(name).join(" ");
  return lead !== "" && (full === lead || full.startsWith(`${lead} `));
}

export function schoolNameLines(name: string, chosen?: string | null): SchoolNameLines {
  const words = wordsOf(name);
  const full = words.join(" ");
  if (chosen && isNameLead(name, chosen)) return { lead: chosen, rest: full.slice(chosen.length + 1) };
  const at = words.findIndex(
    (word, i) => i > 0 && KIND.test(word.replace(/[^\p{L}]/gu, "")) && !SMALL.test(words[i - 1]!),
  );
  return at === -1
    ? { lead: full, rest: "" }
    : { lead: words.slice(0, at).join(" "), rest: words.slice(at).join(" ") };
}

/** Every way the name can be split, shortest large line first. The last is the whole name. */
export function nameLeadChoices(name: string): string[] {
  const words = wordsOf(name);
  return words
    .map((_, i) => words.slice(0, i + 1).join(" "))
    .filter((_, i) => i === words.length - 1 || !SMALL.test(words[i]!));
}
