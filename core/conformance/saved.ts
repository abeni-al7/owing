// How many formulas of real workbooks give here what was saved with them?
//   node conformance/saved.ts file.xlsx ...       add -v to see the ones that do not

import { readFileSync } from 'node:fs'
import { check, merge, readWorkbook, toText, visit, cellName, type Value } from '../src/index.ts'

const args = process.argv.slice(2)
const loud = args.includes('-v')
const [all, same, unknown] = [{ n: 0 }, { n: 0 }, { n: 0 }]
const wrongBy = new Map<string, number>()
const unknownBy = new Map<string, number>()
const add = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1)
const say = (v: Value | undefined) => (v === undefined ? 'nothing' : JSON.stringify(String(toText(v))).slice(0, 60))
for (const file of args.filter((a) => a !== '-v')) {
  try {
    const data = readFileSync(file)
    const t = performance.now()
    const [a, b] = [await readWorkbook(data), await readWorkbook(data)]
    const texts = new Map(a.sheets.flatMap((s) => [...s.cells].map(([k, c]) => [`${s.name}!${k}`, c] as const)))
    const m = merge(a, b)
    const { doubts, formulas } = check(m)
    const ms = performance.now() - t
    all.n += formulas / 2
    const other = doubts.filter((d) => d.why === 'other')
    unknown.n += doubts.length - other.length
    same.n += formulas / 2 - doubts.length
    if (m.changes.length) console.log(`${file}: ${m.changes.length} changes between a file and itself`)
    for (const d of doubts) {
      if (d.why === 'unknown') add(unknownBy, d.text)
      else {
        const cell = texts.get(`${m.layers[d.spot.sheet]!.name}!${d.spot.r * 16384 + d.spot.c}`)
        const used = new Set<string>()
        if (cell?.f) visit(cell.f, (n) => n.t === 'call' && used.add(n.f))
        add(wrongBy, [...used].sort().join(' ') || 'signs only')
        if (loud) console.log(`${file.split('/').pop()} ${m.layers[d.spot.sheet]!.name}!${cellName(d.spot.r, d.spot.c)} =${cell?.text ?? '(shared)'}  saved ${say(d.saved)}, here ${say(d.here)}`)
      }
    }
    if (ms > 5000) console.log(`${file}: ${ms.toFixed(0)} ms`)
  } catch (e) {
    console.log(`${file.split('/').pop()}: ${e instanceof Error ? `${e.message} ${e.constructor.name === 'NotAWorkbook' ? '' : e.stack?.split('\n')[1]}` : e}`)
  }
}
const list = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, n]) => `${n} ${k}`).join('\n  ')
console.log(`${all.n} formulas, ${same.n} as saved (${((100 * same.n) / (all.n - unknown.n)).toFixed(2)}% of those that are followed), ${unknown.n} not followed, ${all.n - same.n - unknown.n} other`)
console.log(`other:\n  ${list(wrongBy)}\nnot followed:\n  ${list(unknownBy)}`)
