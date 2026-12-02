"use client";

import { ArrowUp, CircleAlert, CircleCheck, History, Sparkles } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useActionState, useRef, useState, type KeyboardEvent } from "react";
import { FormError } from "@/components/ui/toast";
import type { AssistantAnswer, AssistantSource } from "@/server/assistant/service";
import type { FormState } from "@/web/forms";

/** A topic's starting questions, shown when the person may see that part of the school. */
export interface SuggestionGroup {
  topic: string;
  questions: string[];
}

/** A question asked before, as the history shows it. */
export interface PastQuestion {
  id: string;
  question: string;
  answer: string | null;
  status: "answered" | "refused" | "failed";
  /** "2 Dec, 09:14" */
  when: string;
  /** Who asked, when the person sees everyone's questions. */
  by?: string;
  /** What it read, in words ("money, outstanding fees"). */
  read: string[];
  uncheckedFigures: string[];
}

interface Turn {
  key: string;
  question: string;
  answer: string | null;
  status: AssistantAnswer["status"];
  sources: AssistantSource[];
  uncheckedFigures: string[];
  /** Shown again from the history, not asked now. */
  fromHistory?: { id: string; when: string; read: string[] };
}

type Action = (prev: FormState<AssistantAnswer>, formData: FormData) => Promise<FormState<AssistantAnswer>>;

/**
 * The assistant (2026-12-02): one place to ask, the answers of this visit as a conversation (newest first), each with
 * whether its figures were checked and the pages they came from, starting questions by topic, and the recent
 * questions beside it. Enter asks; Shift+Enter starts a new line.
 */
