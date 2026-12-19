import { useCallback, useEffect, useRef, useState } from 'react'
import { Doubts } from './components/Doubts.tsx'
import { Grid, type Look } from './components/Grid.tsx'
import { Rail } from './components/Rail.tsx'
import { Start, type Pair } from './components/Start.tsx'
import { WhyView } from './components/Why.tsx'
import { Work } from './lib/ask.ts'
import type { Place, Summary, Why } from './lib/types.ts'

type State = { at: 'start'; error?: string; keep?: Partial<Pair> } | { at: 'reading'; names: [string, string] } | { at: 'open'; summary: Summary; pair: Pair; run: number }

export function App() {
  const work = useRef<Work>(undefined)
  work.current ??= new Work()
  const run = useRef(0)
  const [state, setState] = useState<State>({ at: 'start' })
  const [why, setWhy] = useState<Why>()
  const [wanted, setWanted] = useState<string>()
  const [trouble, setTrouble] = useState('')
  const [view, setView] = useState<'why' | 'sheets'>('why')

  /** Where the sheets were left, or are to be opened. */
  const look = useRef<Look>(undefined)
  const [land, setLand] = useState(false)

  useEffect(() => {
    // A file that misses the fields must not make the browser leave the page.
    const stay = (e: globalThis.DragEvent) => e.preventDefault()
    window.addEventListener('dragover', stay)
    window.addEventListener('drop', stay)
    return () => {
      window.removeEventListener('dragover', stay)
      window.removeEventListener('drop', stay)
    }
  }, [])

  const choose = useCallback(async (id: string, focus = false) => {
    setLand(focus)
    setWanted(id)
    setTrouble('')
    setView('why')
    const mine = run.current
    try {
      const w = await work.current!.ask({ ask: 'why', id })
      // Somebody who clicks on quickly sees the last one only.
      if (run.current === mine) setWhy(w)
    } catch (e) {
      if (run.current === mine) setTrouble((e as Error).message)
    }
  }, [])

  const open = useCallback(async (pair: Pair) => {
    const mine = ++run.current
    look.current = undefined
    setWhy(undefined)
    setWanted(undefined)
    setView('why')
    setState({ at: 'reading', names: [pair.old.name, pair.now.name] })
    try {
      const [a, b] = await Promise.all([pair.old.arrayBuffer(), pair.now.arrayBuffer()])
      const summary = await work.current!.ask({ ask: 'open', old: { name: pair.old.name, data: a }, now: { name: pair.now.name, data: b } }, [a, b])
      if (run.current !== mine) return
      setState({ at: 'open', summary, pair, run: mine })
      if (summary.results[0]) await choose(summary.results[0].id, true)
    } catch (e) {
      if (run.current === mine) {
        const error = (e as Error).message
        const fine = (f: File) => !error.startsWith(`${f.name}:`)
        setState({ at: 'start', error, keep: { ...(fine(pair.old) ? { old: pair.old } : {}), ...(fine(pair.now) ? { now: pair.now } : {}) } })
      }
    }
  }, [choose])

  const back = () => {
    run.current++
    work.current!.stop()
    setState({ at: 'start' })
  }
  useEffect(() => void window.scrollTo(0, 0), [state.at])

  if (state.at === 'start') return <Start error={state.error} keep={state.keep} onOpen={open} />
  if (state.at === 'reading')
    return (
      <main className="reading" aria-live="polite">
        <div className="sheets busy" aria-hidden="true"><i /><i /></div>
        <h1>Calculating both versions</h1>
        <p>{state.names[0]} and {state.names[1]}</p>
        <button className="plain" onClick={back}>Stop</button>
      </main>
    )
  const { summary, pair } = state
  const show = (p: Place) => {
    look.current = { sheet: p.sheet, at: [p.r, p.c] }
    setView('sheets')
  }
  return (
    <div className="app">
      <header className="top">
        <strong className="name">owing</strong>
        <p className="files"><span>{summary.old}</span> <i>to</i> <span>{summary.now}</span></p>
        <button className="plain" onClick={() => open({ old: pair.now, now: pair.old })}>Swap the two</button>
        <button className="plain" onClick={back}>Open other files</button>
      </header>
      <Rail summary={summary} chosen={wanted} onChoose={(id) => choose(id)} />
      <main>
        <div className="views" role="tablist" aria-label="View">
          {(['why', 'sheets'] as const).map((v) => (
            <button key={v} role="tab" id={`tab-${v}`} aria-selected={view === v} aria-controls="view" tabIndex={view === v ? 0 : -1} onClick={() => setView(v)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                const to = v === 'why' ? 'sheets' : 'why'
                setView(to)
                document.getElementById(`tab-${to}`)?.focus()
              }}>
              {v === 'why' ? 'Why it changed' : 'The sheets'}
            </button>
          ))}
        </div>
        <div id="view" role="tabpanel" aria-labelledby={`tab-${view}`}>
          {view === 'sheets' ? <Grid key={state.run} summary={summary} work={work.current} look={look} onChoose={(id) => choose(id, true)} />
          : trouble ? <p className="error" role="alert">{trouble}</p>
          : why ? <WhyView key={`${state.run} ${why.cell.id}`} why={why} summary={summary} busy={wanted !== why.cell.id} land={land} work={work.current} onPlace={show} />
          : summary.results.length ? <p className="wait" role="status">Trying every mix of the edits</p>
          : <Same summary={summary} />}
        </div>
      </main>
    </div>
  )
}

/** Nothing that is calculated came out differently. */
function Same({ summary }: { summary: Summary }) {
  const sheets = summary.sheets.flatMap((s) => (s.only ? [`The sheet ${s.name} was ${s.only === 'now' ? 'added' : 'taken out'}.`] : s.was ? [`The sheet ${s.name} was called ${s.was} before.`] : []))
  const n = summary.edits
  return (
    <section className="same">
      <h1>{n || sheets.length ? 'Every result is the same' : 'The two versions are the same'}</h1>
      {sheets.map((s) => <p key={s}>{s}</p>)}
      <p>{n ? `There ${n === 1 ? 'is one edit' : `are ${n.toLocaleString('en')} edits`}, but no formula gives another result because of ${n === 1 ? 'it' : 'them'}. The sheets show where.` : sheets.length ? 'Apart from that, all typed values and all formulas agree.' : 'All typed values and all formulas agree. Only the looks of the sheets may differ.'}</p>
      <Doubts summary={summary} />
    </section>
  )
}
