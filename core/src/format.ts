// Number formats: how a cell with a format code shows its number. Also what TEXT() does.

import { date } from './values.ts'

const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** The codes that a file mentions by number only. */
export const BUILT_IN: Record<number, string> = {
  0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 5: '$#,##0;-$#,##0', 6: '$#,##0;-$#,##0', 7: '$#,##0.00;-$#,##0.00', 8: '$#,##0.00;-$#,##0.00',
  9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??', 14: 'm/d/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'm/d/yyyy h:mm',
  37: '#,##0;(#,##0)', 38: '#,##0;(#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;(#,##0.00)', 41: '#,##0;(#,##0);"-"', 42: '$#,##0;($#,##0);"-"', 43: '#,##0.00;(#,##0.00);"-"', 44: '$#,##0.00;($#,##0.00);"-"', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0', 48: '##0.0E+0', 49: '@',
}

/** Text in quotes, after a \ and in [ ] is no part of the pattern. */
const bare = (code: string) => code.replace(/"[^"]*"|\\.|\[(?!h+\]|m+\]|s+\])[^\]]*\]|[_*]./gi, '')
export const isDate = (code: string): boolean => /[ymdhs]/i.test(bare(code)) && !/general/i.test(code)

function sections(code: string): string[] {
  const out = ['']
  for (const m of code.matchAll(/"[^"]*"|\\.|\[[^\]]*\]|[_*].|[\s\S]/g)) m[0] === ';' ? out.push('') : (out[out.length - 1] += m[0])
  return out
}

/** Undefined if the code has something in it that is not known here. */
export function show(n: number, code: string): string | undefined {
  const parts = sections(code)
  if (/\[[<>=]/.test(code)) return undefined
  let part = parts[0]!
  let v = n
  if (n < 0 && parts[1] !== undefined && parts[1] !== '') [part, v] = [parts[1], -n]
  else if (n === 0 && parts[2]) part = parts[2]
  if (isDate(part)) return showDate(v, part)
  // "[$€-407]" holds a currency, "_)" leaves the width of a ), "* " fills up with spaces.
  const plain = part.replace(/\[\$([^\]-]*)(-[^\]]*)?\]/g, (_, s: string) => (s ? `"${s}"` : '')).replace(/\[[^\]]*\]/g, '').replace(/_./g, '').replace(/\*./g, '')
  if (/^general$/i.test(plain.trim())) return general(n)
  if (plain.includes('/') || /[#0?]\s+[#0?]/.test(plain)) return undefined
  const pieces = plain.match(/"[^"]*"|\\.|[#0?][#0?,]*(\.[#0?]*)?(E[+-]0+)?|\.[#0?]+|[\s\S]/gi) ?? []
  const pattern = pieces.find((p) => /^[#0?.]/.test(p) && /[#0?]/.test(p))
  const percent = pieces.filter((p) => p === '%').length
  let used = false
  const text = pieces
    .map((p) => {
      if (p === pattern && !used) {
        used = true
        return digits(Math.abs(v) * 100 ** percent, p)
      }
      return p[0] === '"' ? p.slice(1, -1) : p[0] === '\\' ? p.slice(1) : p === '@' ? general(v) : p
    })
    .join('')
  return (v < 0 && /[1-9]/.test(text) ? '-' : '') + text
}

function digits(v: number, pattern: string): string {
  const e = /^(.*)E([+-])(0+)$/i.exec(pattern)
  if (e) {
    const [m, p] = v.toExponential((e[1]!.split('.')[1] ?? '').length).split('e') as [string, string]
    return `${m}E${p[0] === '-' ? '-' : e[2] === '+' ? '+' : ''}${p.slice(1).padStart(e[3]!.length, '0')}`
  }
  let [whole, part = ''] = pattern.split('.') as [string, string?]
  const thousands = /,+$/.exec(whole)?.[0].length ?? 0
  whole = whole.slice(0, whole.length - thousands)
  const s = round(v / 1000 ** thousands, part.length)
  let [a, b = ''] = s.split('.') as [string, string?]
  const least = whole.replace(/[^0]/g, '').length
  a = a === '0' && !least ? '' : a.padStart(least, '0')
  if (whole.includes(',')) a = a.replace(/\B(?=(\d{3})+$)/g, ',')
  const keep = part.lastIndexOf('0') + 1
  while (b.length > keep && b.endsWith('0')) b = b.slice(0, -1)
  return a + (b || pattern.includes('.') ? `.${b}` : '')
}

/** Rounds 1.005 to 1.01, as Excel does, although the computer holds a little less than 1.005. */
export function round(v: number, places: number): string {
  if (v >= 1e21) return v.toLocaleString('en', { useGrouping: false })
  return Number(`${+v.toPrecision(15)}`).toFixed(0).length > 15 || places > 15 ? v.toFixed(Math.min(places, 20)) : shift(v, places).toFixed(places)
}
function shift(v: number, places: number): number {
  const [m, e = '0'] = String(+v.toPrecision(15)).split('e') as [string, string?]
  const up = Math.round(+`${m}e${+e + places}`)
  const [m2, e2 = '0'] = String(up).split('e') as [string, string?]
  return +`${m2}e${+e2 - places}`
}

/** Up to 11 figures, as a cell without a format shows them. */
export function general(v: number): string {
  if (v === 0) return '0'
  const size = Math.abs(v)
  if (size >= 1e11 || size < 1e-9) {
    const [m, p] = (+v.toPrecision(6)).toExponential().split('e') as [string, string]
    return size >= 1e11 && size < 1e15 && Number.isInteger(v) ? String(v) : `${m}E${p[0]}${p.slice(1).padStart(2, '0')}`
  }
  return String(+v.toPrecision(Math.max(1, Math.min(10, 15))))
}

function showDate(v: number, code: string): string | undefined {
  if (v < 0) return undefined
  const half = /am\/pm|a\/p/i.test(code)
  const pieces = code.replace(/\[\$[^\]]*\]/g, '').replace(/\[(?![hms]+\])[^\]]*\]/gi, '').match(/"[^"]*"|\\.|\[[hms]+\]|am\/pm|a\/p|\.0+|y+|m+|d+|h+|s+|[_*].|[\s\S]/gi) ?? []
  const fine = pieces.some((p) => /^\.0+$/.test(p))
  // A day has 86,400 seconds. Rounding first keeps 11:59:59.9999 from showing as 11:59.
  const total = fine ? v * 86400 : Math.round(v * 86400)
  const day = date(Math.floor(total / 86400))
  const s = total - Math.floor(total / 86400) * 86400
  const [h, min, sec] = [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s % 60)]
  const two = (n: number, p: string) => (p.length > 1 ? String(n).padStart(2, '0') : String(n))
  return pieces
    .map((p, i) => {
      const c = p[0]!.toLowerCase()
      if (p[0] === '"') return p.slice(1, -1)
      if (p[0] === '\\') return p[1]
      if (p[0] === '_' || p[0] === '*') return ''
      if (/^\[h/i.test(p)) return String(Math.floor(total / 3600))
      if (/^\[m/i.test(p)) return String(Math.floor(total / 60))
      if (/^\[s/i.test(p)) return String(Math.floor(total))
      if (/^am/i.test(p)) return h < 12 ? 'AM' : 'PM'
      if (/^a\//i.test(p)) return h < 12 ? 'A' : 'P'
      if (/^\.0/.test(p)) return (s % 1).toFixed(p.length - 1).slice(1)
      if (c === 'y') return p.length > 2 ? String(day.y) : String(day.y % 100).padStart(2, '0')
      if (c === 'd') return p.length > 2 ? (p.length > 3 ? WEEKDAY[day.weekday]! : WEEKDAY[day.weekday]!.slice(0, 3)) : two(day.d, p)
      if (c === 'h') return two(half ? h % 12 || 12 : h, p)
      if (c === 's') return two(sec, p)
      if (c === 'm') {
        // m is a minute after an hour or before a second, and a month otherwise.
        const near = (step: number) => {
          for (let j = i + step; j >= 0 && j < pieces.length; j += step) if (/^\[?[ymdhs]/i.test(pieces[j]!)) return pieces[j]!.replace('[', '')[0]!.toLowerCase()
          return ''
        }
        if (p.length < 3 && (near(-1) === 'h' || near(1) === 's')) return two(min, p)
        const name = MONTH[day.m - 1]!
        return p.length === 3 ? name.slice(0, 3) : p.length === 4 ? name : p.length === 5 ? name[0] : two(day.m, p)
      }
      return p
    })
    .join('')
}
