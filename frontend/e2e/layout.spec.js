// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The layout on screens of different sizes: the side panels reach to the bottom of the window, the situatieschema fits in the window,
// and on a phone the panels stand above and below the drawing, the top bar stays short and the Eigenschappen sit along the bottom.
import {test, expect, t, FAKE_USER, openMenu} from './fixtures.js'
import {withCircuit} from './data.js'
import {REAL} from './mode.js'

const placed = (id, x, y) => ({id: 'i' + id, kind: 'sym', node: id, x, y, r: 0, s: 7})
// the board and the light are placed, the socket is not
const plan = () => ({...withCircuit(), sit: [{id: 's1', name: 'Plattegrond 1', walls: [], items: [placed('B', 200, 60), placed('L', 120, 60)]}]})
const bottomOf = async (locator) => {
    const box = await locator.boundingBox()
    // (null for a moment while a tab changes: asked again)
    return box ? box.y + box.height : NaN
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

    test('schemas open in calm view mode; Bewerken reveals tools and bottom drawers sit above the bottom bar', async ({page, app, backend}) => {
        await app.open(backend, plan())
        // one line at the top; the places to work are at the bottom, within reach of a thumb, the rest in the menu
        expect((await page.locator('#top-bar').boundingBox()).height).toBeLessThan(64)
        const places = await page.locator('.bottomnav').boundingBox()
        expect(places.y + places.height).toBeCloseTo(844, -1)
        for (const id of ['home', 'circuits', 'een', 'sit', 'inspect']) await expect(page.locator('#tab-' + id)).toBeInViewport()
        await expect(page.locator('#tab-account')).toBeHidden()
        // nothing is wider than the screen
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
        // eendraadschema opens in view mode: sheet picker chip, Bewerken button (>= 44px), drawing near the top without panels crowding it
        const picker = await page.locator('#eds-page-picker').boundingBox(),
            editBtn = await page.locator('#eds-edit-toggle').boundingBox(),
            drawing = await page.locator('#eds-sheet-1').boundingBox()
        expect(picker.height).toBeGreaterThanOrEqual(44)
        expect(editBtn.height).toBeGreaterThanOrEqual(44)
        expect(drawing.y).toBeLessThan(140)
        await expect(page.locator('#eds-palette')).toHaveCount(0)
        // tap Bewerken to show bottom dock, open Opbouw drawer, tap an element -> Eigenschappen slide up above .bottomnav
        await page.locator('#eds-edit-toggle').tap()
        await expect(page.locator('#eds-mobile-dock')).toBeVisible()
        const dock = await page.locator('#eds-mobile-dock').boundingBox()
        expect(dock.y + dock.height).toBeLessThanOrEqual(places.y + 1)
        await page.locator('#eds-mobile-tree').tap()
        await expect.poll(() => bottomOf(page.locator('#eds-tree-drawer'))).toBeLessThanOrEqual(dock.y + 1)
        await page.locator('#eds-tree').getByText('Gang licht').tap()
        await expect.poll(() => bottomOf(page.locator('#eds-props-drawer'))).toBeLessThanOrEqual(dock.y + 1)
        await expect(page.locator('#eds-delete')).toBeInViewport()
        await page.locator('#eds-close').tap()
        await expect(page.locator('#eds-props')).toHaveCount(0)
        // situatieschema opens in view mode: full-width plan, circuit filter + Weergave on one line, no tool rail until Bewerken
        await app.tab('sit')
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
        await expect(page.locator('#sit-tools')).toHaveCount(0)
        await expect(page.locator('#sit-view-circuit')).toBeVisible()
        await expect(page.locator('#sit-view-more')).toBeVisible()
        const sheet = await page.locator('.row .main svg.sheet').boundingBox()
        expect(sheet.width).toBeGreaterThan(340)
        expect(sheet.y).toBeLessThan(200)
        // tap Bewerken -> tool rail and bottom dock appear; open Nergens geplaatst drawer and place the socket
        await page.locator('#sit-edit-toggle').tap()
        await expect(page.locator('#sit-tools')).toBeVisible()
        const sitDock = await page.locator('#sit-mobile-dock').boundingBox()
        expect(sitDock.y + sitDock.height).toBeLessThanOrEqual(places.y + 1)
        await page.locator('#sit-mobile-unplaced').tap()
        await expect.poll(() => bottomOf(page.locator('#sit-unplaced-drawer'))).toBeLessThanOrEqual(sitDock.y + 1)
        // first tap arms it and closes the drawer so the plan and placing bar are ready above .mobile-dock and .bottomnav
        await page.locator('#sit-unplaced .unprow button').first().tap()
        await expect(page.locator('#sit-placing')).toBeInViewport()
        await expect.poll(() => bottomOf(page.locator('#sit-placing'))).toBeLessThanOrEqual(sitDock.y + 1)
        // tap on the plan places it and selects it: Eigenschappen slide up above .mobile-dock and .bottomnav
        const spot = await app.sheetPoint(80, 120)
        await page.touchscreen.tap(spot.x, spot.y)
        await expect(page.locator('#sit-props')).toBeInViewport()
        await expect.poll(() => bottomOf(page.locator('#sit-props-drawer'))).toBeLessThanOrEqual(sitDock.y + 1)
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
            await openMenu(page)
            await page.locator('#language-select').selectOption(language)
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

// without a connection, while others have the project open too: the words give way, never a button
test('the top bar keeps every button on the screen with all its labels, from a phone to a wide screen', async ({page, app, backend}) => {
    await page.route('**/api/projects/*/presence**', (route) =>
        route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({others: [{name: 'Bob Voorbeeld', me: false}, {name: 'Carol Voorbeeld', me: false}], version: 0})}),
    )
    await page.setViewportSize({width: 1600, height: 800})
    await app.open(backend, withCircuit())
    await expect(page.locator('#presence')).toBeVisible()
    await app.treeRow('Gang licht').click()
    await page.locator('#eds-delete').click()
    backend.offline = true
    await page.keyboard.press('Alt+s')
    await expect(page.locator('#offline-status')).toHaveText(t('offline.pending', {count: 1}))
    for (const width of [390, 768, 1024, 1100, 1141, 1280, 1321, 1440, 1600]) {
        await page.setViewportSize({width, height: 800})
        for (const id of ['#btn-undo', '#btn-redo', '#btn-more']) {
            await expect.poll(async () => page.locator(id).evaluate((button) => button.getBoundingClientRect().right), {message: id + ' ' + width, timeout: 3000}).toBeLessThanOrEqual(width)
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth), 'width ' + width).toBeLessThanOrEqual(width)
    }
})
