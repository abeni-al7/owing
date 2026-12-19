// Records the demo video from a running site:
//   node scripts/record-demo.mjs [url] [out-dir]
// Writes a .webm; docs/media holds the mp4 and gif made from it with ffmpeg.

import { chromium } from 'playwright'

const url = (process.argv[2] ?? 'https://owing-sheets.vercel.app').replace(/\/$/, '')
const out = process.argv[3] ?? 'demo-out'
const pause = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: out, size: { width: 1280, height: 800 } } })
const p = await context.newPage()
p.setDefaultTimeout(15_000)
const press = async (target) => {
  await target.hover()
  await pause(350)
  await target.click()
}
const button = (name) => p.getByRole('button', { name })

await p.goto(url)
await p.getByRole('heading', { level: 1 }).waitFor()
await pause(2400)

// The café: the difference, its causes, one of them opened.
await press(button('A year in a café'))
await p.locator('.why').waitFor()
await pause(4200)
for (const i of [0, 1, 2]) {
  await p.locator('.causes > tbody > tr').nth(i).hover()
  await pause(900)
}
await press(button(/^More about Cups/))
await pause(3200)

// The sheets: what was edited, what follows, and the number typed over a formula.
await press(p.getByRole('tab', { name: 'The sheets' }))
await p.locator('.row .edit').first().waitFor()
await pause(1600)
await press(p.locator('.row .edit').first())
await pause(2600)

// Four hundred orders, and one typing error.
await press(button('Open other files'))
await pause(700)
await press(button('Orders of a quarter'))
await p.locator('.why').waitFor()
await pause(3600)
await press(button(/^More about Price/))
await p.locator('.scroll tr').first().waitFor()
await p.mouse.move(800, 600)
await p.mouse.wheel(0, 260)
await pause(3000)

await context.close()
await browser.close()
