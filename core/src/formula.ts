// Reads a formula, as it is written in the file, into a tree.

import { wrong, type Value } from './values.ts'

/** A cell or a range of cells. Rows and columns count from 0. `end` beyond the sheet stands for whole rows or columns. */
export interface Ref {
  t: 'ref'
  /** Name of the sheet, if one was written. */
  sheet?: string
  r1: number
  c1: number
  r2: number
  c2: number
  /** Which of the four were written with a $ and stay when the formula is copied. */
  fixed: [boolean, boolean, boolean, boolean]
  /** Written with a colon. A1:A1 is a range, A1 is not. */
  range: boolean
  /** A1#: all cells that the formula in A1 fills. */
  spill?: true
  /** Number of the sheet, once two workbooks have been laid over each other. -1 if there is none. */
  on?: number
}
export type Node =
  | { t: 'value'; v: Value }
  | Ref
  | { t: 'name'; name: string; sheet?: string }
  /** Table[[rows],[from]:[to]] */
  | { t: 'part'; table: string; rows: string[]; from?: string; to?: string }
  | { t: 'call'; f: string; args: Node[] }
  | { t: 'op'; op: string; a: Node; b: Node }
  | { t: 'sign'; op: '-' | '+' | '%' | '@'; a: Node }
  | { t: 'array'; rows: Value[][] }
  | { t: 'none' }

export const ROWS = 1_048_576
export const COLUMNS = 16_384

export function column(letters: string): number {
  let n = 0
  for (const c of letters.toUpperCase()) n = n * 26 + c.charCodeAt(0) - 64
  return n - 1
}
export function letters(c: number): string {
  let s = ''
  for (c++; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s
  return s
}
export const cellName = (r: number, c: number): string => letters(c) + (r + 1)

export class Unreadable extends Error {}

type Token = { k: 'num' | 'str' | 'err' | 'op' | 'word' | 'sheet' | 'part' | 'end'; s: string; space: boolean }

const WORD = /[\p{L}\p{N}_.\\?$]+/uy

function tokens(text: string): Token[] {
  const out: Token[] = []
  let i = 0
  while (i < text.length) {
    const from = i
    while (/\s/.test(text[i] ?? '')) i++
    const space = i > from
    if (i >= text.length) break
    const c = text[i]!
    const add = (k: Token['k'], s: string, to: number) => {
      out.push({ k, s, space })
      i = to
    }
    if (c === '"') {
      let s = ''
      let j = i + 1
      for (; ; j++) {
        if (j >= text.length) throw new Unreadable('a text is not closed')
        if (text[j] === '"') {
          if (text[j + 1] !== '"') break
          j++
        }
        s += text[j]
      }
      add('str', s, j + 1)
      continue
    }
    if (c === "'") {
      let j = i + 1
      let s = ''
      for (; j < text.length; j++) {
        if (text[j] === "'") {
          if (text[j + 1] !== "'") break
          j++
        }
        s += text[j]
      }
      if (text[j + 1] !== '!') throw new Unreadable('a sheet name is not followed by !')
      add('sheet', s, j + 2)
      continue
    }
    if (c === '#') {
      const m = /^#(N\/A|VALUE!|REF!|DIV\/0!|NUM!|NAME\?|NULL!|SPILL!|CALC!|GETTING_DATA)/i.exec(text.slice(i, i + 14))
      if (m) add('err', m[0].toUpperCase(), i + m[0].length)
      else add('op', '#', i + 1)
      continue
    }
    if (c === '[') {
      // What is inside belongs to a table or to another workbook, with its own quoting by '.
      let deep = 0
      let j = i
      for (; j < text.length; j++) {
        if (text[j] === "'") j++
        else if (text[j] === '[') deep++
        else if (text[j] === ']' && --deep === 0) break
      }
      if (deep) throw new Unreadable('a [ is not closed')
      add('part', text.slice(i + 1, j), j + 1)
      continue
    }
    const number = /^(\d+\.?\d*|\.\d+)(E[+-]?\d+)?/i.exec(text.slice(i, i + 40))
    if (number && !/^[\p{L}_:!]/u.test(text[i + number[0].length] ?? '')) {
      add('num', number[0], i + number[0].length)
      continue
    }
    WORD.lastIndex = i
    const word = WORD.exec(text)
    if (word) {
      const to = i + word[0].length
      if (text[to] === '!') add('sheet', word[0], to + 1)
      else add('word', word[0], to)
      continue
    }
    const two = text.slice(i, i + 2)
    if (two === '<=' || two === '>=' || two === '<>') add('op', two, i + 2)
    else if ('+-*/^&=<>%(),;:{}@'.includes(c)) add('op', c, i + 1)
    else throw new Unreadable(`the sign ${c} has no meaning here`)
  }
  out.push({ k: 'end', s: '', space: false })
  return out
}

const CELL = /^(\$?)([A-Z]{1,3})(\$?)(\d{1,7})$/i
const WEIGHT: Record<string, number> = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 }

