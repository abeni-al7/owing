// Lays two versions of a workbook over each other. Every cell then has an old and a new content, and every difference is a
// change with a number, which the engine can switch on and off.

import { alignSheets, type Match } from './align.ts'
import { COLUMNS, ROWS, visit, type Node, type Ref } from './formula.ts'
import { FUNCTIONS } from './functions.ts'
import { alike, type Value } from './values.ts'
import { key, type Cell, type Sheet, type Workbook } from './workbook.ts'

export type Side = 'old' | 'now'

export interface Content {
  v: Value | undefined
  f?: Node
  text?: string
  /** Why the formula is not followed. Its saved value is used. */
  opaque?: string
  from?: { r: number; c: number }
  fills?: { rows: number; columns: number }
  /** Format code. */
  format: string
}

export interface Spot {
  sheet: number
  r: number
  c: number
  old?: Content
  now?: Content
  /** Number of the change, or -1 if both are the same. */
  change: number
  /** For the engine. */
  memo?: unknown
  stamp: number
}

/** Rows or columns of both versions in one order. */
export interface Axis {
  n: number
  /** Number of the change that put the line in or took it out, or -1. */
  added: Int32Array
  removed: Int32Array
  /** Are there any? */
  moves: boolean
  /** Place in either version, or -1. */
  old: Int32Array
  now: Int32Array
}

export interface Layer {
  name: string
  /** Set if it had another name before. */
  was?: string
  only?: Side
  hidden: boolean
  spots: Map<number, Spot>
  rows: Axis
  columns: Axis
}

export type Change =
  | { kind: 'row' | 'column'; way: 'added' | 'removed'; sheet: number; at: number }
  /** `saved`: the formula cannot be followed, and Excel's results for it differ. */
  | { kind: 'cell' | 'saved'; sheet: number; r: number; c: number }
  | { kind: 'name'; name: string }

export interface Merged {
  layers: Layer[]
  names: Map<string, { name: string; old?: Node; now?: Node; change: number }>
  changes: Change[]
}

/** Where a place of one version lies in the merged one. Places behind the last filled line keep their distance to it. */
const placed = (a: Axis, side: Side) => {
  const list: number[] = []
  const of = a[side]
  for (let u = 0; u < a.n; u++) if (of[u]! >= 0) list.push(u)
  return (p: number): number => (p < list.length ? list[p]! : a.n + p - list.length)
}

function axis(m: Match, n0: number, n1: number): Axis {
  // Lines that come after everything else were not put in, only filled. So they exist on both sides.
  const order: [number, number][] = []
  let j = 0
  for (let i = 0; i < n0; i++) {
    if (m[i]! < 0) order.push([i, -1])
    else {
      while (j < m[i]!) order.push([-1, j++])
      order.push([i, j++])
    }
  }
  while (j < n1) order.push([-1, j++])
  let end = order.length
  while (end > 0 && (order[end - 1]![0] < 0 || order[end - 1]![1] < 0)) end--
  const tail = order.slice(end)
  const olds = tail.filter((o) => o[0] >= 0).map((o) => o[0])
  const nows = tail.filter((o) => o[1] >= 0).map((o) => o[1])
  order.length = end
  if (olds.length && nows.length) order.push(...olds.map((i) => [i, -1] as [number, number]), ...nows.map((k) => [-1, k] as [number, number]))
  else {
    const at = [1 + Math.max(-1, ...order.map((o) => o[0])), 1 + Math.max(-1, ...order.map((o) => o[1]))] as const
    tail.forEach((_, k) => order.push([at[0] + k, at[1] + k]))
  }
  const n = order.length
  return { n, added: new Int32Array(n).fill(-1), removed: new Int32Array(n).fill(-1), moves: order.some((o) => o[0] < 0 || o[1] < 0), old: Int32Array.from(order, (o) => o[0]), now: Int32Array.from(order, (o) => o[1]) }
}
const still = (n: number): Axis => axis(Int32Array.from({ length: n }, (_, i) => i), n, n)

/** Functions whose result is another one every time. */
const RESTLESS = new Set(['NOW', 'TODAY', 'RAND', 'RANDBETWEEN', 'RANDARRAY'])

function reason(f: Node, names: Workbook['names'], deep = 0): string | undefined {
  let why: string | undefined
  visit(f, (n) => {
    if (why) return
    if (n.t === 'call' && n.f !== '(,)') {
      const d = FUNCTIONS.get(n.f)
      if (RESTLESS.has(n.f)) why = `${n.f} gives something else every time`
      else if (!d) why = `the function ${n.f} is not known here`
      else if (n.args.length < d.min || n.args.length > d.max) why = `${n.f} has more or fewer parts than are known here`
    } else if (n.t === 'ref' || n.t === 'name') {
      if (n.sheet?.startsWith('[')) why = 'it reads from another file'
      else if (n.t === 'name' && deep < 8) {
        const d = names.get(n.name.toLowerCase())
        if (d && !d.f) why = `the name ${n.name} cannot be read`
        else if (d) why = reason(d.f!, names, deep + 1)
      }
    }
  })
  return why
}

