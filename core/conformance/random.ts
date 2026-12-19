// Random workbooks with random edits. Here the edits are known, so every mixture of them can be made as a workbook of its own
// and calculated from scratch. From those the right shares follow, without alignment or any other guess.
//   node conformance/random.ts [how many] [seed]

import { check, Explainer, key, merge, type Merged, type Share, type Value } from '../src/index.ts'
import { book, rows } from '../test/book.ts'

let seed = +(process.argv[3] ?? 1)
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
}
const int = (a: number, b: number) => a + Math.floor(random() * (b - a + 1))
const pick = <T>(l: readonly T[]): T => l[int(0, l.length - 1)]!

interface Order { id: number; item: string; region: string; amount: number; price: number; special?: string }
interface World { orders: Order[]; rates: Record<string, number>; tax: number; fee: number; formula: 'plain' | 'rounded'; summary: 'sumif' | 'sumproduct'; note: boolean }
type Edit = { name: string; make: (w: World) => void }

const REGIONS = ['North', 'South', 'East', 'West'] as const
const ITEMS = ['Desk', 'Lamp', 'Chair', 'Shelf', 'Table', 'Clock', 'Rug', 'Sofa']
const order = (id: number): Order => ({ id: 1000 + id, item: pick(ITEMS), region: pick(REGIONS), amount: int(1, 40), price: int(10, 900) / 10 })

function write(w: World) {
  const n = w.orders.length
  const line = (o: Order, i: number): Value[] => {
    const r = i + 2
    return [o.id, o.item, o.region, o.amount, o.price, o.special ?? (w.formula === 'plain' ? `=D${r}*E${r}` : `=ROUND(D${r}*E${r},0)`), `=F${r}*VLOOKUP(C${r},Rates!$A$2:$B$5,2,FALSE)`]
  }
  return book({
    Orders: rows([['No', 'Item', 'Region', 'Amount', 'Price', 'Sales', 'Commission'], ...w.orders.map(line), ['Total', null, null, `=SUM(D2:D${n + 1})`, null, `=SUM(F2:F${n + 1})`, `=SUM(G2:G${n + 1})`]]),
    Rates: rows([['Region', 'Rate'], ...REGIONS.map((r) => [r, w.rates[r]!]), [null, null], ['Tax', w.tax], ['Fee', w.fee]]),
    Summary: rows([
      ...(w.note ? [['Checked in March']] : []), ['Region', 'Sales', 'Share'],
      ...REGIONS.map((r, i) => {
        const y = i + 2 + (w.note ? 1 : 0)
        return [r, w.summary === 'sumif' ? `=SUMIF(Orders!C2:C${n + 1},A${y},Orders!F2:F${n + 1})` : `=SUMPRODUCT((Orders!C2:C${n + 1}=A${y})*Orders!F2:F${n + 1})`, `=B${y}/B${6 + (w.note ? 1 : 0)}`]
      }),
      ['All', `=SUM(B${2 + (w.note ? 1 : 0)}:B${5 + (w.note ? 1 : 0)})`],
      ['Profit', `=(B${6 + (w.note ? 1 : 0)}-Orders!G${n + 2}-Rates!B8)*(1-Rates!B7)`],
    ]),
  })
}

function edits(w: World, many: number): Edit[] {
  const out: Edit[] = []
  const used = new Set<string>()
  while (out.length < many) {
    const o = pick(w.orders)
    const kind = pick(['price', 'amount', 'rate', 'tax', 'fee', 'insert', 'append', 'remove', 'typed', 'formula', 'note', 'region'] as const)
    const what = ['price', 'amount', 'remove', 'typed', 'region'].includes(kind) ? `order ${o.id}` : kind === 'insert' ? `insert ${o.id}` : kind
    if (used.has(what)) continue
    // A new row or a typed number that meets a formula changed everywhere: from the files nobody can tell which came first.
    const has = (...k: string[]) => out.some((e) => k.includes(e.name.split(' ')[0]!))
    if (kind === 'formula' && has('insert', 'append', 'typed', 'remove')) continue
    if (['insert', 'append', 'typed', 'remove'].includes(kind) && has('formula')) continue
    used.add(what)
    const find = (w: World) => w.orders.findIndex((x) => x.id === o.id)
    const fresh = { ...order(500 + out.length) }
    const v = int(1, 900) / 10
    const region = pick(REGIONS)
    const make: Record<typeof kind, (w: World) => void> = {
      price: (w) => void (w.orders[find(w)] = { ...w.orders[find(w)]!, price: v + 0.05 }),
      amount: (w) => void (w.orders[find(w)] = { ...w.orders[find(w)]!, amount: 41 + Math.floor(v) }),
      region: (w) => void (w.orders[find(w)] = { ...w.orders[find(w)]!, region: region === o.region ? REGIONS[(REGIONS.indexOf(region) + 1) % 4]! : region }),
      typed: (w) => void (w.orders[find(w)] = { ...w.orders[find(w)]!, special: v as unknown as string }),
      rate: (w) => void (w.rates = { ...w.rates, [region]: v / 1000 + 0.2 }),
      tax: (w) => void (w.tax = 0.5 + v / 1000),
      fee: (w) => void (w.fee = v + 100),
      insert: (w) => void w.orders.splice(Math.max(0, find(w)), 0, fresh),
      append: (w) => void w.orders.push(fresh),
      remove: (w) => void w.orders.splice(find(w), 1),
      formula: (w) => void (w.formula = 'rounded'),
      note: (w) => void (w.note = true),
    }
    // An order that another one is put in front of has to stay.
    if (kind === 'insert') used.add(`order ${o.id}`)
    out.push({ name: `${kind} ${what}`, make: make[kind] })
  }
  return out
}

