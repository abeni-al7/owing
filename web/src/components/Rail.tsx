import { useMemo, useState } from 'react'
import type { Changed, Summary } from '../lib/types.ts'

const MOST = 300

/** The results that changed. Those that nothing else is calculated from stand first. */
export function Rail({ summary, chosen, onChoose }: { summary: Summary; chosen: string | undefined; onChoose: (id: string) => void }) {
  const [find, setFind] = useState('')
  const [all, setAll] = useState(false)
  const ends = summary.results.filter((r) => r.end).length
  const list = useMemo(() => {
    const q = find.trim().toLowerCase()
    return summary.results.filter((r) => (all || q || r.end) && (!q || `${r.label} ${r.sheet}!${r.at}`.toLowerCase().includes(q)))
  }, [summary, find, all])
  const steps = summary.results.length - ends
  const total = summary.results.length
  const n = (v: number, one: string, more: string) => `${v.toLocaleString('en')} ${v === 1 ? one : more}`
  const title = find.trim() ? `${list.length.toLocaleString('en')} of ${total.toLocaleString('en')} match` : !total ? 'No result changed' : all || !steps ? `${n(total, 'result', 'results')} changed` : `${n(ends, 'end result', 'end results')} changed`
  const sheets = new Map<string, Changed[]>()
  for (const r of list.slice(0, MOST)) {
    const l = sheets.get(r.sheet)
    if (l) l.push(r)
    else sheets.set(r.sheet, [r])
  }
  return (
    <nav className="rail" aria-label="Results that changed">
      <h2 aria-live="polite">{title}</h2>
      {summary.results.length > 0 && (
        <>
          <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find by name or cell" aria-label="Find a result by name or cell" />
          {steps > 0 && (
            <label className="check">
              <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Also show {n(steps, 'step', 'steps')} on the way
            </label>
          )}
        </>
      )}
      <div className="list">
        {[...sheets].map(([name, rows]) => (
          <section key={name}>
            <h3>{name}</h3>
            <ul>
              {rows.map((r) => (
                <li key={r.id}>
                  <button aria-current={r.id === chosen ? 'true' : undefined} onClick={() => onChoose(r.id)}>
                    <span className="what">{r.label}</span>
                    <span className="by">{r.by || r.now}</span>
                    <span className="at">{r.at}</span>
                    <span className="ends">{r.old} to {r.now}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {list.length > MOST && <p>{(list.length - MOST).toLocaleString('en')} more. Find them by name or cell.</p>}
        {!list.length && find && <p>No changed result has this name or cell. Results that stayed the same are not listed.</p>}
      </div>
    </nav>
  )
}
