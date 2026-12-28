import "server-only";
import {
  Document,
  Image,
  Page,
  Path,
  renderToBuffer,
  StyleSheet,
  Svg,
  Text,
  View,
} from "@react-pdf/renderer";
import QRCode from "qrcode";
import type { CardLayout } from "@/lib/cards";
import { formatPhone } from "@/lib/phone";
import type { CardPrint, PrintCard } from "@/server/cards/service";
import { base, COLORS, FONT, registerFonts } from "./theme";

/**
 * Student ID cards (SID-01, SID-02). Two files from the same drawing:
 *  - bank: a front page and a back page per card, bank-card size (85.6 × 53.98 mm) plus 3 mm of bleed on every side;
 *  - a4: five cards a sheet, front and back side by side, to cut out, fold down the middle and laminate. It needs
 *    only a one-sided printer.
 * No class, date of birth, address or guardian is printed: a lost card should say as little as possible.
 */
const mm = (n: number) => (n * 72) / 25.4;
const WIDTH = 85.6;
const HEIGHT = 53.98;
const BLEED = 3;
const INSET = 4;
const BAND = 6;
const PER_SHEET = 5;
/** EduBridge's accent, for schools that have not chosen a colour. */
const DEFAULT_COLOR = "#24467a";

type School = CardPrint["school"];

const s = StyleSheet.create({
  face: { position: "relative", overflow: "hidden", backgroundColor: "#ffffff" },
  at: { position: "absolute" },
  school: { fontWeight: 600, lineHeight: 1.2 },
  name: { fontWeight: 600, lineHeight: 1.15 },
  label: { fontSize: 6, color: COLORS.ink2, letterSpacing: 0.4, textTransform: "uppercase" },
  number: { fontSize: 11, fontWeight: 600, marginTop: 1 },
  band: { fontSize: 7, fontWeight: 600, color: "#ffffff", letterSpacing: 1.6, textTransform: "uppercase" },
  photo: { objectFit: "cover", borderRadius: 3 },
  noPhoto: { borderWidth: 0.75, borderColor: "#c9c6be", borderStyle: "dashed", borderRadius: 3 },
  phone: { fontSize: 11, fontWeight: 600, marginTop: 3 },
  small: { fontSize: 6.5, color: COLORS.ink3 },
});

/** The largest size at which text of this length fits its place. */
function fit(text: string, steps: readonly (readonly [length: number, size: number])[]): number {
  return (steps.find(([length]) => text.length <= length) ?? steps[steps.length - 1]!)[1];
}

/** The QR code as one drawn shape, so it stays sharp at any size a printer uses. */
function qrPath(text: string): { path: string; size: number } {
  // Quartile error correction: a scratched or worn card should still be read.
  const { size, data } = QRCode.create(text, { errorCorrectionLevel: "Q" }).modules;
  let path = "";
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size;) {
      let run = 0;
      while (x + run < size && data[y * size + x + run]) run++;
      if (run) path += `M${x} ${y}h${run}v1h-${run}z`;
      x += run || 1;
    }
  return { path, size };
}

interface FaceProps {
  card: PrintCard;
  school: School;
  /** How far the drawing runs past the card's edge, in mm. */
  bleed: number;
}

/** One side of a card: white, with the school's colour along the bottom, running off the edge. */
function Face({ school, bleed, children }: Omit<FaceProps, "card"> & { children: React.ReactNode }) {
  return (
    <View style={[s.face, { width: mm(WIDTH + 2 * bleed), height: mm(HEIGHT + 2 * bleed) }]}>
      <View
        style={[
          s.at,
          {
            left: 0,
            right: 0,
            bottom: 0,
            height: mm(BAND + bleed),
            backgroundColor: school.color ?? DEFAULT_COLOR,
          },
        ]}
      />
      {children}
    </View>
  );
}

const PHOTO = { width: 24, height: 30 };

function Front({ card, school, bleed }: FaceProps) {
  const left = mm(bleed + INSET);
  const textWidth = mm(WIDTH - 2 * INSET - PHOTO.width - 3);
  const photo = {
    top: mm(bleed + INSET + 2),
    left: mm(bleed + WIDTH - INSET - PHOTO.width),
    width: mm(PHOTO.width),
    height: mm(PHOTO.height),
  };
  return (
    <Face school={school} bleed={bleed}>
      <View
        style={[
          s.at,
          { left, top: mm(bleed + INSET), width: textWidth, flexDirection: "row", alignItems: "center" },
        ]}
      >
        {school.logo && (
          // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf images take no alt text
          <Image
            src={{ data: school.logo.data, format: school.logo.format }}
            style={{ width: mm(9), height: mm(9), objectFit: "contain", marginRight: mm(2) }}
          />
        )}
        <Text
          style={[
            s.school,
            {
              flex: 1,
              fontSize: fit(school.name, [
                [30, 9],
                [55, 8],
                [Infinity, 7],
              ]),
              maxLines: 3,
              textOverflow: "ellipsis",
            },
          ]}
        >
          {school.name}
        </Text>
      </View>
      <View style={[s.at, { left, top: mm(bleed + 19), width: textWidth }]}>
        <Text
          style={[
            s.name,
            {
              fontSize: fit(card.name, [
                [34, 13],
                [54, 10.5],
                [Infinity, 8.5],
              ]),
              maxLines: 3,
              textOverflow: "ellipsis",
            },
          ]}
        >
          {card.name}
        </Text>
      </View>
      <View style={[s.at, { left, top: mm(bleed + 36), width: textWidth }]}>
        <Text style={s.label}>Admission number</Text>
        <Text style={s.number}>{card.admissionNumber}</Text>
      </View>
      {card.photo ? (
        // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf images take no alt text
        <Image
          src={{ data: card.photo.data, format: card.photo.format }}
          // Children's photos are not kept in the library's memory after the file is made.
          cache={false}
          style={[s.at, s.photo, photo]}
        />
      ) : (
        <View style={[s.at, s.noPhoto, photo]} />
      )}
      <Text style={[s.at, s.band, { left, top: mm(bleed + HEIGHT - BAND + 1.5) }]}>Student</Text>
    </Face>
  );
}

