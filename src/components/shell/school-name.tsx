import { cn } from "@/lib/cn";
import { schoolNameLines } from "@/lib/school-name";

/**
 * The school's name as a logotype (lib/school-name.ts): in the sidebar's `head`, or smaller in the phone's `bar`, where
 * only the large words have room. `inset` keeps the end of the last line clear for the switch arrows.
 */
export function SchoolName({
  name,
  lead: chosen,
  look = "head",
  inset = false,
}: {
  name: string;
  lead?: string | null;
  look?: "head" | "bar";
  inset?: boolean;
}) {
  const { lead, rest } = schoolNameLines(name, chosen);
  const type = "font-display font-semibold tracking-tight text-ink";
  if (look === "bar")
    return (
      <span className="block min-w-0 text-left">
        <span className={cn(type, "line-clamp-2 text-md leading-tight", rest && "sm:line-clamp-1")}>
          {lead}
        </span>{" "}
        {rest && <span className="line-clamp-1 text-xs leading-tight text-ink-3 max-sm:sr-only">{rest}</span>}
      </span>
    );
  // A long name, or one with a long word, is set a size smaller so that it fits the narrow sidebar whole.
  const long = lead.length > 24 || lead.split(" ").some((word) => word.length > 10);
  return (
    <span className="block w-full min-w-0 text-left">
      <span
        className={cn(
          type,
          "block text-balance wrap-break-word",
          long ? "text-[1.1875rem] leading-[1.15]" : "text-[1.375rem] leading-[1.1]",
          inset && !rest && "pr-5",
        )}
      >
        {lead}
      </span>{" "}
      {rest && (
        <span className={cn("mt-1 block text-xs leading-snug text-ink-3", inset && "pr-5")}>{rest}</span>
      )}
    </span>
  );
}
