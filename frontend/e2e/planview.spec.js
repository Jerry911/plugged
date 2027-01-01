// SPDX-License-Identifier: AGPL-3.0-only
// What the situatieschema shows: the row above the plan (colours, paper, the Filter with kinds and circuits) and the grid that is only there while drawing.
import {readFileSync} from 'node:fs'
import {test, expect} from './fixtures.js'
import {withCircuit} from './data.js'

const placed = (id, x, y) => ({id: 'i' + id, kind: 'sym', node: id, x, y, r: 0, s: 7})
const plan = () => ({
    ...withCircuit(),
    sit: [
        {id: 's1', name: 'Gelijkvloers', walls: [], items: [placed('S', 60, 60), placed('L', 120, 60), {id: 'iF', kind: 'sym', type: 'lichtpunt', mark: 'F1', x: 180, y: 60, r: 0, s: 7}]},
        {id: 's2', name: 'Verdieping', walls: [], items: [placed('L', 60, 60)]},
    ],
})
const open = async (app, backend) => {
    await app.open(backend, plan())
    await app.tab('sit')
}

test('the grid fades in while a wall is drawn and is gone again afterwards', async ({page, app, backend}) => {
    await open(app, backend)
    const grid = page.locator('#sit-gridlines')
    await expect(grid).toHaveCSS('opacity', '0')
    await page.locator('#sit-tool-wall').click()
    const at = await app.sheetPoint(100, 100)
    await page.mouse.move(at.x, at.y)
    await expect(grid).toHaveCSS('opacity', '1')
    await page.keyboard.press('Escape')
    await expect(grid).toHaveCSS('opacity', '0')
})
test('the Filter: one kind only, then one circuit; it stays on the next floor and is not saved', async ({page, app, backend}) => {
    await open(app, backend)
    const filter = page.locator('#sit-view-filter')
    await filter.click()
    await page.locator('#sit-view-light').click()
    await expect(page.locator('#sit-item-iS')).toHaveCount(0)
    await expect(page.locator('#sit-item-iL')).toBeVisible()
    await page.locator('#sit-view-all').click()
    await expect(page.locator('#sit-item-iS')).toBeVisible()
    // a circuit that is only on the plan; then the one of the eendraadschema, which is on both floors
    await page.locator('#sit-view-circuits button', {hasText: 'F'}).click()
    await expect(page.locator('#sit-item-iS')).toHaveCount(0)
    await expect(page.locator('#sit-item-iF')).toBeVisible()
    await page.locator('#sit-view-circuits button', {hasText: 'F'}).click()
    await page.locator('#sit-view-circuits button', {hasText: 'K'}).click()
    await expect(page.locator('#sit-item-iF')).toHaveCount(0)
    await page.locator('#sit-view-fade').check()
    await expect(page.locator('#sit-item-iF')).toBeVisible()
    await expect(page.locator('.drawingbox .focus-spot')).toHaveCount(2)
    const chosen = await filter.textContent()
    await page.locator('#sit-view-page-1').click()
    await expect(page.locator('.pagebar button', {hasText: 'Verdieping'})).toHaveClass(/on/)
    await expect(filter).toHaveText(chosen)
    await expect(page.locator('.drawingbox .focus-spot')).toHaveCount(1)
    expect(JSON.stringify(await app.save(backend))).not.toContain('"circuits"')
})
test('the row above the plan is one line, the Filter right of the paper, and its panel lies over the drawing', async ({page, app, backend}) => {
    await open(app, backend)
    const boxOf = (selector) => page.locator(selector).boundingBox(),
        paper = await boxOf('#sit-view-paper'),
        filter = await boxOf('#sit-view-filter'),
        before = await boxOf('#sit-sheet')
    expect((await boxOf('#sit-view')).height).toBeLessThan(36)
    expect(filter.x).toBeGreaterThan(paper.x + paper.width)
    expect(Math.abs(filter.y + filter.height / 2 - paper.y - paper.height / 2)).toBeLessThan(3)
    await page.locator('#sit-view-filter').click()
    await page.locator('#sit-view-light').click()
    expect(await boxOf('#sit-sheet')).toEqual(before)
    // nothing of the panel lies under the drawing or its tools
    for (const id of ['#sit-view-socket', '#sit-view-building']) expect(await page.locator(id).evaluate((element) => {
        const box = element.getBoundingClientRect(), top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
        return element.contains(top)
    })).toBe(true)
})
test('without colours the plan is black, on the screen and in the project', async ({page, app, backend}) => {
    await open(app, backend)
    const lines = page.locator('#sit-item-iS g[stroke]').first()
    await expect(lines).not.toHaveAttribute('stroke', '#000')
    await page.locator('#sit-view-colours').uncheck()
    await expect(lines).toHaveAttribute('stroke', '#000')
    expect((await app.save(backend)).planStyle).toEqual({colours: false})
})
test('the PDF follows the paper of the plans: A4, both sides of A4, or A3 for the plans only', async ({page, app, backend}) => {
    await open(app, backend)
    const formats = async (paper) => {
        await page.locator('#sit-view-paper').selectOption(paper)
        const download = page.waitForEvent('download')
        await page.locator('#tab-project').click()
        await page.locator('#btn-pdf').click()
        const pdf = readFileSync(await (await download).path(), 'latin1')
        return [...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) [\d.]+\]/g)].map((match) => (Number(match[1]) > 1000 ? 'A3' : 'A4'))
    }
    // one sheet of the eendraadschema, then the two floors; only the first floor has sockets and lighting
    expect(await formats('a4')).toEqual(['A4', 'A4', 'A4'])
    expect(await formats('a3')).toEqual(['A4', 'A3', 'A3'])
    // both sides: an empty page first, so that front and back of the first floor are one piece of paper
    expect(await formats('duplex')).toEqual(['A4', 'A4', 'A4', 'A4', 'A4'])
    expect((await app.save(backend)).planStyle).toEqual({paper: 'duplex'})
})
