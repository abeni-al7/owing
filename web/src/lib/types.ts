// What the page and the worker say to each other. Everything is ready to be shown: texts in the number formats of the workbook.

export interface Cell {
  /** Names the cell for the worker. */
  id: string
  sheet: string
  /** Address in the newer workbook. */
  at: string
  label: string
}
export interface Changed extends Cell {
  old: string
  now: string
  /** Signed difference, or empty if one of them is no number. */
  by: string
  up: boolean
  end: boolean
}
export interface Summary {
  old: string
  now: string
  results: Changed[]
  sheets: { name: string; was?: string; only?: 'old' | 'now'; rows: number; columns: number; edits: number }[]
  /** How many cells were typed or written differently, and how many rows and columns came or went. */
  edits: number
  formulas: number
  /** Formulas that are not followed, with the reason. */
  doubts: { cell: Cell; text: string }[]
  doubtful: number
}

/** A cell in the merged sheets. */
export interface Place {
  sheet: number
  r: number
  c: number
}
export interface Cause {
  id: number
  kind: 'added' | 'removed' | 'value' | 'formula' | 'typed-over' | 'now-formula' | 'saved' | 'name' | 'others'
  title: string
  /** Sheet and cells. */
  place: string
  from: string
  to: string
  amount: number
  text: string
  /** What it would do alone, if that is something else. */
  alone: string
  count: number
  /** The first of its cells, to show it in the sheet. */
  spot?: Place
  /** Where it goes through, from the edit to the explained number. */
  path: { name: string; old: string; now: string }[]
}
export interface Why {
  cell: Cell
  old: string
  now: string
  /** Undefined if one of them is no number. */
  from: number | undefined
  to: number | undefined
  by: string
  causes: Cause[]
  /** Edits that lie on the way but make no difference. */
  idle: string[]
  elsewhere: number
  method: 'sum' | 'exact' | 'sampled' | 'broken'
  together: number
  /** How far the amounts may be off if orders were drawn at random. */
  error: string
  doubts: { cell: Cell; text: string }[]
  doubtful: number
  runs: number
}
export interface Detail {
  label: string
  at: string
  old: string
  now: string
  amount: number
  text: string
}
export interface Window {
  sheet: number
  top: number
  left: number
  rows: string[]
  columns: string[]
  cells: GridCell[][]
}
export interface GridCell {
  text: string
  /** edit: somebody changed it. follows: it is another one because of an edit. */
  mark?: 'edit' | 'follows' | 'added' | 'removed'
  old?: string
  /** Formulas before and now, if one of them is another one. */
  formulas?: [string, string]
  number?: boolean
  id?: string
}

export type Ask =
  | { ask: 'open'; old: { name: string; data: ArrayBuffer }; now: { name: string; data: ArrayBuffer } }
  | { ask: 'why'; id: string }
  | { ask: 'inside'; cause: number }
  | { ask: 'edits'; sheet: number }
  | { ask: 'window'; sheet: number; top: number; left: number; rows: number; columns: number }
export type Answers = { open: Summary; why: Why; inside: { list: Detail[]; more: number }; edits: [number, number][]; window: Window }
export type Answer = { n: number; ok: true; value: Answers[keyof Answers] } | { n: number; ok: false; why: string }
