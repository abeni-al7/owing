import { describe, expect, it } from 'vitest'
import { check, Explainer, key, merge } from '@owing/core'
import { book, rows } from '../../core/test/book.ts'
import { describe as words, difference, letter } from '../src/lib/words.ts'

describe('differences', () => {
  it('keep the format of the number, and a sign', () => {
    expect(difference(-16077.05, '#,##0')).toBe('\u221216,077')
    expect(difference(12.5, '$#,##0.00;($#,##0.00)')).toBe('+$12.50')
    expect(difference(0.0192, '0.0%')).toBe('+1.92 points')
  })
  it('are never rounded to nothing', () => {
    expect(difference(0.0123, '#,##0')).toBe('+0.012')
    expect(difference(-0.00001, '0%')).toBe('\u22120.0010 points')
  })
})

describe('causes in words', () => {
  const w = (a: ReturnType<typeof book>, b: ReturnType<typeof book>, r: number, c: number) => {
    const m = merge(a, b)
    const e = new Explainer(m, check(m).engine).explain(m.layers[0]!.spots.get(key(r, c))!)
    return e.shares.map((s) => words(m, s))
  }
  it('names a row that was added and a number typed over a formula', () => {
    const a = book({ Costs: rows([['Item', 'Net', 'Gross'], ['Desk', 100, '=B2*1.2'], ['Lamp', 20, '=B3*1.2'], ['Sum', null, '=SUM(C2:C3)']]) })
    const b = book({ Costs: rows([['Item', 'Net', 'Gross'], ['Desk', 100, '=B2*1.2'], ['Shelf', 50, '=B3*1.2'], ['Lamp', 20, 30], ['Sum', null, '=SUM(C2:C4)']]) })
    const [one, two] = w(a, b, 4, 2)
    expect(one).toMatchObject({ title: 'Shelf: row added', place: 'Costs, row 3' })
    expect(two).toMatchObject({ kind: 'typed-over', title: 'Lamp, Gross', from: '=B3*1.2', to: '30' })
  })
  it('writes formulas that were copied down, which the file does not repeat', () => {
    const b = (f: string) => {
      const x = book({ S: rows([['a', 2, `=B1*${f}`], ['Sum', null, '=SUM(C1:C1)+MAX(1,2)-(3-1)']]) })
      delete x.sheets[0]!.cells.get(key(0, 2))!.text
      return x
    }
    expect(w(b('2'), b('(3+B1)'), 1, 2)[0]).toMatchObject({ from: '=B1*2', to: '=B1*(3+B1)' })
  })
  it('makes a text for a mail', () => {
    const text = letter({ cell: { id: '', sheet: 'S', at: 'B3', label: 'Sales' }, old: '10', now: '12', by: '+2', from: 10, to: 12, causes: [{ id: 0, kind: 'value', title: 'Price', place: 'S!B1', from: '5', to: '6', amount: 2, text: '+2', alone: '', count: 1, path: [] }] }, { old: 'a.xlsx', now: 'b.xlsx' })
    expect(text).toContain('+2  Price: 5 to 6 (S!B1)')
  })
})
