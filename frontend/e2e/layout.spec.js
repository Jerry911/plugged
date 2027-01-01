// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The layout on screens of different sizes: the side panels reach to the bottom of the window, the situatieschema fits in the window,
// and on a phone the panels stand above and below the drawing, the top bar stays short and the Eigenschappen sit along the bottom.
import {test, expect, t, FAKE_USER} from './fixtures.js'
import {withCircuit} from './data.js'
import {REAL} from './mode.js'

const placed = (id, x, y) => ({id: 'i' + id, kind: 'sym', node: id, x, y, r: 0, s: 7})
// the board and the light are placed, the socket is not
const plan = () => ({...withCircuit(), sit: [{id: 's1', name: 'Plattegrond 1', walls: [], items: [placed('B', 200, 60), placed('L', 120, 60)]}]})
const bottomOf = async (locator) => {
    const box = await locator.boundingBox()
    return box.y + box.height
}

test.describe('a desktop screen', () => {
    for (const viewport of [
        {width: 1500, height: 1000},
        {width: 1280, height: 720},
    ])
        test(`${viewport.width}x${viewport.height}: the panels reach to the bottom of the window, the plan takes all the width between them`, async ({page, app, backend}) => {
            await page.setViewportSize(viewport)
            await app.open(backend, plan())
            // eendraadschema: palette and Opbouw down to 10 px above the bottom, no white space under Opbouw
            const palette = page.locator('#eds-palette')
            await expect.poll(() => bottomOf(palette)).toBeCloseTo(viewport.height - 10, -1)
            expect(await bottomOf(page.locator('#eds-tree'))).toBeGreaterThan(viewport.height - 40)
            await app.tab('sit')
            const left = page.locator('.row > .side'),
                right = page.locator('#sit-unplaced-panel'),
                sheet = page.locator('.row .main svg.sheet')
            await expect.poll(() => bottomOf(left)).toBeCloseTo(viewport.height - 10, -1)
            await expect.poll(() => bottomOf(right)).toBeCloseTo(viewport.height - 10, -1)
            // no white space between the drawing and the panel on its right
            const before = await sheet.boundingBox(),
                rightBox = await right.boundingBox()
            expect(rightBox.x - (before.x + before.width)).toBeLessThan(40)
            // the toggle of the right panel sits above the drawing, in the line of the page buttons
            const toggle = await page.locator('#sit-unplaced-toggle').boundingBox(),
                sheetBox = await sheet.boundingBox()
            expect(toggle.y + toggle.height).toBeLessThan(sheetBox.y)
            // collapsed, the panel takes no room: the row ends at the toggle
            await page.locator('#sit-unplaced-toggle').click()
            await expect.poll(async () => (await right.boundingBox()).width).toBe(0)
            await expect(page.locator('#sit-unplaced-toggle')).toBeVisible()
            // and the drawing takes its place
            await expect.poll(async () => (await sheet.boundingBox()).width).toBeGreaterThan(before.width + 200)
            await expect.poll(async () => (await sheet.boundingBox()).x + (await sheet.boundingBox()).width).toBeGreaterThan(viewport.width - 50)
            // Componenten: the list down to the bottom too
            await app.tab('comp')
            await expect.poll(() => bottomOf(page.locator('#comp-menu'))).toBeCloseTo(viewport.height - 10, -1)
        })

    test('the Eigenschappen of both drawings look the same: heading, close button, icon buttons with a hover text', async ({page, app, backend}) => {
        await app.open(backend, plan())
        await page.locator('#eds-tree').getByText('Gang licht').click()
        await expect(page.locator('#eds-props.props #eds-props-title')).toHaveText(t('oneWire.properties'))
        await expect(page.locator('#eds-rotate-cw')).toHaveAttribute('title', t('oneWire.toolbar.rotateClockwiseTitle', {degrees: 15}))
        await app.tab('sit')
        await page.locator('#sit-tool-select').click()
        // the light: its marking A2 is next to it; click the symbol itself
        await page.locator('svg.sheet g[style*="move"]').nth(1).click()
        await expect(page.locator('#sit-props.props #sit-props-heading')).toHaveText(t('situation.properties'))
        await page.locator('#sit-rotate-90').hover()
        await expect(page.locator('#sit-rotate-90')).toHaveAttribute('title', t('situation.rotateClockwiseTitle', {degrees: 90}))
        await page.locator('#sit-delete').click()
        await expect(page.locator('#sit-props')).toHaveCount(0)
        await expect(page.locator('#sit-unplaced')).toContainText('Gang licht')
    })
})

