import { column, key, parse, type Sheet, type Value, type Workbook } from '../src/index.ts'

export type Plain = Record<string, Record<string, Value>>

/** A workbook from what one would type: { Sheet1: { A1: 'Price', B1: 5, C1: '=B1*2' } } */
export function book(sheets: Plain, names: Record<string, string> = {}): Workbook {
  return {
    formats: ['General'], from1904: false,
    names: new Map(Object.entries(names).map(([n, text]) => [n.toLowerCase(), { name: n, text, f: parse(text) }])),
    sheets: Object.entries(sheets).map(([name, cells], i): Sheet => {
      const s: Sheet = { name, id: String(i + 1), hidden: false, cells: new Map(), rows: 0, columns: 0 }
      for (const [a, v] of Object.entries(cells)) {
        const m = /^([A-Z]+)(\d+)$/.exec(a)!
        const [r, c] = [+m[2]! - 1, column(m[1]!)]
        s.rows = Math.max(s.rows, r + 1)
        s.columns = Math.max(s.columns, c + 1)
        s.cells.set(key(r, c), typeof v === 'string' && v[0] === '=' ? { v: undefined, text: v.slice(1), f: parse(v), s: 0 } : { v, s: 0 })
      }
      return s
    }),
  }
}
/** The same from rows of values. */
export const rows = (list: Value[][]): Record<string, Value> => Object.fromEntries(list.flatMap((r, i) => r.map((v, j) => [`${String.fromCharCode(65 + j)}${i + 1}`, v] as const).filter(([, v]) => v !== null)))
