// Puts results into words and numbers as the workbook shows them.

import { address, columnLabel, display, formulaText, rowLabel, spotOf, show, type Cause as Found, type Content, type Merged, type Spot } from '@owing/core'
import type { Cause, Cell } from './types.ts'

const MINUS = '\u2212'
export const signed = (s: string): string => s.replace(/^-/, MINUS)

/** A difference in the format of the number it belongs to, with a sign, and never rounded to nothing. */
export function difference(v: number, format: string): string {
  const size = Math.abs(v)
  const percent = /%/.test(format.replace(/"[^"]*"/g, ''))
  let s: string | undefined
  if (percent) {
    const p = size * 100
    s = `${p >= 0.1 || p === 0 ? p.toFixed(p >= 100 ? 0 : 2) : p.toPrecision(2)} points`
  } else if (!/[ymdhs]/i.test(format.replace(/general|"[^"]*"|\[[^\]]*\]/gi, ''))) {
    s = /^general$/i.test(format) ? plain(size) : show(size, format.split(';')[0]!)
    if (s !== undefined && v !== 0 && !/[1-9]/.test(s)) s = String(+size.toPrecision(2))
  }
  s ??= plain(size)
  return v === 0 ? s : `${v < 0 ? MINUS : '+'}${s}`
}
const plain = (v: number): string => {
  const places = v >= 1000 ? 2 : v >= 1 ? 3 : 4
  return v >= 1e15 || (v !== 0 && v < 1e-4) ? String(+v.toPrecision(3)) : (+v.toFixed(places)).toLocaleString('en', { maximumFractionDigits: places })
}

export const format = (s: Spot): string => {
  const own = (s.now ?? s.old)?.format ?? 'General'
  return own
}
export const shown = (c: Content | undefined, v = c?.v): string => (c ? signed(display(v, c.format)) : '')

export const idOf = (s: Spot): string => `${s.sheet},${s.r},${s.c}`
export function cell(b: Merged, s: Spot): Cell {
  const l = b.layers[s.sheet]!
  const [row, column] = [rowLabel(l, s.r, s.c), columnLabel(l, s.r, s.c)]
  const at = address(b, s)
  return { id: idOf(s), sheet: l.name, at, label: [row, row && /^(values?|inputs?)$/i.test(column ?? '') ? undefined : column].filter((x, i, a) => x && a.indexOf(x) === i).join(', ') || at }
}
const where = (c: Cell) => `${c.sheet}!${c.at}`
const many = (n: number, what: string) => `${n.toLocaleString('en')} ${what}${n === 1 ? '' : 's'}`

/** Names the line: its first text, or its number in a list. */
function lineName(b: Merged, sheet: number, kind: 'row' | 'column', at: number): string {
  const l = b.layers[sheet]!
  if (kind === 'column') {
    for (let r = 0; r < Math.min(l.rows.n, 30); r++) {
      const c = ((s) => s?.now ?? s?.old)(l.spots.get(r * 16384 + at))
      if (typeof c?.v === 'string' && c.v) return c.v
    }
    return ''
  }
  for (let c = 0; c < l.columns.n; c++) {
    const s = l.spots.get(at * 16384 + c)
    const v = (s?.now ?? s?.old)?.v
    if (v === undefined || v === null || v === '') continue
    if (typeof v === 'string') return v.slice(0, 80)
    // A list that begins with a number: take what comes after it into the name.
    return rowLabel(l, at, c + 1) ?? ''
  }
  return ''
}

export function describe(b: Merged, c: Found): Omit<Cause, 'id' | 'amount' | 'text' | 'alone' | 'path'> {
  const changes = c.changes.map((i) => b.changes[i]!)
  const first = changes[0]!
  const base = { kind: c.kind, count: c.changes.length, from: '', to: '', place: '' }
  const sheet = c.sheet >= 0 ? b.layers[c.sheet]!.name : ''
  if (c.kind === 'others') return { ...base, title: many(c.changes.length, 'smaller change'), place: sheet || 'in several sheets' }
  if (first.kind === 'name') return { ...base, title: `The name ${b.names.get(first.name)?.name ?? first.name} stands for something else` }
  if (c.kind === 'added' || c.kind === 'removed') {
    const what = c.lines ?? 'row'
    const at = [...new Set(changes.map((x) => ('at' in x ? x.at : 'r' in x ? x.r : 0)))]
    const side = c.kind === 'added' ? 'now' : 'old'
    const name = (i: number) => {
      const a = address(b, { sheet: c.sheet, r: what === 'row' ? i : 0, c: what === 'row' ? 0 : i }, side)
      return what === 'row' ? a.replace(/^[A-Z]+/, '') : a.replace(/\d+$/, '')
    }
    const run = at.at(-1)! - at[0]! === at.length - 1
    const place = `${sheet}, ${what}${at.length > 1 ? 's' : ''} ${name(at[0]!)}${at.length > 1 ? (run ? ` to ${name(at.at(-1)!)}` : ' and others') : ''}${side === 'old' ? ' before' : ''}`
    const label = at.length === 1 ? lineName(b, c.sheet, what, at[0]!) : ''
    const verb = c.kind === 'added' ? 'added' : 'taken out'
    return { ...base, count: at.length, title: label ? `${label}: ${what} ${verb}` : `${many(at.length, what)} ${verb}`, place }
  }
  const spots = changes.map((x) => spotOf(b, x)!)
  const [s, last] = [spots[0]!, spots.at(-1)!]
  const named = cell(b, s)
  const l = b.layers[c.sheet]!
  const place = spots.length === 1 ? where(named) : c.along ? `${where(named)} to ${address(b, last)}` : `${where(named)} and others`
  const title =
    spots.length === 1 ? named.label
    : c.along === 'row' ? `${rowLabel(l, s.r, s.c) ?? named.label}, ${many(spots.length, 'cell')}`
    : c.along === 'column' ? `${columnLabel(l, s.r, s.c) ?? named.label}, ${many(spots.length, 'cell')}`
    : `${named.label} and ${many(spots.length - 1, 'other cell')}`
  const f = (side: 'old' | 'now') => ((t) => (t === undefined ? '' : `=${t}`))(formulaText(b, s, side))
  const v = (side: 'old' | 'now') => shown(s[side]) || 'empty'
  switch (c.kind) {
    case 'formula':
      return { ...base, title, place, from: f('old'), to: f('now') }
    case 'typed-over':
      return { ...base, title, place, from: f('old'), to: spots.length === 1 ? v('now') : 'typed values' }
    case 'now-formula':
      return { ...base, title, place, from: spots.length === 1 ? v('old') : 'typed values', to: f('now') }
    default:
      return { ...base, title, place, ...(spots.length === 1 ? { from: v('old'), to: v('now') } : {}) }
  }
}

/** The explanation as text, for a mail. */
export function letter(w: { cell: Cell; old: string; now: string; by: string; from: number | undefined; to: number | undefined; causes: Cause[] }, files: { old: string; now: string }): string {
  const wide = Math.max(...w.causes.map((c) => c.text.length), w.by.length, 0)
  const out = [`${w.cell.label} (${w.cell.sheet}!${w.cell.at})`, `${w.old} in ${files.old}`, `${w.now} in ${files.now}`, '']
  if (w.by) out.push(`${w.by.padStart(wide)}  in all, owing to:`)
  for (const c of w.causes) out.push(`${c.text.padStart(wide)}  ${c.title}${c.from || c.to ? `: ${c.from} to ${c.to}` : ''} (${c.place})`)
  return `${out.join('\n')}\n`
}
