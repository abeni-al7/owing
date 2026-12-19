# Owing

## Platform
web

## Product Purpose
Owing takes two versions of an Excel workbook and answers one question: why is this number another one now? It calculates the workbook again with every part of the changes made and the others not, and splits the difference among the edits that caused it. "Profit went from 128,400 to 117,950. The lower price of Desk cost 8,200, three new staff rows cost 6,900, the corrected tax formula gave back 4,650."

The name comes from "owing to".

## Users
- A controller, analyst or founder who gets "budget_v7_final.xlsx" back from a colleague and sees that the result is not what it was yesterday.
- A freelancer whose client changed the estimate and who has to defend the new total.
- An auditor who has to sign that a model changed only where somebody says it did.

They know the workbook, they are in a hurry, and somebody is about to ask them the question.

## Positioning
Comparison tools list every cell that differs. In a workbook that is hundreds of cells, most of them only consequences. Owing separates edits from consequences and puts an amount to each edit, and the amounts add up to the difference to the cent.

## Operating Context
A desk, a large screen, two files of some hundred kB. The numbers are confidential, so the files must not leave the machine. Often the answer is pasted into a mail.

## Principles
1. The amounts always add up to the whole difference. If one part cannot be known, it is shown as a part of its own.
2. Every formula is first checked against the value that Excel saved. What cannot be followed is named and not guessed.
3. When two edits act together, say so and say how the common effect was shared.
4. Speak in the words of the workbook: its own labels, its number formats, its cell addresses.
5. The files are only read.

## Accessibility & Inclusion
WCAG 2.2 AA. All of it by keyboard. More and less never differ by colour alone.
