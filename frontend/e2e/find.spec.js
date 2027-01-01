// SPDX-License-Identifier: AGPL-3.0-only
// Finding the circuits of a house: everything is on the plan without a number, one breaker is off, and a tap on what is off numbers it.
import {test, expect} from './fixtures.js'
import {project} from './data.js'

const sym = (id, type, x, y) => ({id, kind: 'sym', type, x, y, r: 0, s: 7})
const house = () =>
    project({
        name: 'Woning',
        sit: [
            {
                id: 's1',
                name: 'Gelijkvloers',
                walls: [
                    {id: 'w1', x1: 20, y1: 20, x2: 140, y2: 20},
                    {id: 'w2', x1: 140, y1: 20, x2: 140, y2: 110},
                    {id: 'w3', x1: 140, y1: 110, x2: 20, y2: 110},
                    {id: 'w4', x1: 20, y1: 110, x2: 20, y2: 20},
                ],
                items: [sym('s', 'stopcontact_pekid', 40, 24), sym('l', 'lichtpunt', 80, 60), sym('w', 'schakelaar', 120, 24)],
            },
        ],
    })

test.describe('a phone', () => {
    test.use({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true})
    test('breaker B is off: what is tapped becomes B1, B2; a lamp asks for its switch; the circuits become the eendraadschema', async ({page, app, backend}) => {
        await app.open(backend, house())
        await app.tab('circuits')
        await page.locator('#circuits-view-find').tap()
        await page.locator('#find-letter').fill('b')
        await page.locator('#find-start').tap()
        await page.locator('[data-symbol="s"]').tap()
        await expect(page.locator('[data-symbol="s"]')).toHaveText('B1')
        await page.locator('[data-symbol="l"]').tap()
        // a lamp without a switch is not done
        await expect(page.locator('#find-point-done')).toBeDisabled()
        await page.locator('[data-symbol="w"]').tap()
        await expect(page.locator('[data-symbol="w"]')).toHaveText('B2')
        await page.locator('#find-point-done').tap()
        await page.locator('#find-circuit-done').tap()
        await expect(page.locator('#find-letter')).toHaveValue('C')
        const saved = await app.save(backend)
        expect(Object.fromEntries(saved.sit[0].items.map((item) => [item.id, item.mark]))).toEqual({s: 'B1', l: 'B2', w: 'B2'})
        await page.locator('#find-make').tap()
        await expect(page.locator('#generate-ok')).toBeEnabled()
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    })
})
