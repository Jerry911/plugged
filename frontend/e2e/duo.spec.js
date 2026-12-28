// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Side by side on a normal screen: the plan being edited keeps a usable size; its panels open one at a time above it.
import {test, expect, t} from './fixtures.js'
import {node, withCircuit} from './data.js'

const placed = (id, x, y) => ({id: 'i' + id, kind: 'sym', node: id, x, y, r: 0, s: 7})
const plan = () => ({...withCircuit(), sit: [{id: 's1', name: 'Plattegrond 1', walls: [], items: [placed('B', 200, 60)]}]})
const width = async (page) => (await page.locator('#sit-sheet').boundingBox()).width

test.use({viewport: {width: 1440, height: 900}})

test('the plan next to the eendraadschema takes the width; its panels open one at a time', async ({page, app, backend}) => {
    await app.open(backend, plan())
    await app.tab('sit')
    await page.locator('#btn-duo').click()
    expect(await width(page)).toBeGreaterThan(560)
    await expect(page.locator('#sit-palette')).toBeHidden()
    await expect(page.locator('#sit-unplaced-panel')).toHaveCount(0)
    // nergens geplaatst: next to the drawing, to the bottom of the window
    await page.locator('#sit-panel-right').click()
    const right = await page.locator('#sit-unplaced-panel').boundingBox()
    expect(right.y + right.height).toBeGreaterThan(860)
    expect(await width(page)).toBeGreaterThan(330)
    // the components take its place
    await page.locator('#sit-panel-left').click()
    await expect(page.locator('#sit-palette')).toBeVisible()
    await expect(page.locator('#sit-unplaced-panel')).toHaveCount(0)
    await page.locator('#sit-panel-left').click()
    await expect(page.locator('#sit-palette')).toBeHidden()
    // something selected: the same button opens its Eigenschappen
    const point = await app.sheetPoint(200, 60, '#sit-sheet')
    await page.mouse.click(point.x, point.y)
    await expect(page.locator('#sit-panel-left')).toHaveText(t('situation.properties'))
    await page.locator('#sit-panel-left').click()
    await expect(page.locator('#sit-props')).toBeVisible()
    // alone on the screen it has both panels again
    await page.locator('#btn-duo-een').click()
    await expect(page.locator('#sit-palette')).toBeVisible()
    await expect(page.locator('#sit-unplaced-panel')).toBeVisible()
    await expect(page.locator('#sit-panels')).toHaveCount(0)
})
test('the bar that says what a click places stays small, goes with the plan, and does not outlive the project', async ({page, app, backend, dialogs}) => {
    const doc = plan()
    doc.een[0].tree = [node('N', 'aansluiting', [node('BB', 'bord', [node('K', 'kring', [node('SW', 'schakelaar', [node('L', 'lichtpunt', [], {label: 'boven de tafel'}), node('L2', 'lichtpunt', [], {label: 'hoek'})])], {label: 'B'})])])]
    doc.sit[0].items = []
    await app.open(backend, doc)
    await app.tab('sit')
    await page.locator('#btn-duo').click()
    await page.locator('#sit-panel-right').click()
    await page.locator('#unplaced-L').click()
    await app.clickSheet(100, 80)
    const point = await app.sheetPoint(100, 80, '#sit-sheet')
    await page.mouse.click(point.x, point.y)
    await expect(page.locator('#sit-placing-again')).toBeVisible()
    expect((await page.locator('#sit-placing').boundingBox()).height).toBeLessThan(80)
    await app.tab('een')
    await expect(page.locator('#sit-placing')).toBeHidden()
    await app.tab('sit')
    // another project: nothing of this one waits for a click
    dialogs.confirm = true
    await page.keyboard.press('Alt+n')
    await app.tab('sit')
    await expect(page.locator('#sit-placing')).toHaveCount(0)
    const empty = await app.sheetPoint(120, 80, '#sit-sheet')
    await page.mouse.click(empty.x, empty.y)
    await expect(page.locator('#sit-sheet [data-item]')).toHaveCount(0)
})
test.describe('a wide screen', () => {
    test.use({viewport: {width: 2200, height: 1100}})
    test('has room for the panels on both sides', async ({page, app, backend}) => {
        await app.open(backend, plan())
        await app.tab('sit')
        await page.locator('#btn-duo').click()
        await expect(page.locator('#sit-palette')).toBeVisible()
        await expect(page.locator('#sit-unplaced-panel')).toBeVisible()
        await expect(page.locator('#sit-panels')).toHaveCount(0)
    })
})
test('on a full HD screen the eendraadschema keeps its half for the drawing: the Eigenschappen stay at the left', async ({page, app, backend}) => {
    await page.setViewportSize({width: 1920, height: 1080})
    await app.open(backend, plan())
    await page.locator('#btn-duo').click()
    await expect(page.locator('#eds-right')).toHaveCount(0)
    expect((await page.locator('#eds-sheet-1').boundingBox()).width).toBeGreaterThan(640)
})
test('the two halves follow each other: a circuit chosen in the eendraadschema stands out on the plan, a symbol on the plan is found in the schema', async ({page, app, backend}) => {
    await page.setViewportSize({width: 1920, height: 1080})
    const doc = plan()
    // the socket of circuit K upstairs, on a second plan
    doc.sit.push({id: 's2', name: 'Verdieping', walls: [], items: [placed('S', 120, 90)]})
    await app.open(backend, doc)
    await page.locator('#btn-duo').click()
    await page.locator('#duo-een [data-nid="K"]').first().click()
    await expect(page.locator('#sit-page-2')).toHaveClass(/on/)
    await expect(page.locator('#sit-view-circuit')).toHaveValue('K')
    // a symbol on the ground floor: found in the schema, and nothing fades around it
    await page.locator('#sit-page-1').click()
    const point = await app.sheetPoint(200, 60, '#sit-sheet')
    await page.mouse.click(point.x, point.y)
    await expect(page.locator('#sit-view-circuit')).toHaveValue('')
})