export function parse(text: string): Node {
  const list = tokens(text.replace(/^=/, ''))
  let i = 0
  let deep = 0
  const peek = () => list[i]!
  const is = (s: string) => peek().k === 'op' && peek().s === s
  const need = (s: string) => {
    if (!is(s)) throw new Unreadable(`${s} is missing`)
    i++
  }

  function expression(weight = 0): Node {
    if (++deep > 200) throw new Unreadable('it is nested too deeply')
    let a = unary()
    for (;;) {
      const t = peek()
      const w = t.k === 'op' ? WEIGHT[t.s] : undefined
      if (!w || w <= weight) break
      i++
      a = { t: 'op', op: t.s, a, b: expression(w) }
    }
    deep--
    return a
  }
  function unary(): Node {
    const t = peek()
    if (t.k === 'op' && (t.s === '-' || t.s === '+' || t.s === '@')) {
      i++
      // In Excel a minus in front binds more tightly than a power: -2^2 is 4.
      return { t: 'sign', op: t.s, a: unary() }
    }
    let a = ranged()
    while (is('%')) {
      i++
      a = { t: 'sign', op: '%', a }
    }
    return a
  }
  function ranged(): Node {
    let a = atom()
    for (;;) {
      if (is(':')) {
        i++
        a = { t: 'op', op: ':', a, b: atom() }
      } else if (is('#') && a.t === 'ref') {
        i++
        a = { ...a, spill: true }
      } else if (peek().space && (peek().k === 'word' || peek().k === 'sheet') && (a.t === 'ref' || a.t === 'name')) a = { t: 'op', op: ' ', a, b: atom() }
      else return a
    }
  }
  function atom(): Node {
    const t = peek()
    i++
    if (t.k === 'num') {
      // 3:5 are rows
      if (is(':') && /^\d+$/.test(t.s) && /^\$?\d+$/.test(list[i + 1]!.s)) return rows(t.s)
      return { t: 'value', v: +t.s }
    }
    if (t.k === 'str') return { t: 'value', v: t.s }
    if (t.k === 'err') return { t: 'value', v: wrong(t.s) }
    if (t.k === 'sheet') {
      const a = atom()
      if (a.t === 'ref' || a.t === 'name') return { ...a, sheet: t.s }
      if (a.t === 'value') return a
      throw new Unreadable('a sheet name stands before something else')
    }
    if (t.k === 'part') {
      // [1]Sheet!A1 points to another workbook.
      if (peek().k === 'sheet') {
        const s = `[${t.s}]${peek().s}`
        i++
        const a = atom()
        if (a.t === 'ref' || a.t === 'name') return { ...a, sheet: s }
      }
      return part('', t.s)
    }
    if (t.k === 'op' && t.s === '(') {
      const a = expression()
      if (is(',')) {
        // (A1:A3,C1:C3): several ranges as one
        const all = [a]
        while (is(',')) {
          i++
          all.push(expression())
        }
        need(')')
        return { t: 'call', f: '(,)', args: all }
      }
      need(')')
      return a.t === 'ref' ? { ...a } : a
    }
    if (t.k === 'op' && t.s === '{') return array()
    if (t.k === 'word') return word(t.s)
    throw new Unreadable(t.k === 'end' ? 'it ends too early' : `${t.s} is in the wrong place`)
  }
  function rows(first: string): Node {
    i++
    const second = list[i++]!.s
    const [a, b] = [first, second].map((s) => +s.replace('$', '') - 1) as [number, number]
    return { t: 'ref', r1: Math.min(a, b), c1: 0, r2: Math.max(a, b), c2: COLUMNS - 1, fixed: [first[0] === '$', true, second[0] === '$', true], range: true }
  }
  function word(s: string): Node {
    if (is('(') && !peek().space) {
      i++
      const args: Node[] = []
      const f = s.toUpperCase().replace(/^(_XLFN\.|_XLWS\.)+/, '')
      if (!is(')'))
        for (;;) {
          args.push(is(',') || is(')') ? { t: 'none' } : expression())
          if (!is(',')) break
          i++
        }
      need(')')
      return { t: 'call', f, args }
    }
    if (is(':') && list[i + 1]!.k === 'sheet') {
      // January:March!B2 is that cell on all sheets from one to the other.
      const to = list[i + 1]!.s
      i += 2
      const a = atom()
      if (a.t !== 'ref') throw new Unreadable('a row of sheets stands before something else')
      return { ...a, sheet: `${s}:${to}` }
    }
    const cell = CELL.exec(s)
    if (cell) {
      const [c, r] = [column(cell[2]!), +cell[4]! - 1]
      if (c < COLUMNS && r >= 0 && r < ROWS) {
        const next = list[i + 1]
        const other = is(':') && next?.k === 'word' && list[i + 2]?.s !== '(' ? CELL.exec(next.s) : null
        if (!other) return { t: 'ref', r1: r, c1: c, r2: r, c2: c, fixed: [cell[3] === '$', cell[1] === '$', cell[3] === '$', cell[1] === '$'], range: false }
        i += 2
        return span(r, c, cell[3] === '$', cell[1] === '$', +other[4]! - 1, column(other[2]!), other[3] === '$', other[1] === '$')
      }
    }
    if (/^\$?[A-Z]{1,3}$/i.test(s) && is(':') && /^\$?[A-Z]{1,3}$/i.test(list[i + 1]!.s)) {
      const second = list[i + 1]!.s
      i += 2
      return span(0, column(s.replace('$', '')), true, s[0] === '$', ROWS - 1, column(second.replace('$', '')), true, second[0] === '$')
    }
    if (/^\$?\d+$/.test(s) && is(':')) return rows(s)
    if (/^(true|false)$/i.test(s)) return { t: 'value', v: /^t/i.test(s) }
    if (peek().k === 'part' && !peek().space) return part(s, list[i++]!.s)
    return { t: 'name', name: s }
  }
  function span(r1: number, c1: number, fr1: boolean, fc1: boolean, r2: number, c2: number, fr2: boolean, fc2: boolean): Ref {
    if (r1 > r2) [r1, r2, fr1, fr2] = [r2, r1, fr2, fr1]
    if (c1 > c2) [c1, c2, fc1, fc2] = [c2, c1, fc2, fc1]
    return { t: 'ref', r1, c1, r2, c2, fixed: [fr1, fc1, fr2, fc2], range: true }
  }
  function part(table: string, inside: string): Node {
    const clean = (s: string) => s.replace(/'(.)/g, '$1')
    const rows: string[] = []
    const names: string[] = []
    if (!/(^|[^'])\[/.test(inside)) {
      const s = inside.trim()
      if (s.startsWith('#')) rows.push(s.toLowerCase())
      else if (s.startsWith('@')) {
        rows.push('#this row')
        if (s.length > 1) names.push(clean(s.slice(1)))
      } else if (s) names.push(clean(s))
    } else {
      if (inside.trim().startsWith('@')) rows.push('#this row')
      for (const m of inside.matchAll(/\[((?:'.|[^\]'])*)\]/g)) {
        if (m[1]!.startsWith('#')) rows.push(m[1]!.toLowerCase())
        else names.push(clean(m[1]!))
      }
    }
    return { t: 'part', table, rows, ...(names.length ? { from: names[0]!, to: names.at(-1)! } : {}) }
  }
  function array(): Node {
    const rows: Value[][] = [[]]
    for (;;) {
      const minus = is('-')
      if (minus || is('+')) i++
      const t = list[i++]!
      const v: Value = t.k === 'num' ? (minus ? -t.s : +t.s) : t.k === 'str' ? t.s : t.k === 'err' ? wrong(t.s) : /^true$/i.test(t.s) ? true : /^false$/i.test(t.s) ? false : null
      if (v === null) throw new Unreadable('a list in { } holds something that is not a value')
      rows.at(-1)!.push(v)
      if (is('}')) break
      if (is(';')) rows.push([])
      else if (!is(',')) throw new Unreadable('a } is missing')
      i++
    }
    i++
    if (rows.some((r) => r.length !== rows[0]!.length)) throw new Unreadable('the rows of a list in { } differ in length')
    return { t: 'array', rows }
  }

  const tree = expression()
  if (peek().k !== 'end') throw new Unreadable(`${peek().s} is in the wrong place`)
  return tree
}

/** The same tree with every reference changed. */
export function mapRefs(n: Node, f: (r: Ref) => Node): Node {
  switch (n.t) {
    case 'ref':
      return f(n)
    case 'call':
      return { ...n, args: n.args.map((a) => mapRefs(a, f)) }
    case 'op':
      return { ...n, a: mapRefs(n.a, f), b: mapRefs(n.b, f) }
    case 'sign':
      return { ...n, a: mapRefs(n.a, f) }
    default:
      return n
  }
}

export function visit(n: Node, f: (n: Node) => void): void {
  f(n)
  if (n.t === 'call') n.args.forEach((a) => visit(a, f))
  else if (n.t === 'op') {
    visit(n.a, f)
    visit(n.b, f)
  } else if (n.t === 'sign') visit(n.a, f)
}

/** What a formula becomes when it is copied some rows down and some columns to the right. */
export const moved = (n: Node, down: number, right: number): Node =>
  mapRefs(n, (r) => {
    const wrap = (v: number, top: number) => ((v % top) + top) % top
    return {
      ...r,
      r1: r.fixed[0] ? r.r1 : wrap(r.r1 + down, ROWS),
      c1: r.fixed[1] ? r.c1 : wrap(r.c1 + right, COLUMNS),
      r2: r.fixed[2] ? r.r2 : wrap(r.r2 + down, ROWS),
      c2: r.fixed[3] ? r.c2 : wrap(r.c2 + right, COLUMNS),
    }
  })
