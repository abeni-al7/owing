// Why is this number another one now? Splits the difference between the old and the new value of a cell among the causes.

import { causes, type Cause } from './causes.ts'
import { Engine } from './engine.ts'
import { visit, type Node, type Ref } from './formula.ts'
import type { Content, Merged, Spot } from './merge.ts'
import { Wrong, type Value } from './values.ts'
import { key } from './workbook.ts'

export interface Share extends Cause {
  amount: number
  /** What it does if nothing else had changed, and what is missing if only it had not. Not a number if the result breaks then. */
  alone: number
  last: number
  /** From the first cell of the cause to the explained one. */
  path: Spot[]
}
export interface Explanation {
  target: Spot
  old: Value
  now: Value
  shares: Share[]
  /** Causes that lie on the way but make no difference. */
  idle: Cause[]
  /** `sum`: the effects simply add up. `exact`: shared out over every order. `sampled`: over many orders drawn at random. */
  method: 'sum' | 'exact' | 'sampled' | 'broken'
  /** The largest mistake to expect from drawing at random. */
  error: number
  /** How many causes act together, so that their effect depends on the others. */
  together: number
  /** Cells on the way whose formula was not followed. */
  unfollowed: Spot[]
  /** How many times the workbook was calculated. */
  runs: number
}

interface Reach {
  /** Cells and ranges, each after everything it reads. */
  order: (Spot | Range)[]
  changes: Set<number>
  parent: Map<Spot, Spot>
}
interface Range {
  spots: Spot[]
  changes: number[]
}
const isSpot = (x: Spot | Range): x is Spot => 'stamp' in x
/** Their result depends on where a cell lies, or they choose by themselves which cells they read. */
const ROVING = new Set(['OFFSET', 'INDIRECT', 'ROW', 'COLUMN', 'ROWS', 'COLUMNS', 'ADDRESS'])

/** The most causes that are shown. Smaller ones are put together. */
const MOST = 12
const EXACT = 10

export class Explainer {
  readonly book: Merged
  readonly engine: Engine
  private readonly ranges = new Map<string, Range>()
  private readonly reading = new Map<Spot, (Spot | Range)[]>()
  private readonly roving = new Set<Spot>()

  constructor(book: Merged, engine: Engine) {
    this.book = book
    this.engine = engine
  }

  /** The cells and ranges that a cell reads, in both versions. */
  reads(s: Spot): (Spot | Range)[] {
    let out = this.reading.get(s)
    if (out) return out
    out = []
    const seen = new Set<Spot | Range>()
    const add = (x: Spot | Range) => {
      if (x === s || seen.has(x)) return
      seen.add(x)
      out!.push(x)
    }
    const l = this.book.layers[s.sheet]!
    const formula = (f: Node, deep = 0) =>
      visit(f, (n) => {
        if (n.t === 'ref' && n.on !== undefined && n.on >= 0) {
          const r = this.range(n)
          if (r) add(r)
        } else if (n.t === 'call' && ROVING.has(n.f)) this.roving.add(s)
        else if (n.t === 'name' && deep < 8) {
          const name = n.name.toLowerCase()
          const e = this.book.names.get(`${l.name.toLowerCase()}!${name}`) ?? (l.was && this.book.names.get(`${l.was.toLowerCase()}!${name}`)) ?? this.book.names.get(n.sheet ? `${n.sheet.toLowerCase()}!${name}` : name)
          if (!e) return
          if (e.change >= 0) add(this.named(name, e.change))
          if (e.old) formula(e.old, deep + 1)
          if (e.now && e.now !== e.old) formula(e.now, deep + 1)
        }
      })
    for (const c of new Set([s.old, s.now])) {
      if (c?.f) formula(c.f)
      if (c?.from) {
        const first = l.spots.get(key(c.from.r, c.from.c))
        if (first) add(first)
      }
    }
    if (this.roving.has(s))
      for (const side of ['old', 'now'] as const) {
        // What OFFSET and INDIRECT read is only known by letting them.
        const f = s[side]?.f
        if (!f) continue
        const e = this.engine
        e.saved = side
        e.set(() => side === 'now')
        e.reads = new Set()
        e.calculate(f, s, !!s[side]!.fills)
        for (const x of e.reads) add(x)
        e.reads = undefined
        e.saved = undefined
      }
    this.reading.set(s, out)
    return out
  }
  private named(name: string, change: number): Range {
    let r = this.ranges.get(`name ${name}`)
    if (!r) this.ranges.set(`name ${name}`, (r = { spots: [], changes: [change] }))
    return r
  }
  private range(n: Ref): Spot | Range | undefined {
    const l = this.book.layers[n.on!]!
    if (n.r1 === n.r2 && n.c1 === n.c2) return l.spots.get(key(n.r1, n.c1))
    const name = `${n.on},${n.r1},${n.c1},${n.r2},${n.c2}`
    let out = this.ranges.get(name)
    if (out) return out
    out = { spots: [], changes: [] }
    const [r2, c2] = [Math.min(n.r2, l.rows.n - 1), Math.min(n.c2, l.columns.n - 1)]
    if ((r2 - n.r1 + 1) * (c2 - n.c1 + 1) > l.spots.size) {
      for (const s of l.spots.values()) if (s.r >= n.r1 && s.r <= r2 && s.c >= n.c1 && s.c <= c2) out.spots.push(s)
    } else
      for (let r = n.r1; r <= r2; r++)
        for (let c = n.c1; c <= c2; c++) {
          const s = l.spots.get(key(r, c))
          if (s) out.spots.push(s)
        }
    for (const [a, from, to] of [[l.rows, n.r1, r2], [l.columns, n.c1, c2]] as const)
      if (a.moves) for (let i = from; i <= to; i++) for (const id of [a.added[i]!, a.removed[i]!]) if (id >= 0) out.changes.push(id)
    this.ranges.set(name, out)
    return out
  }

