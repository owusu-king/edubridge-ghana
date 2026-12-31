# 08 Design system

Rules for every screen, chosen by the founder on 2026-12-28. Applied to every staff and platform page and to
sign-in. New pages follow them from the start.

Sources: Mercury for discipline (few words, one main action, detail in tabs), makolaRev for the clean light theme and the
search bar, Microsoft's sign-in page for the dark theme. EduBridge keeps its navy and its serif page titles.

## Words

- A page has a title and, under it, only facts (a count, dates, a status). No sentence saying what the page is.
- Explanations go behind the "?" beside the title (`Hint`).
- Text earns its place: cut what the title, label or button already says, one short sentence per note, "Such as …" for
  examples, and an empty state that names what is missing and the next step. A dialog says only what happens next.
- Never hidden or cut: warnings about money, privacy, what is recorded, and what cannot be undone.

## Structure

- One question per view. The overview answers most visits; detail lives in tabs (`Tabs`), each an address
  (`?view=fees`) that loads only its own data and is offered only to people who may see it.
- Under a section's tabs, one line (`PageBar`) says what is shown on the left (`Views`, term, campus, dates) and what can
  be done on the right. `Views` is the small switch between a page's own views; `Tabs` is for the row above it.
- A section with many pages (`SectionNav`: Fees, Settings) shows the everyday ones as tabs and the rest under More, never in
  menus that open on hover. Up to six pages are all tabs.
- One filled (navy) button per page. Less frequent actions sit in "⋯", "More" or a named menu (`RowMenu`, `ActionMenu`,
  `MoreMenu`); nothing destructive is a page's main button.
- A list is one card: search and filters on top, the table under them (`ListCard`). Filters apply when chosen
  (`FilterForm`); there is no Search or Show button. Ticked rows are acted on from the card's top right.
- Rows that belong together (a family's children) share one table under a group row, so columns line up. Editing a row
  happens in a dialog from its "⋯", not in boxes inside the table (`RowActionMenu` takes dialogs and actions).
- Settings are one card of rows: what it is on the left, the choice and its Save button on the right (`SettingRows`).
- Every part of a page has an outline, so a page reads as separate pieces although page and part share a colour (founder,
  after makolaRev). Use `Section`: the title is inside the outline; a table, list or panel of figures directly in it runs
  edge to edge. Never a box in a box: a title over several outlined parts is a `plain` section.
- Parts stand 24px apart. Related parts sit side by side on a laptop (chart beside its breakdown) and stack on a phone.
- "Needs attention" lists only what is not zero.

- On a phone a table keeps its name, its amount and its buttons in sight. Other columns are hidden; where
  a row has buttons, its amount and status go under the name so the buttons never cover them. "⋯" alone stands beside
  the title. A row of tabs brings the open one into sight (`ScrollNav`).
- The theme is its own button beside the person in the top bar, not an item in their menu (founder).

## Search

After makolaRev's Ask bar. A round button at the foot of the sidebar (in the top bar on a phone), or Ctrl+K, shows one slim
row at the foot of the window; it stays as the person left it. In use it dims the page and shows matches above it. "Point at
something" picks a part of the page instead of typing its name. On pages with a Save bar of their own (`data-page-bar`) it
stands above that bar.

## Sidebar

184 pixels, one section at a time. The full menu holds the pages outside any section and a row for each section; a
section's row puts its pages in the menu's place, under a way back. It follows the page the person is on. A list of 12 links
or fewer is shown whole, and a section with one page shows that page. It narrows to icons.

## Dates and times

After makolaRev's date fields. `DateInput`, `MonthInput`, `TimeInput` and `DateTimeInput`, never the browser's own
(`type="date"`): a field like any other, with a small calendar (or a list of times) under it. The day comes first when
typed, weeks start on Monday, and `birthday` adds lists of months and years. They send what the browser's fields sent.

## Sign-in

After Microsoft's sign-in page. Every page before signing in, for staff and parents, is one `AuthFrame`: a centred card with
the mark, a short title and one full-width button, over EduBridge's own scene (the `scene` tokens). On a phone the card is the
whole page.

## Charts

- Money over time is `ColumnChart`, after makolaRev's reports: thin columns on one baseline, clean ticks, only the highest
  named. The pointer or the Tab key picks a column anywhere in its band; its tip gives the figures; a click opens the records.
- Charts are drawn in `series`, a blue of their own that a school's colour does not change. A forecast is lighter and dashed
  as well, never told apart by colour alone.
- Every chart's figures are also in a table, on the page or behind the table button.

## Size and type

- Controls are 32px with a mouse and 44px on touch screens: use `h-control`, never a fixed height.
- Titles 26px serif; everything else IBM Plex Sans.

## Colour

- Tokens are in `src/app/globals.css`; no other colours in components. Light is white with neutral greys; dark is charcoal
  (`#1f1f1f`, `#292929` for what floats above it) with white text.
- `accent` marks links and the current item. `action` fills the main button, always under `on-action` (white) words. A
  school's own colour replaces both (`src/lib/branding.ts`). `series` is for charts only.
- Green, amber and red mean a status, never decoration.
- Text meets WCAG 2.2 AA (4.5:1) on every surface it is used on, in both themes.
