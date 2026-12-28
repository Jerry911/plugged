// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// An empty project: how to begin (the start card), no counts of what is missing yet, and saving and the PDF without a menu.
import {test, expect, t, fromMenu} from './fixtures.js'
import {project, withCircuit} from './data.js'

test('an empty project asks how to begin and shows no warnings; with the plan: the templates open at once', async ({page, app, backend}) => {
    await app.open(backend)
    await expect(page.locator('#start-card')).toBeVisible()
    for (const id of ['tab-een-errors', 'tab-een-warnings', 'tab-sit-unplaced']) await expect(page.locator('#' + id)).toHaveCount(0)
    await expect(page.locator('#btn-verify')).toHaveText(t('verify.button'))
    // Controleer itself still says what is missing
    await page.locator('#btn-verify').click()
    await expect(page.locator('#verify-panel')).toContainText('waarschuwingen')
    await page.locator('#verify-close').click()
    await page.locator('#start-template').click()
    await expect(page.locator('#tab-sit')).toHaveClass(/on/)
    await expect(page.locator('#template-dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    // back and forth: the choice was for once
    await app.tab('een')
    await app.tab('sit')
    await expect(page.locator('#template-dialog')).toHaveCount(0)
})
test('with an own plan: the file is asked for', async ({page, app, backend}) => {
    await app.open(backend)
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#start-underlay').click()])
    expect(await chooser.element().getAttribute('id')).toBe('sit-underlay-file')
})
test('with the board: 300 mA, 30 mA and a first circuit, selected; a socket in it gives no error about the differentieel', async ({page, app, backend}) => {
    await app.open(backend)
    await page.locator('#start-board').click()
    await expect(page.locator('#start-card')).toHaveCount(0)
    await expect(page.locator('#eds-label')).toHaveValue('A')
    // (changes within half a second are one step of undo)
    await page.waitForTimeout(600)
    await app.add('stopcontact_pekid')
    await expect(page.locator('#tab-een-errors')).toHaveCount(0)
    const doc = await app.save(backend),
        group = doc.een[0].tree[0].children[0].children[0]
    expect(group).toMatchObject({type: 'diff', p: {delta: 30}, children: [{type: 'kring', label: 'A', children: [{type: 'stopcontact_pekid'}]}]})
    // one undo for the socket, one for the start: the card is back
    await page.locator('#btn-undo').click()
    await page.locator('#btn-undo').click()
    await expect(page.locator('#start-card')).toBeVisible()
})
test('the cross puts the card away until the next new project; saving and the PDF are in the bar', async ({page, app, backend}) => {
    await app.open(backend)
    await page.locator('#start-close').click()
    await expect(page.locator('#start-card')).toHaveCount(0)
    await app.add('kring')
    await page.locator('#bar-save').click()
    await expect(app.status()).toHaveText(t('app.saved'))
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#bar-pdf').click()])
    expect(download.suggestedFilename()).toMatch(/\.pdf$/)
    await page.keyboard.press('Alt+n')
    await expect(page.locator('#start-card')).toBeVisible()
})
test('Kaderinfo marks what the inspection asks', async ({page, app, backend}) => {
    await app.open(backend)
    await fromMenu(page, 'btn-footer')
    await expect(page.locator('label[for="footer-straat"] .required')).toBeVisible()
    await expect(page.locator('label[for="footer-dossier"] .required')).toHaveCount(0)
    await expect(page.locator('#footer-required')).toContainText(t('footer.required'))
})
test('the simple view shows only what the inspection needs, and is switched off again in the account', async ({page, app, backend}) => {
    await app.open(backend)
    await expect(page.locator('#tab-wire')).toHaveCount(1)
    await page.locator('#start-simple').check()
    for (const id of ['tab-wire', 'tab-comp', 'eds-free-hierarchy']) await expect(page.locator('#' + id)).toHaveCount(0)
    await page.locator('#start-board').click()
    await expect(page.locator('#eds-props')).toBeVisible()
    for (const id of ['eds-insert', 'eds-rotate-cw']) await expect(page.locator('#' + id)).toHaveCount(0)
    await expect(page.locator('#eds-delete')).toBeVisible()
    await page.reload()
    await expect(page.locator('#tab-sit')).toBeVisible()
    await expect(page.locator('#tab-wire')).toHaveCount(0)
    await fromMenu(page, 'tab-account')
    await page.locator('#account-simple-on').uncheck()
    await expect(page.locator('#tab-wire')).toHaveCount(1)
    await expect(page.locator('#tab-comp')).toHaveCount(1)
})
test('a project with a bedradingsschema keeps that tab in the simple view', async ({page, app, backend}) => {
    await app.open(backend, project({wire: [{id: 'w1', name: 'Bedrading', walls: [], items: [{id: 'x', kind: 'text', x: 50, y: 50, txt: 'Motor', s: 4, r: 0}], wires: [], boxes: []}]}))
    await page.evaluate(() => localStorage.setItem('plugged.simpleView', '1'))
    await page.reload()
    await expect(page.locator('#tab-wire')).toHaveCount(1)
    await expect(page.locator('#tab-comp')).toHaveCount(0)
})
test('a stored project that is still loading shows no start card', async ({page, app, backend}) => {
    let release
    const wait = new Promise((resolve) => (release = resolve))
    await page.route('**/api/projects/summaries', async (route) => {
        await wait
        await route.fallback()
    })
    const opened = app.open(backend, withCircuit())
    await expect(page.locator('#tab-comp')).toHaveCount(1)
    await page.waitForTimeout(300)
    await expect(page.locator('#start-card')).toHaveCount(0)
    release()
    await opened
    await expect(page.locator('#eds-tree')).toContainText('Gang licht')
    await expect(page.locator('#start-card')).toHaveCount(0)
})