  /** Everything that a cell depends on, without calling itself, since a chain can be thousands of cells long. */
  private reach(target: Spot): Reach {
    const order: (Spot | Range)[] = []
    const changes = new Set<number>()
    const parent = new Map<Spot, Spot>()
    const state = new Map<Spot | Range, 1 | 2>()
    const stack: { x: Spot | Range; next: (Spot | Range)[]; i: number; by: Spot }[] = [{ x: target, next: this.reads(target), i: 0, by: target }]
    state.set(target, 1)
    while (stack.length) {
      const top = stack.at(-1)!
      if (top.i < top.next.length) {
        const x = top.next[top.i++]!
        if (state.has(x)) continue
        state.set(x, 1)
        const by = isSpot(top.x) ? top.x : top.by
        stack.push({ x, next: isSpot(x) ? this.reads(x) : x.spots, i: 0, by })
      } else {
        stack.pop()
        state.set(top.x, 2)
        order.push(top.x)
        if (isSpot(top.x)) top.x.change >= 0 && changes.add(top.x.change)
        else for (const id of top.x.changes) changes.add(id)
      }
    }
    // The shortest way back, for showing how a change arrives.
    const queue: Spot[] = [target]
    const seen = new Set<Spot | Range>([target])
    for (let i = 0; i < queue.length; i++) {
      const s = queue[i]!
      for (const x of this.reads(s)) {
        if (seen.has(x)) continue
        seen.add(x)
        for (const y of isSpot(x) ? [x] : x.spots) {
          if (y !== x && seen.has(y)) continue
          seen.add(y)
          parent.set(y, s)
          queue.push(y)
        }
      }
    }
    return { order, changes, parent }
  }

  /** Prepares a cell so that it can be calculated quickly for any part of the changes. */
  private plan(target: Spot): { run(on: (change: number) => boolean): Value; reach: Reach; done(): void } {
    const reach = this.reach(target)
    const dirty = new Set<Spot | Range>()
    const clean: Spot[] = []
    const work: Spot[] = []
    for (const x of reach.order) {
      const deps = isSpot(x) ? this.reads(x) : x.spots
      const own = isSpot(x) ? x.change >= 0 || (this.roving.has(x) && this.book.layers.some((l) => l.rows.moves || l.columns.moves)) : x.changes.length > 0
      if (own || deps.some((d) => dirty.has(d))) {
        dirty.add(x)
        if (isSpot(x) && (x.old?.f || x.now?.f)) work.push(x)
      } else if (isSpot(x)) clean.push(x)
    }
    const { engine } = this
    engine.set(() => false)
    engine.keep(clean)
    return {
      reach,
      run(on) {
        engine.set(on)
        for (const s of work) engine.value(s)
        return engine.value(target)
      },
      done: () => engine.release(clean),
    }
  }

