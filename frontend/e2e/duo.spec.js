// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Side by side on a normal screen: the plan being edited keeps a usable size; its panels open one at a time above it.
import {test, expect, t} from './fixtures.js'
import {withCircuit} from './data.js'

const placed = (id, x, y) => ({id: 'i' + id, kind: 'sym', node: id, x, y, r: 0, s: 7})
const plan = () => ({...withCircuit(), sit: [{id: 's1', name: 'Plattegrond 1', walls: [], items: [placed('B', 200, 60)]}]})
const width = async (page) => (await page.locator('#sit-sheet').boundingBox()).width

test.use({viewport: {width: 1440, height: 900}})

test('the plan next to the eendraadschema takes the width; its panels open one at a time', async ({page, app, backend}) => {
    await app.open(backend, plan())
    await app.tab('sit')
    await page.locator('#btn-duo-een').click()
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
test.describe('a wide screen', () => {
    test.use({viewport: {width: 2200, height: 1100}})
    test('has room for the panels on both sides', async ({page, app, backend}) => {
        await app.open(backend, plan())
        await app.tab('sit')
        await page.locator('#btn-duo-een').click()
        await expect(page.locator('#sit-palette')).toBeVisible()
        await expect(page.locator('#sit-unplaced-panel')).toBeVisible()
        await expect(page.locator('#sit-panels')).toHaveCount(0)
    })
})
