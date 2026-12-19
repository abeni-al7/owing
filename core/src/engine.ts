// Calculates cells, with any part of the changes made and the others not yet.

import { COLUMNS, mapRefs, parse, ROWS, visit, type Node, type Ref } from './formula.ts'
import { finite, FUNCTIONS, keys, power, type Asker, type Def } from './functions.ts'
import type { Axis, Content, Layer, Merged, Side, Spot } from './merge.ts'
import { build, compare, DIV0, isTable, NAME, NULL, REF, table, toNumber, toText, VALUE, Wrong, type Result, type Table, type Value } from './values.ts'
import { key } from './workbook.ts'

/** Keeps its value whatever is switched. */
const FOREVER = Infinity
const BUSY = Symbol('busy')

/** The lines of a sheet that exist at the moment. */
class Lines {
  readonly axis: Axis
  list: Int32Array | undefined
  before: Int32Array | undefined
  count: number
  constructor(axis: Axis) {
    this.axis = axis
    this.count = axis.n
  }
  set(on: Uint8Array): void {
    const { axis } = this
    if (!axis.moves) return
    this.before ??= new Int32Array(axis.n + 1)
    this.list ??= new Int32Array(axis.n)
    let k = 0
    for (let u = 0; u < axis.n; u++) {
      this.before[u] = k
      const [a, r] = [axis.added[u]!, axis.removed[u]!]
      if ((a < 0 || on[a]) && (r < 0 || !on[r])) this.list[k++] = u
    }
    this.before[axis.n] = k
    this.count = k
  }
  /** From the merged place to the place among those that exist. */
  to(u: number): number {
    return !this.before ? u : u < this.axis.n ? this.before[u]! : this.count + u - this.axis.n
  }
  from(p: number): number {
    return !this.list ? p : p < this.count ? this.list[p]! : this.axis.n + p - this.count
  }
  has(u: number): boolean {
    return !this.before || u >= this.axis.n || this.before[u + 1]! > this.before[u]!
  }
}

export class Engine {
  readonly book: Merged
  readonly on: Uint8Array
  /** If set, a formula reads what Excel saved instead of what its cells work out to. */
  saved: Side | undefined
  /** If set, every cell that is read is noted here. */
  reads: Set<Spot> | undefined
  /** Cells that depend on themselves. */
  readonly circles = new Set<Spot>()
  private readonly lines: { rows: Lines; columns: Lines }[]
  private stamp = 1
  private readonly lists = new Map<string, Map<string, number[]>>()

  constructor(book: Merged) {
    this.book = book
    this.on = new Uint8Array(book.changes.length)
    this.lines = book.layers.map((l) => ({ rows: new Lines(l.rows), columns: new Lines(l.columns) }))
    this.set(() => false)
  }

  /** Makes a part of the changes. */
  set(is: (change: number) => boolean): void {
    for (let i = 0; i < this.on.length; i++) this.on[i] = is(i) ? 1 : 0
    this.refresh()
  }
  /** Has to be called after `on` was written to. */
  refresh(): void {
    for (const l of this.lines) {
      l.rows.set(this.on)
      l.columns.set(this.on)
    }
    this.stamp++
    this.lists.clear()
  }

  content(s: Spot): Content | undefined {
    return s.change < 0 ? (this.saved ? (s[this.saved] ?? s.now ?? s.old) : (s.now ?? s.old)) : this.on[s.change] ? s.now : s.old
  }

  value(s: Spot): Value {
    const v = this.whole(s)
    return isTable(v) ? v.at(0, 0) : v
  }

  /** The result of a formula that may fill several cells. */
  private whole(s: Spot): Result {
    this.reads?.add(s)
    if (s.stamp === this.stamp || s.stamp === FOREVER) {
      if (s.memo !== BUSY) return s.memo as Result
      this.circles.add(s)
      return this.content(s)?.v ?? 0
    }
    const c = this.content(s)
    if (!c) return null
    if (this.saved && c.v !== undefined) return c.v
    if (c.from) {
      const l = this.book.layers[s.sheet]!
      const first = l.spots.get(key(c.from.r, c.from.c))
      const lines = this.lines[s.sheet]!
      if (!first) return c.v ?? null
      const v = this.whole(first)
      const [r, col] = [lines.rows.to(s.r) - lines.rows.to(c.from.r), lines.columns.to(s.c) - lines.columns.to(c.from.c)]
      return isTable(v) ? (v.at(v.rows === 1 ? 0 : r, v.columns === 1 ? 0 : col) ?? 0) : v
    }
    if (!c.f) return c.v === undefined ? (c.opaque ? VALUE : null) : c.v
    s.memo = BUSY
    s.stamp = this.stamp
    const v = this.calculate(c.f, s, !!c.fills)
    s.memo = v
    return v
  }

