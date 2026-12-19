// Goes through the site like a visitor: node scripts/check.mjs [url]

import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const url = (process.argv[2] ?? 'http://localhost:5333').replace(/\/$/, '')
const here = (f) => new URL(`../public/examples/${f}`, import.meta.url).pathname
let bad = 0
const ok = (is, what) => {
  console.log(`${is ? 'ok   ' : 'WRONG'} ${what}`)
  if (!is) bad++
}
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] })
const p = await context.newPage()
p.setDefaultTimeout(10_000)
const errors = []
const outside = new Set()
p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
p.on('pageerror', (e) => errors.push(String(e)))
p.on('request', (r) => !r.url().startsWith(url) && !/^(blob|data):/.test(r.url()) && outside.add(r.url()))

const number = (s) => +s.replace(/[^\d.\u2212-]/g, '').replace('\u2212', '-')
const amounts = async () => (await p.locator('.causes > tbody > tr > .amount').allInnerTexts()).map(number)
const adds = async () => {
  const [sum, all] = [(await amounts()).reduce((a, b) => a + b, 0), number(await p.locator('.causes tfoot .amount').innerText())]
  return Math.abs(sum - all) < 0.005
}
const heading = () => p.locator('.why h1').innerText()

await p.goto(url)
await p.getByRole('button', { name: 'A year in a café' }).click()
await p.locator('.why').waitFor()
ok(/Left over, Year/.test(await heading()), 'opens with the last result of the calculation')
ok(/63,966 to 47,889/.test(await p.locator('.turn').innerText()), 'shows the old and the new value')
ok(await adds(), 'the amounts add up')
ok((await p.locator('.causes > tbody > tr').count()) === 6, 'six causes')
ok(/Typed over the formula/.test(await p.locator('.causes').innerText()), 'finds the number typed over a formula')
await p.getByRole('button', { name: /^More about Cups/ }).click()
ok(/Sales/.test(await p.locator('.path').innerText()), 'shows a way from the edit to the result')
await p.getByRole('button', { name: 'Copy as text' }).click()
await p.getByText('Copied').waitFor()
const mail = await p.evaluate(() => navigator.clipboard.readText())
ok(/16,077 {2}in all/.test(mail) && mail.includes('Price of a cup: 3.20 to 3.45'), 'copies the explanation as text')

await p.getByLabel('Find a result').fill('staff!')
ok((await p.locator('.list li').count()) >= 1, 'finds results by sheet')
await p.locator('.list button').first().click()
await p.waitForFunction(() => /Staff!/.test(document.querySelector('.why h1')?.textContent ?? ''))
ok((await p.locator('.causes > tbody > tr').count()) === 1, 'a result with a single cause')

await p.getByRole('tab', { name: 'Why it changed' }).focus()
await p.keyboard.press('ArrowRight')
await p.locator('.row').first().waitFor()
ok(await p.getByRole('tab', { name: 'The sheets' }).evaluate((e) => e === document.activeElement), 'changes the view with the arrow keys')
await p.getByRole('button', { name: /^Staff/ }).click()
await p.locator('.row .added').first().waitFor()
ok((await p.locator('.row .added').count()) === 5, 'the sheet shows the added row')
await p.getByRole('button', { name: /^Year/ }).click()
await p.locator('.row .edit').waitFor()
await p.getByRole('grid').focus()
ok(/24,000, edited/.test(await p.locator('.about').innerText()) && /=I3\*Plan/.test(await p.locator('.about').innerText()), 'goes to the edit, and shows the formula that was typed over')
for (const k of ['Home', 'ArrowRight', 'ArrowUp']) await p.keyboard.press(k)
ok(/Year!B3 5,117 to 4,584/.test(await p.locator('.about').innerText()), 'walks through the sheet by keyboard')
await p.keyboard.press('Enter')
await p.waitForFunction(() => /Year!B3/.test(document.querySelector('.why h1')?.textContent ?? ''))
ok(true, 'and explains the cell on Enter')

await p.getByRole('tab', { name: 'The sheets' }).click()
await p.locator('.about p').waitFor()
ok(/Year!B3/.test(await p.locator('.about').innerText()), 'the sheets are where they were left')
await p.getByRole('tab', { name: 'Why it changed' }).click()
await p.getByRole('button', { name: 'Swap the two' }).click()
await p.waitForFunction(() => /47,889 to 63,966/.test(document.querySelector('.turn')?.textContent ?? ''))
ok(await adds(), 'the other way round adds up as well')

await p.getByRole('button', { name: 'Open other files' }).click()
const inputs = p.locator('input[type=file]')
await inputs.first().setInputFiles(here('kitchen-old.xlsx'))
await inputs.last().setInputFiles(here('kitchen-new.xlsx'))
await p.locator('.why').waitFor()
ok(/11,035.11 to 12,428.72/.test(await p.locator('.turn').innerText()), 'opens files of one\u2019s own')
ok(/Splashback, glass: row added/.test(await p.locator('.causes').innerText()), 'names the added row')

await p.getByRole('button', { name: 'Open other files' }).click()
await inputs.first().setInputFiles(here('kitchen-old.xlsx'))
await inputs.last().setInputFiles({ name: 'same.xlsx', mimeType: 'application/zip', buffer: readFileSync(here('kitchen-old.xlsx')) })
await p.getByRole('heading', { name: 'The two versions are the same' }).waitFor()
ok(true, 'says when nothing changed')
await p.getByRole('button', { name: 'Open other files' }).click()
await inputs.first().setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('abc') })
ok(/no .xlsx/.test(await p.getByRole('alert').innerText()), 'refuses another kind of file')
await inputs.first().setInputFiles({ name: 'broken.xlsx', mimeType: 'application/zip', buffer: Buffer.from('PK broken') })
await inputs.last().setInputFiles(here('kitchen-new.xlsx'))
await p.locator('.error').waitFor()
ok(/kitchen-new/.test(await p.locator('.sheet.now').innerText()), 'keeps the file that is fine')
await p.waitForFunction(() => /broken.xlsx: This is not an Excel/.test(document.querySelector('.error')?.textContent ?? ''))
ok(true, 'says which file cannot be read')

await p.setViewportSize({ width: 320, height: 640 })
const wide = () => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
let over = await wide()
await p.getByRole('button', { name: 'Orders of a quarter' }).click()
await p.locator('.why').waitFor()
over = Math.max(over, await wide())
ok(over <= 0, 'nothing is wider than a small phone')
ok(errors.length === 0, `no errors in the console ${errors.join(' ').slice(0, 300)}`)
ok(outside.size === 0, `nothing was asked of any other server ${[...outside].join(' ')}`)
await browser.close()
console.log(bad ? `${bad} checks failed.` : 'All checks passed.')
process.exit(bad ? 1 : 0)
