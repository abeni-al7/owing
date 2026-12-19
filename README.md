# Owing

Owing takes two versions of an Excel workbook and says why a result changed. It splits the difference among the edits that caused it, and the amounts add up.

Live: https://owing-sheets.vercel.app

![Owing demo](docs/media/owing-demo.gif)

The name comes from "owing to".

## The problem

A colleague sends the budget back, and the profit is 16,077 lower than yesterday. Programs that compare workbooks list every cell that differs. In a small plan for a year that is 150 cells, and nearly all of them only follow from an edit somewhere else. Which edit took away how much, they do not say.

Owing says:

```
−22,596  Cups a day: 240 to 215 (Plan!B2)
+16,891  Price of a cup: 3.20 to 3.45 (Plan!B3)
−10,454  Pia: row added (Staff, row 4)
 +3,316  Coffee, Aug 2025: =I3*Plan!$B$3 to 24,000 (Year!I4)
 −3,000  Rent a month: 2,900 to 3,150 (Plan!B9)
   −233  Interest a year: 5.4% to 6.1% (Plan!B13)
−16,077  in all
```

The fourth line is a formula that somebody wrote a number over.

## What it does

- Finds out which rows and columns belong together, so that one inserted row is one edit and not a change in every row below it.
- Calculates the workbook itself, with 229 functions, for any mix of the edits. So it can ask what the result would be if only the rent had changed, or everything but the rent.
- Splits what two edits do only in common, such as a lower amount at a higher price, fairly between them, and says that it did.
- Puts edits together as a person would: "Price, 33 cells", "5 rows added", a formula that was changed and copied down.
- Shows the way from an edit to the result, and the sheets with every edit and its consequences marked.
- Checks every formula against the value that Excel saved. If a formula cannot be followed, the saved value is used and the page says so.
- Copies the explanation as text for a mail.

The files are read in the browser tab. They are not uploaded and not changed.

## How well it works

| What | Result |
|---|---|
| 30,765 formulas in the [test workbooks of Apache POI](https://github.com/apache/poi/tree/trunk/test-data/spreadsheet), compared with the saved results | 29,947 the same; 122 use something that is not followed; 696 differ, about nine in ten of them in files that test rare number formats |
| 10,801 formulas in [LibreOffice's tests of its functions](https://github.com/LibreOffice/core/tree/master/sc/qa/unit/data/functions) that use functions known here | 10,440 the same. The rest are mostly special cases in which LibreOffice differs from Excel |
| 1,600 random workbooks with 1 to 5 random edits each | old and new result right in all; the amounts add up in all |
| The same, each amount compared with the right one from calculating every mix of edits as a workbook of its own | 1,549 of 1,550 right. In the last, a row was taken out where another one was put in, and the two were read as one row that was written over. 50 were left out, because several removed rows are shown there as one cause |

A list of 20,000 orders with sums by region takes about three seconds on a laptop.

## Run it

Node 22.18 or newer.

```
npm install
npm run dev
npm test
```

On the command line: `node core/conformance/why.ts old.xlsx new.xlsx 'Sheet!B7'`.

With the site running, `npm run check -w web` goes through it like a visitor in a real browser. `node core/conformance/random.ts 400 1` makes random workbooks and checks every amount. `node core/conformance/saved.ts *.xlsx` compares formulas with their saved results.

## Limits

- How a common effect is shared is a convention. Owing takes the mean over every order in which the edits could have been made (the Shapley value). Other conventions give other amounts.
- With more than ten edits that act together, orders are drawn at random. The sum is still exact, and the page says how far an amount may be off.
- More than twelve causes are not listed one by one. The smallest are put together.
- If a list was sorted again, many rows look removed and added. The amounts are right, but the causes say little.
- Pivot tables, macros, LAMBDA, data from other files and functions such as CUBEVALUE are not followed. Nor are TODAY, NOW and RAND, whose saved values are used.
- Rows hidden by a filter count in SUBTOTAL here. If Excel left them out, the formula does not agree with its saved value, and the page says so.
- Files in the old .xls format, .xlsb files and files with a password have to be saved as .xlsx first.
- Formats, comments and charts are not compared.

## How it is made

`core/` is plain TypeScript without dependencies: reading the file, the formulas, the alignment, the calculation and the split. `web/` is React. [How the parts work together](docs/ARCHITECTURE.md) and [why it is built this way](docs/adr/).

Related work: Microsoft's [Spreadsheet Compare](https://support.microsoft.com/en-us/excel/basic-tasks-in-spreadsheet-compare) shows differences cell by cell. [ripple](https://github.com/freyesperales/dev-experiment-046) connects changed numbers with the edits behind them, without amounts. No code was taken from either.
