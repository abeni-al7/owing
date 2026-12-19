// The functions of a spreadsheet. What is not in this list is not calculated: such a cell keeps the value that Excel saved.

import type { Node } from './formula.ts'
import { cellName } from './formula.ts'
import { round, show } from './format.ts'
import { build, compare, date, DIV0, isTable, NA, NUM, readNumber, REF, serial, table, toBool, toNumber, toText, VALUE, Wrong, type Result, type Table, type Value } from './values.ts'

/** What a function may ask of the engine. */
export interface Asker {
  run(n: Node): Result
  /** The same, with whole ranges where a single value would do. */
  runArray(n: Node): Result
  /** One value out of a range: the one in the same row or column, if the formula is not an array formula. */
  single(v: Result): Value
  /** Cells by position: 0 is the first row or column that there is. */
  cells(sheet: number, r: number, c: number, rows: number, columns: number): Table
  parse(text: string): Node
  /** Position of the first cell of a range. */
  where(n: Node): { sheet: number; r: number; c: number } | undefined
  readonly here: { sheet: number; r: number; c: number }
  /** For each value of a column (or row, if it is only one row high) the places where it stands. */
  index(t: Table, column: number): Map<string, number[]>
  with(names: Map<string, Result>): Asker
}

type Plain = { kind: 'plain'; min: number; max: number; array: boolean; f: (a: Result[], x: Asker) => Result }
type Each = { kind: 'each'; min: number; max: number; raw: boolean; f: (...a: Value[]) => Value }
type Lazy = { kind: 'lazy'; min: number; max: number; f: (a: Node[], x: Asker) => Result }
export type Def = Plain | Each | Lazy

export const FUNCTIONS = new Map<string, Def>()
const def = (names: string, d: Def) => names.split(' ').forEach((n) => FUNCTIONS.set(n, d))
/** Gets ranges as they are. */
const plain = (names: string, min: number, max: number, f: Plain['f'], array = false) => def(names, { kind: 'plain', min, max, array, f })
/** Works on single values. Given a range, it is done for each cell. */
const each = (names: string, min: number, max: number, f: Each['f'], raw = false) => def(names, { kind: 'each', min, max, raw, f })
const lazy = (names: string, min: number, max: number, f: Lazy['f']) => def(names, { kind: 'lazy', min, max, f })

const MANY = 255
const ok = <T>(v: T | Wrong): T => {
  if (v instanceof Wrong) throw v
  return v
}
const num = (v: Value | undefined, none = 0): number => (v === undefined ? none : ok(toNumber(v)))
const str = (v: Value | undefined, none = ''): string => (v === undefined ? none : ok(toText(v)))
const bool = (v: Value | undefined, none = false): boolean => (v === undefined ? none : ok(toBool(v)))
export const finite = (n: number): number | Wrong => (Number.isFinite(n) ? n : NUM)
export const first = (v: Result): Value => (isTable(v) ? v.at(0, 0) : v)
const asTable = (v: Result): Table => (isTable(v) ? v : table(1, 1, [v]))

function* values(a: Result): Generator<Value> {
  if (!isTable(a)) yield a
  else for (let r = 0; r < a.rows; r++) for (let c = 0; c < a.columns; c++) yield a.at(r, c)
}
/** The numbers in some arguments. Text in cells is passed over, text written into the formula has to be a number. */
function numbers(a: Result[]): number[] {
  const out: number[] = []
  for (const v of a) {
    if (!isTable(v)) out.push(num(v))
    else
      for (const x of values(v)) {
        if (typeof x === 'number') out.push(x)
        else if (x instanceof Wrong) throw x
      }
  }
  return out
}
const sum = (a: number[]): number => {
  let s = 0
  for (const x of a) s += x
  return s
}

// ---- Sums and counts

plain('SUM', 0, MANY, (a) => sum(numbers(a)))
plain('PRODUCT', 1, MANY, (a) => {
  const n = numbers(a)
  return n.length ? n.reduce((x, y) => x * y, 1) : 0
})
plain('SUMSQ', 1, MANY, (a) => sum(numbers(a).map((x) => x * x)))
const average = (n: number[]) => (n.length ? sum(n) / n.length : DIV0)
plain('AVERAGE', 1, MANY, (a) => average(numbers(a)))
const loose = (a: Result[]) => a.flatMap((v) => [...values(v)].filter((x) => x !== null).map((x) => (typeof x === 'string' ? (isTable(v) ? 0 : num(x)) : num(x))))
plain('AVERAGEA', 1, MANY, (a) => average(loose(a)))
plain('MAXA', 1, MANY, (a) => loose(a).reduce((x, y) => Math.max(x, y), -Infinity))
plain('MINA', 1, MANY, (a) => loose(a).reduce((x, y) => Math.min(x, y), Infinity))
plain('COUNT', 1, MANY, (a) => {
  let n = 0
  for (const v of a) {
    if (isTable(v)) {
      for (const x of values(v)) if (typeof x === 'number') n++
    } else if (typeof toNumber(v) === 'number') n++
  }
  return n
})
plain('COUNTA', 1, MANY, (a) => {
  let n = 0
  for (const v of a) for (const x of values(v)) if (x !== null || !isTable(v)) n++
  return n
})
plain('COUNTBLANK', 1, 1, ([a]) => {
  let n = 0
  for (const x of values(a!)) if (x === null || x === '') n++
  return n
})
const top = (n: number[]) => n.reduce((a, b) => (a > b ? a : b), n.length ? -Infinity : 0)
const low = (n: number[]) => n.reduce((a, b) => (a < b ? a : b), n.length ? Infinity : 0)
plain('MAX', 1, MANY, (a) => top(numbers(a)))
plain('MIN', 1, MANY, (a) => low(numbers(a)))

