/** EduBridge's mark and name; `compact` shows the mark alone (the narrowed sidebar). */
export function Wordmark({ compact = false }: { compact?: boolean } = {}) {
  return (
    <span className="inline-flex items-center gap-2 text-ink">
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6">
        <rect width="24" height="24" rx="5" fill="currentColor" />
        <path
          d="M6 16.5h12M6 12h8M6 7.5h12"
          className="stroke-canvas"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      {compact ? (
        <span className="sr-only">EduBridge</span>
      ) : (
        <span className="font-display text-lg font-semibold tracking-tight">EduBridge</span>
      )}
    </span>
  );
}
