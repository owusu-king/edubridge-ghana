import "server-only";
import { inflateSync } from "node:zlib";

/**
 * Whether the PDF library can draw this image. It checks only an image's first bytes, then decodes a PNG in the
 * background, where a damaged file throws outside the request: nothing can catch it, and the document never
 * finishes. So every PNG and JPEG is checked here first; one that fails is left off the document.
 */
const MAX_PIXELS = 16_000_000;
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

export function isDrawable(bytes: Buffer, format: "png" | "jpg"): boolean {
  try {
    return format === "png" ? pngDecodes(bytes) : jpegHasPicture(bytes);
  } catch {
    // Cut short, or not the format it says.
    return false;
  }
}

function pngDecodes(bytes: Buffer): boolean {
  const data: Buffer[] = [];
  let header: { width: number; height: number; bits: number; colour: number; interlaced: boolean } | null =
    null;
  for (let at = 8; ;) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString("latin1", at + 4, at + 8);
    const body = bytes.subarray(at + 8, at + 8 + length);
    if (body.length !== length) return false;
    if (type === "IHDR")
      header = {
        width: body.readUInt32BE(0),
        height: body.readUInt32BE(4),
        bits: body.readUInt8(8),
        colour: body.readUInt8(9),
        interlaced: body.readUInt8(12) === 1,
      };
    if (type === "IDAT") data.push(body);
    if (type === "IEND") break;
    at += length + 12;
  }
  const channels = header ? CHANNELS[header.colour] : undefined;
  if (!header || !channels) return false;
  const { width, height, bits, interlaced } = header;
  if (width < 1 || height < 1 || width * height > MAX_PIXELS) return false;
  // One filter byte and the pixels for each row; an interlaced image has more rows, so at least this much.
  const expected = height * (1 + Math.ceil((width * channels * bits) / 8));
  const pixels = inflateSync(Buffer.concat(data), { maxOutputLength: 2 * expected + 1024 }).length;
  return interlaced ? pixels >= expected - height : pixels >= expected;
}

/** A JPEG is copied into the document as it is, so it needs only a readable size and the start of its picture. */
function jpegHasPicture(bytes: Buffer): boolean {
  if (bytes.readUInt16BE(0) !== 0xffd8) return false;
  let sized = false;
  for (let at = 2; ;) {
    if (bytes.readUInt8(at) !== 0xff) return false;
    const marker = bytes.readUInt8(at + 1);
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xda) return sized;
    // Start of frame: every C0–CF marker except the Huffman (C4), JPG (C8) and arithmetic (CC) ones.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const height = bytes.readUInt16BE(at + 5);
      const width = bytes.readUInt16BE(at + 7);
      if (!height || !width || width * height > 4 * MAX_PIXELS) return false;
      sized = true;
    }
    at += 2 + bytes.readUInt16BE(at + 2);
  }
}