const upward = (n: number[]) => n.sort((a, b) => a - b)
const percentile = (n: number[], p: number): Value => {
  if (!n.length || p < 0 || p > 1) return NUM
  upward(n)
  const at = p * (n.length - 1)
  const i = Math.floor(at)
  return n[i]! + (at - i) * ((n[i + 1] ?? n[i]!) - n[i]!)
}
const percentileOpen = (n: number[], p: number): Value => {
  const at = p * (n.length + 1) - 1
  if (!n.length || at < 0 || at > n.length - 1) return NUM
  upward(n)
  const i = Math.floor(at)
  return n[i]! + (at - i) * ((n[i + 1] ?? n[i]!) - n[i]!)
}
const median = (n: number[]) => percentile(n, 0.5)
plain('MEDIAN', 1, MANY, (a) => median(numbers(a)))
plain('PERCENTILE PERCENTILE.INC', 2, 2, ([a, p]) => percentile(numbers([a!]), num(first(p!))))
plain('PERCENTILE.EXC', 2, 2, ([a, p]) => percentileOpen(numbers([a!]), num(first(p!))))
plain('QUARTILE QUARTILE.INC', 2, 2, ([a, p]) => percentile(numbers([a!]), Math.trunc(num(first(p!))) / 4))
plain('QUARTILE.EXC', 2, 2, ([a, p]) => percentileOpen(numbers([a!]), Math.trunc(num(first(p!))) / 4))
const nth = (n: number[], k: number) => (k < 1 || k > n.length ? NUM : upward(n)[k - 1]!)
const lift1 = (k: Result, f: (k: number) => Value): Result => (isTable(k) ? build(k.rows, k.columns, (r, c) => f(num(k.at(r, c)))) : f(num(k)))
plain('SMALL', 2, 2, ([a, k]) => lift1(k!, (k) => nth(numbers([a!]), Math.ceil(k))))
plain('LARGE', 2, 2, ([a, k]) => {
  const n = numbers([a!])
  return lift1(k!, (k) => nth(n, n.length + 1 - Math.ceil(k)))
})
plain('MODE MODE.SNGL', 1, MANY, (a) => {
  const count = new Map<number, number>()
  let best: number | undefined
  for (const x of numbers(a)) {
    count.set(x, (count.get(x) ?? 0) + 1)
    if (count.get(x)! > (best === undefined ? 1 : count.get(best)!)) best = x
  }
  return best ?? NA
})
const rank = (middle: boolean) => ([v, a, up]: Result[]): Result => {
  const x = num(first(v!))
  const n = numbers([a!])
  if (!n.includes(x)) return NA
  const before = n.filter((y) => (bool(up && first(up)) ? y < x : y > x)).length
  return before + 1 + (middle ? (n.filter((y) => y === x).length - 1) / 2 : 0)
}
plain('RANK RANK.EQ', 2, 3, rank(false))
plain('RANK.AVG', 2, 3, rank(true))
const spread = (n: number[], less: number) => {
  if (n.length <= less) return DIV0
  const m = sum(n) / n.length
  return sum(n.map((x) => (x - m) ** 2)) / (n.length - less)
}
const root = (v: number | Wrong) => (v instanceof Wrong ? v : Math.sqrt(v))
plain('VAR VAR.S', 1, MANY, (a) => spread(numbers(a), 1))
plain('VARP VAR.P', 1, MANY, (a) => spread(numbers(a), 0))
plain('STDEV STDEV.S', 1, MANY, (a) => root(spread(numbers(a), 1)))
plain('STDEVP STDEV.P', 1, MANY, (a) => root(spread(numbers(a), 0)))
plain('DEVSQ', 1, MANY, (a) => {
  const n = numbers(a)
  const v = spread(n, 0)
  return v instanceof Wrong ? v : v * n.length
})
plain('AVEDEV', 1, MANY, (a) => {
  const n = numbers(a)
  const m = sum(n) / n.length
  return average(n.map((x) => Math.abs(x - m)))
})
plain('GEOMEAN', 1, MANY, (a) => {
  const n = numbers(a)
  return n.some((x) => x <= 0) || !n.length ? NUM : Math.exp(sum(n.map(Math.log)) / n.length)
})
plain('HARMEAN', 1, MANY, (a) => {
  const n = numbers(a)
  return n.some((x) => x <= 0) || !n.length ? NUM : n.length / sum(n.map((x) => 1 / x))
})
const pairs = (a: Result, b: Result): [number, number][] => {
  const [x, y] = [[...values(a)], [...values(b)]]
  if (x.length !== y.length) throw NA
  const out: [number, number][] = []
  x.forEach((v, i) => {
    const w = y[i]!
    if (v instanceof Wrong) throw v
    if (w instanceof Wrong) throw w
    if (typeof v === 'number' && typeof w === 'number') out.push([v, w])
  })
  return out
}
/** Straight line through pairs of [y, x]. */
const line = (p: [number, number][]) => {
  const n = p.length
  const [my, mx] = [sum(p.map((q) => q[0])) / n, sum(p.map((q) => q[1])) / n]
  const xy = sum(p.map(([y, x]) => (x - mx) * (y - my)))
  const xx = sum(p.map((q) => (q[1] - mx) ** 2))
  const yy = sum(p.map((q) => (q[0] - my) ** 2))
  return { n, my, mx, xy, xx, yy }
}
const ratio = (a: number, b: number) => (b === 0 || Number.isNaN(b) ? DIV0 : a / b)
plain('CORREL PEARSON', 2, 2, ([a, b]) => ((l) => ratio(l.xy, Math.sqrt(l.xx * l.yy)))(line(pairs(a!, b!))))
plain('RSQ', 2, 2, ([a, b]) => ((l) => ratio(l.xy ** 2, l.xx * l.yy))(line(pairs(a!, b!))))
plain('SLOPE', 2, 2, ([a, b]) => ((l) => ratio(l.xy, l.xx))(line(pairs(a!, b!))))
plain('INTERCEPT', 2, 2, ([a, b]) => ((l) => (l.xx ? l.my - (l.xy / l.xx) * l.mx : DIV0))(line(pairs(a!, b!))))
plain('FORECAST FORECAST.LINEAR', 3, 3, ([x, a, b]) => ((l) => (l.xx ? l.my + (l.xy / l.xx) * (num(first(x!)) - l.mx) : DIV0))(line(pairs(a!, b!))))
plain('COVAR COVARIANCE.P', 2, 2, ([a, b]) => ((l) => ratio(l.xy, l.n))(line(pairs(a!, b!))))
plain('COVARIANCE.S', 2, 2, ([a, b]) => ((l) => ratio(l.xy, l.n - 1))(line(pairs(a!, b!))))

plain('SUMPRODUCT', 1, MANY, (a) => {
  const t = a.map(asTable)
  const [rows, columns] = [t[0]!.rows, t[0]!.columns]
  if (t.some((x) => x.rows !== rows || x.columns !== columns)) return VALUE
  let s = 0
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < columns; c++) {
      let p = 1
      for (const x of t) {
        const v = x.at(r, c)
        if (v instanceof Wrong) return v
        p *= typeof v === 'number' ? v : 0
      }
      s += p
    }
  return s
}, true)
const crossed = (f: (x: number, y: number) => number) => ([a, b]: Result[]): Result => sum(pairs(a!, b!).map(([x, y]) => f(x, y)))
plain('SUMXMY2', 2, 2, crossed((x, y) => (x - y) ** 2), true)
plain('SUMX2MY2', 2, 2, crossed((x, y) => x * x - y * y), true)
plain('SUMX2PY2', 2, 2, crossed((x, y) => x * x + y * y), true)

const SUBTOTALS: ((n: number[], all: Table[]) => Value)[] = [
  average, (n) => n.length, (_, t) => t.reduce((s, x) => s + [...values(x)].filter((v) => v !== null).length, 0), top, low, (n) => (n.length ? n.reduce((x, y) => x * y, 1) : 0),
  (n) => root(spread(n, 1)), (n) => root(spread(n, 0)), sum, (n) => spread(n, 1), (n) => spread(n, 0),
]
/** Rows that a filter hides count here, since the file does not always say which they are. The check against the saved value finds such cells. */
plain('SUBTOTAL', 2, MANY, ([k, ...a], x) => {
  const f = SUBTOTALS[(num(first(k!)) % 100) - 1]
  if (!f) return VALUE
  const t = a.map((v) => withoutSubtotals(asTable(v), x))
  return f(numbers(t), t)
})
const withoutSubtotals = (t: Table, x: Asker): Table => {
  const skip = (x as unknown as { subtotal?(sheet: number, r: number, c: number): boolean }).subtotal
  const at = t.cells
  return at && skip ? { ...t, at: (r, c) => (skip.call(x, at.sheet, at.r + r, at.c + c) ? null : t.at(r, c)) } : t
}

// ---- Conditions

type Test = { (v: Value): boolean; key?: string }
const numberKey = (n: number) => `n${+n.toPrecision(15)}`
export const keys = (v: Value): string[] => {
  if (typeof v === 'number') return [numberKey(v)]
  if (typeof v === 'string') {
    const n = readNumber(v)
    return n === undefined ? [`s${v.toLowerCase()}`] : [`s${v.toLowerCase()}`, numberKey(n)]
  }
  return typeof v === 'boolean' ? [`b${v}`] : []
}
const wild = (s: string) => new RegExp(`^${s.replace(/~([*?~])|([*?])|([.+^${}()|[\]\\])/g, (_, kept: string, any: string, sign: string) => (kept ? `\\${kept}` : any ? (any === '*' ? '[\\s\\S]*' : '[\\s\\S]') : `\\${sign}`))}$`, 'i')
function test(want: Value): Test {
  if (want instanceof Wrong) {
    const { code } = want
    return (v) => v instanceof Wrong && v.code === code
  }
  if (want === null) want = 0
  if (typeof want === 'boolean') return Object.assign((v: Value) => v === want, { key: `b${want}` })
  const m = /^(<=|>=|<>|<|>|=)?([\s\S]*)$/.exec(typeof want === 'number' ? String(want) : want)!
  const [op, rest] = [m[1] ?? '', m[2]!]
  const n = typeof want === 'number' ? want : readNumber(rest)
  const truth = /^(true|false)$/i.test(rest) ? /^t/i.test(rest) : undefined
  if (op === '' || op === '=' || op === '<>') {
    let same: Test
    if (truth !== undefined) same = (v) => v === truth
    else if (n !== undefined) same = Object.assign((v: Value) => (typeof v === 'number' ? compare(v, n) === 0 : typeof v === 'string' && readNumber(v) === n), { key: numberKey(n) })
    else if (rest === '') same = op === '' ? (v) => v === null || v === '' : (v) => v === null
    else if (/[*?~]/.test(rest)) {
      const w = wild(rest)
      same = (v) => typeof v === 'string' && w.test(v)
    } else {
      const s = rest.toLowerCase()
      same = Object.assign((v: Value) => typeof v === 'string' && v.toLowerCase() === s, { key: `s${s}` })
    }
    return op === '<>' ? (v) => !same(v) : same
  }
  const fits = (d: number) => (op === '<' ? d < 0 : op === '>' ? d > 0 : op === '<=' ? d <= 0 : d >= 0)
  if (n !== undefined) return (v) => typeof v === 'number' && fits(compare(v, n))
  return (v) => typeof v === 'string' && fits(compare(v, rest))
}

