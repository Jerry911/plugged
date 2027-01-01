// SPDX-License-Identifier: AGPL-3.0-only
// The work on an existing house, in a real browser: from the overview into a test round on a phone, with everything in reach of a thumb, and the
// cables of a whole board at the desk.
import {test, expect, t} from './fixtures.js'
import {node, project} from './data.js'

const sym = (id, x, y, extra) => ({id, kind: 'sym', x, y, r: 0, s: 7, ...extra})
const wall = (id, x1, y1, x2, y2) => ({id, x1, y1, x2, y2})
const house = () =>
    project({
        name: 'Woning',
        een: [
            {
                id: 'e1',
                name: 'Kast berging',
                tree: [
                    node('A', 'aansluiting', [
                        node('B', 'bord', [
                            node('K1', 'kring', [node('S1', 'stopcontact_pekid', [], {label: 'spoelbak'}), node('S2', 'stopcontact_pekid', [], {label: 'eiland'})], {label: '', p: {tekst: 'Keuken', amp: 20, curve: 'C', polen: 2}}),
                            node('K2', 'kring', [node('O', 'oven', [], {label: ''})], {label: '', p: {tekst: 'Oven', amp: 20, curve: 'C', polen: 2}}),
                        ]),
                    ]),
                ],
            },
        ],
        sit: [
            {
                id: 's1',
                name: 'Gelijkvloers',
                walls: [wall('w1', 20, 20, 140, 20), wall('w2', 140, 20, 140, 110), wall('w3', 140, 110, 20, 110), wall('w4', 20, 110, 20, 20)],
                items: [{id: 't', kind: 'text', txt: 'Keuken', x: 70, y: 60, s: 4}, sym('i1', 40, 24, {node: 'S1'}), sym('i2', 60, 150, {node: 'S2'}), sym('i3', 90, 24, {node: 'O'})],
            },
        ],
    })

test.describe('a phone in the hand', () => {
    test.use({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true})

    test('from the overview into the test round: tap what is off, on to the next circuit, and it is saved', async ({page, app, backend}) => {
        await app.open(backend, house())
        await app.tab('home')
        await page.locator('#next-house .btn').tap()
        await page.locator('#test-start').tap()
        await expect(page.locator('.testcircuit')).toHaveAttribute('data-circuit', 'K1')
        await expect(page.locator('.safety')).toHaveText(t('testing.safety'))
        // the numbers are on the plan, and large enough for a thumb together with their tap area
        await expect(page.locator('.planpoint')).toHaveCount(2)
        // the button stays in view above the bar with the places
        const done = page.locator('#test-all-off'),
            bar = await page.locator('.bottomnav').boundingBox(),
            button = await done.boundingBox()
        expect(button.height).toBeGreaterThanOrEqual(44)
        expect(button.y + button.height).toBeLessThanOrEqual(bar.y)
        await page.locator('.planpoint').first().tap()
        await expect(page.locator('.testpoints [data-point="S1"]')).toHaveClass(/off/)
        await done.tap()
        await page.locator('#test-done').tap()
        await expect(page.locator('.testcircuit')).toHaveAttribute('data-circuit', 'K2')
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
        const saved = await app.save(backend)
        expect(saved.checks.K1).toMatchObject({status: 'tested', off: ['S1', 'S2']})
        // a look at the plan in between: the round goes on where it was
        await app.tab('sit')
        await app.tab('circuits')
        await expect(page.locator('.testcircuit')).toHaveAttribute('data-circuit', 'K2')
        // pressed again: the list of the circuits
        await app.tab('circuits')
        await expect(page.locator('#circuit-K1')).toContainText(t('circuits.status.tested'))
    })
    test('something else went off: it slides in from below, and a tap beside it closes it', async ({page, app, backend}) => {
        await app.open(backend, house())
        await app.tab('circuits')
        await page.locator('#circuits-view-test').tap()
        await page.locator('#test-board-0').tap()
        await page.locator('#test-pick-K1').tap()
        await page.locator('#test-something-else').tap()
        // (once it has slid in)
        await expect
            .poll(async () => {
                const sheet = await page.locator('#test-else').boundingBox()
                return Math.round(sheet.y + sheet.height)
            })
            .toBe(844)
        await page.touchscreen.tap(195, 15)
        await expect(page.locator('#test-else')).toHaveCount(0)
        await page.locator('#test-something-else').tap()
        await page.locator('#test-new-name').fill('achter de frigo')
        await page.locator('#test-new-add').tap()
        await expect(page.locator('.testpoints li')).toHaveCount(3)
        await expect(page.locator('.testpoints')).toContainText('achter de frigo')
    })
})