export function merge(old: Workbook, now: Workbook): Merged {
  const pairs: [Sheet | undefined, Sheet | undefined][] = []
  const rest = new Set(old.sheets)
  const find = (f: (s: Sheet) => boolean) => [...rest].find(f)
  const names = new Set(now.sheets.map((s) => s.name.toLowerCase()))
  for (const s of now.sheets) {
    // A sheet with another name but the same number was renamed, unless the old name is still there.
    const was = find((o) => o.name.toLowerCase() === s.name.toLowerCase()) ?? (old.sheets.some((o) => o.name.toLowerCase() === s.name.toLowerCase()) ? undefined : find((o) => o.id === s.id && !names.has(o.name.toLowerCase())))
    if (was) rest.delete(was)
    pairs.push([was, s])
  }
  for (const s of rest) pairs.push([s, undefined])

  const layers = pairs.map(([a, b]): Layer => {
    const it = (b ?? a)!
    const m = a && b ? alignSheets(a, b) : undefined
    return {
      name: it.name, hidden: it.hidden, spots: new Map(),
      ...(a && b && a.name !== b.name ? { was: a.name } : {}),
      ...(a && b ? {} : { only: a ? ('old' as const) : ('now' as const) }),
      rows: m ? axis(m.rows, a!.rows, b!.rows) : still(it.rows),
      columns: m ? axis(m.columns, a!.columns, b!.columns) : still(it.columns),
    }
  })
  const out: Merged = { layers, names: new Map(), changes: [] }

  const bring = (book: Workbook, side: Side) => {
    const number = new Map<string, number>()
    pairs.forEach((p, i) => ((s) => s && number.set(s.name.toLowerCase(), i))(p[side === 'old' ? 0 : 1]))
    const rows = layers.map((l) => placed(l.rows, side))
    const columns = layers.map((l) => placed(l.columns, side))
    const tree = (f: Node, home: number): Node => {
      const go = (n: Node): Node => {
        switch (n.t) {
          case 'ref': {
            const ends = n.sheet?.startsWith('[') ? undefined : n.sheet?.toLowerCase().split(':')
            if (ends?.length === 2) {
              const [a, b] = ends.map((s) => book.sheets.findIndex((x) => x.name.toLowerCase() === s)) as [number, number]
              if (a < 0 || b < 0) return { ...n, on: -1 }
              return { t: 'call', f: '(,)', args: book.sheets.slice(Math.min(a, b), Math.max(a, b) + 1).map((s) => go({ ...n, sheet: s.name })) }
            }
            const on = n.sheet === undefined ? home : (number.get(n.sheet.toLowerCase()) ?? -1)
            if (on < 0) return { ...n, on }
            const r = (v: number) => (v === ROWS - 1 && n.r1 === 0 ? ROWS * 2 : rows[on]!(v))
            const c = (v: number) => (v === COLUMNS - 1 && n.c1 === 0 ? COLUMNS * 2 : columns[on]!(v))
            return { ...n, on, r1: rows[on]!(n.r1), r2: r(n.r2), c1: columns[on]!(n.c1), c2: c(n.c2) } satisfies Ref
          }
          case 'call':
            return { ...n, args: n.args.map(go) }
          case 'op':
            return { ...n, a: go(n.a), b: go(n.b) }
          case 'sign':
            return { ...n, a: go(n.a) }
          default:
            return n
        }
      }
      return go(f)
    }
    const content = (cell: Cell, i: number): Content => {
      const c: Content = { v: cell.v, format: book.formats[cell.s] ?? 'General' }
      if (cell.text !== undefined) c.text = cell.text
      if (cell.fills) c.fills = cell.fills
      if (cell.from) c.from = { r: rows[i]!(cell.from.r), c: columns[i]!(cell.from.c) }
      const why = cell.opaque ?? (cell.f && reason(cell.f, book.names))
      if (why) c.opaque = why
      else if (cell.f) c.f = tree(cell.f, i)
      return c
    }
    pairs.forEach((p, i) => {
      const sheet = p[side === 'old' ? 0 : 1]
      if (!sheet) return
      const l = layers[i]!
      for (const [k, cell] of sheet.cells) {
        const [r, c] = [rows[i]!(Math.floor(k / COLUMNS)), columns[i]!(k % COLUMNS)]
        const at = key(r, c)
        let spot = l.spots.get(at)
        if (!spot) l.spots.set(at, (spot = { sheet: i, r, c, change: -1, stamp: 0 }))
        spot[side] = content(cell, i)
      }
    })
    for (const [k, n] of book.names) {
      const e = out.names.get(k) ?? { name: n.name, change: -1 }
      if (n.f) e[side] = tree(n.f, -1)
      out.names.set(k, e)
    }
  }
  bring(old, 'old')
  bring(now, 'now')

  for (const [k, n] of out.names) {
    const both = n.old && n.now && same(n.old, n.now, layers)
    if (both) n.old = n.now = both
    else if (n.old && n.now) {
      n.change = out.changes.length
      out.changes.push({ kind: 'name', name: k })
    }
  }
  layers.forEach((l, sheet) => {
    for (const [a, kind] of [[l.rows, 'row'], [l.columns, 'column']] as const)
      for (let at = 0; at < a.n; at++)
        for (const [list, way] of [[a.old, 'added'], [a.now, 'removed']] as const)
          if (list[at]! < 0) {
            a[way][at] = out.changes.length
            out.changes.push({ kind, way, sheet, at })
          }
    for (const s of l.spots.values()) {
      if (s.old?.f && s.now?.f) {
        const f = same(s.old.f, s.now.f, layers)
        if (f) [s.old, s.now] = [{ ...s.old, f }, { ...s.now, f }]
      }
      if (differs(l, s)) number(out, s)
    }
  })
  return out
}

