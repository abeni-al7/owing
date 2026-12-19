# 2. If we and the saved value disagree, the saved value is right

Each formula is calculated once from the saved values around it. If the result is not the saved one, we do not know why: a function we calculate differently, a filter, a file that another program wrote without calculating it. In any case the user sees the saved number in Excel, not ours.

So this formula is not followed. Its saved values are used, and if they differ between the versions, it is shown as a cause of its own, with a note. The page says how many such formulas there are, and which lie behind the explained number.

Because every formula is checked from the saved values and not from our own results, one wrong formula does not make all the later ones look wrong.

If a file holds no saved values, there is nothing to check against, and our results are used.
