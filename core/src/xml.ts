// Walks through the XML of a workbook. It calls back for every tag and every piece of text and builds no tree, because the
// sheets can be large. Names lose their prefix: <x:row> is a row.

export interface Tag {
  name: string
  get(attribute: string): string | undefined
}

export interface Walker {
  open?(tag: Tag, empty: boolean): void
  text?(text: string): void
  close?(name: string): void
}

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const plain = (s: string): string =>
  s.includes('&') ? s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, e: string) => (e[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, e[1]!.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) || 0xfffd) : (ENTITY[e] ?? all))) : s
const local = (name: string) => name.slice(name.indexOf(':') + 1)

export function walk(xml: string, w: Walker): void {
  let at = 0
  for (;;) {
    const lt = xml.indexOf('<', at)
    if (lt < 0) return
    if (lt > at) w.text?.(plain(xml.slice(at, lt)))
    if (xml.startsWith('<!--', lt)) {
      at = xml.indexOf('-->', lt) + 3
      if (at < 3) return
      continue
    }
    if (xml.startsWith('<![CDATA[', lt)) {
      const e = xml.indexOf(']]>', lt)
      if (e < 0) return
      w.text?.(xml.slice(lt + 9, e))
      at = e + 3
      continue
    }
    const gt = xml.indexOf('>', lt)
    if (gt < 0) return
    at = gt + 1
    const c = xml[lt + 1]
    if (c === '?' || c === '!') continue
    if (c === '/') {
      w.close?.(local(xml.slice(lt + 2, gt).trim()))
      continue
    }
    const empty = xml[gt - 1] === '/'
    const inner = xml.slice(lt + 1, empty ? gt - 1 : gt)
    const space = inner.search(/\s/)
    const name = local(space < 0 ? inner : inner.slice(0, space))
    const rest = space < 0 ? '' : inner.slice(space)
    const tag: Tag = {
      name,
      get(a) {
        for (const m of rest.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) if (m[1] === a || local(m[1]!) === a) return plain(m[2] ?? m[3]!)
        return undefined
      },
    }
    w.open?.(tag, empty)
    if (empty) w.close?.(name)
  }
}
