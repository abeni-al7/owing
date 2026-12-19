// Reads an .xlsx file: its sheets, the formulas, the values that Excel saved with them, names, tables and number formats.

import { BUILT_IN } from './format.ts'
import { COLUMNS, column, moved, parse, ROWS, type Node, type Ref } from './formula.ts'
import { wrong, type Value } from './values.ts'
import { walk } from './xml.ts'
import { NotAWorkbook, openZip } from './zip.ts'

export interface Cell {
  /** What was saved: the content, or the last result of the formula. Undefined if a formula was saved without its result. */
  v: Value | undefined
  /** The formula as written. */
  text?: string
  f?: Node
  /** Why the formula cannot be followed. */
  opaque?: string
  /** This cell shows a part of what the formula in another cell works out. */
  from?: { r: number; c: number }
  /** For a formula that fills several cells: how many rows and columns. */
  fills?: { rows: number; columns: number }
  /** Number of its format in `Workbook.formats`. */
  s: number
}

export interface Sheet {
  name: string
  id: string
  hidden: boolean
  cells: Map<number, Cell>
  rows: number
  columns: number
}
export interface Workbook {
  sheets: Sheet[]
  /** By lower-case name; names that belong to one sheet have its number and a ! in front. */
  names: Map<string, { name: string; text: string; f?: Node }>
  formats: string[]
  /** Set if days are counted from 1904, as old Macs did. */
  from1904: boolean
}

interface TableAt {
  name: string
  sheet: string
  r1: number
  c1: number
  r2: number
  c2: number
  head: number
  foot: number
  columns: string[]
}

export const key = (r: number, c: number): number => r * COLUMNS + c
const MOST_CELLS = 3_000_000

const place = (a: string): [number, number] => {
  const m = /^\$?([A-Z]+)\$?(\d+)$/i.exec(a)
  if (!m) throw new NotAWorkbook(`This workbook is damaged: ${a.slice(0, 20)} is no cell.`)
  return [+m[2]! - 1, column(m[1]!)]
}
const area = (a: string): [number, number, number, number] => {
  const [x, y = x] = a.split(':') as [string, string?]
  return [...place(x), ...place(y)]
}
/** Excel writes signs that XML cannot hold as _x000D_. */
const unescape = (s: string) => (s.includes('_x') ? s.replace(/_x([0-9A-F]{4})_/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16))) : s)

