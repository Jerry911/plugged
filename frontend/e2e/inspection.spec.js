// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// "Naar keuring": the numbered checklist toward inspection, circuit lettering proposal (never auto-filled), Kaderinfo/measurements
// shortcuts, board sticker labels CSV download, and PDF export.
import {readFileSync} from 'node:fs'
import {test, expect} from './fixtures.js'
import {node, project} from './data.js'

const house = () =>
    project({
        name: 'Woning Peeters',
        een: [
            {
                id: 'e1',
                name: 'Hoofdbord',
                tree: [
                    node('A', 'aansluiting', [
                        node('B', 'bord', [
                            node('D', 'diff', [
                                node('K1', 'kring', [node('S1', 'stopcontact')], {label: 'A', p: {bescherming: 'automatisch', polen: 2, amp: 20, curve: 'C', kabel: 'XVB 3G2,5', tekst: 'Keuken'}}),
                                node('K2', 'kring', [node('L1', 'lichtpunt')], {label: '', p: {bescherming: 'automatisch', polen: 2, amp: 16, curve: 'B', kabel: 'XVB 3G1,5', tekst: 'Living'}}),
                                node('K3', 'kring', [node('S2', 'stopcontact')], {label: '', p: {bescherming: 'automatisch', polen: 2, amp: 20, curve: 'C', kabel: 'XVB 3G2,5', tekst: 'Garage'}}),
                            ]),
                        ]),
                    ]),
                ],
            },
        ],
    })

test('Naar keuring previews and applies circuit letters only on click (one undo step), opens Kaderinfo/Metingen and downloads board labels', async ({page, app, backend}) => {
    await app.open(backend, house())
    await page.locator('#tab-inspect').click()
    await expect(page.locator('#page-inspection')).toBeVisible()
    // hard rule: existing letters stay, unlabeled circuits are NOT auto-filled until the user explicitly confirms
    await expect(page.locator('#inspect-letters-preview')).toBeVisible()
    await expect(page.locator('#inspect-letters-apply')).toHaveCount(0)
    let saved = await app.save(backend)
    expect(saved.een[0].tree[0].children[0].children[0].children.map((c) => c.label)).toEqual(['A', '', ''])
    // open preview, verify proposed letters B and C, then apply in one click
    await page.locator('#inspect-letters-preview').click()
    await expect(page.locator('#inspect-letters-proposal')).toBeVisible()
    await page.locator('#inspect-letters-apply').click()
    saved = await app.save(backend)
    expect(saved.een[0].tree[0].children[0].children[0].children.map((c) => c.label)).toEqual(['A', 'B', 'C'])
    // single undo step reverts all applied letters at once
    await page.locator('#btn-undo').click()
    saved = await app.save(backend)
    expect(saved.een[0].tree[0].children[0].children[0].children.map((c) => c.label)).toEqual(['A', '', ''])
    // re-apply via redo and download board sticker labels CSV
    await page.locator('#btn-redo').click()
    const [csv] = await Promise.all([page.waitForEvent('download'), page.locator('#inspect-labels-csv').click()])
    expect(csv.suggestedFilename()).toContain('.csv')
    const content = readFileSync(await csv.path(), 'utf8')
    expect(content).toContain('A;Keuken;20 A;')
    expect(content).toContain('B;Living;16 A;')
    // Kaderinfo and Metingen open the shared footer dialog on the right field
    await page.locator('#inspect-footer-open').click()
    await expect(page.locator('#footer-dialog')).toBeVisible()
    await page.locator('#footer-close').click()
    await page.locator('#inspect-measurements-open').click()
    await expect(page.locator('#footer-aardingsweerstand')).toBeFocused()
    await page.locator('#footer-close').click()
})
