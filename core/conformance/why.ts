// Explains a number on the command line:  node conformance/why.ts old.xlsx new.xlsx [Sheet!B7]

import { readFileSync } from 'node:fs'
import { address, check, columnLabel, Explainer, merge, readWorkbook, results, rowLabel, toText } from '../src/index.ts'

const [a, b, at] = process.argv.slice(2)
let t = performance.now()
const lap = (s: string) => {
  console.log(`  ${s} ${(performance.now() - t).toFixed(0)} ms`)
  t = performance.now()
}
const m = merge(await readWorkbook(readFileSync(a!)), await readWorkbook(readFileSync(b!)))
lap('read and laid over each other')
const { engine, doubts, formulas } = check(m)
lap(`${formulas} formulas checked, ${doubts.length} doubts, ${m.changes.length} changes`)
const x = new Explainer(m, engine)
const all = results(x)
lap(`${all.length} results changed`)
const name = (s: { sheet: number; r: number; c: number }) => `${m.layers[s.sheet]!.name}!${address(m, s)} (${rowLabel(m.layers[s.sheet]!, s.r, s.c) ?? ''}, ${columnLabel(m.layers[s.sheet]!, s.r, s.c) ?? ''})`
const ends = all.filter((r) => r.end)
console.log(ends.slice(0, 12).map((r) => `${name(r.spot)} ${toText(r.old)} > ${toText(r.now)}`).join('\n'))
const target = at ? all.find((r) => name(r.spot).startsWith(`${at} `))! : ends[0]!
t = performance.now()
const e = x.explain(target.spot)
lap(`${e.method}, ${e.runs} runs, ${e.together} together`)
console.log(`\n${name(target.spot)}: ${toText(e.old)} > ${toText(e.now)}`)
for (const s of e.shares) {
  const c = m.changes[s.changes[0]!]!
  const spot = 'r' in c ? c : 'at' in c ? { sheet: c.sheet, r: c.kind === 'row' ? c.at : 0, c: c.kind === 'row' ? 1 : c.at } : undefined
  console.log(`  ${s.amount.toFixed(2).padStart(12)}  ${s.kind} x${s.changes.length} ${spot ? name(spot) : ''}`)
}
console.log(`  idle: ${e.idle.length}`)