  /** Old and new value of a cell. */
  ends(target: Spot): { old: Value; now: Value } {
    const p = this.plan(target)
    const out = { old: p.run(() => false), now: p.run(() => true) }
    p.done()
    return out
  }

  explain(target: Spot, time = 8000): Explanation {
    const start = performance.now()
    const plan = this.plan(target)
    try {
      return this.split(target, plan, () => performance.now() - start > time)
    } finally {
      plan.done()
    }
  }

  private split(target: Spot, plan: ReturnType<Explainer['plan']>, late: () => boolean): Explanation {
    let list = causes(this.book, [...plan.reach.changes].sort((a, b) => a - b))
    const owner = new Int32Array(this.book.changes.length).fill(-1)
    const own = () => list.forEach((c, i) => c.changes.forEach((id) => (owner[id] = i)))
    own()
    let runs = 0
    const memo = new Map<string, Value>()
    const value = (on: (cause: number) => boolean): Value => {
      const name = list.map((_, i) => (on(i) ? 1 : 0)).join('')
      let v = memo.get(name)
      if (v === undefined) {
        runs++
        memo.set(name, (v = plan.run((id) => owner[id]! >= 0 && on(owner[id]!))))
      }
      return v
    }
    const old = value(() => false)
    const now = value(() => true)
    const unfollowed = plan.reach.order.filter((x): x is Spot => isSpot(x) && !!(x.old?.opaque || x.now?.opaque))
    const base = { target, old, now, unfollowed }
    const empty = (v: Value) => (v === null || v === '' ? 0 : v)
    const n = (v: Value): number => (typeof empty(v) === 'number' ? (v as number) || 0 : NaN)
    const path = (c: Cause): Spot[] => {
      const out: Spot[] = []
      let s = first(this.book, c, plan.reach.parent, target)
      while (s && s !== target) {
        out.push(s)
        s = plan.reach.parent.get(s)
      }
      return [...out, target]
    }
    const [a, z] = [n(old), n(now)]
    const alone = list.map((_, i) => value((j) => j === i))
    const without = list.map((_, i) => value((j) => j !== i))
    if (Number.isNaN(a) || Number.isNaN(z)) {
      // From or to something that is no number: name the causes that turn it, for there is nothing to split.
      const same = (x: Value, y: Value) => (x instanceof Wrong && y instanceof Wrong ? x.code === y.code : x === y)
      const turns = list.map((_, i) => !same(alone[i]!, old) || !same(without[i]!, now))
      return { ...base, shares: list.filter((_, i) => turns[i]).map((c) => ({ ...c, amount: NaN, alone: NaN, last: NaN, path: path(c) })), idle: list.filter((_, i) => !turns[i]), method: 'broken', error: 0, together: 0, runs }
    }
    const small = 1e-9 * Math.max(Math.abs(a), Math.abs(z), Math.abs(z - a), 1e-3)
    let up = alone.map((v) => n(v) - a)
    let down = without.map((v) => z - n(v))
    const idle = list.filter((_, i) => Math.abs(up[i]!) <= small && Math.abs(down[i]!) <= small)
    let moving = list.map((_, i) => i).filter((i) => !idle.includes(list[i]!))
    if (moving.length > MOST) {
      // The small ones together count as one cause.
      const size = (i: number) => (Number.isNaN(up[i]!) || Number.isNaN(down[i]!) ? Infinity : Math.max(Math.abs(up[i]!), Math.abs(down[i]!)))
      const order = [...moving].sort((p, q) => size(q) - size(p))
      const kept = order.slice(0, MOST - 1).sort((p, q) => p - q)
      const rest = order.slice(MOST - 1)
      const keep = [...kept.map((i) => list[i]!), { kind: 'others' as const, changes: rest.flatMap((i) => list[i]!.changes), sheet: rest.every((i) => list[i]!.sheet === list[rest[0]!]!.sheet) ? list[rest[0]!]!.sheet : -1 }]
      const k = kept.length
      ;[up, down] = [kept.map((i) => up[i]!), kept.map((i) => down[i]!)]
      list = [...keep, ...idle]
      owner.fill(-1)
      own()
      memo.clear()
      up.push(n(value((j) => j === k)) - a)
      down.push(z - n(value((j) => j !== k)))
      moving = keep.map((_, i) => i)
    }
    const amount = list.map((_, i) => up[i] ?? 0)
    let method: Explanation['method'] = 'sum'
    let error = 0
    let linked = moving.filter((i) => !(Math.abs(up[i]! - down[i]!) <= small * 10))
    const sum = () => moving.reduce((s, i) => s + amount[i]!, 0)
    if (linked.length || !(Math.abs(sum() - (z - a)) <= small * 100)) {
      if (!linked.length) linked = moving
      // Those that act alone stay switched off, they make no difference to the others.
      const rest = new Set(linked)
      const k = linked.length
      const at = (bits: number): number => n(value((j) => rest.has(j) && ((bits >> linked.indexOf(j)) & 1) === 1))
      const shared = k <= EXACT ? exact(k, at, late) : undefined
      if (shared) {
        method = 'exact'
        linked.forEach((i, p) => (amount[i] = shared[p]!))
      } else {
        method = 'sampled'
        const r = sampled(k, (on) => n(value((j) => rest.has(j) && on[linked.indexOf(j)] === 1)), late)
        linked.forEach((i, p) => (amount[i] = r.mean[p]!))
        error = r.error
      }
    }
    const shares = moving.map((i) => ({ ...list[i]!, amount: amount[i]!, alone: up[i]!, last: down[i]!, path: path(list[i]!) })).sort((x, y) => Math.abs(y.amount) - Math.abs(x.amount))
    return { ...base, shares, idle, method, error, together: linked.length, runs }
  }

