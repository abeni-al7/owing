# How Owing works

## From two files to an explanation

1. `workbook.ts` reads both files. An .xlsx is a ZIP archive of XML files. `zip.ts` and `xml.ts` read only what such files use.
2. `align.ts` finds out which row of the old sheet is which row of the new one, and the same for columns.
3. `merge.ts` lays the two versions over each other. Every cell then has an old and a new content, and every difference gets a number: a typed value, a formula, a row that came or went, a name.
4. `check.ts` calculates every formula once from the saved values of the cells it reads, in both versions, and compares the result with the saved one.
5. `engine.ts` calculates cells for any set of these numbered changes.
6. `explain.ts` collects the changes that lie behind a chosen cell, has `causes.ts` put them together, and asks the engine what the cell would be for various sets of causes.
7. `web/src/lib/work.worker.ts` does all of this outside the page, and `words.ts` puts it into words. The page only gets texts and amounts.

## Which row is which

Equal rows that occur once on either side are matched first. Between them, the best match is searched by how much two rows have in common. Text counts more than numbers, and the first cell of a row counts most, since it is usually its name. Formulas are compared without their row numbers, which change whenever something is inserted above.

Rows left over in equal number between the same neighbours count as written over, unless they begin with different names. Then one was taken out and another put in.

A range that only became longer because a row was put in is not a change of the formula. `SUM(B2:B10)` that became `SUM(B2:B11)` together with row 11 is the same formula, and only the row is new.

## Calculating a mix

Rows that were added or removed exist or do not exist, depending on the set of changes. A range leaves out the rows that do not exist. So `INDEX` and `ROW` count correctly in every mix, and the mix of no changes is exactly the old workbook.

Before many mixes are calculated, the cells behind the explained one are put in order, each after the ones it reads. Those that no change can reach keep their value. The others are calculated again for each mix. No function calls itself along a chain of cells, so a running balance over 20,000 rows does not overflow the stack.

## Splitting the difference

For each cause, two questions are asked: what does it do alone, and what is missing if only this one is left out? If both answers are the same for every cause and add up to the difference, the causes do not influence each other, and that is the result.

For those that do influence each other, the amount is the mean effect over every order in which the changes could have been made. Up to ten such causes are calculated exactly, with at most 1,024 mixes. For more, orders are drawn at random until eight seconds are over.

If a mix gives an error, such as a division by zero, the effect counts for the change that mends it.

The amounts are rounded together, so that the ones on the screen add up to the total on the screen. One of them may therefore be a step larger or smaller than if it were rounded alone.

## Safety

There is no server. The page may load only from its own address (`web/vercel.json`). Files are untrusted: unpacked sizes are limited, cell addresses are checked, formulas are parsed and never run as code, and everything from the file is shown as text.