  /** What a formula gives in this place. */
  calculate(f: Node, s: Spot, array: boolean): Result {
    try {
      const x = new Run(this, s.sheet, s.r, s.c, array)
      let v = x.run(f)
      if (array && isTable(v)) return v.cells ? build(v.rows, v.columns, v.at) : v
      v = x.single(v)
      return v === null ? 0 : v
    } catch (e) {
      if (e instanceof Wrong) return e
      if (e instanceof RangeError) return VALUE
      throw e
    }
  }

  layer(i: number): Layer | undefined {
    return this.book.layers[i]
  }
  at(sheet: number): { rows: Lines; columns: Lines } {
    return this.lines[sheet]!
  }

  /** Cells by merged places. Lines that do not exist at the moment are left out, unless there is nothing else. */
  range(sheet: number, r1: number, c1: number, r2: number, c2: number): Table {
    const { rows, columns } = this.lines[sheet]!
    const { spots } = this.book.layers[sheet]!
    const read = (r: number, c: number): Value => ((s) => (s ? this.value(s) : null))(spots.get(key(r, c)))
    if (r1 === r2 && c1 === c2) return { rows: 1, columns: 1, at: () => read(r1, c1), cells: { sheet, r: rows.to(r1), c: columns.to(c1) } }
    const [top, left] = [rows.to(r1), columns.to(c1)]
    const open = r2 === ROWS * 2
    const wide = c2 === COLUMNS * 2
    const high = (open ? rows.count : rows.to(r2) + (rows.has(r2) ? 1 : 0)) - top
    const across = (wide ? columns.count : columns.to(c2) + (columns.has(c2) ? 1 : 0)) - left
    if (high < 1 || across < 1) return { rows: Math.max(1, Math.min(r2, rows.axis.n) - r1 + 1), columns: Math.max(1, Math.min(c2, columns.axis.n) - c1 + 1), at: (r, c) => read(r1 + r, c1 + c), cells: { sheet, r: top, c: left } }
    return this.cells(sheet, top, left, high, across)
  }

  /** Cells by places among the lines that exist. */
  cells(sheet: number, r0: number, c0: number, rows: number, columns: number): Table {
    const l = this.lines[sheet]!
    const { spots } = this.book.layers[sheet]!
    return {
      rows, columns, cells: { sheet, r: r0, c: c0 },
      at: (r, c) => {
        const s = spots.get(key(l.rows.from(r0 + r), l.columns.from(c0 + c)))
        return s ? this.value(s) : null
      },
    }
  }

  index(t: Table, column: number): Map<string, number[]> {
    const name = t.cells ? `${t.cells.sheet},${t.cells.r},${t.cells.c + column},${t.rows}` : ''
    let m = name ? this.lists.get(name) : undefined
    if (m) return m
    m = new Map()
    for (let r = 0; r < t.rows; r++)
      for (const k of keys(t.at(r, column))) {
        const list = m.get(k)
        if (list) list.push(r)
        else m.set(k, [r])
      }
    if (name) this.lists.set(name, m)
    return m
  }

  name(n: string, sheet: number): Node | undefined {
    const l = this.book.layers[sheet]
    const e = (l && (this.book.names.get(`${l.name.toLowerCase()}!${n}`) ?? (l.was && this.book.names.get(`${l.was.toLowerCase()}!${n}`)))) || this.book.names.get(n)
    if (!e) return undefined
    return e.change < 0 ? (this.saved === 'old' ? (e.old ?? e.now) : (e.now ?? e.old)) : this.on[e.change] ? e.now : e.old
  }

  /** Keeps the present values of these cells for all that follows. They have to come after the cells they read. */
  keep(spots: Iterable<Spot>): void {
    for (const s of spots) {
      s.memo = this.whole(s)
      s.stamp = FOREVER
    }
  }
  release(spots: Iterable<Spot>): void {
    for (const s of spots) s.stamp = 0
  }
}

