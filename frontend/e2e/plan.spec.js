// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The floor plan in a real browser: zooming in on a room with a double tap and a smooth pinch, a CAD drawing (read by LibreDWG as
// WebAssembly, in its worker) at its true size behind the sheet, and the link between the eendraadschema and the plan, side by side.
import {test, expect} from './fixtures.js'
import {project, withCircuit} from './data.js'

const wall = (id, x1, y1, x2, y2, extra = {}) => ({id, x1, y1, x2, y2, ...extra})
const room = [wall('a', 100, 40, 160, 40), wall('b', 160, 40, 160, 80), wall('c', 160, 80, 100, 80), wall('d', 100, 80, 100, 40)]
const zoomOf = async (page) => parseInt(await page.locator('#sit-zoom-reset').textContent())

test.describe('on a tablet', () => {
    test.use({viewport: {width: 1080, height: 810}, hasTouch: true, isMobile: true, deviceScaleFactor: 2})

    test('a double tap in a room fills the screen with it, another one shows the sheet; a pinch zooms smoothly around the fingers', async ({page, app, backend}) => {
        await app.open(backend, project({sit: [{id: 's1', name: 'Plan', walls: room, items: []}]}))
        await page.locator('#tab-sit').tap()
        const at = await app.sheetPoint(130, 60)
        const doubleTap = async (point) => {
            await page.touchscreen.tap(point.x, point.y)
            await page.touchscreen.tap(point.x, point.y)
        }
        await doubleTap(at)
        await expect.poll(() => zoomOf(page)).toBeGreaterThan(300)
        // the whole room is on the screen, beside the tools
        const box = await page.locator('.zoomscroll').boundingBox(),
            corners = [await app.sheetPoint(100, 40), await app.sheetPoint(160, 80)],
            rail = await page.locator('#sit-tools').boundingBox()
        expect(corners[0].x).toBeGreaterThan(rail.x + rail.width)
        expect(corners[0].y).toBeGreaterThanOrEqual(box.y)
        expect(corners[1].x).toBeLessThanOrEqual(box.x + box.width)
        expect(corners[1].y).toBeLessThanOrEqual(Math.min(810, box.y + box.height))
        await page.waitForTimeout(500)
        await doubleTap(await app.sheetPoint(130, 60))
        await expect.poll(() => zoomOf(page)).toBe(100)

        // two fingers spread to 1.7 times their distance: 170%, between the steps of the buttons
        await page.waitForTimeout(500)
        const cdp = await page.context().newCDPSession(page),
            send = (type, points) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: points.map((point, id) => ({...point, id}))}),
            middle = await app.sheetPoint(130, 60),
            fingers = (half) => [{x: middle.x - half, y: middle.y}, {x: middle.x + half, y: middle.y}]
        await send('touchStart', fingers(30))
        for (let step = 1; step <= 14; step++) {
            await send('touchMove', fingers(30 + step * 1.5))
            await page.waitForTimeout(16)
        }
        const during = await app.sheetPoint(130, 60)
        await send('touchEnd', [])
        await expect.poll(() => zoomOf(page)).toBeGreaterThan(160)
        expect(await zoomOf(page)).toBeLessThan(180)
        const after = await app.sheetPoint(130, 60)
        for (const point of [during, after]) {
            expect(Math.abs(point.x - middle.x)).toBeLessThan(12)
            // a drawing that still fits the height of the window grows downwards: there is nothing to scroll yet
            expect(Math.abs(point.y - middle.y)).toBeLessThan(100)
        }
        // the buttons go on to the next step
        await page.locator('#sit-zoom-in').tap()
        await expect.poll(() => zoomOf(page)).toBe(200)
        // nothing was drawn or selected
        expect(await page.locator('#sit-props, #sit-wall-props').count()).toBe(0)
    })
})

