// Has the two workbooks and answers questions about them. Nothing leaves this worker except what the page shows.

import { address, check, Explainer, letters, merge, readWorkbook, results, spotOf, formulaText, type Doubt, type Engine, type Explanation, type Merged, type Spot, type Value } from '@owing/core'
import type { Answers, Ask, Cause, Detail, GridCell, Place, Summary, Why } from './types.ts'
import { cell, describe, difference, format, gap, idOf, rounded, shown } from './words.ts'

let book: Merged
let engine: Engine
let x: Explainer
let doubts: Map<Spot, Doubt>
let why: Explanation
/** The amounts of its causes as they are shown. */
let texts: number[]
/** Old and new values of the calculated cells that changed. */
let moved: Map<Spot, { old: Value; now: Value }>

const FIRST = 50
const spot = (id: string): Spot => {
  const [sheet, r, c] = id.split(',').map(Number) as [number, number, number]
  return book.layers[sheet]!.spots.get(r * 16384 + c)!
}
const asNumber = (v: Value): number | undefined => (typeof v === 'number' ? v : v === null || v === '' ? 0 : undefined)

async function open(a: Extract<Ask, { ask: 'open' }>): Promise<Summary> {
  const read = async (f: { name: string; data: ArrayBuffer }) => {
    try {
      return await readWorkbook(new Uint8Array(f.data))
    } catch (e) {
      throw new Error(`${f.name}: ${e instanceof Error && e.constructor.name !== 'RangeError' ? e.message : 'This workbook is damaged and cannot be read.'}`)
    }
  }
  book = merge(await read(a.old), await read(a.now))
  const checked = check(book)
  engine = checked.engine
  doubts = new Map(checked.doubts.map((d) => [d.spot, d]))
  x = new Explainer(book, engine)
  const all = results(x)
  moved = new Map(all.map((r) => [r.spot, r]))
  const edits = new Array<number>(book.layers.length).fill(0)
  for (const c of book.changes) if (c.kind !== 'name') edits[c.sheet]!++
  return {
    old: a.old.name, now: a.now.name,
    results: all.map((r) => {
      const [p, q] = [asNumber(r.old), asNumber(r.now)]
      const by = p === undefined || q === undefined ? undefined : q - p
      return { ...cell(book, r.spot), old: shown(r.spot.old, r.old), now: shown(r.spot.now, r.now), by: by === undefined ? '' : difference(gap(p!, q!, format(r.spot)), format(r.spot)), up: (by ?? 0) > 0, end: r.end }
    }),
    sheets: book.layers.map((l, i) => ({ name: l.name, rows: l.rows.n, columns: l.columns.n, edits: edits[i]!, ...(l.was ? { was: l.was } : {}), ...(l.only ? { only: l.only } : {}) })),
    edits: book.changes.length, formulas: checked.formulas,
    doubts: checked.doubts.slice(0, FIRST).map(doubt), doubtful: checked.doubts.length,
  }
}
const doubt = (d: Doubt) => ({ cell: cell(book, d.spot), text: d.text })

function explain(id: string): Why {
  const target = spot(id)
  why = x.explain(target)
  const code = format(target)
  const [from, to] = [asNumber(why.old), asNumber(why.now)]
  const ends = new Map<Spot, { old: Value; now: Value }>()
  const steps = new Set(why.shares.flatMap((s) => s.path))
  for (const side of ['old', 'now'] as const) {
    engine.set(() => side === 'now')
    for (const s of steps) ends.set(s, { ...(ends.get(s) ?? { old: null, now: null }), [side]: engine.value(s) })
  }
  const { amounts, total } = rounded(why.shares.map((s) => s.amount), from === undefined || to === undefined ? NaN : gap(from, to, code), code)
  texts = amounts
  const causes = why.shares.map((s, i): Cause => ({
    id: i, ...describe(book, s), amount: s.amount, text: Number.isNaN(s.amount) ? '' : difference(amounts[i]!, code), ...place(s.changes[0]!),
    alone: why.method === 'sum' || why.method === 'broken' || Number.isNaN(s.alone) || Math.abs(s.alone - s.amount) <= 1e-9 * Math.max(1, Math.abs(s.amount)) ? '' : difference(s.alone, code),
    path: s.path.map((p) => ({ name: cell(book, p).label, old: shown(p.old ?? p.now, ends.get(p)!.old), now: shown(p.now ?? p.old, ends.get(p)!.now) })),
  }))
  const used = new Set([...why.shares, ...why.idle].flatMap((c) => c.changes))
  const on = why.unfollowed.map((s) => doubts.get(s)).filter((d) => d !== undefined)
  return {
    cell: cell(book, target), old: shown(target.old ?? target.now, why.old), now: shown(target.now ?? target.old, why.now), from, to,
    by: from === undefined || to === undefined ? '' : difference(total, code),
    causes, idle: why.idle.slice(0, FIRST).map((c) => ((d) => `${d.title} (${d.place})`)(describe(book, c))), elsewhere: book.changes.length - used.size,
    method: why.method, together: why.together, error: why.error > 0 ? difference(why.error, code).slice(1) : '', doubts: on.slice(0, FIRST).map(doubt), doubtful: on.length, runs: why.runs,
  }
}

