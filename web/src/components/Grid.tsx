import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Work } from '../lib/ask.ts'
import type { GridCell, Summary, Window } from '../lib/types.ts'

const ROW = 30
const COLUMN = 124
const HEAD = 56

const WORDS = { edit: 'edited', follows: 'changed because of an edit', added: 'row or column added', removed: 'row or column taken out' }

/** The newer sheets as they are, with every edit and its consequences marked. Only the part that is in view is drawn. */
export function Grid({ summary, work, onChoose }: { summary: Summary; work: Work; onChoose: (id: string) => void }) {
  const [sheet, setSheet] = useState(() => Math.max(0, summary.sheets.findIndex((s) => s.edits > 0)))
  const [win, setWin] = useState<Window>()
  const [view, setView] = useState({ top: 0, left: 0, rows: 40, columns: 16 })
  const [at, setAt] = useState<[number, number]>([0, 0])
  const box = useRef<HTMLDivElement>(null)
  const size = summary.sheets[sheet]!
  const look = () => {
    const b = box.current!
    const next = { top: Math.max(0, Math.floor(b.scrollTop / ROW) - 8), left: Math.max(0, Math.floor(b.scrollLeft / COLUMN) - 2), rows: Math.ceil(b.clientHeight / ROW) + 16, columns: Math.ceil(b.clientWidth / COLUMN) + 4 }
    setView((v) => (v.top === next.top && v.left === next.left && v.rows === next.rows && v.columns === next.columns ? v : next))
  }
  useLayoutEffect(look, [sheet])
  useEffect(() => {
    let here = true
    work.ask({ ask: 'window', sheet, ...view }).then((w) => here && setWin(w), () => undefined)
    return () => void (here = false)
  }, [work, sheet, view])
  const go = (i: number) => {
    setSheet(i)
    setWin(undefined)
    setAt([0, 0])
    box.current?.scrollTo(0, 0)
  }
  const move = (r: number, c: number) => {
    const [y, x] = [Math.max(0, Math.min(size.rows - 1, r)), Math.max(0, Math.min(size.columns - 1, c))]
    setAt([y, x])
    const b = box.current!
    if (y * ROW < b.scrollTop) b.scrollTop = y * ROW
    if ((y + 2) * ROW > b.scrollTop + b.clientHeight) b.scrollTop = (y + 2) * ROW - b.clientHeight
    if (x * COLUMN < b.scrollLeft) b.scrollLeft = x * COLUMN
    if ((x + 1) * COLUMN + HEAD > b.scrollLeft + b.clientWidth) b.scrollLeft = (x + 1) * COLUMN + HEAD - b.clientWidth
  }
  const here = win?.sheet === sheet ? win : undefined
  const cell = (r: number, c: number): GridCell | undefined => here?.cells[r - here.top]?.[c - here.left]
  const current = cell(...at)
  return (
    <section className="grid">
      <div className="tabs" role="group" aria-label="Sheet">
        {summary.sheets.map((s, i) => (
          <button key={i} aria-pressed={i === sheet} onClick={() => go(i)}>
            {s.name}{s.edits > 0 && <small>{s.edits.toLocaleString('en')}<span className="sr"> edits</span></small>}
          </button>
        ))}
      </div>
      <p className="key"><span className="edit">edited</span> <span className="follows">follows from an edit</span> <span className="added">added</span> <span className="removed">taken out</span></p>
      <div className="box" ref={box} onScroll={look} tabIndex={0} role="grid" aria-label={`Sheet ${size.name}`} aria-rowcount={size.rows} aria-colcount={size.columns} aria-activedescendant={current ? 'here' : undefined}
        onKeyDown={(e) => {
          const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], PageDown: [20, 0], PageUp: [-20, 0], Home: [0, -9999] }[e.key]
          if (step) {
            e.preventDefault()
            move(at[0] + step[0]!, at[1] + step[1]!)
          } else if (e.key === 'Enter' && current?.id) onChoose(current.id)
        }}>
        <div className="area" style={{ height: (size.rows + 1) * ROW, width: HEAD + size.columns * COLUMN }}>
          {here && (
            <>
              <div className="cols" role="row" style={{ width: HEAD + size.columns * COLUMN }}>
                {here.columns.map((c, i) => <span key={i} role="columnheader" style={{ left: HEAD + (here.left + i) * COLUMN }}>{c}</span>)}
              </div>
              {here.cells.map((row, i) => (
                <div className="row" role="row" key={here.top + i} aria-rowindex={here.top + i + 1} style={{ top: (here.top + i + 1) * ROW }}>
                  <span className="n" role="rowheader">{here.rows[i]}</span>
                  {row.map((c, j) => {
                    const [y, x] = [here.top + i, here.left + j]
                    const on = at[0] === y && at[1] === x
                    if (!c.text && !c.mark && !on) return null
                    return (
                      <span key={x} role="gridcell" id={on ? 'here' : undefined} aria-selected={on} aria-colindex={x + 1} className={`${c.mark ?? ''}${c.number ? ' number' : ''}${on ? ' on' : ''}`} style={{ left: HEAD + x * COLUMN }}
                        onClick={() => setAt([y, x])} onDoubleClick={() => c.id && onChoose(c.id)}>
                        {c.text}{c.mark && <span className="sr">, {WORDS[c.mark]}</span>}
                      </span>
                    )
                  })}
                </div>
              ))}
            </>
          )}
        </div>
      </div>
      <div className="about" aria-live="polite">
        {here && current && (
          <p>
            <b>{size.name}!{here.columns[at[1] - here.left]}{here.rows[at[0] - here.top]}</b>{' '}
            {current.mark === 'edit' || current.mark === 'follows' ? <>{current.old || 'empty'} <i>to</i> {current.text || 'empty'}, {current.mark === 'edit' ? 'edited' : 'follows from an edit'}</> : current.mark ? `${current.text || 'empty'}, ${WORDS[current.mark]}` : current.text ? `${current.text}, the same in both` : 'empty'}
          </p>
        )}
        {current?.id && <button className="solid" onClick={() => onChoose(current.id!)}>Why did it change?</button>}
      </div>
    </section>
  )
}