/** Runs through the places where all conditions hold. */
function matching(pairs: [Table, Value][], x: Asker, f: (r: number, c: number) => void): void {
  const [rows, columns] = [pairs[0]![0].rows, pairs[0]![0].columns]
  if (pairs.some(([t]) => t.rows !== rows || t.columns !== columns)) throw VALUE
  const tests = pairs.map(([t, w]) => [t, test(w)] as const)
  const quick = columns === 1 && rows > 8 ? tests.find(([t, w]) => w.key && t.cells) : undefined
  if (quick) {
    for (const r of x.index(quick[0], 0).get(quick[1].key!) ?? []) if (tests.every(([t, w]) => w(t.at(r, 0)))) f(r, 0)
    return
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) if (tests.every(([t, w]) => w(t.at(r, c)))) f(r, c)
}
/** A condition may itself be a list, and then there is one result for each. */
function forEach(conditions: Result[], f: (want: Value[]) => Value): Result {
  const list = conditions.filter((c): c is Table => isTable(c) && (c.rows > 1 || c.columns > 1))
  if (!list.length) return f(conditions.map(first))
  const [rows, columns] = [Math.max(...list.map((t) => t.rows)), Math.max(...list.map((t) => t.columns))]
  return build(rows, columns, (r, c) => {
    try {
      return f(conditions.map((w) => (isTable(w) ? w.at(w.rows === 1 ? 0 : r, w.columns === 1 ? 0 : c) : w)))
    } catch (e) {
      if (e instanceof Wrong) return e
      throw e
    }
  })
}
const collect = (what: Table, pairs: [Table, Value][], x: Asker) => {
  const out: number[] = []
  matching(pairs, x, (r, c) => {
    const v = what.at(r, c)
    if (v instanceof Wrong) throw v
    if (typeof v === 'number') out.push(v)
  })
  return out
}
const onlyOne = (f: (n: number[]) => Value) => ([where, want, what]: Result[], x: Asker): Result => {
  const t = asTable(where!)
  let w = what === undefined ? t : asTable(what)
  // The range to add up starts where it is written and is as large as the range with the condition.
  if (w.cells && (w.rows !== t.rows || w.columns !== t.columns)) w = x.cells(w.cells.sheet, w.cells.r, w.cells.c, t.rows, t.columns)
  return forEach([want!], ([q]) => f(collect(w, [[t, q!]], x)))
}
plain('SUMIF', 2, 3, onlyOne(sum))
plain('AVERAGEIF', 2, 3, onlyOne(average))
plain('COUNTIF', 2, 2, ([t, want], x) => forEach([want!], ([q]) => {
  let n = 0
  matching([[asTable(t!), q!]], x, () => n++)
  return n
}))
const several = (f: (n: number[]) => Value) => ([what, ...rest]: Result[], x: Asker): Result => {
  if (rest.length % 2) return VALUE
  const w = asTable(what!)
  const where = rest.filter((_, i) => i % 2 === 0).map(asTable)
  if (where.some((t) => t.rows !== w.rows || t.columns !== w.columns)) return VALUE
  return forEach(rest.filter((_, i) => i % 2), (want) => f(collect(w, where.map((t, i) => [t, want[i]!]), x)))
}
plain('SUMIFS', 3, MANY, several(sum))
plain('AVERAGEIFS', 3, MANY, several(average))
plain('MAXIFS', 3, MANY, several(top))
plain('MINIFS', 3, MANY, several(low))
plain('COUNTIFS', 2, MANY, (a, x) => {
  if (a.length % 2) return VALUE
  const where = a.filter((_, i) => i % 2 === 0).map(asTable)
  return forEach(a.filter((_, i) => i % 2), (want) => {
    let n = 0
    matching(where.map((t, i) => [t, want[i]!]), x, () => n++)
    return n
  })
})

// ---- Yes and no

/** IF over a whole range gives a range. */
const choose = (test: Result, yes: () => Result, no: () => Result): Result => {
  if (!isTable(test) || (test.rows === 1 && test.columns === 1)) {
    const t = toBool(first(test))
    return t instanceof Wrong ? t : t ? yes() : no()
  }
  const [a, b] = [yes(), no()]
  const pick = (v: Result, r: number, c: number) => (isTable(v) ? v.at(v.rows === 1 ? 0 : r, v.columns === 1 ? 0 : c) : v)
  return build(test.rows, test.columns, (r, c) => {
    const t = toBool(test.at(r, c))
    return t instanceof Wrong ? t : pick(t ? a : b, r, c)
  })
}
const isArray = (x: Asker) => (x as unknown as { array: boolean }).array
const tested = (n: Node, x: Asker): Result => (isArray(x) ? x.run(n) : ((v) => (isTable(v) && v.cells ? x.single(v) : v))(x.run(n)))
lazy('IF', 1, 3, ([t, a, b], x) => choose(tested(t!, x), () => (a ? x.run(a) : true), () => (b ? x.run(b) : false)))
lazy('IFS', 2, MANY, (a, x) => {
  for (let i = 0; i + 1 < a.length; i += 2) if (bool(x.single(x.run(a[i]!)))) return x.run(a[i + 1]!)
  return NA
})
const rescue = (bad: (v: Value) => boolean): Lazy['f'] => ([a, b], x) => {
  const v = tested(a!, x)
  if (!isTable(v)) return bad(v) ? (b ? x.run(b) : '') : v
  let other: Result | undefined
  return build(v.rows, v.columns, (r, c) => {
    const y = v.at(r, c)
    return bad(y) ? first((other ??= x.run(b!))) : y
  })
}
lazy('IFERROR', 1, 2, rescue((v) => v instanceof Wrong))
lazy('IFNA', 1, 2, rescue((v) => v instanceof Wrong && v.code === '#N/A'))
lazy('SWITCH', 3, MANY, ([what, ...rest], x) => {
  const v = x.single(x.run(what!))
  if (v instanceof Wrong) return v
  for (let i = 0; i + 1 < rest.length; i += 2) {
    const w = x.single(x.run(rest[i]!))
    if (!(w instanceof Wrong) && typeof w === typeof v && compare(v, w) === 0) return x.run(rest[i + 1]!)
  }
  return rest.length % 2 ? x.run(rest.at(-1)!) : NA
})
lazy('CHOOSE', 2, MANY, ([k, ...a], x) => {
  const v = x.run(k!)
  if (isTable(v) && !v.cells && v.columns > 1 && v.rows === 1) {
    // CHOOSE({1,2},B:B,A:A) puts columns side by side.
    const t = Array.from({ length: v.columns }, (_, c) => asTable(x.runArray(a[num(v.at(0, c)) - 1]!)))
    return build(Math.max(...t.map((y) => y.rows)), v.columns, (r, c) => t[c]!.at(t[c]!.rows === 1 ? 0 : r, 0))
  }
  const n = Math.trunc(num(x.single(v)))
  return n >= 1 && n <= a.length ? x.run(a[n - 1]!) : VALUE
})
lazy('LET', 3, MANY, (a, x) => {
  const names = new Map<string, Result>()
  let y = x
  for (let i = 0; i + 1 < a.length; i += 2) {
    const n = a[i]!
    if (n.t !== 'name') return VALUE
    names.set(n.name.toLowerCase(), y.run(a[i + 1]!))
    y = x.with(new Map(names))
  }
  return y.run(a.at(-1)!)
})
const truths = (a: Result[]): boolean[] => {
  const out: boolean[] = []
  for (const v of a)
    for (const x of values(v)) {
      if (x instanceof Wrong) throw x
      if (!isTable(v)) out.push(bool(x))
      else if (typeof x === 'boolean' || typeof x === 'number') out.push(!!x)
    }
  if (!out.length) throw VALUE
  return out
}
plain('AND', 1, MANY, (a) => truths(a).every(Boolean))
plain('OR', 1, MANY, (a) => truths(a).some(Boolean))
plain('XOR', 1, MANY, (a) => truths(a).filter(Boolean).length % 2 === 1)
each('NOT', 1, 1, (a) => !bool(a))
plain('TRUE', 0, 0, () => true)
plain('FALSE', 0, 0, () => false)
plain('NA', 0, 0, () => NA)
each('ISBLANK', 1, 1, (v) => v === null, true)
each('ISNUMBER', 1, 1, (v) => typeof v === 'number', true)
each('ISTEXT', 1, 1, (v) => typeof v === 'string', true)
each('ISNONTEXT', 1, 1, (v) => typeof v !== 'string', true)
each('ISLOGICAL', 1, 1, (v) => typeof v === 'boolean', true)
each('ISERROR', 1, 1, (v) => v instanceof Wrong, true)
each('ISERR', 1, 1, (v) => v instanceof Wrong && v.code !== '#N/A', true)
each('ISNA', 1, 1, (v) => v instanceof Wrong && v.code === '#N/A', true)
each('ISEVEN', 1, 1, (v) => Math.trunc(Math.abs(num(v))) % 2 === 0)
each('ISODD', 1, 1, (v) => Math.trunc(Math.abs(num(v))) % 2 === 1)
each('ERROR.TYPE', 1, 1, (v) => (v instanceof Wrong ? ['#NULL!', '#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#NUM!', '#N/A'].indexOf(v.code) + 1 || NA : NA), true)
each('N', 1, 1, (v) => (typeof v === 'number' ? v : typeof v === 'boolean' ? +v : v instanceof Wrong ? v : 0))
each('T', 1, 1, (v) => (typeof v === 'string' ? v : v instanceof Wrong ? v : ''))

