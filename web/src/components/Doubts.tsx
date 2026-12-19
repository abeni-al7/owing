import type { Summary } from '../lib/types.ts'

/** How many formulas were checked against their saved results, and which are not followed. */
export function Doubts({ summary }: { summary: Summary }) {
  const { formulas, doubtful, doubts } = summary
  if (!formulas) return <p>There are no formulas in these files.</p>
  const checked = `${formulas.toLocaleString('en')} ${formulas === 1 ? 'formula was' : 'formulas were'} checked against the saved results.`
  if (!doubtful) return <p>{checked} All agree.</p>
  return (
    <details>
      <summary>{checked} {doubtful.toLocaleString('en')} {doubtful === 1 ? 'is' : 'are'} not followed</summary>
      <ul>
        {doubts.map((d) => <li key={d.cell.id}><b>{d.cell.sheet}!{d.cell.at}</b> {d.cell.label}: {d.text}</li>)}
        {doubtful > doubts.length && <li>and {(doubtful - doubts.length).toLocaleString('en')} more</li>}
      </ul>
    </details>
  )
}
