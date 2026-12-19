// Opens a ZIP file, which is what an .xlsx is. Only what those files use: stored and deflated entries.

/** More than this, unpacked, is no workbook but a trap or a mistake. */
const MOST = 1 << 29

export class NotAWorkbook extends Error {}

export type Parts = Map<string, () => Promise<Uint8Array>>

export function openZip(data: Uint8Array): Parts {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  if (data.length > 8 && view.getUint32(0) === 0xd0cf11e0) throw new NotAWorkbook('This is an old .xls file, or one that is locked with a password. Open it in Excel and save it as .xlsx without a password.')
  // The list of contents is at the end, after a comment of unknown length.
  let end = -1
  for (let i = data.length - 22; i >= Math.max(0, data.length - 65557); i--)
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i
      break
    }
  if (end < 0) throw new NotAWorkbook('This is not an Excel workbook (.xlsx or .xlsm).')
  const parts: Parts = new Map()
  let at = view.getUint32(end + 16, true)
  let all = 0
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    if (at + 46 > data.length || view.getUint32(at, true) !== 0x02014b50) throw new NotAWorkbook('This workbook is damaged: its list of contents cannot be read.')
    const way = view.getUint16(at + 10, true)
    const packed = view.getUint32(at + 20, true)
    const size = view.getUint32(at + 24, true)
    const [name, extra, note] = [view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true)]
    const start = view.getUint32(at + 42, true)
    const title = new TextDecoder().decode(data.subarray(at + 46, at + 46 + name)).replace(/^\//, '')
    all += size
    if (all > MOST) throw new NotAWorkbook('This workbook is too large to be opened here.')
    parts.set(title.toLowerCase(), async () => {
      const body = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true)
      const raw = data.slice(body, body + packed)
      return way === 0 ? raw : inflate(raw, size)
    })
    at += 46 + name + extra + note
  }
  return parts
}

async function inflate(raw: Uint8Array<ArrayBuffer>, size: number): Promise<Uint8Array> {
  const out = new Uint8Array(size)
  let at = 0
  const reader = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return out.subarray(0, at)
    if (at + value.length > size) throw new NotAWorkbook('This workbook is damaged: a part is longer than it says.')
    out.set(value, at)
    at += value.length
  }
}
