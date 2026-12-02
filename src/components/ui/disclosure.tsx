"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Collapse } from "./collapse";

/**
 * An optional part of a form, folded away until wanted ("Add a guardian"), so long forms stay short. Pass
 * `open` when it holds values or errors coming back from the server, so nothing typed is ever hidden.
 * Its fields stay in the form while folded, so they submit as usual. It opens and closes smoothly (Collapse).
 */
export function Disclosure({
  title,
  optional = true,
  open = false,
  children,
}: {
  title: string;
  optional?: boolean;
  open?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(open);
  // Values or errors coming back open it again (React's pattern for following a prop).
  const [lastOpen, setLastOpen] = useState(open);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) setExpanded(true);
  }
  return (
    <div className="rounded-lg border border-line">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => setExpanded((e) => !e)}
        className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-4 py-3 text-left text-sm font-medium text-ink transition-colors select-none hover:bg-subtle/60"
      >
        <span>
          {title}
          {optional && <span className="font-normal text-ink-3"> (optional)</span>}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-4 shrink-0 text-ink-3 transition-transform duration-250 ease-out",
            expanded && "rotate-180",
          )}
        />
      </button>
      <Collapse open={expanded} id={id}>
        <div className="space-y-4 border-t border-line p-4">{children}</div>
      </Collapse>
    </div>
  );
}
