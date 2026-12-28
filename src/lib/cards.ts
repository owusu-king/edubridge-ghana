/** Student ID cards (SID): values and rules shared by the server, the pages and the tests. */

export const CARD_BLOCK_REASONS = ["lost", "stolen", "damaged", "details", "other"] as const;
export type CardBlockReason = (typeof CARD_BLOCK_REASONS)[number];

export const CARD_BLOCK_REASON_LABELS: Record<CardBlockReason, string> = {
  lost: "Lost",
  stolen: "Stolen",
  damaged: "Damaged",
  details: "Name or photo changed",
  other: "Other",
};

/**
 * What the QR code (and later the chip) holds: this prefix and the card's random code. The prefix tells a card
 * from any other QR code; it is not a link, so whoever else scans it learns nothing (SID-03).
 */
export const CARD_PREFIX = "EB1.";
/** 16 random bytes in base64url. */
export const CARD_CODE = /^[A-Za-z0-9_-]{22}$/;

export function cardText(code: string): string {
  if (!CARD_CODE.test(code)) throw new Error("Not a card code.");
  return `${CARD_PREFIX}${code}`;
}

/** bank: one card per page at bank-card size with bleed, for a printer; a4: sheets the school cuts and folds. */
export const CARD_LAYOUTS = ["bank", "a4"] as const;
export type CardLayout = (typeof CARD_LAYOUTS)[number];

/** new: cards not printed before; all: every working card. */
export const CARD_PRINT_CHOICES = ["new", "all"] as const;
export type CardPrintChoice = (typeof CARD_PRINT_CHOICES)[number];

/** Whether the student's photo can go on a card. The PDF library draws PNG and JPEG, not WebP. */
export type CardPhoto = "ready" | "missing" | "unusable";

export function cardPhoto(mime: string | null): CardPhoto {
  if (!mime) return "missing";
  return mime === "image/png" || mime === "image/jpeg" ? "ready" : "unusable";
}

/** The code in what a QR code or an NFC card holds; null for anything that is not an EduBridge card. */
export function cardCode(text: string): string | null {
  const code = text.startsWith(CARD_PREFIX) ? text.slice(CARD_PREFIX.length) : "";
  return CARD_CODE.test(code) ? code : null;
}

/** 64 hex characters: a card's code, one way. */
export const CARD_HASH = /^[0-9a-f]{64}$/;

/**
 * The one-way hash of a card's code: all a phone keeps, and sends, of a card (TAP-04). The code is 128 random bits, so
 * it cannot be found again from its hash.
 */
export async function cardHash(code: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
