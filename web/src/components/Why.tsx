import { Fragment, useEffect, useRef, useState } from 'react'
import { Band } from './Band.tsx'
import type { Work } from '../lib/ask.ts'
import { letter } from '../lib/words.ts'
import type { Cause, Detail, Summary, Why } from '../lib/types.ts'

const KIND: Record<Cause['kind'], string> = {
  added: '', removed: '', value: 'Typed value', formula: 'Formula changed', 'typed-over': 'Typed over the formula', 'now-formula': 'Now a formula', saved: 'Formula that is not followed', name: '', others: '',
}

export function WhyView({ why, summary, busy, work }: { why: Why; summary: Summary; busy: boolean; work: Work }) {
  const [lit, setLit] = useState<number>()
  const [open, setOpen] = useState<number>()
  const [copied, setCopied] = useState('')
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    // On a phone the list of results stands above, so the answer has to come into view.
    if (window.matchMedia('(max-width: 900px)').matches) head.current?.scrollIntoView({ block: 'start' })
  }, [])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(letter(why, summary))
      setCopied('Copied')
    } catch {
      setCopied('The browser does not allow copying here')
    }
    setTimeout(() => setCopied(''), 2500)
  }
  const broken = why.method === 'broken'
  return (
    <article className="why" aria-busy={busy}>
      <h1 ref={head}>
        <span className="title">{why.cell.label}</span>
        <span className="cell">{why.cell.sheet}!{why.cell.at}</span>
      </h1>
      <p className="turn">
        {why.old || 'empty'} <i>to</i> {why.now || 'empty'}{why.by && <b className={why.by[0] === '+' ? 'up' : 'down'}>{why.by}</b>}
      </p>
      {!broken && <Band why={why} lit={lit} onLight={setLit} />}
      {broken && <p className="note">One of the two is no number, so there is no difference to split. {why.causes.length ? 'These edits decide which it is:' : ''}</p>}
      {why.causes.length > 0 && (
        <table className="causes">
          <caption className="sr">What changed this number, the largest first</caption>
          <thead>
            <tr>
              {!broken && <th scope="col" className="amount">Amount</th>}
              <th scope="col">Owing to</th>
              <th scope="col" className="ft">Before</th>
              <th scope="col" className="ft">Now</th>
              <th scope="col"><span className="sr">More</span></th>
            </tr>
          </thead>
          <tbody>
            {why.causes.map((c) => (
              <Fragment key={c.id}>
                <tr className={`${lit === c.id ? 'lit' : ''}${open === c.id ? ' open' : ''}`} onPointerEnter={(e) => e.pointerType === 'mouse' && setLit(c.id)} onPointerLeave={() => setLit(undefined)}>
                  {!broken && <td className={`amount ${c.amount > 0 ? 'up' : 'down'}`}>{c.text}</td>}
                  <th scope="row">
                    {c.title}
                    <small>{[KIND[c.kind], c.place].filter(Boolean).join(', ')}</small>
                  </th>
                  <td className={`ft${c.from[0] === '=' ? ' formula' : ''}`} data-name="Before">{c.from}</td>
                  <td className={`ft${c.to[0] === '=' ? ' formula' : ''}`} data-name="Now">{c.to}</td>
                  <td className="more">
                    <button className="plain" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? undefined : c.id)}>
                      {open === c.id ? 'Less' : 'More'}<span className="sr"> about {c.title}</span>
                    </button>
                  </td>
                </tr>
                {open === c.id && (
                  <tr className="inside">
                    <td colSpan={broken ? 4 : 5}><Inside cause={c} why={why} work={work} /></td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
          {why.by && (
            <tfoot>
              <tr>
                <td className="amount">{why.by}</td>
                <th scope="row" colSpan={4}>in all</th>
              </tr>
            </tfoot>
          )}
        </table>
      )}
      {!why.causes.length && <p className="note">No edit that can be followed explains this.</p>}
      <div className="actions">
        <button className="solid" onClick={copy}>Copy as text</button>
        <span role="status">{copied}</span>
      </div>
      <section className="notes">
        {why.method === 'exact' && <p>{why.together} of these edits act together, as a price and an amount do. What they do only in common is shared: each gets the mean of its effect over every order in which the edits could have been made.</p>}
        {why.method === 'sampled' && <p>{why.together} of these edits act together. What they do only in common is shared, each gets the mean of its effect over the orders in which the edits could have been made. There are too many orders to try all, so some were drawn at random{why.error && `, and an amount may be off by about ${why.error}`}. The sum is exact.</p>}
        {why.method === 'sum' && why.causes.length > 1 && <p>These edits do not influence each other. Each amount is what the edit does by itself.</p>}
        {why.doubtful > 0 && (
          <details>
            <summary>{why.doubtful === 1 ? 'One formula on the way is' : `${why.doubtful} formulas on the way are`} not followed. The saved value is used.</summary>
            <ul>{why.doubts.map((d) => <li key={d.cell.id}><b>{d.cell.sheet}!{d.cell.at}</b> {d.cell.label}: {d.text}</li>)}</ul>
          </details>
        )}
        {why.idle.length > 0 && (
          <details>
            <summary>{why.idle.length === 1 ? 'One edit is' : `${why.idle.length} edits are`} read on the way but {why.idle.length === 1 ? 'makes' : 'make'} no difference</summary>
            <ul>{why.idle.map((s, i) => <li key={i}>{s}</li>)}</ul>
          </details>
        )}
        {why.elsewhere > 0 && <p>{why.elsewhere === 1 ? 'One other edit has' : `${why.elsewhere.toLocaleString('en')} other edits have`} nothing to do with this number.</p>}
        <p>{summary.formulas.toLocaleString('en')} formulas were checked against the results that were saved with them. {summary.doubtful ? `${summary.doubtful.toLocaleString('en')} do not agree or cannot be followed.` : 'All agree.'}</p>
      </section>
    </article>
  )
}

function Inside({ cause, why, work }: { cause: Cause; why: Why; work: Work }) {
  const [list, setList] = useState<{ list: Detail[]; more: number }>()
  const many = cause.count > 1
  useEffect(() => {
    let here = true
    if (many) work.ask({ ask: 'inside', cause: cause.id }).then((v) => here && setList(v), () => here && setList({ list: [], more: 0 }))
    return () => void (here = false)
  }, [cause.id, many, work])
  const left = list ? cause.amount - list.list.reduce((s, d) => s + d.amount, 0) : 0
  return (
    <div className="parts">
      {cause.alone && <p>If it were the only edit, it would do {cause.alone}.</p>}
      {cause.path.length > 2 && (
        <>
          <h3>One way it gets there</h3>
          <ol className="path">
            {cause.path.map((p, i) => <li key={i}><b>{p.name}</b> <span>{p.old || 'empty'} to {p.now || 'empty'}</span></li>)}
          </ol>
        </>
      )}
      {cause.path.length === 2 && <p>{why.cell.label} reads it directly.</p>}
      {many && !list && <p role="status">Looking at each of them</p>}
      {list && list.list.length > 0 && (
        <>
          <h3>One by one</h3>
          <div className="scroll" tabIndex={0} role="region" aria-label="One by one">
            <table>
              <tbody>
                {list.list.map((d, i) => (
                  <tr key={i}>
                    <td className={`amount ${d.amount > 0 ? 'up' : 'down'}`}>{d.text}</td>
                    <th scope="row">{d.label} <small>{d.at}</small></th>
                    <td className="ft">{d.old && `${d.old} to ${d.now}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {list.more > 0 && <p>{list.more.toLocaleString('en')} more are not listed.</p>}
          {Math.abs(left) > Math.abs(cause.amount) * 1e-3 && list.more === 0 && <p>They do not quite add up to the whole, because they also act together.</p>}
        </>
      )}
    </div>
  )
}
