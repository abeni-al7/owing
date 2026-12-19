// Before anything is explained: does every formula give here what Excel saved?

import { Engine } from './engine.ts'
import { differs, number, type Merged, type Side, type Spot } from './merge.ts'
import { alike, isTable, Wrong, type Value } from './values.ts'

export interface Doubt {
  spot: Spot
  /** `unknown`: not a formula that can be followed. `other`: calculated, but with another result than the saved one. */
  why: 'unknown' | 'other' | 'circle'
  text: string
  saved?: Value
  here?: Value
}

/**
 * Calculates each formula from the saved values of the cells it reads, and compares. A formula that fails is not followed:
 * its saved value is used, and if that changed, the cell counts as a cause of its own.
 */
export function check(book: Merged): { engine: Engine; doubts: Doubt[]; formulas: number } {
  const engine = new Engine(book)
  const doubts: Doubt[] = []
  const formulas = new Set<Spot>()
  const bad = new Map<Spot, Doubt>()
  for (const side of ['old', 'now'] as Side[]) {
    engine.saved = side
    engine.set(() => side === 'now')
    for (const l of book.layers)
      for (const s of l.spots.values()) {
        const c = s[side]
        if (!c || (!c.f && !c.opaque)) continue
        formulas.add(s)
        if (c.opaque) {
          bad.set(s, { spot: s, why: 'unknown', text: c.opaque })
          continue
        }
        if (c.v === undefined) continue
        const r = engine.calculate(c.f!, s, !!c.fills)
        let here = isTable(r) ? r.at(0, 0) : r
        // LibreOffice saves TRUE as 1.
        if (typeof here === 'boolean' && typeof c.v === 'number') here = Number(here)
        // That it fails is the same, whatever the programs call it.
        if (here instanceof Wrong && c.v instanceof Wrong) continue
        if (!alike(here, c.v, 1e-8)) bad.set(s, { spot: s, why: 'other', text: 'the saved value is not what the formula gives here', saved: c.v, here })
      }
  }
  engine.saved = undefined
  const fix = (s: Spot, d: Doubt) => {
    doubts.push(d)
    for (const side of ['old', 'now'] as const) {
      const c = s[side]
      if (c?.f) {
        c.opaque ??= d.text
        delete c.f
      }
    }
    const l = book.layers[s.sheet]!
    if (s.change < 0 && differs(l, s)) number(book, s)
  }
  for (const [s, d] of bad) fix(s, d)
  return { engine: bad.size ? new Engine(book) : engine, doubts, formulas: formulas.size }
}
