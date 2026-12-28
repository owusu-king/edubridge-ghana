"use client";

import { useEffect, useRef, useState } from "react";
import decodeQR from "qr/decode.js";
import { Alert } from "@/components/ui/alert";

/** The picture given to the reader: the middle square of the camera's, at most this many pixels a side. */
const READ_SIZE = 640;
/** The rest between two reads, so a cheap phone stays cool and the page stays quick. */
const REST_MS = 80;

const PROBLEMS = {
  denied: "EduBridge is not allowed to use the camera. Allow it in the browser's settings for this site.",
  none: "This phone's camera cannot be used here.",
  stopped: "The camera stopped.",
};

/**
 * Reads QR codes with the phone's camera (TAP-02). Pictures are read here, on the phone, and never kept or sent. The
 * same reader is used on every phone: iPhones offer web pages none of their own.
 */
export function CameraReader({ onRead }: { onRead: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<keyof typeof PROBLEMS | null>(null);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(onRead);
  useEffect(() => {
    latest.current = onRead;
  });

  useEffect(() => {
    const view = video.current!;
    const canvas = document.createElement("canvas");
    const picture = canvas.getContext("2d", { willReadFrequently: true });
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout>;
    let closed = false;

    const read = () => {
      // Paused by the phone while another app was in front.
      if (view.paused) void view.play().catch(() => {});
      const side = Math.min(view.videoWidth, view.videoHeight);
      if (picture && side > 0 && !view.paused) {
        const size = Math.min(side, READ_SIZE);
        if (canvas.width !== size) canvas.width = canvas.height = size;
        const [x, y] = [(view.videoWidth - side) / 2, (view.videoHeight - side) / 2];
        picture.drawImage(view, x, y, side, side, 0, 0, size, size);
        let text: string | null = null;
        try {
          text = decodeQR(picture.getImageData(0, 0, size, size));
        } catch {
          // No code in this picture.
        }
        if (text !== null) latest.current(text);
      }
      timer = setTimeout(read, REST_MS);
    };

    void (async () => {
      try {
        if (!navigator.mediaDevices) throw new DOMException("No camera", "NotFoundError");
        const opened = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (closed) return opened.getTracks().forEach((t) => t.stop());
        stream = opened;
        // The phone takes the camera back, for a call or when another app opens it.
        opened.getVideoTracks()[0]?.addEventListener("ended", () => setProblem("stopped"));
        view.srcObject = opened;
        await view.play();
        read();
      } catch (error) {
        if (closed) return;
        const name = error instanceof DOMException ? error.name : "";
        setProblem(name === "NotAllowedError" ? "denied" : name === "AbortError" ? "stopped" : "none");
      }
    })();
    return () => {
      closed = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [attempt]);

  return (
    <div className="space-y-3">
      {problem && (
        <Alert tone="critical">
          {PROBLEMS[problem]}{" "}
          <button
            type="button"
            className="font-medium underline"
            onClick={() => {
              setProblem(null);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </Alert>
      )}
      <video
        ref={video}
        muted
        playsInline
        aria-label="Camera"
        hidden={!!problem}
        className="mx-auto aspect-square w-full max-w-48 rounded-lg border border-line bg-subtle object-cover"
      />
    </div>
  );
}
