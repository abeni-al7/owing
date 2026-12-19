import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Work } from '../lib/ask.ts'
import type { GridCell, Summary, Window } from '../lib/types.ts'

const ROW = 30
const COLUMN = 124
const HEAD = 56

const WORDS = { edit: 'edited', follows: 'changed because of an edit', added: 'row or column added', removed: 'row or column taken out' }

/** Where one has been, or wants to go. */
export interface Look { sheet: number; at: [number, number]; scroll?: [number, number] }

/** The newer sheets as they are, with every edit and its consequences marked. Only the part that is in view is drawn. */
export function Grid({ summary, work, look, onChoose }: { summary: Summary; work: Work; look: RefObject<Look | undefined>; onChoose: (id: string) => void }) {
  const [sheet, setSheet] = useState(() => look.current?.sheet ?? Math.max(0, summary.sheets.findIndex((s) => s.edits > 0 || s.only)))
  const [win, setWin] = useState<Window>()
  const [view, setView] = useState({ top: 0, left: 0, rows: 40, columns: 16 })
  const [at, setAt] = useState<[number, number]>(() => look.current?.at ?? [0, 0])
  const [edits, setEdits] = useState<[number, number][]>([])
  const box = useRef<HTMLDivElement>(null)
  const size = summary.sheets[sheet]!
  const measure = () => {
    const b = box.current!
    if (look.current) look.current.scroll = [b.scrollTop, b.scrollLeft]
    const next = { top: Math.max(0, Math.floor(b.scrollTop / ROW) - 8), left: Math.max(0, Math.floor(b.scrollLeft / COLUMN) - 2), rows: Math.ceil(b.clientHeight / ROW) + 16, columns: Math.ceil(b.clientWidth / COLUMN) + 4 }
    setView((v) => (v.top === next.top && v.left === next.left && v.rows === next.rows && v.columns === next.columns ? v : next))
  }
  useLayoutEffect(() => {
    const scroll = look.current?.sheet === sheet ? look.current.scroll : undefined
    if (scroll) box.current!.scrollTo(scroll[1], scroll[0])
    else if (look.current) move(...look.current.at, true)
    measure()
  }, [sheet])
  useEffect(() => {
    let here = true
    work.ask({ ask: 'edits', sheet }).then((list) => {
      if (!here) return
      setEdits(list)
      // Whoever opens a sheet wants to see what was done to it.
      if (look.current?.sheet !== sheet) move(...(list[0] ?? [0, 0]), true)
    }, () => undefined)
    return () => void (here = false)
  }, [work, sheet])
  useEffect(() => {
    let here = true
    work.ask({ ask: 'window', sheet, ...view }).then((w) => here && setWin(w), () => undefined)
    return () => void (here = false)
  }, [work, sheet, view])
  const go = (i: number) => {
    if (i === sheet) return
    look.current = undefined
    setSheet(i)
    setWin(undefined)
    setEdits([])
    setAt([0, 0])
    box.current?.scrollTo(0, 0)
  }
  /** Chooses a cell and brings it into view, in the middle if it is far away. */
  const move = (r: number, c: number, middle = false) => {
    const [y, x] = [Math.max(0, Math.min(size.rows - 1, r)), Math.max(0, Math.min(size.columns - 1, c))]
    setAt([y, x])
    const b = box.current!
    const [up, down] = [y * ROW < b.scrollTop, (y + 2) * ROW > b.scrollTop + b.clientHeight]
    const [before, after] = [x * COLUMN < b.scrollLeft, (x + 1) * COLUMN + HEAD > b.scrollLeft + b.clientWidth]
    if (up || down) b.scrollTop = middle ? (y + 1.5) * ROW - b.clientHeight / 2 : up ? y * ROW : (y + 2) * ROW - b.clientHeight
    if (before || after) b.scrollLeft = middle ? HEAD + (x + 0.5) * COLUMN - b.clientWidth / 2 : before ? x * COLUMN : (x + 1) * COLUMN + HEAD - b.clientWidth
    look.current = { sheet, at: [y, x], scroll: [b.scrollTop, b.scrollLeft] }
  }
  /** The edit after or before the chosen cell, and from the last one to the first. */
  const next = (way: 1 | -1) => {
    const order = ([r, c]: [number, number]) => r * 16384 + c
    const list = way > 0 ? edits : [...edits].reverse()
    const to = list.find((e) => (order(e) - order(at)) * way > 0) ?? list[0]
    if (to) move(...to, true)
  }
  const here = win?.sheet === sheet ? win : undefined
  const cell = (r: number, c: number): GridCell | undefined => here?.cells[r - here.top]?.[c - here.left]
  const current = cell(...at)
  return (
    <section className="grid">
      <div className="tabs" role="group" aria-label="Sheet">
        {summary.sheets.map((s, i) => (
          <button key={i} aria-pressed={i === sheet} onClick={() => go(i)}>
            {s.only === 'old' ? <s>{s.name}</s> : s.name}{(s.only || s.was) && <em>{s.only === 'now' ? 'added' : s.only ? 'taken out' : `was ${s.was}`}</em>}{s.edits > 0 && <small>{s.edits.toLocaleString('en')}<span className="sr"> edits</span></small>}
          </button>
        ))}
      </div>
      <div className="line">
        <p className="key"><span className="edit">edited</span> <span className="follows">follows from an edit</span> <span className="added">added</span> <span className="removed">taken out</span></p>
        {edits.length > 0 && <p className="next"><button className="plain" onClick={() => next(-1)}>Previous edit</button> <button className="plain" onClick={() => next(1)}>Next edit</button></p>}
      </div>
      <div className="box" ref={box} onScroll={measure} tabIndex={0} role="grid" aria-label={`Sheet ${size.name}`} aria-rowcount={size.rows} aria-colcount={size.columns} aria-activedescendant={current ? 'here' : undefined}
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
                        onClick={() => move(y, x)} onDoubleClick={() => c.id && onChoose(c.id)}>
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
            {current.mark === 'edit' || current.mark === 'follows' ? <>{current.old || 'empty'} <i>to</i> {current.text || 'empty'}, {current.mark === 'edit' ? 'edited' : 'follows from an edit'}{current.formulas && <small>{current.formulas[0] || 'typed'} <i>to</i> {current.formulas[1] || 'typed'}</small>}</> : current.mark ? `${current.text || 'empty'}, ${WORDS[current.mark]}` : current.text ? `${current.text}, the same in both` : 'empty'}
          </p>
        )}
        {current?.id && <button className="solid" onClick={() => onChoose(current.id!)}>Why did it change?</button>}
      </div>
    </section>
  )
}
