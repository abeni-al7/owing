// Finds out which row of the old sheet is which row of the new one, and the same for columns.

import { column, letters, visit, type Node } from './formula.ts'
import { key, type Cell, type Sheet } from './workbook.ts'
import { toText, Wrong, type Value } from './values.ts'

/** For each old line the new one, or -1. Always rising. */
export type Match = Int32Array

const DP_MOST = 4_000_000
const LIKE = 0.5

const words = new Map<string, number>()
/** A number for each text, so that comparing is fast. */
const id = (s: string): number => {
  let n = words.get(s)
  if (n === undefined) words.set(s, (n = words.size + 1))
  return n
}
const valueKey = (v: Value | undefined) => (v === undefined || v === null ? '' : v instanceof Wrong ? v.code : `${typeof v}${toText(v)}`)

/** A formula without the numbers that change when lines are inserted. */
const shapes = new WeakMap<Node, [string, string]>()
function shape(f: Node): [string, string] {
  let s = shapes.get(f)
  if (s) return s
  s = ['', '']
  visit(f, (n) => {
    const t = n.t === 'call' ? n.f : n.t === 'op' || n.t === 'sign' ? n.op : n.t === 'value' ? valueKey(n.v) : n.t === 'name' ? n.name : n.t
    s![0] += `${t}${n.t === 'ref' ? `${n.sheet ?? ''}${letters(n.c1)}${letters(Math.min(n.c2, column('XFD')))}` : ''};`
    s![1] += `${t}${n.t === 'ref' ? `${n.sheet ?? ''}${n.r1},${n.r2}` : ''};`
  })
  shapes.set(f, s)
  return s
}

interface Line {
  /** Pairs of place and content, in order. */
  at: number[]
  what: number[]
  text: boolean[]
  all: number
}

function lines(sheet: Sheet, count: number, rows: boolean, where?: Match): Line[] {
  const out: Line[] = Array.from({ length: count }, () => ({ at: [], what: [], text: [], all: 0 }))
  const cells: [number, number, Cell][] = []
  for (const [k, cell] of sheet.cells) {
    const [r, c] = [Math.floor(k / 16384), k % 16384]
    cells.push(rows ? [r, c, cell] : [c, r, cell])
  }
  cells.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  for (const [i, j, cell] of cells) {
    const to = where ? where[j]! : j
    if (to < 0 || cell.from) continue
    const s = cell.f ? `=${shape(cell.f)[rows ? 0 : 1]}` : cell.opaque ? `=${cell.text ?? ''}` : valueKey(cell.v)
    if (!s) continue
    const l = out[i]!
    const n = id(s)
    l.at.push(to)
    l.what.push(n)
    l.text.push(!cell.f && typeof cell.v === 'string')
    l.all = (Math.imul(l.all, 31) + Math.imul(to + 1, 7919) + n) | 0
  }
  return out
}

/** 0 for nothing in common, 1 for the same. The first cell of a line counts most: it is usually its name. */
function likeness(a: Line, b: Line): number {
  if (!a.at.length || !b.at.length) return a.at.length === b.at.length ? 0.55 : 0
  let same = 0
  let [i, j] = [0, 0]
  let first = false
  const weight = (l: Line, k: number) => (l.text[k] ? 2 : 1)
  let all = 0
  for (let k = 0; k < a.at.length; k++) all += weight(a, k)
  for (let k = 0; k < b.at.length; k++) all += weight(b, k)
  while (i < a.at.length && j < b.at.length) {
    if (a.at[i] === b.at[j]) {
      if (a.what[i] === b.what[j]) {
        same += 2 * weight(a, i)
        if (i === 0 && j === 0) first = true
      }
      i++
      j++
    } else if (a.at[i]! < b.at[j]!) i++
    else j++
  }
  const share = same / all
  return first ? 0.6 + 0.4 * share : share
}

