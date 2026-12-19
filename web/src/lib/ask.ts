import type { Answer, Answers, Ask } from './types.ts'

/** Talks to the worker that has the two workbooks. */
export class Work {
  private worker = this.start()
  private n = 0
  private readonly open = new Map<number, { done: (v: never) => void; fail: (e: Error) => void }>()

  private start(): Worker {
    const w = new Worker(new URL('./work.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = ({ data }: MessageEvent<Answer>) => {
      const o = this.open.get(data.n)
      this.open.delete(data.n)
      if (data.ok) o?.done(data.value as never)
      else o?.fail(new Error(data.why))
    }
    w.onerror = () => {
      for (const o of this.open.values()) o.fail(new Error('The workbooks need more memory than this browser gives to a page.'))
      this.open.clear()
    }
    return w
  }
  ask<A extends Ask>(a: A, move: Transferable[] = []): Promise<Answers[A['ask']]> {
    return new Promise((done, fail) => {
      const n = ++this.n
      this.open.set(n, { done, fail })
      this.worker.postMessage({ ...a, n }, move)
    })
  }
  /** Throws away what is being calculated. */
  stop(): void {
    this.worker.terminate()
    this.open.clear()
    this.worker = this.start()
  }
}
