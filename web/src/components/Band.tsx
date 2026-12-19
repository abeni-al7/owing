import { useLayoutEffect, useRef, useState } from 'react'
import type { Cause, Why } from '../lib/types.ts'

const W = 1000
const H = 132
const LAP = 44
/** How wide a letter of the labels is at most on average, in pixels. */
const LETTER = 7.6

/**
 * The difference as a strip. What raises the number runs from the old value to the right, what lowers it runs back from there.
 * Where the two inks lie over each other they cancel out, and the clean colour that is left is the difference.
 */
export function Band({ why, lit, onLight }: { why: Why; lit: number | undefined; onLight: (id: number | undefined) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(0)
  useLayoutEffect(() => {
    const b = box.current
    if (!b) return
    const o = new ResizeObserver(() => setWide(b.clientWidth))
    o.observe(b)
    return () => o.disconnect()
  }, [])
  const { from, to } = why
  if (from === undefined || to === undefined) return null
  const up = why.causes.filter((c) => c.amount > 0)
  const down = why.causes.filter((c) => c.amount < 0)
  const rise = up.reduce((s, c) => s + c.amount, 0)
  const fall = down.reduce((s, c) => s - c.amount, 0)
  const size = Math.max(rise, fall) || 1
  const x = (v: number) => (v / size) * W
  // If it falls by more than it rises, the strip begins further left than the old value.
  const start = Math.max(0, x(fall - rise))
  const lay = (list: Cause[], at: number, step: 1 | -1) => list.map((c) => {
    const w = x(Math.abs(c.amount))
    const left = step > 0 ? at : at - w
    at += step * w
    return { c, left, w }
  })
  const blue = lay(up, start, 1)
  const red = lay(down, start + x(rise), -1)
  const end = start + x(rise - fall)
  const one = (b: { c: Cause; left: number; w: number }, y: number, kind: string) => (
    <g key={b.c.id} className={`${kind}${lit === b.c.id ? ' lit' : ''}`} onPointerEnter={(e) => e.pointerType === 'mouse' && onLight(b.c.id)} onPointerLeave={(e) => e.pointerType === 'mouse' && onLight(undefined)} onClick={() => onLight(lit === b.c.id ? undefined : b.c.id)}>
      <rect x={b.left + (b.w > 4 ? 1 : 0)} y={y} width={Math.max(1.5, b.w - (b.w > 4 ? 2 : 0))} height={H - LAP} />
    </g>
  )
  const label = (b: { c: Cause; left: number; w: number }, low: boolean) => {
    // The lines for before and now are not to run through a label.
    const cut = [start, end].find((v) => v > b.left + 2 && v < b.left + b.w - 2)
    const [left, w] = cut === undefined ? [b.left, b.w] : cut - b.left > b.left + b.w - cut ? [b.left, cut - b.left] : [cut, b.left + b.w - cut]
    const room = (w / W) * wide - 16
    const fits = (s: string) => s.length * LETTER < room
    return fits(b.c.text) && (
      <span key={b.c.id} className={low ? 'low' : 'high'} style={{ left: `${left / 10}%`, width: `${w / 10}%` }}>
        <b>{b.c.text}</b>{fits(b.c.title) && <em>{b.c.title}</em>}
      </span>
    )
  }
  const mark = (at: number, name: string, value: string) => (
    <p className={`mark${at > W * 0.75 ? ' left' : ''}`} style={{ left: `${at / 10}%` }}><span>{name}</span> {value}</p>
  )
  return (
    <figure className="band">
      <div className="marks">{mark(start, 'before', why.old)}</div>
      <div className="inks" ref={box}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <g className="up">{blue.map((b) => one(b, 0, 'part'))}</g>
          <g className="down">{red.map((b) => one(b, LAP, 'part'))}</g>
        </svg>
        <div className="labels" aria-hidden="true">
          {blue.map((b) => label(b, false))}
          {red.map((b) => label(b, true))}
        </div>
        <i style={{ left: `${start / 10}%` }} />
        <i style={{ left: `${end / 10}%` }} />
      </div>
      <div className="marks">{mark(end, 'now', why.now)}</div>
      <figcaption>
        {up.length > 0 && down.length > 0 ? 'Blue raises the number, red lowers it. Where they are printed over each other, they cancel out.' : up.length ? 'Every edit raises the number.' : down.length ? 'Every edit lowers the number.' : ''}
      </figcaption>
    </figure>
  )
}
