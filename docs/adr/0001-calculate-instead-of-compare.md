# 1. Calculate the workbook instead of comparing saved values

The saved values of two versions show that the profit fell, and the formulas show what it depends on. They do not show how much each edit did. For that one has to know what the profit would be if only one of the edits had been made, and no file contains that.

So Owing has its own engine. That was most of the work: 229 functions, with Excel's habits for text, blanks and dates.

There are finished engines. The best known one for the browser, HyperFormula, is under the GPL or a paid licence, and none of them can switch single edits, and above all whole rows, on and off.

The price: our engine can be wrong. That is why every formula is checked against the saved value first, see decision 2.
