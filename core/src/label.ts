// What a cell is called by the people who use the sheet: the text to its left and above it.

import { show } from './format.ts'
import { letters, mapRefs, type Node } from './formula.ts'
import type { Content, Layer, Merged, Spot } from './merge.ts'
import { toText, Wrong, type Value } from './values.ts'
import { key } from './workbook.ts'

const of = (l: Layer, r: number, c: number): Content | undefined => ((s) => s?.now ?? s?.old)(l.spots.get(key(r, c)))
const filled = (c: Content | undefined): c is Content => c !== undefined && (c.f !== undefined || c.opaque !== undefined || (c.v !== undefined && c.v !== null && c.v !== ''))
const isText = (c: Content) => typeof c.v === 'string' && /\p{L}/u.test(c.v)

/** A value as the sheet shows it. */
export function display(v: Value | undefined, format: string): string {
  if (v === undefined || v === null) return ''
  if (typeof v === 'number') return show(v, format) ?? show(v, 'General')!
  return v instanceof Wrong ? v.code : String(toText(v))
}
const said = (c: Content) => display(c.v, c.format).trim().replace(/\s+/g, ' ').slice(0, 80)

/** The first text in the unbroken run of cells to the left. */
export function rowLabel(l: Layer, r: number, c: number): string | undefined {
  let best: string | undefined
  let number: Content | undefined
  let place = 0
  let gap = 0
  for (let x = c - 1; x >= 0; x--) {
    const it = of(l, r, x)
    if (!filled(it)) {
      if (best !== undefined || number || ++gap > 12) break
      continue
    }
    number = undefined
    if (isText(it) && !it.f) best = said(it)
    else if (typeof it.v === 'number' && Number.isInteger(it.v) && !it.f && !/[ymdh]/i.test(it.format.replace(/general/i, ''))) [number, place] = [it, x]
  }
  // A list that begins with a number has that as its name: Order 20102.
  const head = number && columnLabel(l, r, place)
  return number && head ? `${head} ${said(number)}` : best
}

/** What stands on top of the unbroken run of cells above, if it is text, a date or a year. */
export function columnLabel(l: Layer, r: number, c: number): string | undefined {
  let gap = 0
  let seen = false
  for (let y = r - 1; y >= 0; y--) {
    const it = of(l, y, c)
    if (!filled(it)) {
      if (++gap > (seen ? 1 : 3)) return undefined
      continue
    }
    if (!seen) gap = 0
    seen = true
    if (isText(it) || (typeof it.v === 'number' && !filled(of(l, y - 1, c)) && (/[ymd]/i.test(it.format.replace(/general|"[^"]*"/gi, '')) || (it.v >= 1900 && it.v <= 2200 && Number.isInteger(it.v))))) return said(it)
  }
  return undefined
}

/** The number of the row and the letters of the column as they are in the new version, or in the old one if it is gone there. */
export function address(b: Merged, s: { sheet: number; r: number; c: number }, side: 'old' | 'now' = 'now'): string {
  const l = b.layers[s.sheet]!
  const other = side === 'old' ? 'now' : 'old'
  const at = (a: Layer['rows'], i: number) => (i >= a.n ? i : a[side][i]! >= 0 ? a[side][i]! : a[other][i]!)
  return letters(at(l.columns, s.c)) + (at(l.rows, s.r) + 1)
}

/** A formula written so that copies of it in other cells look the same. */
export function relative(f: Node, s: Spot): string {
  return JSON.stringify(mapRefs(f, (n) => {
    const d = (v: number, fixed: boolean, at: number) => (fixed ? v : `+${v - at}`) as unknown as number
    return { ...n, r1: d(n.r1, n.fixed[0], s.r), c1: d(n.c1, n.fixed[1], s.c), r2: d(n.r2, n.fixed[2], s.r), c2: d(n.c2, n.fixed[3], s.c) }
  }))
}

/** The formula as text. The file does not repeat it for cells into which it was copied. */
export function formulaText(b: Merged, s: Spot, side: 'old' | 'now'): string | undefined {
  const c = s[side]
  if (!c) return undefined
  if (c.text !== undefined) return c.text
  return c.f && write(b, c.f, s, side)
}
const SIGNS = /^[\p{L}_][\p{L}\p{N}_.]*$/u
function write(b: Merged, f: Node, s: Spot, side: 'old' | 'now'): string {
  const go = (n: Node): string => {
    switch (n.t) {
      case 'value':
        return typeof n.v === 'string' ? `"${n.v.replaceAll('"', '""')}"` : String(toText(n.v))
      case 'none':
        return ''
      case 'name':
        return n.name
      case 'array':
        return `{${n.rows.map((r) => r.map((v) => go({ t: 'value', v })).join(',')).join(';')}}`
      case 'call':
        return `${n.f === '(,)' ? '' : n.f}(${n.args.map(go).join(',')})`
      case 'sign':
        return n.op === '%' ? `${go(n.a)}%` : n.op + go(n.a)
      case 'op': {
        const side = (x: Node) => (x.t === 'op' && WEIGHT[x.op]! < WEIGHT[n.op]! ? `(${go(x)})` : go(x))
        const right = n.b.t === 'op' && (WEIGHT[n.b.op]! < WEIGHT[n.op]! || ((n.op === '-' || n.op === '/') && WEIGHT[n.b.op] === WEIGHT[n.op])) ? `(${go(n.b)})` : go(n.b)
        return `${side(n.a)}${n.op}${right}`
      }
      case 'part':
        return n.table
      case 'ref': {
        if (n.on === undefined || n.on < 0) return '#REF!'
        const l = b.layers[n.on]!
        const name = side === 'old' ? (l.was ?? l.name) : l.name
        const part = (r: number, c: number, fr: boolean, fc: boolean) => {
          const a = /^([A-Z]+)(\d+)$/.exec(address(b, { sheet: n.on!, r: Math.min(r, l.rows.n * 2 + 1e6), c: Math.min(c, 16383) }, side))!
          return `${fc ? '$' : ''}${a[1]}${fr ? '$' : ''}${a[2]}`
        }
        const a = part(n.r1, n.c1, n.fixed[0], n.fixed[1])
        return `${n.on === s.sheet ? '' : `${SIGNS.test(name) ? name : `'${name}'`}!`}${a}${n.range ? `:${part(n.r2, n.c2, n.fixed[2], n.fixed[3])}` : ''}`
      }
    }
  }
  return go(f)
}
const WEIGHT: Record<string, number> = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5, ':': 6, ' ': 6 }