test.describe('the plan on a phone', () => {
    test.use({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true})
    test('opens as high as the screen, and on the circuit that was asked for', async ({page, app, backend}) => {
        await app.open(backend, house())
        // to look at: without the tools to draw
        await page.locator('#phone-edit').tap()
        await page.locator('#tab-sit').tap()
        await expect(page.locator('#sit-tools')).toBeHidden()
        const sheet = page.locator('#sit-sheet'),
            size = await sheet.boundingBox()
        expect(size.width).toBeGreaterThan(700)
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
        await app.tab('circuits')
        await page.locator('#circuit-K2').tap()
        await page.locator('#circuit-to-plan').tap()
        // the oven, at the top of the plan, is in sight
        const oven = await page.locator('#sit-item-i3').boundingBox(),
            bar = await page.locator('.bottomnav').boundingBox()
        expect(oven.x).toBeGreaterThan(0)
        expect(oven.x + oven.width).toBeLessThan(390)
        expect(oven.y + oven.height).toBeLessThan(bar.y)
        // a circuit further down: every point of it, above the bar with the places
        await app.tab('circuits')
        await page.locator('#circuit-K1').tap()
        await page.locator('#circuit-to-plan').tap()
        for (const id of ['i1', 'i2']) {
            const point = await page.locator('#sit-item-' + id).boundingBox()
            expect(point.y).toBeGreaterThan(110)
            expect(point.y + point.height).toBeLessThan(bar.y)
        }
        // one finger moves it
        const before = await sheet.boundingBox(),
            cdp = await page.context().newCDPSession(page),
            touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y, id: 1}]})
        await touch('touchStart', 300, 500)
        for (const x of [260, 220, 180]) await touch('touchMove', x, 500)
        await touch('touchEnd')
        await expect.poll(async () => (await sheet.boundingBox()).x).toBeLessThan(before.x - 60)
    })
})

test('the cables of a whole board at once, and one step back', async ({page, app, backend}) => {
    await app.open(backend, house())
    await app.tab('home')
    await page.locator('#meter-cables').click()
    await page.locator('#cables-board-0').check()
    await page.locator('#cables-bulk-placement').selectOption('inwand')
    await page.locator('#cables-bulk-proposals').click()
    await expect(page.locator('#cables-cable-K1')).toHaveValue('XVB Cca 3G2,5')
    await expect(page.locator('#cables-placement-K2')).toHaveValue('inwand')
    const saved = await app.save(backend)
    expect(saved.een[0].tree[0].children[0].children.map((circuit) => circuit.p.kabel)).toEqual(['XVB Cca 3G2,5', 'XVB Cca 3G2,5'])
    await page.locator('#btn-undo').click()
    await expect(page.locator('#cables-cable-K1')).toHaveValue('')
    await expect(page.locator('#cables-placement-K2')).toHaveValue('')
})

test('a circuit of the list leads to its place on the schema and on the plan', async ({page, app, backend}) => {
    await app.open(backend, house())
    await app.tab('circuits')
    await page.locator('#circuit-K1').click()
    await page.locator('#circuit-to-schema').click()
    await expect(page.locator('#eds-props')).toBeVisible()
    await expect(page.locator('#tab-een')).toHaveClass(/on/)
    await app.tab('circuits')
    await page.locator('#circuit-K1').click()
    await page.locator('#circuit-to-plan').click()
    await expect(page.locator('#tab-sit')).toHaveClass(/on/)
})
