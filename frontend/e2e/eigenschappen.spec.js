// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The Eigenschappen of the eendraadschema: the next element with a question mark, a letter that no other page uses and the usual cables to choose from.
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