const total = { worlds: 0, changes: 0, edits: 0, checks: 0, wrongSum: 0, wrongEnds: 0, wrongShare: 0, compared: 0, grouped: 0, extra: 0 }
const many = +(process.argv[2] ?? 200)
const start = performance.now()
for (let k = 0; k < many; k++) {
  const w: World = { orders: Array.from({ length: int(3, 25) }, (_, i) => order(i)), rates: Object.fromEntries(REGIONS.map((r) => [r, int(1, 20) / 100])), tax: int(10, 30) / 100, fee: int(5, 90), formula: 'plain', summary: pick(['sumif', 'sumproduct']), note: false }
  const list = edits(w, int(1, 5))
  const at = (bits: number): World => {
    const c: World = { ...w, orders: w.orders.map((o) => ({ ...o })), rates: { ...w.rates } }
    // Rows are taken out last, so that the others are still found.
    list.forEach((e, i) => (bits >> i) & 1 && !e.name.startsWith('remove') && e.make(c))
    list.forEach((e, i) => (bits >> i) & 1 && e.name.startsWith('remove') && e.make(c))
    return c
  }
  const full = (1 << list.length) - 1
  const profit = (w: World): number => {
    const b = write(w)
    const x = new Explainer(...(((m) => [m, check(m).engine] as const)(merge(b, write(w)))))
    const s = x.book.layers[2]!.spots.get(key(w.note ? 7 : 6, 1))!
    return x.ends(s).now as number
  }
  const m: Merged = merge(write(w), write(at(full)))
  const x = new Explainer(m, check(m).engine)
  const target = [...m.layers[2]!.spots.values()].find((s) => s.c === 1 && s.old?.text?.startsWith('(B'))
  total.worlds++
  total.edits += list.length
  total.changes += m.changes.filter((c) => c.kind !== 'cell' || !(m.layers[c.sheet]!.spots.get(key(c.r, c.c))!.old?.f && list.some((e) => e.name.startsWith('formula')))).length
  const tell = (what: string) => console.log(`${what} in ${k} (seed ${process.argv[3] ?? 1}): ${list.map((e) => e.name).join(', ')}`)
  if (!target?.now) {
    total.extra++
    tell('target lost')
    continue
  }
  const v = Array.from({ length: full + 1 }, (_, b) => profit(at(b)))
  const e = x.explain(target)
  const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b))
  total.checks++
  if (!near(e.old as number, v[0]!) || !near(e.now as number, v[full]!)) {
    total.wrongEnds++
    tell(`ends ${e.old} ${e.now}, should be ${v[0]} ${v[full]}`)
    continue
  }
  if (!near(e.shares.reduce((s, c) => s + c.amount, 0), v[full]! - v[0]!)) {
    total.wrongSum++
    tell('shares do not add up')
  }
  // Shapley from the workbooks themselves.
  const right = list.map((_, i) => {
    let s = 0
    const f = (n: number): number => (n < 2 ? 1 : n * f(n - 1))
    for (let b = 0; b <= full; b++) {
      if ((b >> i) & 1) continue
      const size = [...b.toString(2)].filter((c) => c === '1').length
      s += ((f(size) * f(list.length - size - 1)) / f(list.length)) * (v[b | (1 << i)]! - v[b]!)
    }
    return s
  }).filter((a) => Math.abs(a) > 1e-6)
  const mine = e.shares.map((s: Share) => s.amount).filter((a) => Math.abs(a) > 1e-6)
  const twice = (k: string) => list.filter((e) => e.name.startsWith(k)).length > 1
  if (mine.length < right.length && (twice('remove') || twice('typed') || twice('insert') || (twice('') && list.some((e) => e.name.startsWith('append'))))) {
    total.grouped++
    continue
  }
  if (mine.length !== right.length) {
    total.extra++
    tell(`${mine.length} causes instead of ${right.length}`)
    continue
  }
  total.compared++
  const [a, b] = [[...mine].sort((p, q) => p - q), [...right].sort((p, q) => p - q)]
  if (!a.every((y, i) => near(y, b[i]!))) {
    total.wrongShare++
    tell(`shares ${a.map((y) => y.toFixed(3))} should be ${b.map((y) => y.toFixed(3))}`)
  }
}
console.log(JSON.stringify(total), `${((performance.now() - start) / 1000).toFixed(1)} s`)
