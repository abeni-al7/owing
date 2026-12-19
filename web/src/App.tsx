import { useCallback, useEffect, useRef, useState } from 'react'
import { Grid } from './components/Grid.tsx'
import { Rail } from './components/Rail.tsx'
import { Start, type Pair } from './components/Start.tsx'
import { WhyView } from './components/Why.tsx'
import { Work } from './lib/ask.ts'
import type { Summary, Why } from './lib/types.ts'

type State = { at: 'start'; error?: string } | { at: 'reading'; names: [string, string] } | { at: 'open'; summary: Summary; pair: Pair; run: number }

export function App() {
  const work = useRef<Work>(undefined)
  work.current ??= new Work()
  const run = useRef(0)
  const [state, setState] = useState<State>({ at: 'start' })
  const [why, setWhy] = useState<Why>()
  const [wanted, setWanted] = useState<string>()
  const [trouble, setTrouble] = useState('')
  const [view, setView] = useState<'why' | 'sheets'>('why')

  const choose = useCallback(async (id: string) => {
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
    setWhy(undefined)
    setWanted(undefined)
    setView('why')
    setState({ at: 'reading', names: [pair.old.name, pair.now.name] })
    try {
      const [a, b] = await Promise.all([pair.old.arrayBuffer(), pair.now.arrayBuffer()])
      const summary = await work.current!.ask({ ask: 'open', old: { name: pair.old.name, data: a }, now: { name: pair.now.name, data: b } }, [a, b])
      if (run.current !== mine) return
      setState({ at: 'open', summary, pair, run: mine })
      if (summary.results[0]) await choose(summary.results[0].id)
    } catch (e) {
      if (run.current === mine) setState({ at: 'start', error: (e as Error).message })
    }
  }, [choose])

  const back = () => {
    run.current++
    work.current!.stop()
    setState({ at: 'start' })
  }
  useEffect(() => void window.scrollTo(0, 0), [state.at])

  if (state.at === 'start') return <Start error={state.error} onOpen={open} />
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
  return (
    <div className="app">
      <header className="top">
        <strong className="name">owing</strong>
        <p className="files"><span>{summary.old}</span> <i>to</i> <span>{summary.now}</span></p>
        <button className="plain" onClick={() => open({ old: pair.now, now: pair.old })}>Swap the two</button>
        <button className="plain" onClick={back}>Open other files</button>
      </header>
      <Rail summary={summary} chosen={wanted} onChoose={choose} />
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
          {view === 'sheets' ? <Grid key={state.run} summary={summary} work={work.current} onChoose={choose} />
          : trouble ? <p className="error" role="alert">{trouble}</p>
          : why ? <WhyView key={`${state.run} ${why.cell.id}`} why={why} summary={summary} busy={wanted !== why.cell.id} work={work.current} />
          : summary.results.length ? <p className="wait" role="status">Trying every mix of the edits</p>
          : <Same summary={summary} />}
        </div>
      </main>
    </div>
  )
}

/** Nothing that is calculated came out differently. */
function Same({ summary }: { summary: Summary }) {
  return (
    <section className="same">
      <h1>{summary.edits ? 'Every result is the same' : 'The two versions are the same'}</h1>
      <p>{summary.edits ? `There are ${summary.edits.toLocaleString('en')} edits, but no formula gives another number because of them. The sheets show where they are.` : 'All typed values and all formulas agree. Only the looks of the sheets may differ.'}</p>
    </section>
  )
}
