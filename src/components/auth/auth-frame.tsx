import type { ReactNode } from "react";
import { Wordmark } from "@/components/ui/wordmark";

/**
 * Sign-in, invitations and account recovery, for staff and parents (2026-12-28, the founder's choice after Microsoft's
 * sign-in page): one centred card with the mark, a short title and one full-width button, over a quiet scene. On a
 * phone the card is the whole page. `aside` is the other way in, under a line at the foot of the card.
 */
export function AuthFrame({
  title,
  intro,
  aside,
  footer,
  children,
}: {
  title: string;
  intro?: ReactNode;
  aside?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="relative isolate flex min-h-dvh flex-1 flex-col bg-surface sm:bg-scene">
      <Scene />
      <main className="flex flex-1 flex-col items-center px-6 pt-14 pb-10 sm:justify-center sm:py-12">
        <div className="w-full max-w-sm sm:max-w-[21.5rem] sm:rounded-2xl sm:border sm:border-line sm:bg-surface sm:px-7 sm:py-7 sm:shadow-popover">
          <div className="flex justify-center">
            <Wordmark />
          </div>
          <h1 className="mt-5 text-center font-display text-xl font-medium tracking-tight text-balance">
            {title}
          </h1>
          {intro && (
            <div className="mt-1.5 text-center text-sm text-balance break-words text-ink-2">{intro}</div>
          )}
          {children && <div className="mt-5">{children}</div>}
          {aside && (
            <div className="mt-5 border-t border-line pt-4 text-center text-sm text-ink-2">{aside}</div>
          )}
        </div>
      </main>
      {footer && <footer className="px-6 pb-6 text-center text-xs text-ink-2">{footer}</footer>}
    </div>
  );
}

/** EduBridge's own scene behind the card: hills and a bridge in flat tones of one colour. Not on phones. */
function Scene() {
  const arches = Array.from({ length: 10 }, (_, i) => 15 + i * 160);
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1600 480"
      preserveAspectRatio="xMidYMax slice"
      className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 hidden h-[55%] w-full sm:block"
    >
      <path
        className="fill-scene-far"
        d="M0 210C190 120 330 90 520 150s330 120 520 50 380-130 560-60v340H0Z"
      />
      {/* The bridge: a level deck on round arches. */}
      <path
        className="fill-scene-mid"
        fillRule="evenodd"
        d={`M0 262H1600V480H0Z${arches.map((x) => `M${x} 480V352a65 65 0 0 1 130 0V480Z`).join("")}`}
      />
      <path className="fill-scene-near" d="M0 420c260-70 470-60 760-20s560 30 840-40v120H0Z" />
    </svg>
  );
}