// ---- Finding things

const matches = (want: Value, pattern: boolean): ((v: Value) => boolean) => {
  if (typeof want === 'string' && pattern && /[*?~]/.test(want)) {
    const w = wild(want)
    return (v) => typeof v === 'string' && w.test(v)
  }
  return (v) => v !== null && !(v instanceof Wrong) && typeof v === typeof want && compare(v, want) === 0
}
/** Place of a value in one row or column, or -1. `side`: 0 exact, -1 or else the next smaller, 1 or else the next larger. */
function find(want: Value, t: Table, side: number, pattern: boolean, x: Asker, back = false): number {
  if (want instanceof Wrong) throw want
  if (want === null) want = 0
  const n = t.columns === 1 ? t.rows : t.columns
  const at = t.columns === 1 ? (i: number) => t.at(i, 0) : (i: number) => t.at(0, i)
  const same = matches(want, pattern)
  if (t.cells && t.columns === 1 && n > 8 && !back && !(typeof want === 'string' && pattern && /[*?~]/.test(want))) {
    const i = (x.index(t, 0).get(keys(want)[0]!) ?? []).find((i) => same(at(i)))
    if (i !== undefined) return i
  } else for (let k = 0; k < n; k++) if (same(at(back ? n - 1 - k : k))) return back ? n - 1 - k : k
  if (!side) return -1
  let best = -1
  for (let i = 0; i < n; i++) {
    const v = at(i)
    if (v === null || v instanceof Wrong || typeof v !== typeof want) continue
    if (side * compare(v, want) > 0 && (best < 0 || side * compare(v, at(best)) < 0)) best = i
  }
  return best
}
/** The list has to be in order. Looks for the last one that does not go beyond. */
function nearest(want: Value, t: Table, down = false): number {
  if (want instanceof Wrong) throw want
  if (want === null) want = 0
  const n = t.columns === 1 ? t.rows : t.columns
  let [lo, hi] = [0, n - 1]
  let best = -1
  while (lo <= hi) {
    let mid = (lo + hi) >> 1
    const mid0 = mid
    let v = t.columns === 1 ? t.at(mid, 0) : t.at(0, mid)
    while (mid < hi && (v === null || v instanceof Wrong || typeof v !== typeof want)) v = t.columns === 1 ? t.at(++mid, 0) : t.at(0, ++mid)
    if (v === null || v instanceof Wrong || typeof v !== typeof want) {
      hi = mid0 - 1
      continue
    }
    if ((down ? -1 : 1) * compare(v, want) <= 0) {
      best = mid
      lo = mid + 1
    } else hi = mid0 - 1
  }
  return best
}
const one = (f: (want: Value) => Value, want: Result, x: Asker): Result => {
  if (isTable(want) && (isArray(x) || !want.cells) && want.rows * want.columns > 1)
    return build(want.rows, want.columns, (r, c) => {
      try {
        return f(want.at(r, c))
      } catch (e) {
        if (e instanceof Wrong) return e
        throw e
      }
    })
  return f(x.single(want))
}
const row = (t: Table, r: number): Table => (t.cells ? { ...slice(t, r, 0, 1, t.columns) } : build(1, t.columns, (_, c) => t.at(r, c)))
const col = (t: Table, c: number): Table => slice(t, 0, c, t.rows, 1)
const slice = (t: Table, r0: number, c0: number, rows: number, columns: number): Table => ({
  rows, columns, at: (r, c) => t.at(r0 + r, c0 + c), ...(t.cells ? { cells: { sheet: t.cells.sheet, r: t.cells.r + r0, c: t.cells.c + c0 } } : {}),
})
const tableLookup = (flat: boolean) => ([want, where, k, near]: Result[], x: Asker): Result => {
  const t = asTable(where!)
  const n = Math.trunc(num(x.single(k!)))
  if (n < 1) return VALUE
  if (n > (flat ? t.rows : t.columns)) return REF
  const list = flat ? row(t, 0) : col(t, 0)
  return one((w) => {
    const i = near === undefined || bool(x.single(near)) ? nearest(w, list) : find(w, list, 0, true, x)
    return i < 0 ? NA : zero(flat ? t.at(n - 1, i) : t.at(i, n - 1))
  }, want!, x)
}
const zero = (v: Value): Value => v
plain('VLOOKUP', 3, 4, tableLookup(false))
plain('HLOOKUP', 3, 4, tableLookup(true))
plain('MATCH', 2, 3, ([want, where, kind], x) => {
  const t = asTable(where!)
  if (t.rows > 1 && t.columns > 1) return NA
  const k = kind === undefined ? 1 : num(x.single(kind))
  return one((w) => {
    const i = k === 0 ? find(w, t, 0, true, x) : nearest(w, t, k < 0)
    return i < 0 ? NA : i + 1
  }, want!, x)
})
plain('XMATCH', 2, 4, ([want, where, kind, way], x) => one((w) => {
  const k = kind === undefined ? 0 : num(x.single(kind))
  const i = find(w, asTable(where!), k === 2 ? 0 : k, k === 2, x, way !== undefined && num(x.single(way)) < 0)
  return i < 0 ? NA : i + 1
}, want!, x))
lazy('XLOOKUP', 3, 6, (a, x) => {
  const opt = (i: number, none: number) => (a[i] && a[i]!.t !== 'none' ? num(x.single(x.run(a[i]!))) : none)
  const [list, give] = [asTable(x.run(a[1]!)), asTable(x.run(a[2]!))]
  const k = opt(4, 0)
  const back = opt(5, 1) < 0
  const tall = list.columns === 1
  const missing = () => (a[3] && a[3]!.t !== 'none' ? x.run(a[3]!) : NA)
  const want = x.run(a[0]!)
  if (isTable(want) && (isArray(x) || !want.cells) && want.rows * want.columns > 1)
    return one((w) => {
      const i = find(w, list, k === 2 ? 0 : k, k === 2, x, back)
      return i < 0 ? first(missing()) : tall ? give.at(i, 0) : give.at(0, i)
    }, want, x)
  const i = find(x.single(want), list, k === 2 ? 0 : k, k === 2, x, back)
  return i < 0 ? missing() : tall ? slice(give, i, 0, 1, give.columns) : slice(give, 0, i, give.rows, 1)
})
plain('LOOKUP', 2, 3, ([want, where, give], x) => {
  const t = asTable(where!)
  const flat = t.columns > t.rows
  const list = t.rows > 1 && t.columns > 1 ? (flat ? row(t, 0) : col(t, 0)) : t
  const out = give ? asTable(give) : flat && t.rows > 1 ? row(t, t.rows - 1) : t.columns > 1 && t.rows > 1 ? col(t, t.columns - 1) : t
  return one((w) => {
    const i = nearest(w, list)
    return i < 0 ? NA : out.rows === 1 ? out.at(0, i) : out.at(i, 0)
  }, want!, x)
}, true)
plain('INDEX', 2, 4, ([where, a, b], x) => {
  const t = asTable(where!)
  const pick = (v: Result | undefined) => (v === undefined ? undefined : Math.trunc(num(x.single(v))))
  let [r, c] = [pick(a) ?? 0, pick(b)]
  if (c === undefined) [r, c] = t.rows === 1 ? [1, r] : [r, t.columns === 1 ? 1 : 0]
  if (r < 0 || c < 0) return VALUE
  if (r > t.rows || c > t.columns) return REF
  return slice(t, r ? r - 1 : 0, c ? c - 1 : 0, r ? 1 : t.rows, c ? 1 : t.columns)
})
lazy('OFFSET', 3, 5, (a, x) => {
  const at = x.where(a[0]!)
  const base = x.run(a[0]!)
  if (!at || !isTable(base)) return VALUE
  const n = (i: number, none: number) => (a[i] && a[i]!.t !== 'none' ? Math.trunc(num(x.single(x.run(a[i]!)))) : none)
  let [r, c, rows, columns] = [at.r + n(1, 0), at.c + n(2, 0), n(3, base.rows), n(4, base.columns)]
  if (rows < 0) [r, rows] = [r + rows + 1, -rows]
  if (columns < 0) [c, columns] = [c + columns + 1, -columns]
  return r < 0 || c < 0 || !rows || !columns ? REF : x.cells(at.sheet, r, c, rows, columns)
})
lazy('INDIRECT', 1, 2, (a, x) => {
  if (a[1] && !bool(x.single(x.run(a[1]!)))) return REF
  try {
    return x.run(x.parse(str(x.single(x.run(a[0]!)))))
  } catch {
    return REF
  }
})
const position = (part: 'r' | 'c'): Lazy['f'] => ([a], x) => {
  if (!a) return x.here[part] + 1
  const at = x.where(a)
  if (!at) return VALUE
  const t = asTable(x.run(a))
  if (!isArray(x) || t.rows * t.columns === 1) return at[part] + 1
  return part === 'r' ? build(t.rows, 1, (r) => at.r + r + 1) : build(1, t.columns, (_, c) => at.c + c + 1)
}
lazy('ROW', 0, 1, position('r'))
lazy('COLUMN', 0, 1, position('c'))
plain('ROWS', 1, 1, ([a]) => asTable(a!).rows)
plain('COLUMNS', 1, 1, ([a]) => asTable(a!).columns)
each('ADDRESS', 2, 5, (r, c, fixed, a1, sheet) => {
  const name = cellName(num(r) - 1, num(c) - 1)
  const [, l, n] = /^([A-Z]+)(\d+)$/.exec(name) ?? []
  const k = num(fixed, 1)
  if (!l || !bool(a1, true)) return VALUE
  return `${sheet === undefined ? '' : `${/^\w+$/.test(str(sheet)) ? str(sheet) : `'${str(sheet)}'`}!`}${k === 1 || k === 3 ? '$' : ''}${l}${k <= 2 ? '$' : ''}${n}`
})
plain('TRANSPOSE', 1, 1, ([a]) => ((t) => build(t.columns, t.rows, (r, c) => t.at(c, r)))(asTable(a!)), true)
plain('MMULT', 2, 2, ([a, b]) => {
  const [p, q] = [asTable(a!), asTable(b!)]
  if (p.columns !== q.rows) return VALUE
  return build(p.rows, q.columns, (r, c) => {
    let s = 0
    for (let k = 0; k < p.columns; k++) s += num(p.at(r, k)) * num(q.at(k, c))
    return s
  })
}, true)
plain('FILTER', 2, 3, ([a, keep, none]) => {
  const [t, k] = [asTable(a!), asTable(keep!)]
  const tall = k.columns === 1
  const list = [...values(k)].map((v, i) => (bool(v) ? i : -1)).filter((i) => i >= 0)
  if (!list.length) return none ?? new Wrong('#CALC!')
  return tall ? build(list.length, t.columns, (r, c) => t.at(list[r]!, c)) : build(t.rows, list.length, (r, c) => t.at(r, list[c]!))
}, true)
const ordered = (t: Table, by: (r: number) => Value, down: boolean) => {
  const list = Array.from({ length: t.rows }, (_, i) => i).sort((a, b) => (down ? -1 : 1) * compare(by(a), by(b)) || a - b)
  return build(t.rows, t.columns, (r, c) => t.at(list[r]!, c))
}
plain('SORT', 1, 4, ([a, k, way]) => ((t) => ordered(t, (r) => t.at(r, num(k && first(k), 1) - 1), num(way && first(way), 1) < 0))(asTable(a!)), true)
plain('SORTBY', 2, 3, ([a, by, way]) => ordered(asTable(a!), (r) => asTable(by!).at(r, 0), num(way && first(way), 1) < 0), true)
plain('UNIQUE', 1, 1, ([a]) => {
  const t = asTable(a!)
  const seen = new Set<string>()
  const list: number[] = []
  for (let r = 0; r < t.rows; r++) {
    const k = JSON.stringify(Array.from({ length: t.columns }, (_, c) => ((v) => (typeof v === 'string' ? v.toLowerCase() : v instanceof Wrong ? v.code : v))(t.at(r, c))))
    if (!seen.has(k)) list.push(r)
    seen.add(k)
  }
  return build(list.length, t.columns, (r, c) => t.at(list[r]!, c))
}, true)
plain('SEQUENCE', 1, 4, (a) => {
  const [rows = 1, columns = 1, from = 1, step = 1] = a.map((v) => (first(v) === null ? undefined : num(first(v))))
  return rows * columns > 1e6 ? NUM : build(rows, columns, (r, c) => from + step * (r * columns + c))
})

