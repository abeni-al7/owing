// Puts results into words and numbers as the workbook shows them.

import { address, columnLabel, display, formulaText, rowLabel, spotOf, show, type Cause as Found, type Content, type Merged, type Spot } from '@owing/core'
import type { Cause, Cell, Why } from './types.ts'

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

/** The smallest step that a difference in this format shows, for amounts up to `most`. Undefined for fractions and powers of ten. */
function step(format: string, most: number): number | undefined {
  const code = format.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')
  if (/%/.test(code)) return most * 100 >= 100 ? 1e-2 : 1e-4
  if (/general/i.test(code) || /[ymdhs]/i.test(code)) return most >= 1000 ? 1e-2 : most >= 1 ? 1e-3 : 1e-4
  if (/[/E?]/i.test(code)) return undefined
  const digits = (v: number) => show(v, format.split(';')[0]!)?.replace(/[^\d.]/g, '')
  const [one, big] = [digits(1), digits(1e12)]
  if (!one || !big) return undefined
  return (1e12 / +big) * 10 ** -(one.split('.')[1]?.length ?? 0)
}

/** The difference between two numbers as they are shown, so that a reader who subtracts them gets the same. */
export function gap(from: number, to: number, format: string): number {
  const unit = /%|general|[ymdhs]/i.test(format.replace(/"[^"]*"|\[[^\]]*\]/g, '')) ? undefined : step(format, Math.abs(to - from))
  const d = unit === undefined ? 0 : (Math.round(to / unit) - Math.round(from / unit)) * unit
  return d === 0 ? to - from : d
}

/**
 * Rounds amounts so that the rounded ones add up to the rounded total. Each stays within one step of its true size.
 * Amounts too small to be seen at this step are left as they are.
 */
export function rounded(amounts: number[], total: number, format: string): { amounts: number[]; total: number } {
  const unit = step(format, Math.max(Math.abs(total), ...amounts.map(Math.abs)))
  if (unit === undefined || ![total, ...amounts].every(Number.isFinite)) return { amounts, total }
  const sum = Math.round(total / unit)
  const n = amounts.map((a) => Math.round(a / unit))
  let left = sum - n.reduce((a, b) => a + b, 0)
  const way = Math.sign(left)
  const off = (i: number) => (amounts[i]! / unit - n[i]!) * way
  const order = amounts.map((_, i) => i).filter((i) => n[i] !== 0 && n[i] !== -way).sort((i, j) => off(j) - off(i))
  for (const i of order) {
    if (left === 0) break
    n[i]! += way
    left -= way
  }
  return { amounts: amounts.map((a, i) => (n[i] === 0 ? a : n[i]! * unit)), total: sum === 0 ? total : sum * unit }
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

/** What a reader has to know about the amounts. */
export function notes(w: Pick<Why, 'method' | 'together' | 'error' | 'doubts' | 'doubtful'>): string[] {
  const out: string[] = []
  if (w.method === 'exact' || w.method === 'sampled') {
    const share = `${w.together} of these edits act together, as a price and an amount do. What they do only in common is shared: each gets the mean of its effect over `
    out.push(w.method === 'exact' ? `${share}every order in which the edits could have been made.` : `${share}orders drawn at random, because there are too many to try all. ${w.error ? `An amount may be off by about ${w.error}. ` : ''}The sum is exact.`)
  }
  if (w.doubtful > 0) {
    const cells = w.doubts.slice(0, 5).map((d) => where(d.cell)).join(', ')
    out.push(`${w.doubtful === 1 ? 'One formula on the way is' : `${w.doubtful} formulas on the way are`} not followed, so the saved value was used: ${cells}${w.doubtful > 5 ? ' and others' : ''}.`)
  }
  return out
}

/** The explanation as text, for a mail. */
export function letter(w: Pick<Why, 'cell' | 'old' | 'now' | 'by' | 'causes' | 'method' | 'together' | 'error' | 'doubts' | 'doubtful'>, files: { old: string; now: string }): string {
  const wide = Math.max(...w.causes.map((c) => c.text.length), w.by.length, 0)
  const out = [`${w.cell.label} (${w.cell.sheet}!${w.cell.at})`, `${w.old || 'empty'} in ${files.old}`, `${w.now || 'empty'} in ${files.now}`, '']
  if (w.by) out.push(`${w.by.padStart(wide)}  in all, owing to:`)
  for (const c of w.causes) out.push(`${c.text.padStart(wide)}  ${c.title}${c.from || c.to ? `: ${c.from} to ${c.to}` : ''}${c.place && ` (${c.place})`}`)
  for (const n of notes(w)) out.push('', n)
  return `${out.join('\n')}\n`
}
