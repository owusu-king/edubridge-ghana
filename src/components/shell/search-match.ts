/** Lower case without accents, so "akosua" finds "Akósua". */
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * The entries that hold every word typed, best first: the name starts with the words, then a word of the name does,
 * then the name holds them, then only its other words do. Equal matches keep their own order.
 */
export function rankMatches<T extends { label: string; context?: string; keywords?: string }>(
  entries: readonly T[],
  query: string,
): T[] {
  const typed = fold(query).trim();
  const words = typed.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const found: { entry: T; rank: number }[] = [];
  for (const entry of entries) {
    const name = fold(entry.label);
    const all = `${name} ${fold(entry.context ?? "")} ${fold(entry.keywords ?? "")}`;
    if (!words.every((word) => all.includes(word))) continue;
    const starts = name.split(/[^\p{L}\p{N}]+/u);
    const rank = name.startsWith(typed)
      ? 0
      : words.every((word) => starts.some((start) => start.startsWith(word)))
        ? 1
        : words.every((word) => name.includes(word))
          ? 2
          : 3;
    found.push({ entry, rank });
  }
  return found.sort((a, b) => a.rank - b.rank).map((f) => f.entry);
}
