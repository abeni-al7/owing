// What a cell can hold, and how Excel turns one kind of value into another.

export class Wrong {
  readonly code: string
  constructor(code: string) {
    this.code = code
  }
  toString(): string {
    return this.code
  }
}
export const NA = new Wrong('#N/A')
export const VALUE = new Wrong('#VALUE!')
export const REF = new Wrong('#REF!')
export const DIV0 = new Wrong('#DIV/0!')
export const NUM = new Wrong('#NUM!')
export const NAME = new Wrong('#NAME?')
export const NULL = new Wrong('#NULL!')
const ALL = [NA, VALUE, REF, DIV0, NUM, NAME, NULL]
export const wrong = (code: string): Wrong => ALL.find((e) => e.code === code) ?? new Wrong(code)

/** null is an empty cell. */
export type Value = number | string | boolean | null | Wrong

/** Values in rows and columns: a range of cells, or what a formula worked out. */
export interface Table {
  rows: number
  columns: number
  at(r: number, c: number): Value
  /** Set if these are cells, and not just values. Some functions count text in cells differently. */
  cells?: { sheet: number; r: number; c: number }
}
export type Result = Value | Table
export const isTable = (v: unknown): v is Table => typeof v === 'object' && v !== null && 'at' in v

export const table = (rows: number, columns: number, values: Value[]): Table => ({ rows, columns, at: (r, c) => (r < rows && c < columns ? values[r * columns + c]! : NA) })
export const build = (rows: number, columns: number, f: (r: number, c: number) => Value): Table => {
  const values = new Array<Value>(rows * columns)
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) values[r * columns + c] = f(r, c)
  return table(rows, columns, values)
}

const DAY = 86_400_000
/** Days since the last day of 1899. Excel believes that 29 February 1900 existed, which shifts the days before it. */
export function serial(y: number, m: number, d: number): number {
  const days = Math.round((Date.UTC(2000, m - 1, d) - Date.UTC(2000, 0, 1)) / DAY)
  const t = new Date(Date.UTC(2000, 0, 1))
  t.setUTCFullYear(y, m - 1, d)
  const n = Math.round((t.getTime() - Date.UTC(1899, 11, 30)) / DAY)
  return Number.isNaN(n) ? days : n <= 60 ? n - 1 : n
}
export function date(n: number): { y: number; m: number; d: number; weekday: number } {
  const day = Math.floor(n)
  if (day === 60) return { y: 1900, m: 2, d: 29, weekday: 3 }
  const t = new Date(Date.UTC(1899, 11, 30) + (day < 60 ? day + 1 : day) * DAY)
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), weekday: (((day - 1) % 7) + 7) % 7 }
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/** Text that looks like a number counts as one in sums with + and *, as it does in Excel. */
export function readNumber(text: string): number | undefined {
  let s = text.trim()
  if (!s) return undefined
  let sign = 1
  if (/^\(.*\)$/.test(s)) [s, sign] = [s.slice(1, -1), -1]
  const percent = s.endsWith('%')
  if (percent) s = s.slice(0, -1).trim()
  s = s.replace(/^([+-]?)\s*[$€£]\s*/, '$1')
  if (/^[+-]?(\d{1,3}(,\d{3})+|\d+)?(\.\d*)?(e[+-]?\d+)?$/i.test(s) && /\d/.test(s)) return (sign * +s.replaceAll(',', '')) / (percent ? 100 : 1)
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s)
  if (m) return +m[2]! <= 12 && +m[3]! <= 31 ? serial(+m[1]!, +m[2]!, +m[3]!) + (+(m[4] ?? 0) * 3600 + +(m[5] ?? 0) * 60 + +(m[6] ?? 0)) / 86400 : undefined
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s)
  if (m) return +m[1]! <= 12 && +m[2]! <= 31 ? serial(+m[3]!, +m[1]!, +m[2]!) : undefined
  m = /^(\d{1,2})[- ]([a-z]{3})[a-z]*[- ](\d{4})$/i.exec(s)
  if (m && MONTHS.includes(m[2]!.toLowerCase())) return serial(+m[3]!, MONTHS.indexOf(m[2]!.toLowerCase()) + 1, +m[1]!)
  m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]m)?$/i.exec(s)
  if (m) return (((+m[1]! % (m[4] ? 12 : 99)) + (/p/i.test(m[4] ?? '') ? 12 : 0)) * 3600 + +m[2]! * 60 + +(m[3] ?? 0)) / 86400
  return undefined
}

export function toNumber(v: Value): number | Wrong {
  if (typeof v === 'number') return v
  if (v === null) return 0
  if (typeof v === 'boolean') return v ? 1 : 0
  if (typeof v === 'string') return readNumber(v) ?? VALUE
  return v
}

/** As a cell with the format "General" shows it: up to 15 digits. */
export function toText(v: Value): string | Wrong {
  if (typeof v === 'string') return v
  if (v === null) return ''
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'
  if (v instanceof Wrong) return v
  if (Object.is(v, -0)) return '0'
  const s = String(+v.toPrecision(15))
  const m = /^(-?)(\d)(?:\.(\d+))?e([+-])(\d+)$/.exec(s)
  if (!m) return s
  const power = +(m[4]! + m[5]!)
  if (power > 0 && power < 21) return BigInt(Math.round(v)).toString()
  return `${m[1]}${m[2]}${m[3] ? `.${m[3]}` : ''}E${m[4]}${m[5]!.padStart(2, '0')}`
}

export function toBool(v: Value): boolean | Wrong {
  if (typeof v === 'boolean') return v
  if (v === null) return false
  if (typeof v === 'number') return v !== 0
  if (typeof v === 'string') return /^true$/i.test(v) ? true : /^false$/i.test(v) ? false : VALUE
  return v
}

/** Numbers come before text, text before TRUE and FALSE. Capitals make no difference. */
export function compare(a: Value, b: Value): number {
  if (a === null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0
  if (b === null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0
  const kind = (v: Value) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2)
  if (kind(a) !== kind(b)) return kind(a) - kind(b)
  if (typeof a === 'number') return Math.abs(a - (b as number)) <= Math.abs(a) * 4e-16 ? 0 : a - (b as number)
  if (typeof a === 'string') {
    const [x, y] = [a.toLowerCase(), (b as string).toLowerCase()]
    return x === y ? 0 : x < y ? -1 : 1
  }
  return Number(a) - Number(b)
}

/** Are two results the same, apart from the last digits that a computer rounds differently? */
export function alike(a: Value, b: Value, part = 1e-9): boolean {
  if (typeof a === 'number' && typeof b === 'number') return a === b || Math.abs(a - b) <= part * Math.max(Math.abs(a), Math.abs(b)) || (Math.abs(a) < 1e-9 && Math.abs(b) < 1e-9)
  if (a instanceof Wrong && b instanceof Wrong) return a.code === b.code
  if ((a === null || a === '') && (b === null || b === '')) return true
  return a === b
}