// ---- Numbers

const math = (name: string, f: (x: number) => number) => each(name, 1, 1, (x) => finite(f(num(x))))
for (const n of ['abs', 'sign', 'exp', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh', 'sqrt'] as const) math(n.toUpperCase(), Math[n])
math('LN', (x) => (x > 0 ? Math.log(x) : NaN))
math('LOG10', (x) => (x > 0 ? Math.log10(x) : NaN))
math('RADIANS', (x) => (x * Math.PI) / 180)
math('DEGREES', (x) => (x * 180) / Math.PI)
math('INT', (x) => Math.floor(+x.toPrecision(15)))
math('EVEN', (x) => Math.sign(x) * Math.ceil(Math.abs(x) / 2) * 2)
math('ODD', (x) => (x === 0 ? 1 : Math.sign(x) * (Math.ceil((Math.abs(x) - 1) / 2) * 2 + 1)))
const factorial = (n: number) => {
  let p = 1
  for (let i = 2; i <= Math.trunc(n); i++) p *= i
  return n < 0 || n > 170 ? NaN : p
}
math('FACT', factorial)
plain('PI', 0, 0, () => Math.PI)
each('ATAN2', 2, 2, (x, y) => Math.atan2(num(y), num(x)))
each('LOG', 1, 2, (x, b) => (num(x) > 0 ? finite(b === undefined ? Math.log10(num(x)) : Math.log(num(x)) / Math.log(num(b))) : NUM))
export const power = (x: number, y: number): Value => (x === 0 && y < 0 ? DIV0 : x === 0 && y === 0 ? NUM : finite(x ** y))
each('POWER', 2, 2, (x, y) => power(num(x), num(y)))
each('MOD', 2, 2, (x, y) => {
  const [a, b] = [num(x), num(y)]
  if (!b) return DIV0
  const m = ((a % b) + b) % b
  // 0.3 is a multiple of 0.1, although the computer is a little off.
  return Math.abs(m - b) < 1e-12 * Math.abs(b) || Math.abs(m) < 1e-12 * Math.abs(b) ? 0 : m
})
each('QUOTIENT', 2, 2, (x, y) => (num(y) ? Math.trunc(num(x) / num(y)) : DIV0))
/** Rounds at a place left or right of the point. 1.005 counts as exactly that, although the computer holds a little less. */
const at = (x: number, places: number, f: (n: number) => number): number => {
  const p = Math.trunc(places)
  const [m, e = '0'] = String(+Math.abs(x).toPrecision(15)).split('e') as [string, string?]
  const [m2, e2 = '0'] = String(f(+`${m}e${+e + p}`)).split('e') as [string, string?]
  return Math.sign(x) * +`${m2}e${+e2 - p}`
}
each('ROUND', 2, 2, (x, p) => finite(at(num(x), num(p), Math.round)))
each('ROUNDUP', 2, 2, (x, p) => finite(at(num(x), num(p), Math.ceil)))
each('ROUNDDOWN', 2, 2, (x, p) => finite(at(num(x), num(p), Math.floor)))
each('TRUNC', 1, 2, (x, p) => finite(at(num(x), num(p), Math.floor)))
each('MROUND', 2, 2, (x, s) => (num(s) === 0 ? 0 : num(x) * num(s) < 0 ? NUM : at(num(x) / num(s), 0, Math.round) * num(s)))
const steps = (f: (n: number) => number) => (x: Value, s?: Value): Value => {
  const [a, b] = [num(x), num(s, Math.sign(num(x)) || 1)]
  if (a === 0 || b === 0) return b === 0 && a !== 0 && f === Math.floor ? DIV0 : 0
  if (a > 0 && b < 0) return NUM
  return f(+(a / b).toPrecision(15)) * b
}
each('CEILING', 1, 2, steps(Math.ceil))
each('FLOOR', 1, 2, steps(Math.floor))
each('CEILING.MATH CEILING.PRECISE ISO.CEILING', 1, 2, (x, s) => (num(s, 1) === 0 ? 0 : Math.ceil(+(num(x) / Math.abs(num(s, 1))).toPrecision(15)) * Math.abs(num(s, 1))))
each('FLOOR.MATH FLOOR.PRECISE', 1, 2, (x, s) => (num(s, 1) === 0 ? 0 : Math.floor(+(num(x) / Math.abs(num(s, 1))).toPrecision(15)) * Math.abs(num(s, 1))))
const over = (n: number, k: number): number => {
  ;[n, k] = [Math.trunc(n), Math.trunc(k)]
  if (n < 0 || k < 0 || k > n) return NaN
  let p = 1
  for (let i = 1; i <= k; i++) p = (p * (n - k + i)) / i
  return Math.round(p)
}
each('COMBIN', 2, 2, (n, k) => finite(over(num(n), num(k))))
each('PERMUT', 2, 2, (n, k) => finite(factorial(num(n)) / factorial(num(n) - num(k))))
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
plain('GCD', 1, MANY, (a) => numbers(a).map(Math.trunc).reduce(gcd, 0))
plain('LCM', 1, MANY, (a) => numbers(a).map(Math.trunc).reduce((x, y) => (x && y ? (x / gcd(x, y)) * y : 0), 1))
/** Area under the bell curve, after W. J. Cody's split, here by a series and a continued fraction. */
const bell = (z: number): number => {
  const x = Math.abs(z)
  if (x > 38) return z > 0 ? 1 : 0
  const d = Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI)
  let p: number
  if (x < 3) {
    let [term, s] = [x, x]
    for (let k = 1; Math.abs(term) > 1e-17; k++) s += term = (term * x * x) / (2 * k + 1)
    p = 0.5 - d * s
  } else {
    let f = 0
    for (let k = 60; k > 0; k--) f = k / (x + f)
    p = d / (x + f)
  }
  return z > 0 ? 1 - p : p
}
each('NORM.S.DIST', 2, 2, (z, all) => (bool(all) ? bell(num(z)) : Math.exp(-(num(z) ** 2) / 2) / Math.sqrt(2 * Math.PI)))
each('NORMSDIST', 1, 1, (z) => bell(num(z)))
each('NORM.DIST NORMDIST', 4, 4, (x, m, s, all) => {
  const z = (num(x) - num(m)) / num(s)
  return num(s) <= 0 ? NUM : bool(all) ? bell(z) : Math.exp(-(z ** 2) / 2) / Math.sqrt(2 * Math.PI) / num(s)
})

// ---- Text

each('LEN', 1, 1, (s) => str(s).length)
each('LEFT', 1, 2, (s, n) => (num(n, 1) < 0 ? VALUE : str(s).slice(0, num(n, 1))))
each('RIGHT', 1, 2, (s, n) => (num(n, 1) < 0 ? VALUE : num(n, 1) < 1 ? '' : str(s).slice(-Math.trunc(num(n, 1)))))
each('MID', 3, 3, (s, i, n) => (num(i) < 1 || num(n) < 0 ? VALUE : str(s).slice(Math.trunc(num(i)) - 1, Math.trunc(num(i)) - 1 + Math.trunc(num(n)))))
each('UPPER', 1, 1, (s) => str(s).toUpperCase())
each('LOWER', 1, 1, (s) => str(s).toLowerCase())
each('PROPER', 1, 1, (s) => str(s).toLowerCase().replace(/(^|[^\p{L}])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()))
each('TRIM', 1, 1, (s) => str(s).replace(/ +/g, ' ').replace(/^ | $/g, ''))
// biome-ignore lint: these signs are what the function is for
each('CLEAN', 1, 1, (s) => str(s).replace(/[\x00-\x1f]/g, ''))
each('CONCATENATE', 1, MANY, (...a) => a.map((s) => str(s)).join(''))
plain('CONCAT', 1, MANY, (a) => a.flatMap((v) => [...values(v)].map((s) => str(s))).join(''))
plain('TEXTJOIN', 3, MANY, ([by, skip, ...a]) => a.flatMap((v) => [...values(v)].map((s) => str(s))).filter((s) => s || !bool(first(skip!))).join(str(first(by!))))
each('SUBSTITUTE', 3, 4, (s, a, b, n) => {
  if (!str(a)) return str(s)
  const parts = str(s).split(str(a))
  if (n === undefined) return parts.join(str(b))
  const k = Math.trunc(num(n))
  return k < 1 ? VALUE : parts.length <= k ? str(s) : parts.slice(0, k).join(str(a)) + str(b) + parts.slice(k).join(str(a))
})
each('REPLACE', 4, 4, (s, i, n, t) => str(s).slice(0, num(i) - 1) + str(t) + str(s).slice(num(i) - 1 + num(n)))
each('FIND', 2, 3, (a, s, i) => str(s).indexOf(str(a), num(i, 1) - 1) + 1 || VALUE)
each('SEARCH', 2, 3, (a, s, i) => {
  const w = new RegExp(wild(str(a)).source.slice(1, -1), 'i')
  const k = str(s).slice(num(i, 1) - 1).search(w)
  return k < 0 ? VALUE : k + num(i, 1)
})
each('REPT', 2, 2, (s, n) => (num(n) < 0 || str(s).length * num(n) > 32767 ? VALUE : str(s).repeat(Math.trunc(num(n)))))
each('EXACT', 2, 2, (a, b) => str(a) === str(b))
each('CHAR UNICHAR', 1, 1, (n) => (num(n) < 1 ? VALUE : String.fromCodePoint(Math.trunc(num(n)))))
each('CODE UNICODE', 1, 1, (s) => str(s).codePointAt(0) ?? VALUE)
each('VALUE NUMBERVALUE', 1, 1, (s) => toNumber(s === '' ? 'x' : s))
each('TEXT', 2, 2, (v, code) => {
  if (typeof v === 'boolean') return str(v)
  const n = typeof v === 'string' ? readNumber(v) : num(v)
  if (n === undefined) return v
  const out = str(code) === '' ? '' : show(n, str(code))
  return out ?? new Wrong('#TEXT')
})
each('FIXED', 1, 3, (x, p, bare) => show(num(p, 2) < 0 ? at(num(x), num(p), Math.round) : num(x), `${bool(bare) ? '0' : '#,##0'}${num(p, 2) > 0 ? `.${'0'.repeat(num(p, 2))}` : ''}`) ?? VALUE)
each('DOLLAR', 1, 2, (x, p) => ((s) => (num(x) < 0 ? `($${s})` : `$${s}`))(Number(round(Math.abs(num(x)), num(p, 2))).toLocaleString('en', { minimumFractionDigits: num(p, 2), maximumFractionDigits: num(p, 2) })))

// ---- Days

const day = (v: Value | undefined) => {
  const n = num(v)
  if (n < 0) throw NUM
  return date(n)
}
each('DATE', 3, 3, (y, m, d) => ((n) => (n < 0 ? NUM : n))(serial(Math.trunc(num(y)) + (num(y) < 1900 ? 1900 : 0), Math.trunc(num(m)), Math.trunc(num(d)))))
each('YEAR', 1, 1, (v) => day(v).y)
each('MONTH', 1, 1, (v) => day(v).m)
each('DAY', 1, 1, (v) => day(v).d)
each('WEEKDAY', 1, 2, (v, k) => {
  const w = day(v).weekday
  const t = num(k, 1)
  if (t === 1) return w + 1
  if (t === 2) return ((w + 6) % 7) + 1
  if (t === 3) return (w + 6) % 7
  return t >= 11 && t <= 17 ? ((w - (t - 10) + 7) % 7) + 1 : NUM
})
const months = (v: Value, n: Value, end: boolean): Value => {
  const { y, m, d } = day(v)
  const to = m + Math.trunc(num(n)) + (end ? 1 : 0)
  const last = date(serial(y, to + (end ? 0 : 1), 0)).d
  return end ? serial(y, to, 0) : serial(y, to, Math.min(d, last))
}
each('EDATE', 2, 2, (v, n) => months(v, n, false))
each('EOMONTH', 2, 2, (v, n) => months(v, n, true))
each('DAYS', 2, 2, (a, b) => Math.trunc(num(a)) - Math.trunc(num(b)))
const days360 = (a: Value, b: Value, europe: boolean): number => {
  const [p, q] = [day(a), day(b)]
  let [d1, d2] = [p.d, q.d]
  if (europe) [d1, d2] = [Math.min(d1, 30), Math.min(d2, 30)]
  else {
    if (d1 === 31 || (p.m === 2 && date(num(a) + 1).m === 3)) d1 = 30
    if (d2 === 31 && d1 === 30) d2 = 30
  }
  return (q.y - p.y) * 360 + (q.m - p.m) * 30 + d2 - d1
}
each('DAYS360', 2, 3, (a, b, e) => days360(a, b, bool(e)))
const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
each('YEARFRAC', 2, 3, (a, b, k) => {
  let [x, y] = [Math.trunc(num(a)), Math.trunc(num(b))]
  if (x > y) [x, y] = [y, x]
  switch (num(k)) {
    case 0: {
      // From the end of one February to the end of another are whole years.
      const end = (n: number) => date(n).m === 2 && date(n + 1).m === 3
      return (days360(x, y, false) + (end(x) && end(y) ? 30 - date(y).d : 0)) / 360
    }
    case 2: return (y - x) / 360
    case 3: return (y - x) / 365
    case 4: return days360(x, y, true) / 360
    case 1: {
      const [p, q] = [date(x), date(y)]
      if (q.y - p.y <= 1 && (q.y === p.y || q.m < p.m || (q.m === p.m && q.d <= p.d))) {
        const long = q.y === p.y ? leap(p.y) : (leap(p.y) && x <= serial(p.y, 2, 29)) || (leap(q.y) && y >= serial(q.y, 2, 29))
        return (y - x) / (long ? 366 : 365)
      }
      return (y - x) / ((serial(q.y + 1, 1, 1) - serial(p.y, 1, 1)) / (q.y - p.y + 1))
    }
    default: return NUM
  }
})
each('DATEDIF', 3, 3, (a, b, unit) => {
  const [x, y] = [Math.trunc(num(a)), Math.trunc(num(b))]
  if (x > y) return NUM
  const [p, q] = [date(x), date(y)]
  const full = (q.y - p.y) * 12 + q.m - p.m - (q.d < p.d ? 1 : 0)
  switch (str(unit).toUpperCase()) {
    case 'D': return y - x
    case 'M': return full
    case 'Y': return Math.floor(full / 12)
    case 'YM': return full % 12
    case 'MD': return q.d >= p.d ? q.d - p.d : y - serial(q.y, q.m - 1, p.d)
    case 'YD': return y - serial(q.y - (q.m < p.m || (q.m === p.m && q.d < p.d) ? 1 : 0), p.m, p.d)
    default: return NUM
  }
})
each('WEEKNUM', 1, 2, (v, k) => {
  const t = num(k, 1)
  if (t === 21) return isoWeek(v)
  const start = t === 1 || t === 17 ? 0 : t === 2 || t === 11 ? 1 : t - 10
  const jan = serial(day(v).y, 1, 1)
  return Math.floor((Math.trunc(num(v)) - jan + ((date(jan).weekday - start + 7) % 7)) / 7) + 1
})
const isoWeek = (v: Value) => {
  const n = Math.trunc(num(v))
  const thursday = n - ((date(n).weekday + 6) % 7) + 3
  return Math.floor((thursday - serial(date(thursday).y, 1, 1)) / 7) + 1
}
each('ISOWEEKNUM', 1, 1, isoWeek)
const free = (a: Result | undefined) => new Set(a === undefined ? [] : [...values(a)].map((v) => (v === null ? VALUE : toNumber(v))).filter((v) => typeof v === 'number').map((v) => Math.trunc(v as number)))
const works = (n: number, off: Set<number>, weekend: boolean[]) => !weekend[(date(n).weekday + 6) % 7] && !off.has(n)
const weekends = (v: Result | undefined): boolean[] => {
  const x = (v === undefined ? 1 : first(v)) ?? 1
  if (typeof x === 'string') return [...x].map((c) => c === '1')
  const n = num(x)
  const on = n <= 7 ? [(n + 4) % 7, (n + 5) % 7] : [(n - 11 + 6) % 7]
  return Array.from({ length: 7 }, (_, i) => on.includes(i))
}
const workdays = (a: Result, b: Result, w: Result | undefined, off: Result | undefined, x: Asker): Value => {
  let [p, q] = [Math.trunc(num(x.single(a))), Math.trunc(num(x.single(b)))]
  const sign = p > q ? -1 : 1
  if (sign < 0) [p, q] = [q, p]
  if (q - p > 1e6) return NUM
  const [f, e] = [free(off), weekends(w)]
  let n = 0
  for (let d = p; d <= q; d++) if (works(d, f, e)) n++
  return sign * n
}
plain('NETWORKDAYS', 2, 3, ([a, b, off], x) => workdays(a!, b!, undefined, off, x))
plain('NETWORKDAYS.INTL', 2, 4, ([a, b, w, off], x) => workdays(a!, b!, w, off, x))
const ahead = (a: Result, n: Result, w: Result | undefined, off: Result | undefined, x: Asker): Value => {
  let d = Math.trunc(num(x.single(a)))
  let left = Math.trunc(num(x.single(n)))
  const [f, e] = [free(off), weekends(w)]
  if (Math.abs(left) > 1e5 || e.every(Boolean)) return NUM
  for (const step = Math.sign(left); left; ) if (works((d += step), f, e)) left -= step
  return d < 0 ? NUM : d
}
plain('WORKDAY', 2, 3, ([a, n, off], x) => ahead(a!, n!, undefined, off, x))
plain('WORKDAY.INTL', 2, 4, ([a, n, w, off], x) => ahead(a!, n!, w, off, x))
const seconds = (v: Value) => Math.round((num(v) - Math.floor(num(v))) * 86400) % 86400
each('HOUR', 1, 1, (v) => Math.floor(seconds(v) / 3600))
each('MINUTE', 1, 1, (v) => Math.floor(seconds(v) / 60) % 60)
each('SECOND', 1, 1, (v) => seconds(v) % 60)
each('TIME', 3, 3, (h, m, s) => ((num(h) * 3600 + num(m) * 60 + num(s)) / 86400) % 1)
each('DATEVALUE', 1, 1, (s) => ((n) => (n === undefined || n < 1 ? VALUE : Math.floor(n)))(readNumber(str(s))))
each('TIMEVALUE', 1, 1, (s) => ((n) => (n === undefined ? VALUE : n % 1))(readNumber(str(s))))

// ---- Money

/** What a row of equal payments is worth after n steps. */
const grown = (rate: number, n: number, pay: number, now: number, early: number) => (rate === 0 ? -(now + pay * n) : -(now * (1 + rate) ** n + (pay * (1 + rate * early) * ((1 + rate) ** n - 1)) / rate))
const payment = (rate: number, n: number, now: number, then: number, early: number) => (rate === 0 ? -(now + then) / n : (-(now * (1 + rate) ** n + then) * rate) / ((1 + rate * early) * ((1 + rate) ** n - 1)))
each('FV', 3, 5, (r, n, p, v, t) => finite(grown(num(r), num(n), num(p), num(v), num(t) ? 1 : 0)))
each('PMT', 3, 5, (r, n, v, f, t) => (num(n) === 0 ? NUM : finite(payment(num(r), num(n), num(v), num(f), num(t) ? 1 : 0))))
each('PV', 3, 5, (r, n, p, f, t) => {
  const [rate, k, pay, then, early] = [num(r), num(n), num(p), num(f), num(t) ? 1 : 0]
  return finite(rate === 0 ? -(then + pay * k) : -(then + (pay * (1 + rate * early) * ((1 + rate) ** k - 1)) / rate) / (1 + rate) ** k)
})
each('NPER', 3, 5, (r, p, v, f, t) => {
  const [rate, pay, now, then, early] = [num(r), num(p), num(v), num(f), num(t) ? 1 : 0]
  if (rate === 0) return pay ? -(now + then) / pay : NUM
  const a = pay * (1 + rate * early)
  return finite(Math.log((a - then * rate) / (a + now * rate)) / Math.log(1 + rate))
})
const interest = (r: Value, k: Value, n: Value, v: Value, f?: Value, t?: Value): number => {
  const [rate, per, count, now, then, early] = [num(r), num(k), num(n), num(v), num(f), num(t) ? 1 : 0]
  if (per < 1 || per > count) throw NUM
  const pay = payment(rate, count, now, then, early)
  if (early && per === 1) return 0
  const x = grown(rate, per - 1, pay, now, early) * rate
  return early ? x / (1 + rate) - 0 : x
}
each('IPMT', 4, 6, (r, k, n, v, f, t) => finite(interest(r, k, n, v, f, t)))
each('PPMT', 4, 6, (r, k, n, v, f, t) => finite(payment(num(r), num(n), num(v), num(f), num(t) ? 1 : 0) - interest(r, k, n, v, f, t)))
const cumulative = (principal: boolean) => (r: Value, n: Value, v: Value, a: Value, b: Value, t: Value): Value => {
  let s = 0
  for (let k = num(a); k <= num(b); k++) s += principal ? payment(num(r), num(n), num(v), 0, num(t)) - interest(r, k, n, v, 0, t) : interest(r, k, n, v, 0, t)
  return finite(s)
}
each('CUMIPMT', 6, 6, cumulative(false))
each('CUMPRINC', 6, 6, cumulative(true))
/** Newton's steps first, then halving, for a rate at which f becomes 0. */
function solve(f: (r: number) => number, guess: number): Value {
  let r = guess
  for (let i = 0; i < 60; i++) {
    const y = f(r)
    const slope = (f(r + 1e-6) - y) / 1e-6
    const next = r - y / slope
    if (!Number.isFinite(next) || next <= -1) break
    if (Math.abs(next - r) < 1e-12) return next
    r = next
  }
  let last: [number, number] | undefined
  for (const x of [-0.99, -0.9, -0.5, -0.2, -0.05, 0.0001, 0.05, 0.1, 0.2, 0.5, 1, 3, 10, 100]) {
    const y = f(x)
    if (last && Number.isFinite(y) && last[1] * y <= 0) {
      let [a, b] = [last[0], x]
      for (let i = 0; i < 200; i++) {
        const m = (a + b) / 2
        if (f(m) * last[1] > 0) a = m
        else b = m
      }
      return (a + b) / 2
    }
    if (Number.isFinite(y)) last = [x, y]
  }
  return NUM
}
each('RATE', 3, 6, (n, p, v, f, t, g) => solve((r) => num(v) * (1 + r) ** num(n) + (Math.abs(r) < 1e-12 ? num(p) * num(n) : (num(p) * (1 + r * (num(t) ? 1 : 0)) * ((1 + r) ** num(n) - 1)) / r) + num(f), num(g, 0.1)))
plain('NPV', 2, MANY, ([r, ...a]) => {
  const rate = num(first(r!))
  return finite(numbers(a).reduce((s, v, i) => s + v / (1 + rate) ** (i + 1), 0))
})
plain('IRR', 1, 2, ([a, g]) => {
  const n = numbers([a!])
  if (!n.some((x) => x > 0) || !n.some((x) => x < 0)) return NUM
  return solve((r) => n.reduce((s, v, i) => s + v / (1 + r) ** i, 0), num(g && first(g), 0.1))
})
plain('MIRR', 3, 3, ([a, f, r]) => {
  const n = numbers([a!])
  const [p, q] = [num(first(f!)), num(first(r!))]
  const gain = n.reduce((s, v, i) => s + (v > 0 ? v * (1 + q) ** (n.length - 1 - i) : 0), 0)
  const cost = n.reduce((s, v, i) => s + (v < 0 ? v / (1 + p) ** i : 0), 0)
  return gain && cost ? (gain / -cost) ** (1 / (n.length - 1)) - 1 : DIV0
})
const dated = (a: Result, d: Result) => {
  const p = pairs(a, d)
  const from = p[0]?.[1] ?? 0
  return (r: number) => p.reduce((s, [v, t]) => s + v / (1 + r) ** ((Math.trunc(t) - Math.trunc(from)) / 365), 0)
}
plain('XNPV', 3, 3, ([r, a, d]) => finite(dated(a!, d!)(num(first(r!)))))
plain('XIRR', 2, 3, ([a, d, g]) => {
  const n = numbers([a!])
  return n.some((x) => x > 0) && n.some((x) => x < 0) ? solve(dated(a!, d!), num(g && first(g), 0.1)) : NUM
})
each('SLN', 3, 3, (c, s, n) => (num(n) ? (num(c) - num(s)) / num(n) : DIV0))
each('SYD', 4, 4, (c, s, n, k) => ((num(c) - num(s)) * (num(n) - num(k) + 1) * 2) / (num(n) * (num(n) + 1)))
each('DDB', 4, 5, (c, s, n, k, f) => {
  let left = num(c)
  let out = 0
  for (let i = 1; i <= num(k); i++) left -= out = Math.max(0, Math.min((left * num(f, 2)) / num(n), left - num(s)))
  return out
})
each('EFFECT', 2, 2, (r, n) => (1 + num(r) / Math.trunc(num(n))) ** Math.trunc(num(n)) - 1)
each('NOMINAL', 2, 2, (r, n) => ((1 + num(r)) ** (1 / Math.trunc(num(n))) - 1) * Math.trunc(num(n)))
each('RRI', 3, 3, (n, a, b) => finite((num(b) / num(a)) ** (1 / num(n)) - 1))
