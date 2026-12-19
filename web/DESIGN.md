---
name: Owing
description: The difference between two numbers, printed as a strip in two inks that cancel out where they meet.
colors:
  ink: "#1f1a4d"
  paper: "#fff"
  blue: "#45aef5"
  red: "#ff6672"
  yellow: "#ffd630"
  blue-text: "#0d5c9c"
  red-text: "#b01f36"
  soft: "#565179"
  line: "#cfcde0"
  tint: "#f3f3fa"
  ink-lifted: "#37307a"
  ink-soft: "#c9c5ee"
  blue-pale: "#c7e6fc"
  red-pale: "#ffd1d5"
typography:
  display:
    fontFamily: "Anek Latin Variable, sans-serif"
    fontSize: "clamp(2.5rem, 6vw, 4.5rem)"
    fontWeight: 650
    lineHeight: 0.98
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 78"
  result:
    fontFamily: "Anek Latin Variable, sans-serif"
    fontSize: "clamp(2.125rem, 3.4vw, 2.75rem)"
    fontWeight: 600
    lineHeight: 1.15
    fontFeature: "'tnum'"
    fontVariation: "'wdth' 78"
  headline:
    fontFamily: "Anek Latin Variable, sans-serif"
    fontSize: "2rem"
    fontWeight: 650
    lineHeight: 1.1
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 85"
  sheet-title:
    fontFamily: "Anek Latin Variable, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 650
    lineHeight: 1.1
    fontVariation: "'wdth' 85"
  name:
    fontFamily: "Anek Latin Variable, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 750
    lineHeight: 1
    fontVariation: "'wdth' 80"
  title:
    fontFamily: "Anek Latin Variable, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 650
    lineHeight: 1.1
    fontVariation: "'wdth' 85"
  amount:
    fontFamily: "Anek Latin Variable, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 650
    lineHeight: 1.45
    fontFeature: "'tnum'"
    fontVariation: "'wdth' 85"
  lead:
    fontFamily: "Anek Latin Variable, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 450
    lineHeight: 1.45
  body:
    fontFamily: "Anek Latin Variable, sans-serif"
    fontSize: "1rem"
    fontWeight: 450
    lineHeight: 1.45
  label:
    fontFamily: "Anek Latin Variable, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.45
  place:
    fontFamily: "Anek Latin Variable, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 450
    lineHeight: 1.45
    fontVariation: "'wdth' 92"
  aside:
    fontFamily: "Anek Latin Variable, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 450
    lineHeight: 1.45
    fontVariation: "'wdth' 90"
rounded:
  none: "0"
spacing:
  hair: "0.25rem"
  tight: "0.5rem"
  snug: "0.75rem"
  step: "1rem"
  rail-edge: "1.25rem"
  block: "1.5rem"
  main-edge: "1.75rem"
  foot: "4rem"
components:
  button-solid:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0.625rem 1.125rem"
  button-solid-hover:
    backgroundColor: "{colors.ink-lifted}"
  button-plain:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0.5rem 0.75rem"
  button-plain-hover:
    backgroundColor: "{colors.yellow}"
    textColor: "{colors.ink}"
  field:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.none}"
    padding: "0.5rem 0.75rem"
    height: "2.75rem"
  rail:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    width: "21rem"
  rail-entry:
    backgroundColor: "transparent"
    textColor: "{colors.paper}"
    padding: "0.5rem 1.25rem"
  rail-entry-hover:
    backgroundColor: "{colors.ink-lifted}"
  rail-entry-current:
    backgroundColor: "{colors.yellow}"
    textColor: "{colors.ink}"
  view-tab:
    backgroundColor: "transparent"
    textColor: "{colors.soft}"
    typography: "{typography.label}"
    padding: "0.625rem 0.75rem"
  view-tab-hover:
    backgroundColor: "{colors.tint}"
    textColor: "{colors.ink}"
  view-tab-selected:
    textColor: "{colors.ink}"
  sheet-tab:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0.375rem 0.75rem"
  sheet-tab-hover:
    backgroundColor: "{colors.tint}"
  sheet-tab-chosen:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  sheet-older:
    backgroundColor: "{colors.blue}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "1.5rem"
  sheet-newer:
    backgroundColor: "{colors.red}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "1.5rem"
  sheet-held-over:
    backgroundColor: "{colors.yellow}"
  inside-panel:
    backgroundColor: "{colors.tint}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "1rem 1.25rem"
  error:
    backgroundColor: "{colors.red}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0.75rem 1rem"
  cell-edited:
    backgroundColor: "{colors.yellow}"
    textColor: "{colors.ink}"
  cell-added:
    backgroundColor: "{colors.blue-pale}"
    textColor: "{colors.ink}"
  cell-removed:
    backgroundColor: "{colors.red-pale}"
    textColor: "{colors.ink}"
