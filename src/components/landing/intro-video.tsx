import { Play } from "lucide-react";

/*
 * The landing page's short introduction video (2026-11-19). Until the founder records one, it is a silent ten seconds
 * of the demo school (made-up data, no phone numbers). To change it, replace the files in public/landing/, the folder
 * visitors may load (proxy.ts), or name others with LANDING_VIDEO and LANDING_VIDEO_POSTER; LANDING_VIDEO set to
 * nothing shows no video. EduBridge serves the file itself: the security policy allows no outside media, and it loads
 * nothing but the still until the visitor presses play.
 */
const BUILT_IN = { src: "/landing/intro.mp4", poster: "/landing/intro.jpg" };

const sameOrigin = (value: string | undefined) => {
  const v = value?.trim();
  return v && v.startsWith("/") && !v.startsWith("//") ? v : null;
};

export function introVideo(env: Record<string, string | undefined> = process.env) {
  if (env.LANDING_VIDEO === undefined) return BUILT_IN;
  return { src: sameOrigin(env.LANDING_VIDEO), poster: sameOrigin(env.LANDING_VIDEO_POSTER) };
}

export function IntroVideo({ src, poster }: { src: string | null; poster: string | null }) {
  if (src)
    return (
      <video
        controls
        preload="none"
        playsInline
        poster={poster ?? undefined}
        className="aspect-video w-full rounded-xl border border-line bg-ink shadow-overlay"
      >
        <source src={src} />
        Your browser cannot play this video.
      </video>
    );
  if (process.env.NODE_ENV === "production") return null;
  return (
    <div className="flex aspect-video w-full flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-line-strong bg-surface text-center">
      <span className="flex size-14 items-center justify-center rounded-full border border-line-strong text-ink-3">
        <Play aria-hidden="true" className="size-5 translate-x-px" />
      </span>
      <div className="max-w-sm px-6">
        <p className="text-base font-medium text-ink">The 90-second introduction goes here</p>
        <p className="mt-1 text-sm text-ink-3">
          Shown only while developing. Put the video in public/landing/ and set LANDING_VIDEO, for example
          /landing/intro.mp4. Until then, production shows nothing here.
        </p>
      </div>
    </div>
  );
}
