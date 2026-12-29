// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The eendraadschema on a wide screen: the Eigenschappen in a column of their own, the next element with a question mark, a letter that no
// other page uses and the usual cables to choose from.
import {test, expect, t} from './fixtures.js'
import {node, project} from './data.js'

const circuit = (id, label, children, tekst = '') => node(id, 'kring', children, {label, p: {polen: 2, amp: 20, curve: 'B', kabel: '', tekst}})
const board = (id, children) => [node('v' + id, 'aansluiting', [node('b' + id, 'bord', children)])]
const house = () =>
    project({
        een: [
            {id: 'e1', name: 'Kast 1', tree: board('1', [circuit('K1', 'A', [node('s1', 'stopcontact_pekid', [], {label: 'aantal ?'})]), circuit('K2', 'B', [node('o1', 'oven')])])},
            {id: 'e2', name: 'Kast 2', tree: board('2', [circuit('K3', 'C', [node('m1', 'motor', [], {label: 'pomp ?'})])])},
        ],
    })

test.use({viewport: {width: 1440, height: 900}})

test('the Eigenschappen stand at the right of the drawing, which keeps its place; folded away they go to the left', async ({page, app, backend}) => {
    await app.open(backend, house())
    await expect(page.locator('#eds-right-hint')).toHaveText(t('oneWire.rightHint'))
    const before = await page.locator('#eds-sheet-1').boundingBox()
    await page.locator('#eds-tree-K1').click()
    const props = await page.locator('#eds-props').boundingBox(),
        after = await page.locator('#eds-sheet-1').boundingBox()
    expect(after.width).toBe(before.width)
    expect(props.x).toBeGreaterThan(after.x + after.width - 1)
    // palette open or not: the properties and Opbouw stay in view
    await app.add('stopcontact_pekid')
    await expect(page.locator('#eds-props-title')).toBeInViewport()
    // a schema of several sheets: they stay on the screen while the page scrolls
    await page.evaluate(() => scrollTo(0, 400))
    await expect(page.locator('#eds-props-title')).toBeInViewport()
    await page.evaluate(() => scrollTo(0, 0))
    // the button of side by side and the toggle of the column do not cover each other
    const toggle = await page.locator('#eds-right-toggle').boundingBox(),
        duo = await page.locator('#btn-duo-plan').boundingBox()
    expect(duo.x + duo.width).toBeLessThanOrEqual(toggle.x)
    await page.locator('#eds-right-toggle').click()
    expect((await page.locator('#eds-props').boundingBox()).x).toBeLessThan(100)
    expect((await page.locator('#eds-sheet-1').boundingBox()).width).toBeGreaterThan(before.width + 200)
    // remembered in this browser
    await page.reload()
    await expect(page.locator('#eds-right-toggle')).toHaveAttribute('aria-expanded', 'false')
})
test('the next question mark, also on another page', async ({page, app, backend}) => {
    await app.open(backend, house())
    const next = page.locator('#eds-next-question')
    await expect(next).toHaveText(t('oneWire.nextQuestion', {count: 2}))
    await next.click()
    await expect(page.locator('#eds-label')).toHaveValue('aantal ?')
    await next.click()
    await expect(page.locator('#eds-page-2')).toHaveClass(/on/)
    await expect(page.locator('#eds-label')).toHaveValue('pomp ?')
    await page.locator('#eds-label').fill('pomp')
    await expect(next).toHaveText(t('oneWire.nextQuestion', {count: 1}))
    await next.click()
    await expect(page.locator('#eds-page-1')).toHaveClass(/on/)
    await page.locator('#eds-label').fill('3 stuks')
    await expect(next).toHaveCount(0)
})
test('a new circuit gets a letter no page uses, and its cable can be chosen from the usual ones', async ({page, app, backend}) => {
    await app.open(backend, house())
    await page.locator('#eds-page-2').click()
    await app.add('kring')
    await expect(page.locator('#eds-label')).toHaveValue('D')
    await expect(page.locator('#eds-field-kabel')).toHaveAttribute('list', 'eds-cables')
    await expect(page.locator('#eds-cables option[value="XVB Cca 3G2,5"]')).toHaveCount(1)
})
test('the top bar keeps to one line on a laptop, also with counts on its tabs', async ({page, app, backend}) => {
    // some elements that are not on the plan yet, and errors: every count shows
    await app.open(backend, house())
    await expect(page.locator('#tab-een-errors')).toBeVisible()
    await expect(page.locator('#tab-sit-unplaced')).toBeVisible()
    for (const width of [1440, 1366, 1280]) {
        await page.setViewportSize({width, height: 800})
        expect((await page.locator('#top-bar').boundingBox()).height, 'at ' + width).toBeLessThan(60)
    }
    await expect(page.locator('#bar-save')).toBeVisible()
})