const QR = 30;

function Back({ card, school, bleed }: FaceProps) {
  const { path, size } = qrPath(card.text);
  const qrLeft = mm(bleed + WIDTH - INSET - QR);
  return (
    <Face school={school} bleed={bleed}>
      <View
        style={[s.at, { left: mm(bleed + INSET), top: mm(bleed + 9), width: mm(WIDTH - 2 * INSET - QR - 5) }]}
      >
        <Text style={s.label}>If found, please return to</Text>
        <Text
          style={[
            s.school,
            {
              marginTop: 3,
              fontSize: fit(school.name, [
                [30, 10],
                [55, 8.5],
                [Infinity, 7.5],
              ]),
              maxLines: 4,
              textOverflow: "ellipsis",
            },
          ]}
        >
          {school.name}
        </Text>
        {school.phone && <Text style={s.phone}>{formatPhone(school.phone)}</Text>}
      </View>
      <Svg
        viewBox={`0 0 ${size} ${size}`}
        style={[s.at, { left: qrLeft, top: mm(bleed + INSET + 1), width: mm(QR), height: mm(QR) }]}
      >
        <Path d={path} fill="#000000" />
      </Svg>
      {/* Lets whoever prints the cards match a back to its front. */}
      <Text
        style={[
          s.at,
          s.small,
          { left: qrLeft, top: mm(bleed + INSET + QR + 2.5), width: mm(QR), textAlign: "center" },
        ]}
      >
        {card.admissionNumber}
      </Text>
    </Face>
  );
}

const page = { fontFamily: FONT, color: COLORS.ink };

function BankCards({ print }: { print: CardPrint }) {
  const size: [number, number] = [mm(WIDTH + 2 * BLEED), mm(HEIGHT + 2 * BLEED)];
  return (
    <Document title={`Student ID cards, ${print.label}`} author={print.school.name}>
      {print.cards.flatMap((card) => [
        <Page key={`${card.text}-front`} size={size} style={page}>
          <Front card={card} school={print.school} bleed={BLEED} />
        </Page>,
        <Page key={`${card.text}-back`} size={size} style={page}>
          <Back card={card} school={print.school} bleed={BLEED} />
        </Page>,
      ])}
    </Document>
  );
}

function Sheets({ print }: { print: CardPrint }) {
  const sheets = Array.from({ length: Math.ceil(print.cards.length / PER_SHEET) }, (_, i) =>
    print.cards.slice(i * PER_SHEET, (i + 1) * PER_SHEET),
  );
  const line = { borderColor: "#b5b2aa", borderWidth: 0.5 };
  return (
    <Document title={`Student ID cards, ${print.label}`} author={print.school.name}>
      {sheets.map((cards) => (
        <Page key={cards[0]!.text} size="A4" style={[page, { paddingTop: mm(12), alignItems: "center" }]}>
          <Text
            style={[base.muted, s.at, { top: mm(6), left: 0, right: 0, textAlign: "center", fontSize: 7.5 }]}
          >
            Print at actual size (100%). Cut along the outer lines, fold down the middle with the print
            outside, then laminate.
          </Text>
          {cards.map((card) => (
            <View
              key={card.text}
              style={{ position: "relative", flexDirection: "row", width: mm(2 * WIDTH), height: mm(HEIGHT) }}
            >
              <Front card={card} school={print.school} bleed={0} />
              <Back card={card} school={print.school} bleed={0} />
              <View style={[s.at, line, { top: 0, left: 0, right: 0, bottom: 0 }]} />
              <View
                style={[
                  s.at,
                  { top: 0, bottom: 0, left: mm(WIDTH), borderLeftWidth: 0.5, borderLeftColor: "#b5b2aa" },
                ]}
              />
            </View>
          ))}
        </Page>
      ))}
    </Document>
  );
}

export async function renderCardsPdf(print: CardPrint, layout: CardLayout): Promise<Buffer> {
  registerFonts();
  return renderToBuffer(layout === "bank" ? <BankCards print={print} /> : <Sheets print={print} />);
}