const place = (i: number): { spot?: Place } => {
  const c = book.changes[i]!
  if (c.kind === 'name') return {}
  return { spot: { sheet: c.sheet, r: 'r' in c ? c.r : c.kind === 'row' ? c.at : 0, c: 'c' in c ? c.c : c.kind === 'column' ? c.at : 0 } }
}
/** Where the edits of a sheet are, from top to bottom. Of rows and columns that came or went, the first of each run. */
function edits(sheet: number): Answers['edits'] {
  const out: [number, number][] = []
  let last: { kind: string; at: number } | undefined
  for (const [i, c] of book.changes.entries()) {
    if (c.kind === 'name' || c.sheet !== sheet) continue
    const line = c.kind === 'row' || c.kind === 'column' ? { kind: c.kind + c.way, at: c.at } : undefined
    const p = place(i).spot!
    if (!line || last?.kind !== line.kind || last.at !== line.at - 1) out.push([p.r, p.c])
    last = line
  }
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1])
}

function inside(i: number): Answers['inside'] {
  const cause = why.shares[i]!
  const code = format(why.target)
  const list = x.inside(why.target, cause)
  list.sort((p, q) => Math.abs(q.amount) - Math.abs(p.amount))
  const sum = list.reduce((s, d) => s + d.amount, 0)
  // If they add up to the cause, they do so as they are shown as well.
  const whole = Math.abs(sum - cause.amount) <= 1e-6 * Math.abs(cause.amount) ? texts[i]! : sum
  const { amounts } = rounded(list.map((d) => d.amount), whole, code)
  return {
    more: cause.changes.length - Math.min(list.length, 200),
    list: list.slice(0, 200).map(({ change, amount }, k): Detail => {
      const c = book.changes[change]!
      const s = spotOf(book, c)
      const text = Number.isNaN(amount) ? '' : difference(amounts[k]!, code)
      if (s) return { ...cell(book, s), old: shown(s.old) || 'empty', now: shown(s.now) || 'empty', amount, text }
      const d = describe(book, { kind: 'way' in c ? c.way : 'name', changes: [change], sheet: 'sheet' in c ? c.sheet : -1, ...(c.kind === 'row' || c.kind === 'column' ? { lines: c.kind } : {}) })
      return { label: d.title, at: d.place, old: '', now: '', amount, text }
    }),
  }
}

function grid(a: Extract<Ask, { ask: 'window' }>): Answers['window'] {
  const l = book.layers[a.sheet]!
  const [rows, columns] = [Math.min(a.rows, Math.max(l.rows.n, 1) - a.top), Math.min(a.columns, Math.max(l.columns.n, 1) - a.left)]
  const line = (i: number, kind: 'rows' | 'columns') => (l[kind].old[i]! < 0 ? ('added' as const) : l[kind].now[i]! < 0 ? ('removed' as const) : undefined)
  const cells = Array.from({ length: rows }, (_, y) =>
    Array.from({ length: columns }, (_, z): GridCell => {
      const [r, c] = [a.top + y, a.left + z]
      const s = l.spots.get(r * 16384 + c)
      const mark = l.only ? (s ? (l.only === 'old' ? 'removed' : 'added') : undefined) : (line(r, 'rows') ?? line(c, 'columns'))
      if (!s) return { text: '', ...(mark ? { mark } : {}) }
      const m = moved.get(s)
      const it = s.now ?? s.old
      const out: GridCell = { text: shown(it, m ? (s.now ? m.now : m.old) : it?.v), number: typeof it?.v === 'number' }
      if (mark) out.mark = mark
      else if (s.change >= 0) {
        out.mark = 'edit'
        out.old = shown(s.old, m?.old ?? s.old?.v) || 'empty'
        if (!s.now) out.text = ''
        const [f, g] = [formulaText(book, s, 'old'), formulaText(book, s, 'now')]
        if (f !== g) out.formulas = [f ? `=${f}` : '', g ? `=${g}` : '']
      } else if (m) {
        out.mark = 'follows'
        out.old = shown(s.old, m.old)
      }
      if (m) out.id = idOf(s)
      return out
    }),
  )
  const name = (i: number) => {
    const at = address(book, { sheet: a.sheet, r: i, c: 0 })
    return at.replace(/^[A-Z]+/, '')
  }
  return {
    sheet: a.sheet, top: a.top, left: a.left, cells,
    rows: Array.from({ length: rows }, (_, i) => name(a.top + i)),
    columns: Array.from({ length: columns }, (_, i) => ((c) => letters(l.columns.now[c]! >= 0 ? l.columns.now[c]! : l.columns.old[c]!))(a.left + i)),
  }
}

self.onmessage = async ({ data }: MessageEvent<Ask & { n: number }>) => {
  try {
    const value = data.ask === 'open' ? await open(data) : data.ask === 'why' ? explain(data.id) : data.ask === 'inside' ? inside(data.cause) : data.ask === 'edits' ? edits(data.sheet) : grid(data)
    self.postMessage({ n: data.n, ok: true, value })
  } catch (e) {
    self.postMessage({ n: data.n, ok: false, why: e instanceof Error ? e.message : 'This did not work.' })
  }
}
