// Takes pictures of every state for the design review: node scripts/capture.mjs [url]

import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://localhost:5333'
const out = new URL('../.impeccable/review/', import.meta.url).pathname
mkdirSync(out, { recursive: true })
const browser = await chromium.launch()
const errors = []
const wide = {}
const open = async (w, h, o = {}) => {
  const p = await browser.newPage({ viewport: { width: w, height: h }, ...o })
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  p.on('pageerror', (e) => errors.push(String(e)))
  p.setDefaultTimeout(8000)
  await p.goto(url)
  await p.getByRole('heading', { level: 1 }).waitFor()
  return p
}
const shot = async (p, name, full = false) => {
  if (!name.startsWith('phone')) await p.mouse.move(1, 1)
  await p.waitForTimeout(1100)
  await p.screenshot({ path: `${out}${name}.png`, fullPage: full })
  wide[name] = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
}
const use = async (p, title) => {
  await p.getByRole('button', { name: title }).click()
  await p.locator('.why').waitFor({ timeout: 30_000 })
}

const d = await open(1440, 900)
await shot(d, 'desktop-start', true)
await use(d, 'A year in a café')
await shot(d, 'desktop-cafe')
await d.getByRole('button', { name: /^More about Cups/ }).click()
await d.getByLabel(/Also show/).check()
await shot(d, 'desktop-cafe-more')
await d.getByRole('tab', { name: 'The sheets' }).click()
await d.locator('.row').first().waitFor()
await d.locator('.row .follows').nth(3).click()
await shot(d, 'desktop-sheets')
await d.getByRole('button', { name: 'Open other files' }).click()
await use(d, 'Orders of a quarter')
await d.getByRole('button', { name: /^More about Price/ }).click()
await d.locator('.scroll tr').first().waitFor()
await shot(d, 'desktop-orders')
await d.getByRole('button', { name: 'Open other files' }).click()
await use(d, 'An estimate')
await d.setViewportSize({ width: 1440, height: 1250 })
await shot(d, 'desktop-kitchen')
await d.close()
const m = await open(390, 844, { deviceScaleFactor: 2, hasTouch: true, isMobile: true })
await shot(m, 'phone-start', true)
await use(m, 'A year in a café')
await shot(m, 'phone-cafe', true)
await m.getByRole('tab', { name: 'The sheets' }).click()
await shot(m, 'phone-sheets')
console.log(Object.entries(wide).filter(([, v]) => v > 0), errors)
await browser.close()