---

# Design System: Owing

## Overview

**Creative North Star: "Two inks on one strip"**

Owing looks like the annual reports that Swiss chemical firms printed in the 1960s: white coated paper, a few transparent inks, flat shapes laid over each other and dense narrow figures. A third colour appears where two inks meet, and nobody had to mix it.

Here the overprint is the arithmetic. What raises a number is printed in blue from its old value to the right. What lowers it is printed in red and runs back from there. Where both lie over each other they cancel out, and the clean colour that is left is the difference. The two sheets on the first page overlap in the same way, so the idea is there before the first file is opened.

Around the strip it is a working tool. The results stand in a dark rail, the answer stands beside them on white, and the causes follow as a plain table whose amounts add up. Controls are standard ones, square and worded. Colour is kept for what changed.

**Key Characteristics:**

- White paper, one dark ink, and three clear colours with a job each.
- A strip whose overlaps are sums that cancel out.
- One type family over its widths: narrow for figures and headings, normal for reading.
- Signed, tabular amounts in aligned columns.
- A dark rail of results with the chosen one in yellow.
- Thin lines, square corners and no shadows.

## Colors

Two printing inks and a marker yellow on white, held together by a deep violet-blue in which everything is written.

### Primary
- **Ink** (`ink`): text, filled buttons, the rail, strong lines and the marks for before and now. It is also the colour of the browser bar.

### Secondary
- **Blue Ink** (`blue`): what raises the number in the strip, the older sheet on the first page, and the thick line under the name of an example.
- **Red Ink** (`red`): what lowers the number in the strip, the newer sheet on the first page, the example line on hover, and the ground of an error message.
- **Blue For Text** (`blue-text`): amounts that raise the number, where they are written on white.
- **Red For Text** (`red-text`): amounts that lower it.

### Tertiary
- **Marker Yellow** (`yellow`): the chosen result in the rail, an edited cell, the number of edits on a sheet, a place that takes a dropped file, selected text, and the hover of underlined buttons. In the rail it is also the colour of focus and of a ticked box.

### Neutral
- **Paper** (`paper`): the page, text on ink, and the search field.
- **Soft Ink** (`soft`): column headings, notes, cell addresses, and the word "to" between two values.
- **Line** (`line`): one-pixel lines between rows, and the border of a sheet tab.
- **Tint** (`tint`): the opened details of a cause, the row under the pointer, the row and column headings of a sheet, and the hover of tabs.
- **Lifted Ink** (`ink-lifted`): hover on anything filled with ink.
- **Soft On Ink** (`ink-soft`): addresses, values and sheet names in the rail.
- **Pale Blue** (`blue-pale`) and **Pale Red** (`red-pale`): cells of rows and columns that were added or taken out.

The last four are written as plain values in the stylesheet. All others are custom properties on the root.

### Named Rules

**The Overprint Rule.** Blue and red are multiplied where they overlap, and the dark colour between them is never set by hand. An overlap in the strip means that the two amounts cancel out.

**The Areas And Letters Rule.** The bright blue and red are areas, never letters: on white they reach 2.4 and 2.8 to 1. Letters on white take the text versions, which reach 6.9 and 6.8. Text on a bright area is ink, with at least 5.6 to 1.

**The Sign Comes First Rule.** Every amount carries its plus or minus. Edited, added and taken out cells are told in words in the key and for screen readers, edited ones are bolder as well, and taken out ones are struck through. Colour repeats what is already said.

**The Yellow Marks Rule.** Yellow says "this one": chosen, edited, or under the pointer. It never stands for more or less.

