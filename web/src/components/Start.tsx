import { useRef, useState, type DragEvent } from 'react'

export interface Pair { old: File; now: File }

const EXAMPLES = [
  { id: 'cafe', name: 'A year in a café', text: 'The plan earns 16,077 less than before. Five typed numbers, a new person on the staff list, and something in August.' },
  { id: 'kitchen', name: 'An estimate for a kitchen', text: 'The client sent it back with changes. Rows came and went, and the discount is another one.' },
  { id: 'orders', name: 'Orders of a quarter', text: 'About 420 orders summed up by region. One of them has a typing error.' },
]
const FIT = /\.(xlsx|xlsm)$/i

export function Start({ error, keep, onOpen }: { error: string | undefined; keep: Partial<Pair> | undefined; onOpen: (p: Pair) => void }) {
  const [files, setFiles] = useState<{ old?: File; now?: File }>(keep ?? {})
  const [note, setNote] = useState('')
  const [over, setOver] = useState<'old' | 'now'>()
  const [loading, setLoading] = useState('')

  const take = (list: FileList | null, side: 'old' | 'now') => {
    const all = [...(list ?? [])]
    const bad = all.find((f) => !FIT.test(f.name))
    if (bad) return setNote(`${bad.name} is no .xlsx or .xlsm file. Save it as .xlsx first.`)
    if (all.length > 2) return setNote(`These are ${all.length} files. Choose the two that are to be compared.`)
    setNote('')
    // Both at once: the one that was saved first is the older one.
    const next = all.length > 1 ? ((s) => ({ old: s[0]!, now: s[1]! }))(all.sort((a, b) => a.lastModified - b.lastModified)) : all[0] ? { ...files, [side]: all[0] } : files
    setFiles(next)
    if (next.old && next.now) onOpen({ old: next.old, now: next.now })
  }
  const example = async (id: string) => {
    setLoading(id)
    setNote('')
    try {
      const get = async (v: string) => {
        const r = await fetch(`/examples/${id}-${v}.xlsx`)
        if (!r.ok) throw new Error()
        return new File([await r.blob()], `${id}-${v}.xlsx`)
      }
      const [old, now] = await Promise.all([get('old'), get('new')])
      onOpen({ old, now })
    } catch {
      setLoading('')
      setNote('The example could not be loaded. Check the connection and try again.')
    }
  }
  const drop = (side: 'old' | 'now') => ({
    onDragOver: (e: DragEvent) => { e.preventDefault(); setOver(side) },
    onDragLeave: () => setOver(undefined),
    onDrop: (e: DragEvent) => { e.preventDefault(); setOver(undefined); take(e.dataTransfer.files, side) },
  })

  return (
    <main className="start">
      <header>
        <strong className="name">owing</strong>
      </header>
      <div className="lead">
        <h1>Why is this number another one now?</h1>
        <p>Open two versions of an Excel workbook. Owing calculates them with every mix of the edits and tells you what each edit did to the result. The amounts add up.</p>
      </div>
      <div className="sheets">
        <Sheet side="old" title="The older version" file={files.old} over={over === 'old'} onTake={take} {...drop('old')} />
        <Sheet side="now" title="The newer version" file={files.now} over={over === 'now'} onTake={take} {...drop('now')} />
      </div>
      <p className="small">.xlsx or .xlsm. You can also choose or drop both at once, then the one that was saved first counts as the older version. The files are read in this page and are not sent anywhere.</p>
      {(note || error) && <p className="error" role="alert">{note || error}</p>}
      <section className="examples" aria-labelledby="examples">
        <h2 id="examples">Or look at one of these</h2>
        <ul>
          {EXAMPLES.map((e) => (
            <li key={e.id}>
              <button onClick={() => example(e.id)} disabled={loading !== ''} aria-describedby={`about-${e.id}`}>{e.name}</button>
              <p id={`about-${e.id}`}>{loading === e.id ? 'Opening' : e.text}</p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}

function Sheet({ side, title, file, over, onTake, ...drop }: { side: 'old' | 'now'; title: string; file: File | undefined; over: boolean; onTake: (l: FileList | null, s: 'old' | 'now') => void; onDragOver: (e: DragEvent) => void; onDragLeave: () => void; onDrop: (e: DragEvent) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className={`sheet ${side}${over ? ' over' : ''}`} {...drop}>
      <h2>{title}</h2>
      <button className="solid" onClick={() => input.current!.click()}>{file ? 'Choose another file' : 'Choose a file'}<span className="sr"> for {title.toLowerCase()}</span></button>
      {file ? <p>{file.name}</p> : <p className="drop">or drop it here</p>}
      <input ref={input} type="file" accept=".xlsx,.xlsm" multiple hidden aria-label={title} onChange={(e) => { onTake(e.target.files, side); e.target.value = '' }} />
    </div>
  )
}
