// Puts single changes together into causes that a person would name: the prices in a column, ten rows that were added, a formula
// that was changed and copied down.

import { relative } from './label.ts'
import type { Change, Merged, Spot } from './merge.ts'
import { key } from './workbook.ts'

export type Kind =
  /** Rows or columns put in or taken out. */
  | 'added'
  | 'removed'
  /** Typed values that are other ones now. */
  | 'value'
  | 'formula'
  /** A number was typed over a formula, or a formula put in place of a number. */
  | 'typed-over'
  | 'now-formula'
  /** The formula cannot be followed here, and Excel saved another result. */
  | 'saved'
  | 'name'
  /** Small causes put together. */
  | 'others'

export interface Cause {
  kind: Kind
  changes: number[]
  /** -1 for names and mixtures. */
  sheet: number
  /** Do its cells lie in a row, or in a column? */
  along?: 'row' | 'column'
  /** Rows or columns, for `added` and `removed`. */
  lines?: 'row' | 'column'
}

/** Fewer changed cells in a column than this are looked at one by one, for they may be different things. */
const FEW = 9
const RUNS = 6

const lineOf = (c: Change): number => ('at' in c ? c.at : 'r' in c ? c.r : -1)
export const spotOf = (b: Merged, c: Change): Spot | undefined => (c.kind === 'cell' || c.kind === 'saved' ? b.layers[c.sheet]!.spots.get(key(c.r, c.c)) : undefined)

export function causes(b: Merged, ids: number[]): Cause[] {
  const out: Cause[] = []
  const known = new Map<string, 'added' | 'removed' | undefined>()
  /** Was the row empty before, or is it empty now? Then it counts as one that was put in or taken out. */
  const filled = (b: Merged, sheet: number, r: number) => {
    const name = `${sheet},${r}`
    if (known.has(name)) return known.get(name)
    const l = b.layers[sheet]!
    let [old, now] = [false, false]
    for (let c = 0; c < l.columns.n; c++) {
      const s = l.spots.get(key(r, c))
      old ||= s?.old !== undefined
      now ||= s?.now !== undefined
    }
    const is = old === now ? undefined : old ? ('removed' as const) : ('added' as const)
    known.set(name, is)
    return is
  }
  const pile = <K>(m: Map<K, number[]>, k: K, id: number) => {
    const l = m.get(k)
    if (l) l.push(id)
    else m.set(k, [id])
  }
  const lines = new Map<string, number[]>()
  const formulas = new Map<string, number[]>()
  const values = new Map<number, number[]>()
  for (const id of ids) {
    const c = b.changes[id]!
    if (c.kind === 'name') out.push({ kind: 'name', changes: [id], sheet: -1 })
    else if (c.kind === 'row' || c.kind === 'column') pile(lines, `${c.kind},${c.way},${c.sheet}`, id)
    else {
      const s = spotOf(b, c)!
      const [a, z] = [s.old, s.now]
      const fresh = filled(b, c.sheet, s.r)
      if (fresh) pile(lines, `row,${fresh},${c.sheet}`, id)
      else if (c.kind === 'saved') pile(formulas, `saved,${c.sheet},${a?.opaque},${c.c}`, id)
      else if ((a?.f || a?.opaque) && (z?.f || z?.opaque)) pile(formulas, `formula,${c.sheet},${a.f ? relative(a.f, s) : a.text},${z.f ? relative(z.f, s) : z.text}`, id)
      else if (a?.f || a?.opaque) pile(formulas, `typed-over,${c.sheet},${a.f ? relative(a.f, s) : a.text}`, id)
      else if (z?.f || z?.opaque) pile(formulas, `now-formula,${c.sheet},${z.f ? relative(z.f, s) : z.text}`, id)
      else pile(values, c.sheet, id)
    }
  }
  for (const [k, list] of lines) {
    const [what, way, sheet] = k.split(',') as ['row' | 'column', 'added' | 'removed', string]
    const at = (id: number) => lineOf(b.changes[id]!)
    list.sort((p, q) => at(p) - at(q))
    const runs: number[][] = []
    for (const id of list) {
      const last = runs.at(-1)
      if (last && at(id) - at(last.at(-1)!) <= 1) last.push(id)
      else runs.push([id])
    }
    for (const r of runs.length <= RUNS ? runs : [list]) out.push({ kind: way, changes: r, sheet: +sheet, lines: what })
  }
  for (const [k, list] of formulas) out.push({ kind: k.slice(0, k.indexOf(',')) as Kind, changes: list, sheet: (b.changes[list[0]!] as { sheet: number }).sheet, ...along(b, list) })
  for (const [sheet, list] of values) for (const g of sorted(b, list)) out.push({ kind: 'value', changes: g, sheet, ...along(b, g) })
  return out
}

function along(b: Merged, ids: number[]): Pick<Cause, 'along'> {
  if (ids.length < 2) return {}
  const cells = ids.map((i) => b.changes[i] as { r: number; c: number })
  if (cells.every((c) => c.c === cells[0]!.c)) return { along: 'column' }
  if (cells.every((c) => c.r === cells[0]!.r)) return { along: 'row' }
  return {}
}

/** Typed values: a row of at least three is one thing, such as a price month by month, and so is a long column. */
function sorted(b: Merged, ids: number[]): number[][] {
  const at = (id: number) => b.changes[id] as { r: number; c: number }
  const by = (list: number[], f: (id: number) => number) => {
    const m = new Map<number, number[]>()
    for (const id of list) {
      const l = m.get(f(id))
      if (l) l.push(id)
      else m.set(f(id), [id])
    }
    return [...m.values()]
  }
  const rows = by(ids, (i) => at(i).r)
  const columns = by(ids, (i) => at(i).c)
  // Many rows and few columns: a list with a heading over each column.
  const list = columns.length < rows.length && columns.some((c) => c.length >= FEW)
  const out: number[][] = []
  let rest = ids
  if (!list) {
    out.push(...rows.filter((r) => r.length > 2))
    rest = rows.filter((r) => r.length <= 2).flat()
  }
  for (const c of by(rest, (i) => at(i).c)) {
    if (c.length >= FEW) out.push(c)
    else out.push(...c.map((i) => [i]))
  }
  return out
}