## Typography

**Display Font:** Anek Latin Variable (with sans-serif)
**Body Font:** Anek Latin Variable (with sans-serif)

**Character:** One family does everything and changes its width instead of its name. Narrowed to between 78 and 85 percent it gives compact headings and dense figures. At normal width it is an open, calm text face.

### Hierarchy
- **Display** (`display`): the question on the first page, and nothing else.
- **Result** (`result`): the old value, the new value and the difference of the chosen number. On a wide window it is the largest thing in the tool.
- **Headline** (`headline`): the name of the chosen number, with its address beside it in body size.
- **Sheet title** (`sheet-title`): "The older version" and "The newer version".
- **Name** (`name`): the wordmark at the top left.
- **Title** (`title`): the heading of the rail and of the examples, and the names of the examples. Headings inside opened details are the same at 1rem.
- **Amount** (`amount`): the first column of the causes. On a phone it grows to 1.375rem.
- **Lead** (`lead`): the sentences under the question.
- **Body** (`body`): running text, names of causes and values, at most 68ch wide.
- **Label** (`label`): buttons, tabs, file names and the names of results and causes.
- **Place** (`place`): where an edit stands in the workbook. Formulas are the same size, at 90 percent width.
- **Aside** (`aside`): the second line of a result in the rail, and the values along a path. Labels on the strip share the size at normal width.

### Named Rules

**The Narrow Figures Rule.** Figures that are compared are tabular. Amounts and results are narrow as well, and amounts stand flush right in their column.

**The Quiet To Rule.** Between an old and a new value stands the word "to", lighter and in soft ink. No arrow takes its place.

**The Lower Case Name Rule.** Only the wordmark is in lower case. Everything else is in sentence case, and Owing has its capital within a sentence.

## Layout

The first page is one column, at most 72rem wide, with margins that grow with the window. The two sheets share a grid of twelve columns: the older one takes the first seven and the newer one the last seven, 4rem lower, so that they overlap in the middle. Their words stay out of the overlap. The examples stand below in columns at least 17rem wide.

With files open, the tool fills the window and its parts scroll by themselves. A bar runs across the top. The rail takes 21rem at the left, and the rest belongs to one of two views. The margin is `rail-edge` inside the rail and `main-edge` in the views. The answer is at most 76rem wide and reads from the top: name, values, strip, causes, total, notes. Copying stands at the top right.

The view of the sheets keeps the workbook's own grid, with rows of 30px, columns of 124px and a column of 56px for row numbers. Headings stay in place while the cells scroll, and a bar at the bottom tells about the chosen cell.

At 900px and below, the page scrolls as a whole and the rail becomes a list at most 17rem high above the answer. Choosing a result brings the answer into view. At 640px and below, the two sheets stand one under the other and still overlap by 2rem. Each cause becomes a small block: amount and "More" in the first line, then name, place and values. The button to copy moves below the total.

### Named Rules

**The Constant Order Rule.** When another result is chosen, the parts keep their order and their place. Only the values change.

## Elevation & Depth

The page is flat. There are no shadows and no blur. The only layers are printed ones: two inks that multiply, on the strip, on the first page and in the small picture shown while files are calculated. Otherwise order comes from the dark rail against white paper, from the tint behind details, and from lines.

In the sheets the headings lie above the cells that scroll beneath them. A line separates them, not a shadow.

### Named Rules

**The Transparent Ink Rule.** Transparency always belongs to ink. Colours multiply or step back, as the other parts of the strip do at 35 percent when one is pointed at. Panels and bars are solid. The one exception is an answer that is being replaced, which fades to 55 percent until the next one is there.

## Shapes

Everything is a rectangle with square corners: sheets, parts of the strip, buttons, fields, tabs and marked cells. The checkbox keeps the form the browser gives it.

Lines have three weights. One pixel separates rows and frames sheet tabs. Two pixels of ink open and close a table, divide the bars at the top and bottom from the rest, and mark before and now on the strip. Four pixels underline the selected view and the names of the examples.

The app has no icons. Controls carry words, and the steps of a path are joined by small angles drawn from two lines.

## Components

### Buttons
Worded, square and at least 2.75rem high.