export function AssistantWorkspace({
  action,
  schoolPath,
  suggestions,
  history,
  everyone,
}: {
  action: Action;
  /** The school's address, e.g. "/s/kpone-ridge", for the source links. */
  schoolPath: string;
  suggestions: SuggestionGroup[];
  history: PastQuestion[];
  /** The history holds everyone's questions (leaders), not only the person's own. */
  everyone: boolean;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const [state, formAction, pending] = useActionState<FormState<AssistantAnswer>, FormData>(
    async (prev, formData) => {
      const result = await action(prev, formData);
      const question = String(formData.get("question") ?? "").trim();
      if (result.status === "success" && result.data) {
        const a = result.data;
        setTurns((t) => [
          {
            key: a.id,
            question,
            answer: a.answer,
            status: a.status,
            sources: a.sources,
            uncheckedFigures: a.uncheckedFigures,
          },
          ...t,
        ]);
      }
      return result;
    },
    { status: "idle" } as FormState<AssistantAnswer>,
  );
  const [asking, setAsking] = useState("");

  const ask = (question: string) => {
    if (!box.current || pending) return;
    box.current.value = question;
    setAsking(question);
    form.current?.requestSubmit();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (e.currentTarget.value.trim()) {
        setAsking(e.currentTarget.value.trim());
        form.current?.requestSubmit();
      }
    }
  };
  const showPast = (q: PastQuestion) =>
    setTurns((t) => [
      {
        key: `past:${q.id}`,
        question: q.question,
        answer: q.answer,
        status: q.status,
        sources: [],
        uncheckedFigures: q.uncheckedFigures,
        fromHistory: { id: q.id, when: q.when, read: q.read },
      },
      ...t.filter((x) => x.fromHistory?.id !== q.id && x.key !== q.id),
    ]);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 space-y-6">
        <form
          ref={form}
          action={formAction}
          onSubmit={(e) => {
            const q = String(new FormData(e.currentTarget).get("question") ?? "").trim();
            if (!q) e.preventDefault();
            else setAsking(q);
          }}
          className="rounded-xl border border-line-strong bg-surface shadow-sm transition-colors focus-within:border-accent/60"
        >
          <label htmlFor="assistant-question" className="sr-only">
            Your question
          </label>
          <textarea
            ref={box}
            id="assistant-question"
            name="question"
            rows={2}
            maxLength={500}
            required
            disabled={pending}
            onKeyDown={onKeyDown}
            defaultValue={state.status === "error" ? state.values?.question : undefined}
            placeholder="Ask about fees, attendance, results, staff…"
            aria-invalid={state.fieldErrors?.question ? true : undefined}
            className="block field-sizing-content max-h-60 min-h-[4.5rem] w-full resize-none rounded-t-xl bg-transparent px-4 pt-4 pb-2 text-base text-ink placeholder:text-ink-3 focus:outline-none disabled:opacity-60"
          />
          <div className="flex items-center justify-between gap-3 px-3 pb-3">
            <p className="pl-1 text-xs text-ink-3">
              <kbd className="font-sans">Enter</kbd> to ask · <kbd className="font-sans">Shift</kbd>+
              <kbd className="font-sans">Enter</kbd> for a new line
            </p>
            <button
              type="submit"
              disabled={pending}
              aria-label="Ask"
              className="inline-flex size-9 items-center justify-center rounded-lg bg-accent text-white transition-[background-color,opacity] hover:bg-accent/90 disabled:opacity-50"
            >
              <ArrowUp aria-hidden="true" className="size-4" strokeWidth={2.25} />
            </button>
          </div>
          {state.fieldErrors?.question && (
            <p className="px-4 pb-3 text-sm text-critical">{state.fieldErrors.question}</p>
          )}
        </form>
        <FormError state={state} />

        <div aria-live="polite" className="space-y-4">
          {pending && (
            <article className="space-y-3 rounded-xl border border-line bg-surface p-5">
              <p className="text-sm font-medium text-ink-2">{asking}</p>
              <p className="flex items-center gap-2 text-sm text-ink-3">
                <Sparkles aria-hidden="true" className="size-4 animate-pulse text-accent" />
                Reading the school&apos;s records…
              </p>
              <div className="space-y-2" aria-hidden="true">
                <div className="h-3 w-11/12 animate-pulse rounded bg-subtle" />
                <div className="h-3 w-4/5 animate-pulse rounded bg-subtle" />
                <div className="h-3 w-2/3 animate-pulse rounded bg-subtle" />
              </div>
            </article>
          )}
          {turns.map((t) => (
            <AnswerCard key={t.key} turn={t} schoolPath={schoolPath} />
          ))}
        </div>

        {turns.length === 0 && !pending && suggestions.length > 0 && (
          <section aria-labelledby="start-with" className="space-y-3">
            <h2 id="start-with" className="text-sm font-medium text-ink-3">
              Start with
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {suggestions.map((g) => (
                <div key={g.topic} className="rounded-xl border border-line bg-surface p-3">
                  <p className="px-1.5 pb-1.5 text-xs font-medium tracking-wide text-ink-3 uppercase">
                    {g.topic}
                  </p>
                  <ul className="space-y-0.5">
                    {g.questions.map((q) => (
                      <li key={q}>
                        <button
                          type="button"
                          onClick={() => ask(q)}
                          className="w-full rounded-md px-1.5 py-1.5 text-left text-sm text-ink-2 transition-colors hover:bg-subtle hover:text-ink"
                        >
                          {q}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      <aside aria-labelledby="recent" className="min-w-0 space-y-2 lg:sticky lg:top-6 lg:self-start">
        <h2 id="recent" className="flex items-center gap-1.5 text-sm font-medium text-ink-3">
          <History aria-hidden="true" className="size-4" />
          {everyone ? "Recent at this school" : "Your recent questions"}
        </h2>
        {history.length === 0 ? (
          <p className="text-sm text-ink-3">Nothing asked yet.</p>
        ) : (
          <ul className="max-h-[32rem] space-y-0.5 overflow-y-auto overscroll-contain">
            {history.map((q) => (
              <li key={q.id}>
                <button
                  type="button"
                  onClick={() => showPast(q)}
                  className="w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-subtle"
                >
                  <span className="line-clamp-2 text-sm text-ink">{q.question}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-3">
                    {q.status !== "answered" && (
                      <span className="size-1.5 shrink-0 rounded-full bg-caution" aria-label={q.status} />
                    )}
                    {q.when}
                    {q.by ? ` · ${q.by}` : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}

function AnswerCard({ turn, schoolPath }: { turn: Turn; schoolPath: string }) {
  const checked = turn.status === "answered" && turn.uncheckedFigures.length === 0;
  return (
    <article className="space-y-4 rounded-xl border border-line bg-surface p-5">
      <header className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-ink-2">{turn.question}</p>
        {turn.fromHistory && <span className="shrink-0 text-xs text-ink-3">{turn.fromHistory.when}</span>}
      </header>
      {turn.answer ? (
        <p className="text-base leading-relaxed whitespace-pre-line text-ink">{turn.answer}</p>
      ) : (
        <p className="text-base text-ink-3">No answer was given.</p>
      )}
      <footer className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3 text-sm">
        {turn.status !== "answered" ? (
          <span className="inline-flex items-center gap-1.5 text-caution">
            <CircleAlert aria-hidden="true" className="size-4" />
            {turn.status === "refused" ? "Not answered" : "Could not answer"}
          </span>
        ) : checked ? (
          <span className="inline-flex items-center gap-1.5 text-positive">
            <CircleCheck aria-hidden="true" className="size-4" />
            Figures checked against the records
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-caution">
            <CircleAlert aria-hidden="true" className="size-4" />
            Not in the records: {turn.uncheckedFigures.join(", ")}. Check before relying on them.
          </span>
        )}
        {turn.sources.length > 0 && (
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="text-ink-3">From</span>
            {turn.sources.map((s) => (
              <Link
                key={s.label}
                href={(s.path ? `${schoolPath}/${s.path}` : schoolPath) as Route}
                className="rounded-md border border-line px-2 py-0.5 text-xs font-medium text-accent transition-colors hover:bg-accent-soft"
              >
                {s.label}
              </Link>
            ))}
          </span>
        )}
        {turn.fromHistory && turn.fromHistory.read.length > 0 && (
          <span className="text-ink-3">Read: {turn.fromHistory.read.join(", ")}</span>
        )}
      </footer>
    </article>
  );
}