/** One formula at work. */
class Run implements Asker {
  readonly array: boolean
  private readonly e: Engine
  private readonly sheet: number
  private readonly r: number
  private readonly c: number
  private readonly names: Map<string, Result> | undefined

  constructor(e: Engine, sheet: number, r: number, c: number, array: boolean, names?: Map<string, Result>) {
    this.e = e
    this.sheet = sheet
    this.r = r
    this.c = c
    this.array = array
    this.names = names
  }
  get here(): { sheet: number; r: number; c: number } {
    const l = this.e.at(this.sheet)
    return { sheet: this.sheet, r: l.rows.to(this.r), c: l.columns.to(this.c) }
  }
  with(names: Map<string, Result>): Asker {
    return new Run(this.e, this.sheet, this.r, this.c, this.array, new Map([...(this.names ?? []), ...names]))
  }
  cells(sheet: number, r: number, c: number, rows: number, columns: number): Table {
    return this.e.cells(sheet, r, c, rows, columns)
  }
  index(t: Table, column: number): Map<string, number[]> {
    return this.e.index(t, column)
  }
  /** For SUBTOTAL, which passes over others of its kind. */
  subtotal(sheet: number, r: number, c: number): boolean {
    const l = this.e.at(sheet)
    const s = this.e.layer(sheet)!.spots.get(key(l.rows.from(r), l.columns.from(c)))
    const f = s && this.e.content(s)?.f
    let is = false
    if (f) visit(f, (n) => (is ||= n.t === 'call' && n.f === 'SUBTOTAL'))
    return is
  }
  /** A reference out of a text, as INDIRECT makes it. Its places are those of the sheet as it is at the moment. */
  parse(text: string): Node {
    return mapRefs(parse(text), (n) => {
      const on = n.sheet === undefined ? this.sheet : this.e.book.layers.findIndex((l) => l.name.toLowerCase() === n.sheet!.toLowerCase() || l.was?.toLowerCase() === n.sheet!.toLowerCase())
      if (on < 0) return { t: 'value', v: REF }
      const l = this.e.at(on)
      return { ...n, on, r1: l.rows.from(n.r1), r2: l.rows.from(n.r2), c1: l.columns.from(n.c1), c2: l.columns.from(n.c2) }
    })
  }
  where(n: Node): { sheet: number; r: number; c: number } | undefined {
    const v = this.run(n)
    return isTable(v) ? v.cells : undefined
  }

  single(v: Result): Value {
    if (!isTable(v)) return v
    if (v.rows === 1 && v.columns === 1) return v.at(0, 0)
    if (this.array || !v.cells) return v.at(0, 0)
    const h = this.here
    if (v.columns === 1 && h.r >= v.cells.r && h.r < v.cells.r + v.rows) return v.at(h.r - v.cells.r, 0)
    if (v.rows === 1 && h.c >= v.cells.c && h.c < v.cells.c + v.columns) return v.at(0, h.c - v.cells.c)
    return VALUE
  }

  runArray(n: Node): Result {
    return this.array ? this.run(n) : new Run(this.e, this.sheet, this.r, this.c, true, this.names).run(n)
  }

  run(n: Node): Result {
    switch (n.t) {
      case 'value':
        return n.v
      case 'none':
        return null
      case 'ref':
        return this.ref(n)
      case 'array':
        return table(n.rows.length, n.rows[0]!.length, n.rows.flat())
      case 'name': {
        const own = this.names?.get(n.name.toLowerCase())
        if (own !== undefined) return own
        const f = this.e.name(n.name.toLowerCase(), n.sheet ? this.e.book.layers.findIndex((l) => l.name.toLowerCase() === n.sheet!.toLowerCase() || l.was?.toLowerCase() === n.sheet!.toLowerCase()) : this.sheet)
        return f ? this.run(f) : NAME
      }
      case 'sign':
        return this.sign(n.op, n.a)
      case 'op':
        return this.op(n.op, n.a, n.b)
      case 'call':
        return this.call(n.f, n.args)
      case 'part':
        return NAME
    }
  }

  private ref(n: Ref): Result {
    if (n.on === undefined || n.on < 0) return REF
    if (n.spill) {
      const s = this.e.layer(n.on)!.spots.get(key(n.r1, n.c1))
      const size = s && this.e.content(s)?.fills
      if (!size) return REF
      const l = this.e.at(n.on)
      return this.e.cells(n.on, l.rows.to(n.r1), l.columns.to(n.c1), size.rows, size.columns)
    }
    return this.e.range(n.on, n.r1, n.c1, n.r2, n.c2)
  }

