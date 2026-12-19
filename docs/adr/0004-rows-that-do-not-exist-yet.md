# 4. An added row is there or not, it is not empty

To calculate a workbook without its new row, one could leave the row in and empty it. For SUM that is the same. For INDEX, MATCH, ROW, ROWS and OFFSET it is not: the third row of a list would be another one.

So every set of changes has its own rows and columns, and ranges skip the ones that do not exist. The old and the new workbook then come out exactly, and this can be tested: 1,600 random workbooks give the same results as if each version had been calculated by itself.

One exception: if a formula reads a single cell in a row that does not exist in this mix, it gets the value the cell has or had. Excel would show #REF!, and no amount could be given to the edit of the formula.