  /**
   * What the single changes in a cause did. Each is tried alone and as the last one, with the other causes not yet and already
   * made, and the four are averaged. That is exact for products of two things, such as price times amount.
   */
  inside(target: Spot, cause: Cause, time = 4000): { change: number; amount: number }[] {
    const start = performance.now()
    const plan = this.plan(target)
    const mine = new Set(cause.changes)
    const n = (v: Value): number => (v === null || v === '' ? 0 : typeof v === 'number' ? v : NaN)
    const out: { change: number; amount: number }[] = []
    try {
      const none = n(plan.run(() => false))
      const only = n(plan.run((id) => mine.has(id)))
      const others = n(plan.run((id) => !mine.has(id)))
      const all = n(plan.run(() => true))
      for (const id of cause.changes) {
        if (performance.now() - start > time) break
        out.push({
          change: id,
          amount: (n(plan.run((x) => x === id)) - none + only - n(plan.run((x) => mine.has(x) && x !== id)) + n(plan.run((x) => !mine.has(x) || x === id)) - others + all - n(plan.run((x) => x !== id))) / 4,
        })
      }
    } finally {
      plan.done()
    }
    return out
  }
}

/** Shares by Shapley: the mean effect of a cause over every order in which the changes could have been made. */
function exact(k: number, at: (bits: number) => number, late: () => boolean): number[] | undefined {
  const v = new Float64Array(1 << k)
  for (let b = 0; b < v.length; b++) {
    if (late()) return undefined
    v[b] = at(b)
    if (Number.isNaN(v[b])) return undefined
  }
  const weight = Array.from({ length: k }, (_, s) => {
    let w = 1 / k
    for (let i = 1; i <= s; i++) w *= i / (k - i)
    return w
  })
  const out = new Array<number>(k).fill(0)
  for (let b = 0; b < v.length; b++) {
    let size = 0
    for (let x = b; x; x &= x - 1) size++
    for (let i = 0; i < k; i++) if (!((b >> i) & 1)) out[i]! += weight[size]! * (v[b | (1 << i)]! - v[b]!)
  }
  return out
}

/** The same from orders drawn at random, each also backwards. A result that breaks on the way counts for the cause that mends it. */
function sampled(k: number, at: (on: Uint8Array) => number, late: () => boolean): { mean: number[]; error: number } {
  let seed = 1
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
  const [sum, square] = [new Float64Array(k), new Float64Array(k)]
  let rounds = 0
  const one = new Float64Array(k)
  while (rounds < 2 || (rounds < 300 && !late())) {
    const order = Array.from({ length: k }, (_, i) => i)
    for (let i = k - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[order[i], order[j]] = [order[j]!, order[i]!]
    }
    one.fill(0)
    for (const way of [order, [...order].reverse()]) {
      const on = new Uint8Array(k)
      let last = at(on)
      for (const i of way) {
        on[i] = 1
        const v = at(on)
        if (Number.isNaN(v)) continue
        one[i]! += (v - last) / 2
        last = v
      }
    }
    rounds++
    for (let i = 0; i < k; i++) {
      sum[i]! += one[i]!
      square[i]! += one[i]! ** 2
    }
  }
  const mean = Array.from(sum, (s) => s / rounds)
  return { mean, error: 2 * Math.max(...mean.map((m, i) => Math.sqrt(Math.max(0, square[i]! / rounds - m * m) / (rounds - 1)))) }
}

