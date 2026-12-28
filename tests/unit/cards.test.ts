import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import decodeQR from "qr/decode.js";
import QRCode from "qrcode";
import { TAP_SIGNALS } from "@/components/cards/signals";
import { CARD_CODE, CARD_HASH, cardCode, cardHash, cardPhoto, cardText } from "@/lib/cards";
import { can, ROLES } from "@/server/authz/permissions";
import type { CardPrint, PrintCard } from "@/server/cards/service";
import { isDrawable } from "@/server/files/drawable";
import { renderCardsPdf } from "@/web/pdf/id-cards";
import { damagedPng, JPEG, png } from "../support/images";

/** Set PDF_OUT to a folder to keep the rendered files for a visual check. */
const keep = (name: string, pdf: Buffer) => {
  if (process.env.PDF_OUT) writeFileSync(join(process.env.PDF_OUT, name), pdf);
};
/** Each page's size in points, in order. */
const pageSizes = (pdf: Buffer) =>
  [...pdf.toString("latin1").matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [
    Number(m[1]),
    Number(m[2]),
  ]);
const mm = (points: number) => (points * 25.4) / 72;

const PHOTO = png();
const card = (name: string, n: number, photo = true): PrintCard => ({
  name,
  admissionNumber: `KR${String(n).padStart(4, "0")}`,
  text: cardText(randomBytes(16).toString("base64url")),
  photo: photo ? { data: PHOTO, format: "png" } : null,
});
const print = (cards: PrintCard[], school: Partial<CardPrint["school"]> = {}): CardPrint => ({
  label: "Basic 4A",
  subject: { type: "class", id: "00000000-0000-0000-0000-000000000001" },
  school: {
    name: "Kpone Ridge International School",
    phone: "+233302123456",
    color: "#7a1f2b",
    logo: null,
    ...school,
  },
  cardIds: [],
  cards,
});

describe("student ID cards (SID)", () => {
  it("puts only a prefix and a random code in the QR code, never a link (SID-03)", () => {
    const code = randomBytes(16).toString("base64url");
    expect(code).toMatch(CARD_CODE);
    expect(cardText(code)).toBe(`EB1.${code}`);
    expect(() => cardText("KR0001")).toThrow();
    expect(() => cardText(`${code}x`)).toThrow();
  });

  it("knows which photos can be printed", () => {
    expect(cardPhoto(null)).toBe("missing");
    expect(cardPhoto("image/jpeg")).toBe("ready");
    expect(cardPhoto("image/png")).toBe("ready");
    expect(cardPhoto("image/webp")).toBe("unusable");
  });

  it("draws only images that can really be read, so one damaged photo never stops a class's file", () => {
    expect(isDrawable(png(), "png")).toBe(true);
    expect(isDrawable(JPEG, "jpg")).toBe(true);
    expect(isDrawable(damagedPng(), "png")).toBe(false);
    expect(isDrawable(png().subarray(0, 90), "png")).toBe(false);
    expect(isDrawable(JPEG.subarray(0, 60), "jpg")).toBe(false);
    expect(isDrawable(png(), "jpg")).toBe(false);
    expect(isDrawable(Buffer.alloc(0), "png")).toBe(false);
  });

  it("is the office's work: no teacher or operational role sees or issues cards (SID-06)", () => {
    expect(ROLES.filter((r) => can([r], "cards.manage"))).toEqual(["owner", "headteacher", "admin"]);
  });

  it("makes a front and a back page per card at bank-card size with bleed (SID-02)", async () => {
    const pdf = await renderCardsPdf(
      print([
        card("Ama Mensah", 1),
        card("Nana Kwame Ofori-Atta Boateng-Acheampong", 2, false),
        card("Maximilliana Oheneba Akosua Serwaa Agyeman-Prempeh Owusu-Ansah", 3),
      ]),
      "bank",
    );
    keep("cards-bank.pdf", pdf);
    const sizes = pageSizes(pdf);
    expect(sizes).toHaveLength(6);
    for (const [w, h] of sizes) {
      expect(mm(w!)).toBeCloseTo(91.6, 1);
      expect(mm(h!)).toBeCloseTo(59.98, 1);
    }
  });

  it("fits five cards on an A4 sheet, and starts another for the sixth (SID-02)", async () => {
    const six = Array.from({ length: 6 }, (_, i) => card(`Student Number ${i + 1}`, i + 1, i % 2 === 0));
    const full = await renderCardsPdf(print(six.slice(0, 5)), "a4");
    expect(pageSizes(full)).toHaveLength(1);
    const pdf = await renderCardsPdf(
      print(six, {
        name: "The Methodist Girls' Preparatory and Junior High School, Community Twenty-Five",
        phone: null,
        color: null,
      }),
      "a4",
    );
    keep("cards-a4.pdf", pdf);
    expect(pageSizes(pdf)).toHaveLength(2);
  });
});

describe("reading a card (TAP-02, TAP-04)", () => {
  const code = randomBytes(16).toString("base64url");

  it("knows a card from any other code, and keeps only its one-way hash", async () => {
    expect(cardCode(cardText(code))).toBe(code);
    for (const other of ["", code, "https://example.test", `EB1.${code}x`, `EB2.${code}`, ` EB1.${code}`])
      expect(cardCode(other)).toBeNull();
    const hash = await cardHash(code);
    expect(hash).toMatch(CARD_HASH);
    expect(hash).not.toContain(code);
    expect(hash).toBe(createHash("sha256").update(code).digest("hex"));
  });

  /** A picture like the camera's: the code, `module` pixels a square, turned and dimmed on a grey background. */
  function picture(text: string, module: number, turn: number, light: number) {
    const size = 640;
    const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
    const data = new Uint8ClampedArray(size * size * 4);
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const [dx, dy] = [x - size / 2, y - size / 2];
        const col = Math.floor((dx * cos + dy * sin) / module + modules.size / 2);
        const row = Math.floor((dy * cos - dx * sin) / module + modules.size / 2);
        const onCard = Math.min(col, row) >= -4 && Math.max(col, row) < modules.size + 4;
        const inside = Math.min(col, row) >= 0 && Math.max(col, row) < modules.size;
        const dark = inside && modules.get(row, col);
        // Light falls off across the card.
        const value = (onCard ? (dark ? 40 : 235) : 120) * light * (0.7 + (0.3 * x) / size);
        data.set([value, value, value, 255], (y * size + x) * 4);
      }
    return { width: size, height: size, data };
  }

  it("reads the printed code small, turned and in poor light", () => {
    const text = cardText(code);
    for (const [module, turn, light] of [
      [12, 0, 1],
      [5, 0.3, 1],
      [6, 1.9, 0.35],
      [4, 3.1, 0.6],
    ] as const)
      expect(decodeQR(picture(text, module, turn, light)), `${module}px, ${turn} rad, ${light}`).toBe(text);
  });

  it("sounds and vibrates differently for every result (TAP-03)", () => {
    const kinds = Object.values(TAP_SIGNALS);
    expect(kinds).toHaveLength(5);
    expect(new Set(kinds.map((k) => JSON.stringify(k.tones))).size).toBe(5);
    expect(new Set(kinds.map((k) => JSON.stringify(k.vibrate))).size).toBe(5);
  });
});