export async function readWorkbook(data: Uint8Array): Promise<Workbook> {
  const parts = openZip(data)
  const text = async (name: string) => {
    const part = parts.get(name.toLowerCase())
    if (!part) return undefined
    const b = await part()
    return new TextDecoder(b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : 'utf-8').decode(b)
  }
  const links = async (name: string) => {
    const cut = name.lastIndexOf('/') + 1
    const out = new Map<string, { type: string; target: string }>()
    walk((await text(`${name.slice(0, cut)}_rels/${name.slice(cut)}.rels`)) ?? '', {
      open(t) {
        if (t.name !== 'Relationship' || t.get('TargetMode') === 'External') return
        const to = t.get('Target') ?? ''
        const full = to.startsWith('/') ? to.slice(1) : name.slice(0, cut) + to
        const path: string[] = []
        for (const p of full.split('/')) p === '..' ? path.pop() : p !== '.' && path.push(p)
        out.set(t.get('Id') ?? '', { type: (t.get('Type') ?? '').split('/').pop()!, target: path.join('/') })
      },
    })
    return out
  }
  const main = [...(await links('')).values()].find((l) => l.type === 'officeDocument')?.target ?? 'xl/workbook.xml'
  const book = await text(main)
  if (!book) throw new NotAWorkbook(parts.has('content.xml') ? 'This is an OpenDocument file. Save it as .xlsx first.' : main.endsWith('.bin') ? 'This is an .xlsb file. Save it as .xlsx first.' : 'This file has no workbook in it.')

  const out: Workbook = { sheets: [], names: new Map(), formats: [], from1904: false }
  const list: { name: string; id: string; link: string; hidden: boolean }[] = []
  const names: { name: string; scope: string; text: string }[] = []
  let name: (typeof names)[number] | undefined
  walk(book, {
    open(t) {
      if (t.name === 'sheet') list.push({ name: t.get('name') ?? '', id: t.get('sheetId') ?? '', link: t.get('r:id') ?? t.get('id') ?? '', hidden: (t.get('state') ?? 'visible') !== 'visible' })
      else if (t.name === 'workbookPr') out.from1904 = /^(1|true)$/.test(t.get('date1904') ?? '')
      else if (t.name === 'definedName') names.push((name = { name: t.get('name') ?? '', scope: t.get('localSheetId') ?? '', text: '' }))
    },
    text: (s) => name && (name.text += s),
    close: (n) => n === 'definedName' && (name = undefined),
  })
  const rels = await links(main)
  const other = (type: string) => [...rels.values()].find((l) => l.type === type)?.target

  const strings: string[] = []
  let open = false
  let sound = false
  walk((await text(other('sharedStrings') ?? '')) ?? '', {
    open(t) {
      if (t.name === 'si') strings.push('')
      else if (t.name === 't') open = true
      else if (t.name === 'rPh') sound = true
    },
    text: (s) => open && !sound && (strings[strings.length - 1] += s),
    close(n) {
      if (n === 't') open = false
      else if (n === 'rPh') sound = false
    },
  })
  strings.forEach((s, i) => (strings[i] = unescape(s)))

  const codes = new Map<number, string>()
  let inside = false
  walk((await text(other('styles') ?? '')) ?? '', {
    open(t) {
      if (t.name === 'numFmt') codes.set(+(t.get('numFmtId') ?? 0), t.get('formatCode') ?? 'General')
      else if (t.name === 'cellXfs') inside = true
      else if (t.name === 'xf' && inside) out.formats.push(codes.get(+(t.get('numFmtId') ?? 0)) ?? BUILT_IN[+(t.get('numFmtId') ?? 0)] ?? 'General')
    },
    close: (n) => n === 'cellXfs' && (inside = false),
  })

  const tables = new Map<string, TableAt>()
  const raw: { sheet: Sheet; xml: string }[] = []
  for (const s of list) {
    const link = rels.get(s.link)
    if (!link || link.type !== 'worksheet') continue
    const sheet: Sheet = { name: s.name, id: s.id, hidden: s.hidden, cells: new Map(), rows: 0, columns: 0 }
    out.sheets.push(sheet)
    raw.push({ sheet, xml: (await text(link.target)) ?? '' })
    for (const l of (await links(link.target)).values()) {
      if (l.type !== 'table') continue
      let t: TableAt | undefined
      walk((await text(l.target)) ?? '', {
        open(tag) {
          if (tag.name === 'table') {
            const [r1, c1, r2, c2] = area(tag.get('ref') ?? 'A1')
            t = { name: tag.get('displayName') ?? tag.get('name') ?? '', sheet: s.name, r1, c1, r2, c2, head: +(tag.get('headerRowCount') ?? 1), foot: +(tag.get('totalsRowCount') ?? 0), columns: [] }
          } else if (tag.name === 'tableColumn') t?.columns.push(unescape(tag.get('name') ?? ''))
        },
      })
      if (t) tables.set(t.name.toLowerCase(), t)
    }
  }
  const total = { n: 0 }
  for (const { sheet, xml } of raw) readSheet(sheet, xml, strings, tables, total)

  for (const n of names) {
    const entry: { name: string; text: string; f?: Node } = { name: n.name, text: n.text }
    try {
      entry.f = resolve(parse(n.text), tables, undefined)
    } catch {
      // A name that cannot be read makes the formulas that use it unreadable, not the workbook.
    }
    const owner = n.scope === '' ? '' : `${list[+n.scope]?.name.toLowerCase()}!`
    out.names.set(owner + n.name.toLowerCase(), entry)
  }
  return out
}