/** A cell of the cause that the target depends on. */
function first(b: Merged, c: Cause, parent: Map<Spot, Spot>, target: Spot): Spot | undefined {
  for (const id of c.changes) {
    const x = b.changes[id]!
    if (x.kind === 'cell' || x.kind === 'saved') {
      const s = b.layers[x.sheet]!.spots.get(key(x.r, x.c))!
      if (parent.has(s) || s === target) return s
    } else if (x.kind === 'row' || x.kind === 'column') for (const s of parent.keys()) if (s.sheet === x.sheet && (x.kind === 'row' ? s.r : s.c) === x.at) return s
  }
  return undefined
}

export interface Result {
  spot: Spot
  old: Value
  now: Value
  /** Does no other cell read it? */
  end: boolean
  /** How many steps of calculation lie behind it. */
  depth: number
}
/** The calculated numbers that are others now: first those that nothing else reads, with the longest calculation in front. */
export function results(x: Explainer): Result[] {
  const read = new Set<Spot>()
  const out: Result[] = []
  const formulas: Spot[] = []
  for (const l of x.book.layers) for (const s of l.spots.values()) if (s.old?.f || s.now?.f || s.old?.opaque || s.now?.opaque) formulas.push(s)
  for (const s of formulas) for (const d of x.reads(s)) for (const y of isSpot(d) ? [d] : d.spots) read.add(y)
  const { engine } = x
  const order = ordered(x, formulas)
  const depth = new Map<Spot | Range, number>()
  const deep = (d: Spot | Range): number => {
    let n = depth.get(d)
    if (n === undefined) depth.set(d, (n = isSpot(d) ? 0 : d.spots.reduce((m, s) => Math.max(m, depth.get(s) ?? 0), 0)))
    return n
  }
  for (const s of order) if (s.now?.f || s.old?.f) depth.set(s, 1 + x.reads(s).reduce((m, d) => Math.max(m, deep(d)), 0))
  const values = (now: boolean) => {
    engine.set(() => now)
    // In the order in which they read each other, or long chains would be too deep.
    return new Map(order.map((s) => [s, engine.value(s)]))
  }
  const [old, now] = [values(false), values(true)]
  for (const s of formulas) {
    const l = x.book.layers[s.sheet]!
    if (!s.old || !s.now || l.only) continue
    const [a, b] = [old.get(s)!, now.get(s)!]
    const number = (v: Value) => typeof v === 'number'
    if (!(number(a) && (number(b) || b instanceof Wrong)) && !(a instanceof Wrong && number(b))) continue
    if (a === b || (number(a) && number(b) && Math.abs((a as number) - (b as number)) <= 1e-9 * Math.max(Math.abs(a as number), Math.abs(b as number)))) continue
    out.push({ spot: s, old: a, now: b, end: !read.has(s), depth: depth.get(s) ?? 0 })
  }
  return out.sort((p, q) => Number(q.end) - Number(p.end) || q.depth - p.depth)
}
function ordered(x: Explainer, all: Spot[]): Spot[] {
  const out: Spot[] = []
  const state = new Set<Spot | Range>()
  for (const s of all) {
    if (state.has(s)) continue
    state.add(s)
    const stack: { x: Spot | Range; next: (Spot | Range)[]; i: number }[] = [{ x: s, next: x.reads(s), i: 0 }]
    while (stack.length) {
      const top = stack.at(-1)!
      if (top.i < top.next.length) {
        const y = top.next[top.i++]!
        if (state.has(y)) continue
        state.add(y)
        stack.push({ x: y, next: isSpot(y) ? x.reads(y) : y.spots, i: 0 })
      } else {
        stack.pop()
        if (isSpot(top.x)) out.push(top.x)
      }
    }
  }
  return out
}
export type { Content }