test.describe('a phone', () => {
    test.use({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true})

    test('the top bar keeps to a few lines, the panels stand above and below the drawing, the Eigenschappen along the bottom', async ({page, app, backend}) => {
        await app.open(backend, plan())
        // one line: the places are along the bottom, what is used less is in the menu
        expect((await page.locator('#top-bar').boundingBox()).height).toBeLessThan(70)
        const nav = await page.locator('.bottomnav').boundingBox()
        expect(nav.y + nav.height).toBeCloseTo(844, 0)
        await page.locator('#btn-more').tap()
        await expect(page.locator('#tab-wire')).toHaveText(t('tabs.wiringShort'))
        await expect(page.locator('#tab-account .bar-text')).toBeVisible()
        // every row has its icon, the language too
        await expect(page.locator('#more-menu button:not(:has(.ico))')).toHaveCount(0)
        await expect(page.locator('#more-menu .moremenu-language .ico')).toBeVisible()
        await page.locator('#btn-more').tap()
        await expect(page.locator('#tab-wire')).toHaveCount(0)
        // nothing is wider than the screen
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
        // eendraadschema: the palette and Opbouw above the drawing, as wide as the screen
        const palette = await page.locator('#eds-palette').boundingBox(),
            drawing = await page.locator('#eds-sheet-1').boundingBox()
        expect(palette.width).toBeGreaterThan(350)
        expect(drawing.y).toBeGreaterThan(palette.y + palette.height - 1)
        // a tap on an element opens its Eigenschappen at the bottom of the screen
        await page.locator('#eds-tree').getByText('Gang licht').tap()
        const props = await page.locator('#eds-props').boundingBox()
        // (on the bar with the places, not behind it)
        expect(props.y + props.height).toBeLessThanOrEqual(nav.y + 1)
        expect(props.y + props.height).toBeGreaterThan(nav.y - 10)
        await expect(page.locator('#eds-delete')).toBeInViewport()
        await page.locator('#eds-close').tap()
        // situatieschema: the drawing as wide as the screen, the list of what is not placed under it, with words on its toggle
        await app.tab('sit')
        const sheet = await page.locator('.row .main svg.sheet').boundingBox()
        expect(sheet.width).toBeGreaterThan(340)
        const right = await page.locator('#sit-unplaced-panel').boundingBox()
        expect(right.y).toBeGreaterThan(sheet.y + sheet.height - 1)
        await expect(page.locator('#sit-unplaced-toggle .paneltoggle-text')).toBeVisible()
        // a tap on the socket brings the drawing back on the screen, to tap where it goes
        await page.locator('#sit-unplaced .unprow button').first().tap()
        await expect(page.locator('#sit-placing')).toBeInViewport()
        // a second tap places it in the middle and selects it: its Eigenschappen are in reach at the bottom
        await page.locator('#sit-unplaced .unprow button').first().tap()
        await expect(page.locator('#sit-props')).toBeInViewport()
        await page.locator('#sit-rotate-90').tap()
        await page.locator('#sit-delete').tap()
        await expect(page.locator('#sit-props')).toHaveCount(0)
    })

    test('the tabs of Account en beheer wrap to the width of the screen, in every language', async ({page, app, backend}) => {
        // the user of the real application is its administrator; the fake one is made one here
        if (!REAL) {
            const json = (body) => ({status: 200, contentType: 'application/json', body: JSON.stringify(body)})
            const admin = {...FAKE_USER, admin: true, primary: true}
            await page.route('**/api/auth/status', (route) => route.fulfill(json({setupRequired: false, adminEmail: 'admin@school.be', user: admin})))
            await page.route('**/api/admin/groups', (route) => route.fulfill(json([])))
            await page.route('**/api/admin/users', (route) => route.fulfill(json([{...admin, created: '2026-09-01T08:00:00', ownedGroups: []}])))
        }
        await app.open(backend)
        for (const language of ['nl', 'fr', 'en']) {
            await page.locator('#btn-more').tap()
            await page.locator('#language-select').selectOption(language)
            if (await page.locator('#more-menu').isVisible()) await page.locator('#btn-more').tap()
            await app.tab('account')
            await expect(page.locator('#admin-tab-symbols')).toBeVisible()
            for (const id of ['account-tab-account', 'account-tab-rules', 'admin-tab-users', 'admin-tab-groups', 'admin-tab-symbols']) {
                const box = await page.locator('#' + id).boundingBox()
                expect(box.x + box.width, id + ' ' + language).toBeLessThanOrEqual(390)
                // the name of a tab stays on one line
                expect(box.height, id + ' ' + language).toBeLessThan(40)
            }
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
        }
    })

    test('the list of users fits the screen: the buttons of an account on one line, Verwijderen only a trash can', async ({page, app, backend}, run) => {
        test.skip(REAL, 'the real application has no other accounts to show')
        const json = (body) => ({status: 200, contentType: 'application/json', body: JSON.stringify(body)})
        const admin = {...FAKE_USER, admin: true, primary: true, created: '2026-09-01T08:00:00', lastLogin: '2026-11-20T21:24:00', loginCount: 68}
        const other = {id: 7, name: 'Testa', surname: 'Voorbeeldenaar-Langenaam', email: 'testa.voorbeeldenaar.langenaam@example.be', admin: false, approved: true}
        const users = [admin, {...other, created: '2026-11-05T09:00:00', lastLogin: '2026-11-05T14:12:00', loginCount: 1, ownedGroups: []}]
        await page.route('**/api/auth/status', (route) => route.fulfill(json({setupRequired: false, adminEmail: 'admin@school.be', user: admin})))
        await page.route('**/api/admin/groups', (route) => route.fulfill(json([])))
        await page.route('**/api/admin/users', (route) => route.fulfill(json(users)))
        await app.open(backend)
        await app.tab('account')
        await page.locator('#admin-tab-users').click()
        await expect(page.locator('#users-delete-7')).toBeVisible()
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
        const boxes = await Promise.all(['#users-password-7', '#users-promote-7', '#users-delete-7'].map((id) => page.locator(id).boundingBox()))
        boxes.forEach((box) => {
            expect(Math.abs(box.y - boxes[0].y)).toBeLessThan(1)
            expect(Math.abs(box.height - boxes[0].height)).toBeLessThan(1)
            expect(box.x + box.width).toBeLessThanOrEqual(390)
        })
        await expect(page.locator('#users-delete-7 .userslabel')).toBeHidden()
        await expect(page.locator('#users-delete-7')).toHaveAccessibleName(t('users.delete'))
        // without the header of the table, every line says what it is
        const before = await page.locator('#users-login-7').evaluate((cell) => getComputedStyle(cell, '::before').content)
        expect(before).toContain(t('users.lastLogin'))
        await page.screenshot({path: run.outputPath('users-phone.png')})
    })
})