function match(a: Line[], b: Line[], rows: boolean): Match {
  const out = new Int32Array(a.length).fill(-1)
  const equal = (i: number, j: number) => a[i]!.all === b[j]!.all && a[i]!.at.length === b[j]!.at.length && a[i]!.at.length > 0
  const gap = (i0: number, i1: number, j0: number, j1: number): void => {
    while (i0 < i1 && j0 < j1 && (equal(i0, j0) || (!a[i0]!.at.length && !b[j0]!.at.length))) out[i0++] = j0++
    while (i0 < i1 && j0 < j1 && equal(i1 - 1, j1 - 1)) out[--i1] = --j1
    const [n, m] = [i1 - i0, j1 - j0]
    if (!n || !m) return
    const marks = anchors(i0, i1, j0, j1)
    if (marks.length) {
      let [i, j] = [i0, j0]
      for (const [p, q] of marks) {
        gap(i, p, j, q)
        out[p] = q
        ;[i, j] = [p + 1, q + 1]
      }
      gap(i, i1, j, j1)
      return
    }
    if (n * m <= DP_MOST) table(i0, j0, n, m)
    else if (n === m) for (let k = 0; k < n; k++) out[i0 + k] = j0 + k
  }
  /** Lines that stand once on either side and are the same, as long as they are in the same order. */
  const anchors = (i0: number, i1: number, j0: number, j1: number): [number, number][] => {
    const seen = new Map<number, [number, number, number, number]>()
    for (let i = i0; i < i1; i++) {
      if (!a[i]!.at.length) continue
      const s = seen.get(a[i]!.all)
      if (s) s[0]++
      else seen.set(a[i]!.all, [1, i, 0, 0])
    }
    for (let j = j0; j < j1; j++) {
      const s = seen.get(b[j]!.all)
      if (s) {
        s[2]++
        s[3] = j
      }
    }
    const pairs = [...seen.values()].filter((s) => s[0] === 1 && s[2] === 1).map((s) => [s[1], s[3]] as [number, number]).sort((x, y) => x[0] - y[0])
    // The longest rising run.
    const ends: number[] = []
    const before = new Int32Array(pairs.length)
    for (let k = 0; k < pairs.length; k++) {
      let [lo, hi] = [0, ends.length]
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (pairs[ends[mid]!]![1] < pairs[k]![1]) lo = mid + 1
        else hi = mid
      }
      before[k] = lo ? ends[lo - 1]! : -1
      ends[lo] = k
    }
    const run: [number, number][] = []
    for (let k = ends.length ? ends.at(-1)! : -1; k >= 0; k = before[k]!) run.push(pairs[k]!)
    return run.reverse()
  }
  const table = (i0: number, j0: number, n: number, m: number): void => {
    const score = new Float32Array((n + 1) * (m + 1))
    const way = new Uint8Array((n + 1) * (m + 1))
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--) {
        const k = i * (m + 1) + j
        const [down, right] = [score[k + m + 1]!, score[k + 1]!]
        const s = likeness(a[i0 + i]!, b[j0 + j]!)
        const both = s >= LIKE ? score[k + m + 2]! + s : -1
        score[k] = Math.max(both, down, right)
        way[k] = both >= down && both >= right ? 1 : down >= right ? 2 : 3
      }
    let [i, j] = [0, 0]
    while (i < n && j < m) {
      const w = way[i * (m + 1) + j]
      if (w === 1) out[i0 + i++] = j0 + j++
      else if (w === 2) i++
      else j++
    }
  }
  gap(0, a.length, 0, b.length)
  // As many lines left over on both sides between the same neighbours: those were overwritten. But a row of words that begins
  // with another name is another row.
  const overwritten = (x: Line, y: Line) => !rows || (x.at[0] === y.at[0] && x.what[0] === y.what[0]) || !x.text.includes(true) || !y.text.includes(true)
  let last = -1
  for (let i = 0; i <= a.length; i++) {
    if (i < a.length && out[i]! < 0) continue
    const to = i < a.length ? out[i]! : b.length
    let from = i
    while (from > 0 && out[from - 1]! < 0) from--
    if (i - from === to - last - 1) for (let k = from; k < i; k++) if (overwritten(a[k]!, b[last + 1 + k - from]!)) out[k] = last + 1 + k - from
    last = to
  }
  return out
}

export function alignSheets(a: Sheet, b: Sheet): { rows: Match; columns: Match } {
  words.clear()
  // The columns first, by what stands in them in the same rows, then the rows with the columns known, then the columns again.
  let columns = match(lines(a, a.columns, false), lines(b, b.columns, false), false)
  let rows = match(lines(a, a.rows, true, columns), lines(b, b.rows, true), true)
  if (a.columns !== b.columns) {
    columns = match(lines(a, a.columns, false, rows), lines(b, b.columns, false), false)
    rows = match(lines(a, a.rows, true, columns), lines(b, b.rows, true), true)
  }
  words.clear()
  return { rows, columns }
}

export const cellAt = (s: Sheet, r: number, c: number): Cell | undefined => s.cells.get(key(r, c))
