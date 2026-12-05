/* global window, document */
import { chromium } from 'playwright-core'

const endpoint = process.env.CLIPFORGE_CDP ?? 'http://127.0.0.1:9223'
const outDir = 'docs/reports/phase-9'

const browser = await chromium.connectOverCDP(endpoint)
const context = browser.contexts()[0]
if (!context) throw new Error('No browser context')
const page = context.pages()[0]
if (!page) throw new Error('No page')

await page
  .getByRole('tab', { name: /Clip Studio/ })
  .first()
  .click()
await page.waitForTimeout(500)

async function measure(label, width, height, file) {
  await page.evaluate(
    ([w, h]) => {
      window.resizeTo(w, h)
    },
    [width, height]
  )
  await page.waitForTimeout(600)
  const metrics = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight
  }))
  if (metrics.scrollHeight !== metrics.clientHeight) {
    throw new Error(`${label}: page scrolls vertically (${JSON.stringify(metrics)})`)
  }
  if (metrics.scrollWidth !== metrics.clientWidth) {
    throw new Error(`${label}: page scrolls horizontally (${JSON.stringify(metrics)})`)
  }
  await page.screenshot({ path: `${outDir}/${file}` })
  console.log(`${label}: ${JSON.stringify(metrics)}`)
  return metrics
}

await measure('Studio 1440x900', 1440, 900, 'studio-1440.png')
await measure('Studio 1100x760', 1100, 760, 'studio-1100.png')

const trigger = page.getByRole('button', { name: 'Caption style' })
if (await trigger.count()) {
  await trigger.first().click()
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${outDir}/studio-collapsed.png` })
  console.log('captured collapsed section')
  await trigger.first().click()
}

await page.evaluate(() => window.resizeTo(1440, 900))
await browser.close()