  private sign(op: string, a: Node): Result {
    const v = this.run(a)
    if (op === '@') return new Run(this.e, this.sheet, this.r, this.c, false, this.names).single(v)
    if (op === '+') return v
    return this.spread([v], ([x]) => {
      const y = toNumber(x!)
      return y instanceof Wrong ? y : op === '-' ? -y : y / 100
    })
  }

  private op(op: string, a: Node, b: Node): Result {
    if (op === ':' || op === ' ') {
      const [x, y] = [this.run(a), this.run(b)]
      if (!isTable(x) || !isTable(y) || !x.cells || !y.cells || x.cells.sheet !== y.cells.sheet) return REF
      const [p, q] = [x.cells, y.cells]
      const join = op === ':' ? [Math.min, Math.max] as const : [Math.max, Math.min] as const
      const [r1, c1] = [join[0](p.r, q.r), join[0](p.c, q.c)]
      const [r2, c2] = [join[1](p.r + x.rows, q.r + y.rows), join[1](p.c + x.columns, q.c + y.columns)]
      return r2 <= r1 || c2 <= c1 ? NULL : this.e.cells(p.sheet, r1, c1, r2 - r1, c2 - c1)
    }
    return this.spread([this.run(a), this.run(b)], ([x, y]) => operate(op, x!, y!))
  }

  /** Does something for single values, or for each place of a table. */
  private spread(args: Result[], f: (a: Value[]) => Value): Result {
    let [rows, columns] = [1, 1]
    for (let i = 0; i < args.length; i++) {
      const v = args[i]!
      if (!isTable(v)) continue
      if (v.cells && !this.array) args[i] = this.single(v)
      else {
        rows = Math.max(rows, v.rows)
        columns = Math.max(columns, v.columns)
      }
    }
    if (rows === 1 && columns === 1) return f(args.map((v) => (isTable(v) ? v.at(0, 0) : v)))
    return build(rows, columns, (r, c) => f(args.map((v) => (isTable(v) ? v.at(v.rows === 1 ? 0 : r, v.columns === 1 ? 0 : c) : v))))
  }

  private call(name: string, args: Node[]): Result {
    const d: Def | undefined = FUNCTIONS.get(name)
    if (!d) return NAME
    try {
      if (d.kind === 'lazy') return d.f(args, this)
      if (d.kind === 'plain') return d.f(args.flatMap((a) => (a.t === 'call' && a.f === '(,)' ? a.args : [a])).map((a) => (d.array ? this.runArray(a) : this.run(a))), this)
      return this.spread(args.map((a) => this.run(a)), (a) => {
        if (!d.raw) for (const v of a) if (v instanceof Wrong) return v
        try {
          const v = d.f(...a)
          return typeof v === 'number' ? finite(v) : v
        } catch (e) {
          if (e instanceof Wrong) return e
          throw e
        }
      })
    } catch (e) {
      if (e instanceof Wrong) return e
      throw e
    }
  }
}

function operate(op: string, x: Value, y: Value): Value {
  if (x instanceof Wrong) return x
  if (y instanceof Wrong) return y
  if (op === '&') return `${toText(x)}${toText(y)}`
  if (WEIGH[op]) return WEIGH[op]!(compare(x, y))
  const [a, b] = [toNumber(x), toNumber(y)]
  if (a instanceof Wrong) return a
  if (b instanceof Wrong) return b
  switch (op) {
    case '+':
    case '-': {
      const s = op === '+' ? a + b : a - b
      // 0.3-0.2-0.1 is to be 0, not a remainder in the 17th figure.
      return Math.abs(s) < Math.abs(a) * 4e-16 ? 0 : finite(s)
    }
    case '*':
      return finite(a * b)
    case '/':
      return b === 0 ? DIV0 : finite(a / b)
    case '^':
      return power(a, b)
    default:
      return VALUE
  }
}
const WEIGH: Record<string, (d: number) => boolean> = { '=': (d) => d === 0, '<>': (d) => d !== 0, '<': (d) => d < 0, '>': (d) => d > 0, '<=': (d) => d <= 0, '>=': (d) => d >= 0 }