/** Is the cell there in both versions, with a content that is not the same? */
export function differs(l: Layer, s: Spot): boolean {
  if (l.only || s.r < l.rows.n && (l.rows.old[s.r]! < 0 || l.rows.now[s.r]! < 0) || s.c < l.columns.n && (l.columns.old[s.c]! < 0 || l.columns.now[s.c]! < 0)) return false
  const [a, b] = [s.old, s.now]
  if (a?.from || b?.from) return false
  if (a?.f && b?.f) return a.f !== b.f
  if (a?.f || b?.f) return true
  return !alike(a?.v ?? null, b?.v ?? null, 0)
}
export function number(m: Merged, s: Spot): void {
  s.change = m.changes.length
  m.changes.push({ kind: s.old?.opaque && s.now?.opaque && s.old.text === s.now.text ? 'saved' : 'cell', sheet: s.sheet, r: s.r, c: s.c })
}

/**
 * One formula for both, if they differ only because lines were put in or taken out at the edge of a range. SUM(B2:B10) that
 * became SUM(B2:B11) together with row 11 is no change of the formula, only the row is new.
 */
export function same(a: Node, b: Node, layers: Layer[]): Node | undefined {
  if (a.t !== b.t) return undefined
  const all = (x: Node[], y: Node[]): Node[] | undefined => {
    if (x.length !== y.length) return undefined
    const out: Node[] = []
    for (let i = 0; i < x.length; i++) {
      const n = same(x[i]!, y[i]!, layers)
      if (!n) return undefined
      out.push(n)
    }
    return out
  }
  switch (a.t) {
    case 'value':
      return alike(a.v, (b as typeof a).v, 0) && typeof a.v === typeof (b as typeof a).v ? b : undefined
    case 'name':
      return a.name.toLowerCase() === (b as typeof a).name.toLowerCase() ? b : undefined
    case 'call': {
      const args = a.f === (b as typeof a).f ? all(a.args, (b as typeof a).args) : undefined
      return args && { ...a, args }
    }
    case 'op': {
      const c = b as typeof a
      const args = a.op === c.op ? all([a.a, a.b], [c.a, c.b]) : undefined
      return args && { ...a, a: args[0]!, b: args[1]! }
    }
    case 'sign': {
      const n = a.op === (b as typeof a).op ? same(a.a, (b as typeof a).a, layers) : undefined
      return n && { ...a, a: n }
    }
    case 'ref': {
      const c = b as Ref
      if (a.on !== c.on || a.range !== c.range || a.spill !== c.spill) return undefined
      if (a.r1 === c.r1 && a.r2 === c.r2 && a.c1 === c.c1 && a.c2 === c.c2) return b
      const l = layers[a.on ?? -1]
      if (!a.range || !l) return undefined
      const u = { r1: Math.min(a.r1, c.r1), r2: Math.max(a.r2, c.r2), c1: Math.min(a.c1, c.c1), c2: Math.max(a.c2, c.c2) }
      return bare(l, 'old', a, u) && bare(l, 'now', c, u) ? { ...c, ...u } : undefined
    }
    case 'array':
      return JSON.stringify(a.rows) === JSON.stringify((b as typeof a).rows) ? b : undefined
    default:
      return JSON.stringify(a) === JSON.stringify(b) ? b : undefined
  }
}
type Box = { r1: number; r2: number; c1: number; c2: number }
/** Does this version hold nothing in what the larger box has beyond the smaller one? */
function bare(l: Layer, side: Side, own: Box, all: Box): boolean {
  const gone = (a: Axis, i: number) => i < a.n && a[side][i]! < 0
  const rows = Math.min(all.r2, l.rows.n - 1)
  const columns = Math.min(all.c2, l.columns.n - 1)
  if ((rows - all.r1) * (columns - all.c1) > 2_000_000) return false
  for (let r = all.r1; r <= rows; r++) {
    if (gone(l.rows, r)) continue
    const inside = r >= own.r1 && r <= own.r2
    for (let c = all.c1; c <= columns; c++) {
      if (inside && c >= own.c1 && c <= own.c2) {
        c = own.c2
        continue
      }
      if (!gone(l.columns, c) && l.spots.get(key(r, c))?.[side] !== undefined) return false
    }
  }
  return true
}