- **Solid:** ink with white text, for the main step of a place: choose a file, copy the answer, ask why a cell changed. On hover the ink is lifted.
- **Plain:** underlined text without fill or border, for everything of second rank. On hover it lies on yellow.
- **In the table:** the address of an edit is an underlined button within the line, and leads to its cell.
- **Example:** its name in title size on a thick blue line that turns red on hover.
- **Focus:** a three-pixel outline. On paper it is ink, two pixels away, with white in the gap so that it also shows around a filled button. In the rail it is yellow and lies inside the edge.

Hover changes at once, without a transition.

### The strip
The signature of the app, 8.25rem high over the full width of the answer.

- **Scale:** the larger of rise and fall fills the width, so nothing is cut off.
- **Parts:** one rectangle for each edit, parted by two pixels of white. Blue takes the upper two thirds and red the lower two thirds, so they overlap in the middle third.
- **Labels:** amount and name in ink, at the top of blue parts and at the bottom of red ones, clear of the overlap. A label that does not fit is left out, since the table has it.
- **Before and now:** two ink lines through the strip, with "before" above and "now" below.
- **Caption:** one sentence that says what the colours mean here.
- **Pointing:** a part and its row in the table light up together, from either side.
- **Motion:** when another number is chosen, blue is laid from the left in 0.5s, and red follows from the right after 0.28s. People who ask for less motion get the finished strip.

### The table of causes
The largest amount stands first and the total last, under a two-pixel line. Amounts have the colours for text. "More" opens a row on tint with what the edit would do alone, the way it takes through the workbook, and its parts one by one. Opening does not move the columns.

### Navigation
- **Top bar:** the wordmark, the two file names, and the plain buttons to swap them or open others. A two-pixel line closes it.
- **Rail:** a count as heading, a search field, a checkbox for the steps on the way, and the results grouped by sheet. An entry has two lines: name and difference, then address and both values. The chosen one is yellow with ink text.
- **Views:** two tabs in soft ink. The selected one is ink on a four-pixel line.
- **Sheet tabs:** bordered, the chosen one filled with ink. The number of edits stands beside the name on yellow.

### Inputs / Fields
- **Search:** a white field on ink without a border, 2.75rem high.
- **Checkbox:** the browser's own, 1.125rem, yellow when ticked.
- **File field:** a whole coloured sheet with a solid button in it. It turns yellow while a file is held over it. On a touch device the hint about dropping is left out.
- **Error:** ink text of weight 550 on red. It says what is wrong and what can be done.

### The sheets
The newer sheets as they are, with marks on the cells and a key above in the same marks. An edited cell is yellow and bolder. A cell that follows from an edit is underlined. Added cells are pale blue, and cells that were taken out are pale red and struck through, but stay visible. The chosen cell has a two-pixel ink outline.

### Waiting
Two small sheets in blue and red slide over each other above "Calculating both versions" and the names of the files. A plain button stops it. This is the one page that is centred.

## Do's and Don'ts

### Do:
- **Do** let blue and red multiply where they overlap, and keep words out of the overlap.
- **Do** use blue for what raises a number and red for what lowers it, and write the sign as well.
- **Do** take `blue-text` and `red-text` for letters, and ink for words on a coloured area.
- **Do** set figures that are compared in tabular, narrow type, flush right in a column.
- **Do** keep a removed row visible and struck through.
- **Do** say in words what a colour or mark means, in a caption or a key beside it.
- **Do** keep fields, tabs and buttons that stand by themselves at least 2.75rem high.
- **Do** choose a focus outline that contrasts with what it lies on: ink on paper, yellow on ink.
- **Do** keep movement to the strip and to waiting, and lay the strip without motion for people who ask for less.

### Don't:
- **Don't** pick a colour for an overlap by hand, or let inks overlap where nothing cancels out or is compared.
- **Don't** use yellow for an amount, a rise or a fall.
- **Don't** set small text in the bright blue or red.
- **Don't** round corners, add shadows or lay gradients over a colour.
- **Don't** add a second typeface, or set labels in capitals.
- **Don't** replace a worded control with an icon, or the word "to" with an arrow.
- **Don't** hide a part that cannot be known. It gets its own row and its own place in the strip.