test('Ctrl and the wheel zoom the drawing, not the page', async ({page, app, backend}) => {
    await app.open(backend, project({sit: [{id: 's1', name: 'Plan', walls: room, items: []}]}))
    await app.tab('sit')
    const at = await app.sheetPoint(130, 60)
    await page.mouse.move(at.x, at.y)
    await page.keyboard.down('Control')
    for (let step = 0; step < 4; step++) await page.mouse.wheel(0, -40)
    await page.keyboard.up('Control')
    await expect.poll(() => zoomOf(page)).toBeGreaterThan(250)
    const after = await app.sheetPoint(130, 60)
    expect(Math.abs(after.x - at.x)).toBeLessThan(6)
})

// e2e/files/huis.dxf: two floors of 10 x 8 m next to each other, in centimetres, with a block for the doors
test('a CAD drawing: a part of it behind the sheet at its true size, kept with the project', async ({page, app, backend}) => {
    await app.open(backend, project())
    await app.tab('sit')
    await page.locator('#sit-underlay-file').setInputFiles('e2e/files/huis.dxf')
    await expect(page.locator('#cad-dialog')).toBeVisible({timeout: 20_000})
    await expect(page.locator('#cad-size')).toContainText('25,00 × 8,00')
    await expect(page.locator('#cad-layers')).toContainText('MUREN')
    // a frame around the first floor
    const canvas = await page.locator('#cad-preview').boundingBox()
    await page.mouse.move(canvas.x + 3, canvas.y + canvas.height * 0.2)
    await page.mouse.down()
    await page.mouse.move(canvas.x + canvas.width * 0.48, canvas.y + canvas.height * 0.8, {steps: 4})
    await page.mouse.up()
    await expect(page.locator('#cad-whole')).toBeVisible()
    await page.locator('#cad-whole').click()
    await expect(page.locator('#cad-scale')).toHaveValue('100')
    await page.locator('#cad-ok').click()
    await expect(page.locator('#sit-underlay')).toBeVisible()
    const sheet = (await app.save(backend)).sit[0]
    expect(sheet.schaal).toBe('1:100')
    expect(sheet.underlay).toMatchObject({w: 250, h: 80, name: 'huis.dxf'})
    expect(sheet.underlay.src).toMatch(/^data:image\/jpeg;base64,/)
})

test('side by side: an element shown on the plan and back, unlinked and linked by number', async ({page, app, backend}) => {
    await app.open(backend, withCircuit({sit: [{id: 's1', name: 'Gelijkvloers', walls: room, items: [{id: 'i', kind: 'sym', node: 'L', x: 130, y: 130, r: 0, s: 7}]}]}))
    await page.locator('#btn-duo-plan').click()
    await page.locator('.duo-pane [data-nid="L"]').first().click()
    // the symbol is marked on the plan next to it
    await expect(page.locator('#sit-sheet .counterpart')).toHaveCount(1)
    await page.locator('#eds-plan-show-i').click()
    await expect(page.locator('#eds-plan')).toBeVisible()
    await page.locator('#eds-plan-unlink-i').click()
    expect((await app.save(backend)).sit[0].items[0]).toMatchObject({type: 'lichtpunt', mark: 'K2'})
    await page.locator('#tab-sit').click()
    // half a screen: the panels open one at a time
    await page.locator('#sit-panel-right').click()
    await page.locator('#sit-linkmarks').click()
    await page.locator('#linkmarks-ok').click()
    expect((await app.save(backend)).sit[0].items[0].node).toBe('L')
    await page.locator('#sit-item-i').click()
    await page.locator('#sit-panel-left').click()
    await expect(page.locator('#sym-link-show')).toBeVisible()
    await page.locator('#btn-duo-een').click()
    await page.locator('#sit-item-i').click()
    await page.locator('#sym-link-show').click()
    await expect(page.locator('#eds-props')).toBeVisible()
    await expect(page.locator('#eds-plan-show-i')).toBeVisible()
})
