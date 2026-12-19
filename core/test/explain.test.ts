import { describe, expect, it } from 'vitest'
import { check, Explainer, key, merge, results, address, type Merged, type Explanation, type Workbook } from '../src/index.ts'
import { book, rows } from './book.ts'

const open = (a: Workbook, b: Workbook) => {
  const m = merge(a, b)
  const { engine, doubts } = check(m)
  return { m, x: new Explainer(m, engine), doubts }
}
const why = (a: Workbook, b: Workbook, sheet: number, r: number, c: number) => {
  const { m, x } = open(a, b)
  return { m, e: x.explain(m.layers[sheet]!.spots.get(key(r, c))!) }
}
const brief = (m: Merged, e: Explanation) =>
  e.shares.map((s) => {
    const c = m.changes[s.changes[0]!]!
    return `${s.kind} ${'r' in c ? address(m, c) : 'at' in c ? c.at + 1 : ''}${s.changes.length > 1 ? ` x${s.changes.length}` : ''}: ${+s.amount.toFixed(6)}`
  })

describe('splitting a difference', () => {
  it('shares out what two changes do together', () => {
    const b = (p: number, q: number) => book({ S: { A1: 'Price', B1: p, A2: 'Amount', B2: q, A3: 'Sales', B3: '=B1*B2' } })
    const { m, e } = why(b(10, 100), b(12, 90), 0, 2, 1)
    expect([e.old, e.now, e.method]).toEqual([1000, 1080, 'exact'])
    // 2 x 95 and -10 x 11
    expect(brief(m, e)).toEqual(['value B1: 190', 'value B2: -110'])
  })

  it('adds up what does not depend on each other', () => {
    const b = (x: number, y: number, z: number) => book({ S: { B1: x, B2: y, B3: z, B4: '=SUM(B1:B3)' } })
    const { m, e } = why(b(1, 2, 3), b(5, 2, 1), 0, 3, 1)
    expect(e.method).toBe('sum')
    expect(brief(m, e)).toEqual(['value B1: 4', 'value B3: -2'])
  })

  it('sees an inserted row as that row, not as changes in all rows below it', () => {
    const a = book({ S: rows([['Item', 'Cost'], ['Desk', 100], ['Lamp', 20], ['Chair', 50], ['Total', '=SUM(B2:B4)'], ['With tax', '=B5*1.1']]) })
    const b = book({ S: rows([['Item', 'Cost'], ['Desk', 100], ['Shelf', 70], ['Lamp', 20], ['Chair', 50], ['Total', '=SUM(B2:B5)'], ['With tax', '=B6*1.1']]) })
    const { m, e } = why(a, b, 0, 6, 1)
    expect(m.changes).toHaveLength(1)
    expect(brief(m, e)).toEqual(['added 3: 77'])
  })

  it('sees a row added at the end of a range, and one taken away', () => {
    const a = book({ S: rows([['Item', 'Cost'], ['Desk', 100], ['Lamp', 20], ['Chair', 50], ['Total', '=SUM(B2:B4)']]) })
    const b = book({ S: rows([['Item', 'Cost'], ['Lamp', 20], ['Chair', 50], ['Shelf', 70], ['Total', '=SUM(B2:B4)']]) })
    const { m, e } = why(a, b, 0, 5, 1)
    expect(brief(m, e)).toEqual(['removed 2: -100', 'added 5: 70'])
  })

  it('keeps places right for INDEX while a row is not there yet', () => {
    const a = book({ S: rows([['a', 1], ['b', 2], ['c', 3], [null, '=INDEX(B1:B3,2)*10']]) })
    const b = book({ S: rows([['new', 9], ['a', 1], ['b', 2], ['c', 3], [null, '=INDEX(B1:B4,2)*10']]) })
    const { e } = why(a, b, 0, 4, 1)
    expect([e.old, e.now]).toEqual([20, 10])
  })

  it('notices a number typed over a formula', () => {
    const b = (v: string | number) => book({ S: rows([['Jan', 10, '=B1*2'], ['Feb', 20, v], ['Mar', 30, '=B3*2'], ['Sum', null, '=SUM(C1:C3)']]) })
    const { m, e } = why(b('=B2*2'), b(45), 0, 3, 2)
    expect(brief(m, e)).toEqual(['typed-over C2: 5'])
  })

  it('counts a formula that was changed and copied down once', () => {
    const b = (f: string) => book({ S: rows([...Array.from({ length: 20 }, (_, i) => [`r${i}`, i, `=B${i + 1}*${f}`]), [null, null, '=SUM(C1:C20)']]) })
    const { m, e } = why(b('2'), b('3'), 0, 20, 2)
    expect(brief(m, e)).toEqual(['formula C1 x20: 190'])
  })

  it('follows names and other sheets', () => {
    const a = book({ In: { A1: 'Rate', B1: 0.1 }, Out: { B1: '=1000*Rate' } }, { Rate: 'In!$B$1' })
    const b = book({ In: { A1: 'Rate', B1: 0.12 }, Out: { B1: '=1000*Rate' } }, { Rate: 'In!$B$1' })
    const { m, e } = why(a, b, 1, 0, 1)
    expect(brief(m, e)).toEqual(['value B1: 20'])
  })

  it('shows what makes a number an error', () => {
    const b = (d: number, other: number) => book({ S: { A1: 8, B1: d, C1: other, D1: '=A1/B1+C1' } })
    const { m, e } = why(b(2, 1), b(0, 5), 0, 0, 3)
    expect(e.method).toBe('broken')
    expect(brief(m, e).map((s) => s.split(':')[0])).toContain('value B1')
  })

  it('does not call itself too deep in a long chain', () => {
    const b = (v: number) => book({ S: rows([[v], ...Array.from({ length: 20_000 }, (_, i) => [`=A${i + 1}+1`])]) })
    const { m, e } = why(b(1), b(4), 0, 20_000, 0)
    expect([e.old, e.now]).toEqual([20_001, 20_004])
    expect(brief(m, e)).toEqual(['value A1: 3'])
  })

  it('uses the saved value of a formula it cannot follow, and says so', () => {
    const b = (saved: number) => {
      const w = book({ S: { A1: '=CUBEVALUE("x")', B1: '=A1*2' } })
      w.sheets[0]!.cells.get(0)!.v = saved
      return w
    }
    const { m, e } = why(b(5), b(8), 0, 0, 1)
    expect(brief(m, e)).toEqual(['saved A1: 6'])
    expect(e.unfollowed).toHaveLength(1)
  })

  it('lists the final results first', () => {
    const b = (v: number) => book({ S: { A1: v, B1: '=A1+1', C1: '=B1+1', D1: '=5+1' } })
    const { m, x } = open(b(1), b(2))
    expect(results(x).map((r) => address(m, r.spot))).toEqual(['C1', 'B1'])
  })
})