function readSheet(sheet: Sheet, xml: string, strings: string[], tables: Map<string, TableAt>, total: { n: number }): void {
  const shared = new Map<string, { f: Node; r: number; c: number; text: string } | { why: string; text: string }>()
  let [row, col] = [-1, -1]
  let cell: { r: number; c: number; type: string; s: number; v?: string; inline?: string } | undefined
  let formula: { text: string; type: string; si: string; ref: string; gives: boolean } | undefined
  let into: 'v' | 'f' | 't' | undefined
  const fills: { r: number; c: number; area: [number, number, number, number] }[] = []

  const finish = () => {
    const { r, c, type, s } = cell!
    let v: Value | undefined
    const t = cell!.v
    if (type === 'inlineStr') v = unescape(cell!.inline ?? '')
    else if (t === undefined) v = undefined
    else if (type === 's') v = strings[+t] ?? ''
    else if (type === 'str') v = unescape(t)
    else if (type === 'b') v = t.trim() === '1' || /true/i.test(t)
    else if (type === 'e') v = wrong(t)
    else if (type === 'd') v = t
    else v = t.trim() === '' ? undefined : +t
    const out: Cell = { v, s }
    if (formula) {
      const f = formula
      const first = f.type === 'shared' && !f.text.trim() ? shared.get(f.si) : undefined
      out.text = f.text
      if (first) {
        out.text = first.text
        if ('f' in first) {
          out.f = moved(first.f, r - first.r, c - first.c)
          delete out.text
        } else out.opaque = first.why
      } else if (f.type === 'dataTable') out.opaque = 'a what-if table'
      else if (!f.text.trim()) delete out.text
      else {
        try {
          const tree = parse(f.text)
          out.f = resolve(tree, tables, { sheet: sheet.name, r, c })
          if (f.type === 'shared') shared.set(f.si, { f: out.f, r, c, text: f.text })
        } catch (e) {
          out.opaque = e instanceof Error ? e.message : 'it cannot be read'
          if (f.type === 'shared') shared.set(f.si, { why: out.opaque, text: f.text })
        }
      }
      if ((f.type === 'array' || f.type === 'dataTable') && f.ref) fills.push({ r, c, area: area(f.ref) })
    } else if (v === undefined) return
    if (++total.n > MOST_CELLS) throw new NotAWorkbook('This workbook has more than three million filled cells. That is too many for this page.')
    sheet.cells.set(key(r, c), out)
    if (r >= sheet.rows) sheet.rows = r + 1
    if (c >= sheet.columns) sheet.columns = c + 1
  }

  walk(xml, {
    open(t, empty) {
      if (t.name === 'row') {
        row = t.get('r') ? +t.get('r')! - 1 : row + 1
        col = -1
      } else if (t.name === 'c') {
        const a = t.get('r')
        const [r, c] = a ? place(a) : [row, col + 1]
        if (r >= ROWS || c >= COLUMNS) throw new NotAWorkbook('This workbook is damaged: a cell lies outside the sheet.')
        col = c
        cell = { r, c, type: t.get('t') ?? 'n', s: +(t.get('s') ?? 0) }
        formula = undefined
      } else if (!cell) return
      else if (t.name === 'v') into = empty ? undefined : 'v'
      else if (t.name === 't') into = empty ? undefined : 't'
      else if (t.name === 'f') {
        formula = { text: '', type: t.get('t') ?? 'normal', si: t.get('si') ?? '', ref: t.get('ref') ?? '', gives: true }
        into = empty ? undefined : 'f'
      }
    },
    text(s) {
      if (!into) return
      if (into === 'f') formula!.text += s
      else if (into === 'v') cell!.v = (cell!.v ?? '') + s
      else cell!.inline = (cell!.inline ?? '') + s
    },
    close(n) {
      if (n === 'c' && cell) {
        finish()
        cell = undefined
      } else if (n === 'v' || n === 'f' || n === 't') into = undefined
    },
  })
  for (const { r, c, area: [r1, c1, r2, c2] } of fills) {
    const first = sheet.cells.get(key(r, c))
    if (!first || (r2 - r1 + 1) * (c2 - c1 + 1) > 1_000_000) continue
    first.fills = { rows: r2 - r1 + 1, columns: c2 - c1 + 1 }
    for (let y = r1; y <= r2; y++)
      for (let x = c1; x <= c2; x++) {
        if (y === r && x === c) continue
        const part = sheet.cells.get(key(y, x))
        if (part && !part.f) part.from = { r, c }
      }
  }
}

/** Puts plain ranges in place of Table[Column]. */
function resolve(n: Node, tables: Map<string, TableAt>, at: { sheet: string; r: number; c: number } | undefined): Node {
  const go = (n: Node): Node => {
    if (n.t === 'call') return { ...n, args: n.args.map(go) }
    if (n.t === 'op') return { ...n, a: go(n.a), b: go(n.b) }
    if (n.t === 'sign') return { ...n, a: go(n.a) }
    if (n.t === 'name' && !n.sheet && tables.has(n.name.toLowerCase())) return go({ t: 'part', table: n.name, rows: [] })
    if (n.t !== 'part') return n
    const t = n.table ? tables.get(n.table.toLowerCase()) : at && [...tables.values()].find((t) => t.sheet === at.sheet && at.r >= t.r1 && at.r <= t.r2 && at.c >= t.c1 && at.c <= t.c2)
    if (!t) throw new Error(`the table ${n.table || 'around it'} is missing`)
    const find = (name: string) => {
      const i = t.columns.findIndex((c) => c.toLowerCase() === name.toLowerCase())
      if (i < 0) throw new Error(`the table ${t.name} has no column ${name}`)
      return t.c1 + i
    }
    const [c1, c2] = n.from === undefined ? [t.c1, t.c2] : [find(n.from), find(n.to ?? n.from)]
    const [top, end] = [t.r1 + t.head, t.r2 - t.foot]
    const row = n.rows.includes('#this row')
    let [r1, r2] = [top, end]
    if (n.rows.includes('#all')) [r1, r2] = [t.r1, t.r2]
    else if (row) {
      if (!at) throw new Error('a name points to "this row"')
      r1 = r2 = at.r
    } else if (n.rows.includes('#headers')) [r1, r2] = [t.r1, n.rows.includes('#data') ? end : t.r1]
    else if (n.rows.includes('#totals')) [r1, r2] = [n.rows.includes('#data') ? top : t.r2, t.r2]
    const ref: Ref = { t: 'ref', sheet: t.sheet, r1, c1: Math.min(c1, c2), r2, c2: Math.max(c1, c2), fixed: [!row, true, !row, true], range: r1 !== r2 || c1 !== c2 }
    return ref
  }
  return go(n)
}
