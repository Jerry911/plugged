// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The situatieschema: drawing walls and rooms, placing doors, windows, symbols and text, selecting and editing, and the list of
// components that are not placed yet. Everything is done with the real mouse on the drawing; the result is checked in the saved project.
import {test, expect, t} from './fixtures.js'
import {node, project, withCircuit} from './data.js'

const SIT_TOOLS = {Selecteer: 'select', Muur: 'wall', Kamer: 'room', Deur: 'door', Raam: 'window', Symbool: 'sym', Tekst: 'text', Wis: 'erase'}
// a tool of the situatieschema by its Dutch name (the tests read like the user guide), found by its id
const tool = (page, name) => page.locator('#sit-tool-' + SIT_TOOLS[name])
const sit = async (app, backend) => (await app.save(backend)).sit[0]
const wall = (id, x1, y1, x2, y2) => ({id, x1, y1, x2, y2})
const withItems = (items, walls = [], base = withCircuit()) => ({...base, sit: [{id: 's1', name: 'Plattegrond 1', walls, items}]})
// the board counts as a component too: it has to be placed as well
const everything = () => [placed('B', 200, 60), placed('S', 80, 60), placed('L', 120, 60)]
const placed = (id, x, y, extra = {}) => ({id: 'i' + id, kind: 'sym', node: id, x, y, r: 0, s: 7, ...extra})
const goto = async (page, app, backend, doc) => {
    await app.open(backend, doc)
    await app.tab('sit')
    await expect(tool(page, 'Selecteer')).toBeVisible()
}
const unplaced = (page) => page.locator('#sit-unplaced-title')

test.describe('walls and rooms', () => {
    test('walls are drawn as a chain; clicking the last point again stops; right click goes back to Selecteer', async ({page, app, backend}) => {
        await goto(page, app, backend, project())
        await tool(page, 'Muur').click()
        await app.clickSheet(40, 40)
        await app.clickSheet(120, 40)
        await app.clickSheet(120, 100)
        await app.clickSheet(120, 100) // the same point again: stop
        await app.clickSheet(60, 120) // starts a new chain (one point only)
        await app.clickSheet(80, 80, {button: 'right'})
        await expect(tool(page, 'Selecteer')).toHaveClass(/on/)
        const s = await sit(app, backend)
        expect(s.walls).toHaveLength(2)
        expect(s.walls[0]).toMatchObject({x1: 40, y1: 40, x2: 120, y2: 40})
        expect(s.walls[1]).toMatchObject({x1: 120, y1: 40, x2: 120, y2: 100})
    })
    test('clicks in the footer area are ignored', async ({page, app, backend}) => {
        await goto(page, app, backend, project())
        await tool(page, 'Muur').click()
        await app.clickSheet(40, 40)
        await app.clickSheet(60, 195)
        await app.clickSheet(100, 40)
        expect((await sit(app, backend)).walls).toHaveLength(1)
    })
    test('the room tool draws four walls from two corners', async ({page, app, backend}) => {
        await goto(page, app, backend, project())
        await tool(page, 'Kamer').click()
        await app.clickSheet(40, 40)
        await app.clickSheet(140, 100)
        const s = await sit(app, backend)
        expect(s.walls).toHaveLength(4)
        expect(Math.min(...s.walls.map((w) => w.x1))).toBe(40)
        expect(Math.max(...s.walls.map((w) => w.x2))).toBe(140)
    })
    test('Escape cancels the wall that is being drawn', async ({page, app, backend}) => {
        await goto(page, app, backend, project())
        await tool(page, 'Muur').click()
        await app.clickSheet(40, 40)
        await page.keyboard.press('Escape')
        await expect(tool(page, 'Selecteer')).toHaveClass(/on/)
        await tool(page, 'Muur').click()
        await app.clickSheet(100, 40)
        await app.clickSheet(100, 40)
        expect((await sit(app, backend)).walls).toHaveLength(0)
    })
    test('while drawing, the length of the wall is shown and a typed length continues the chain', async ({page, app, backend}) => {
        await goto(page, app, backend, project()) // scale 1:50: 1 mm on the sheet = 5 cm
        await tool(page, 'Muur').click()
        await app.clickSheet(40, 40)
        await app.moveSheet(120, 40)
        const input = page.locator('#sit-dimension-input')
        await expect(input).toBeVisible()
        await input.fill('3,5')
        await input.press('Enter')
        await app.moveSheet(70, 120)
        await input.fill('200cm')
        await input.press('Enter')
        await page.keyboard.press('Escape')
        const s = await sit(app, backend)
        expect(s.walls).toHaveLength(2)
        expect(Math.hypot(s.walls[0].x2 - s.walls[0].x1, s.walls[0].y2 - s.walls[0].y1)).toBeCloseTo(70, 0) // 3,5 m at 1:50
        expect(Math.hypot(s.walls[1].x2 - s.walls[1].x1, s.walls[1].y2 - s.walls[1].y1)).toBeCloseTo(40, 0) // 200 cm
    })
    test('the room tool accepts "width x height" in metres', async ({page, app, backend}) => {
        await goto(page, app, backend, project())
        await tool(page, 'Kamer').click()
        await app.clickSheet(40, 40)
        await app.moveSheet(150, 110)
        const input = page.locator('#sit-dimension-input')
        await input.fill('4x3')
        await input.press('Enter')
        const s = await sit(app, backend)
        expect(s.walls).toHaveLength(4)
        const xs = s.walls.flatMap((w) => [w.x1, w.x2]),
            ys = s.walls.flatMap((w) => [w.y1, w.y2])
        expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(80, 0)
        expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(60, 0)
    })
    test('wall lengths follow the scale of the footer and can be hidden with the Maten switch', async ({page, app, backend}) => {
        await goto(page, app, backend, project({sit: [{id: 's1', name: 'P', walls: [wall('w', 40, 40, 140, 40)], items: []}]}))
        const sheet = page.locator('svg.sheet').first()
        await expect(sheet).toContainText('5,00 m') // 100 mm at 1:50
        // Maten is a switch under the ruler of the rail
        await page.locator('#sit-rail-measure').click()
        await page.locator('#sit-toggle-lengths').click()
        await expect(sheet).not.toContainText('5,00 m')
        await page.locator('#sit-toggle-lengths').click()
        await expect(sheet).toContainText('5,00 m')
    })
    test('a wall bends by dragging its middle (clicked first, the handle under the pointer keeps it selected); a window follows', async ({page, app, backend}) => {
        await goto(page, app, backend, project({sit: [{id: 's1', name: 'P', walls: [wall('w', 40, 60, 120, 60)], items: [{id: 'win', kind: 'window', x: 100, y: 60, r: 0, w: 10}]}]}))
        // a click right in the middle of the wall: its handle appears there, the wall stays selected
        await app.clickSheet(80, 60)
        await expect(page.locator('#sit-wall-w-bend')).toBeVisible()
        await app.dragSheet([80, 60], [80, 40])
        await expect(page.locator('#sit-wall-w')).toHaveAttribute('d', /^M40,60A/)
        const page1 = await sit(app, backend)
        expect(page1.walls[0].b).toBeCloseTo(-20, 0)
        // the window went along: on the arc, a little above the straight line, bent with it
        expect(page1.items[0].y).toBeLessThan(55)
        expect(page1.items[0].k).toBeGreaterThan(0)
        await expect(page.locator('#sit-wall-arc')).toBeVisible()
    })
    test('the length of a wall can be typed in the inspector', async ({page, app, backend}) => {
        await goto(page, app, backend, project({sit: [{id: 's1', name: 'P', walls: [wall('w', 40, 40, 140, 40)], items: []}]}))
        await app.clickSheet(90, 40)
        const len = page.locator('#sit-wall-length')
        await expect(len).toHaveValue('5,00 m')
        await len.fill('3')
        await len.press('Enter')
        const w = (await sit(app, backend)).walls[0]
        expect(Math.hypot(w.x2 - w.x1, w.y2 - w.y1)).toBeCloseTo(60, 0) // 3 m at 1:50
    })
})

test.describe('doors, windows, symbols and text', () => {
    test('doors and windows snap onto a wall, or float when no wall is near', async ({page, app, backend}) => {
        await goto(page, app, backend, project({sit: [{id: 's1', name: 'P', walls: [wall('w', 40, 40, 140, 40)], items: []}]}))
        await tool(page, 'Deur').click()
        await app.clickSheet(90, 44)
        await app.clickSheet(100, 130)
        await tool(page, 'Raam').click()
        await app.clickSheet(60, 44)
        const items = (await sit(app, backend)).items
        expect(items.map((i) => i.kind)).toEqual(['door', 'door', 'window'])
        expect(items[0]).toMatchObject({x: 90, y: 40, r: 0})
        expect(items[1]).toMatchObject({x: 100, y: 130})
        expect(items[2]).toMatchObject({x: 60, y: 40})
    })
    test('text is placed with the Tekst tool; cancelling the prompt places nothing', async ({page, app, backend, dialogs}) => {
        await goto(page, app, backend, project())
        await tool(page, 'Tekst').click()
        dialogs.answers.push('Living')
        await app.clickSheet(60, 60)
        dialogs.answers.push(null)
        await app.clickSheet(100, 60)
        await expect(page.locator('svg.sheet').first()).toContainText('Living')
        const items = (await sit(app, backend)).items
        expect(items).toHaveLength(1)
        expect(items[0]).toMatchObject({kind: 'text', txt: 'Living'})
    })
    test('the Symbool tool places a general component from the library on the sheet', async ({page, app, backend}) => {
        await goto(page, app, backend, withCircuit())
        await tool(page, 'Symbool').click()
        await app.clickSheet(80, 80) // nothing chosen yet: nothing happens
        await page.locator('#comp-stopcontact').click()
        await app.clickSheet(80, 80)
        const items = (await sit(app, backend)).items
        expect(items).toHaveLength(1)
        expect(items[0]).toMatchObject({kind: 'sym', type: 'stopcontact', x: 80, y: 80})
        expect(items[0].node).toBeUndefined()
        await expect(unplaced(page)).toContainText('(3)') // a general symbol does not place the component of the schema
    })
    test('the list of general components can be filtered by name or category', async ({page, app, backend}) => {
        await goto(page, app, backend, project())
        const list = page.locator('.compbtn[id^="comp-"]')
        const all = await list.count()
        expect(all).toBeGreaterThan(10)
        await page.locator('#comp-filter').fill('oven')
        await expect.poll(() => list.count()).toBeLessThan(all)
        await expect.poll(() => list.count()).toBeGreaterThan(0)
        await page.locator('#comp-filter').fill('zzzz')
        await expect(list).toHaveCount(0)
    })
})

test.describe('components of the eendraadschema that are not placed yet', () => {
    test('they are listed with their marking; clicking one places it and removes it from the list', async ({page, app, backend}) => {
        await goto(page, app, backend, withCircuit())
        await expect(unplaced(page)).toContainText('(3)')
        await expect(page.locator('#tab-sit-unplaced').first()).toBeVisible() // the badge on the tab
        await page.locator('#unplaced-S').dblclick()
        await expect(unplaced(page)).toContainText('(2)')
        await page.locator('#unplaced-L').dblclick()
        await page.locator('#unplaced-B').dblclick()
        await expect(page.locator('#sit-all-placed')).toBeVisible()
        const s = await sit(app, backend)
        expect(s.items.map((i) => i.node).sort()).toEqual(['B', 'L', 'S'])
        expect(new Set(s.items.map((i) => i.x + ',' + i.y)).size).toBe(3) // successive clicks do not stack them on one spot
    })
    test('"Plaats ontbrekende op dit blad" places them all', async ({page, app, backend}) => {
        await goto(page, app, backend, withCircuit())
        await page.locator('#sit-place-all').click()
        await expect(page.locator('#sit-all-placed')).toBeVisible()
        expect((await sit(app, backend)).items.map((i) => i.node).sort()).toEqual(['B', 'L', 'S'])
    })
    test('deleting a placed symbol puts it back in the list', async ({page, app, backend}) => {
        await goto(page, app, backend, withItems(everything()))
        await expect(page.locator('#sit-all-placed')).toBeVisible()
        await app.clickSheet(80, 60)
        await page.keyboard.press('Delete')
        await expect(unplaced(page)).toContainText('(1)')
        await expect(page.locator('#unplaced-S')).toBeVisible()
    })
    test('the markings of the circuit show in the list: circuit letter + point number', async ({page, app, backend}) => {
        await goto(page, app, backend, withCircuit())
        await expect(page.locator('#unplaced-S')).toContainText('K1')
        await expect(page.locator('#unplaced-L')).toContainText('K2')
    })
    test('a component can be hidden from the list and restored', async ({page, app, backend}) => {
        await goto(page, app, backend, withCircuit())
        await page.locator('#hide-S').click()
        await expect(unplaced(page)).toContainText('(2)')
        await expect(page.locator('#unplaced-S')).toHaveCount(0)
        await page.locator('#toggle-hidden').click()
        await expect(page.locator('#hidden-S')).toBeVisible()
        // the choice is part of the project: it survives saving and reloading
        await app.save(backend)
        await page.reload()
        await app.tab('sit')
        await expect(page.locator('#unplaced-S')).toHaveCount(0)
        await page.locator('#toggle-hidden').click()
        await page.locator('#unhide-S').click()
        await expect(page.locator('#unplaced-S')).toBeVisible()
        await expect(unplaced(page)).toContainText('(3)')
    })
    test('"Plaats ontbrekende" skips hidden components; hiding everything shows the all-placed message', async ({page, app, backend}) => {
        await goto(page, app, backend, withCircuit())
        await page.locator('#hide-S').click()
        await page.locator('#sit-place-all').click()
        expect((await sit(app, backend)).items.map((i) => i.node).sort()).toEqual(['B', 'L'])
        await expect(page.locator('#sit-all-placed')).toBeVisible()
    })
    test('the panel can be collapsed so the drawing grows', async ({page, app, backend}) => {
        await goto(page, app, backend, withCircuit())
        const sheet = page.locator('svg.sheet').first()
        const before = (await sheet.boundingBox()).width
        await page.locator('#sit-unplaced-toggle').click()
        await expect(page.locator('#sit-unplaced-toggle')).toBeVisible()
        await expect.poll(async () => (await sheet.boundingBox()).width).toBeGreaterThan(before)
        await page.locator('#sit-unplaced-toggle').click()
        await expect(unplaced(page)).toBeVisible()
    })
})

test.describe('selecting and editing items', () => {
    const one = () => withItems([placed('S', 100, 100)])
    test('clicking an item selects it; dragging moves it; arrow keys, R and Delete work', async ({page, app, backend}) => {
        await goto(page, app, backend, one())
        await app.clickSheet(100, 100)
        await expect(page.locator('#sit-props-title', {hasText: t('situation.selected', {kind: t('situation.kinds.sym')})})).toBeVisible()
        await app.dragSheet([100, 100], [130, 120])
        let it = (await sit(app, backend)).items[0]
        expect(it.x).toBeGreaterThan(115)
        expect(it.y).toBeGreaterThan(105)
        const x = it.x
        await page.keyboard.press('ArrowRight')
        it = (await sit(app, backend)).items[0]
        expect(it.x).toBeGreaterThan(x)
        await page.keyboard.press('r')
        it = (await sit(app, backend)).items[0]
        expect(it.r).toBeGreaterThan(0)
        await page.keyboard.press('Delete')
        expect((await sit(app, backend)).items).toHaveLength(0)
    })
    test('the inspector rotates, resizes, duplicates and deletes the selected item', async ({page, app, backend}) => {
        await goto(page, app, backend, one())
        await app.clickSheet(100, 100)
        await page.locator('#sit-rotate-90').click()
        await page.locator('#sit-size').fill('12')
        await page.locator('#sit-duplicate').click()
        let s = await sit(app, backend)
        expect(s.items).toHaveLength(2)
        expect(s.items[0]).toMatchObject({r: 90, s: 12})
        await page.locator('#sit-delete-selection').click()
        s = await sit(app, backend)
        expect(s.items).toHaveLength(1)
        await expect(page.locator('#sit-props')).toHaveCount(0)
    })
    test('clicking an empty spot clears the selection', async ({page, app, backend}) => {
        await goto(page, app, backend, one())
        await app.clickSheet(100, 100)
        await expect(page.locator('#sit-props-title', {hasText: t('situation.selected', {kind: t('situation.kinds.sym')})})).toBeVisible()
        await app.clickSheet(200, 60)
        await expect(page.locator('#sit-props')).toHaveCount(0)
    })
    test('dragging a box selects everything it touches; Shift adds; a group moves and is deleted together', async ({page, app, backend}) => {
        const doc = withItems([placed('S', 60, 60), placed('L', 100, 60)], [wall('w', 200, 150, 260, 150)])
        await goto(page, app, backend, doc)
        await app.dragSheet([40, 40], [120, 90])
        await expect(page.locator('#sit-multi-title', {hasText: t('situation.multipleSelected', {count: 2})})).toBeVisible()
        await app.dragSheet([60, 60], [60, 80])
        const s = await sit(app, backend)
        expect(s.items[0].y).toBeGreaterThan(70)
        expect(s.items[1].y).toBeGreaterThan(70)
        await page.keyboard.press('Delete')
        expect((await sit(app, backend)).items).toHaveLength(0)
        expect((await sit(app, backend)).walls).toHaveLength(1) // the wall was not in the box
    })
    test('Shift-click toggles an item in the selection', async ({page, app, backend}) => {
        await goto(page, app, backend, withItems([placed('S', 60, 60), placed('L', 120, 60)]))
        await app.clickSheet(60, 60)
        await page.keyboard.down('Shift')
        await app.clickSheet(120, 60)
        await page.keyboard.up('Shift')
        await expect(page.locator('#sit-multi-title', {hasText: t('situation.multipleSelected', {count: 2})})).toBeVisible()
        await page.keyboard.down('Shift')
        await app.clickSheet(120, 60)
        await page.keyboard.up('Shift')
        await expect(page.locator('#sit-props-title', {hasText: t('situation.selected', {kind: t('situation.kinds.sym')})})).toBeVisible()
    })
    test('the Wis tool erases walls and items', async ({page, app, backend}) => {
        await goto(page, app, backend, withItems([placed('S', 100, 100)], [wall('w', 40, 40, 140, 40)]))
        await tool(page, 'Wis').click()
        await app.clickSheet(90, 40)
        await app.clickSheet(100, 100)
        const s = await sit(app, backend)
        expect(s.walls).toHaveLength(0)
        expect(s.items).toHaveLength(0)
    })
    test('a wall can be selected, its end point dragged and deleted', async ({page, app, backend}) => {
        await goto(page, app, backend, project({sit: [{id: 's1', name: 'P', walls: [wall('w', 40, 40, 140, 40)], items: []}]}))
        await app.clickSheet(90, 40)
        await expect(page.locator('#sit-wall-length')).toBeVisible()
        await app.dragSheet([140, 40], [140, 90])
        const w = (await sit(app, backend)).walls[0]
        expect(w.y2).toBeGreaterThan(80)
        expect(w.y1).toBe(40)
        await page.keyboard.press('Delete')
        expect((await sit(app, backend)).walls).toHaveLength(0)
    })
    test('a door can be flipped in the inspector', async ({page, app, backend}) => {
        await goto(page, app, backend, project({sit: [{id: 's1', name: 'P', walls: [wall('w', 40, 40, 140, 40)], items: [{id: 'd', kind: 'door', x: 90, y: 40, r: 0, a: 30}]}]}))
        await app.clickSheet(90, 40)
        await expect(page.locator('#sit-props-title', {hasText: t('situation.selected', {kind: t('situation.kinds.door')})})).toBeVisible()
        const before = (await sit(app, backend)).items[0]
        await page.locator('#sit-mirror').click()
        const after = (await sit(app, backend)).items[0]
        expect(JSON.stringify(after)).not.toBe(JSON.stringify(before))
    })
})

test.describe('placed symbols follow the eendraadschema', () => {
    test('the text next to a symbol can be edited, cleared and reset to the marking', async ({page, app, backend}) => {
        await goto(page, app, backend, withItems([placed('S', 100, 100)]))
        const sheet = page.locator('svg.sheet').first()
        await app.clickSheet(100, 100)
        await expect(sheet).toContainText('K1')
        await page.locator('#sym-text').fill('A5')
        await expect(sheet).toContainText('A5')
        await page.locator('#sym-text').fill('')
        await expect(sheet).not.toContainText('K1')
        await page.locator('#sym-text-reset').click()
        await expect(sheet).toContainText('K1')
    })
    test('waterproof: the checkbox of a placed socket changes the component of the eendraadschema', async ({page, app, backend}) => {
        await goto(page, app, backend, withItems([placed('S', 100, 100)]))
        await app.clickSheet(100, 100)
        await page.locator('#sym-waterproof').check()
        const saved = await app.save(backend)
        expect(saved.een[0].tree[0].children[0].children[0].children[0].p.h).toBe(true)
        await app.tab('een')
        await app.treeRow('Keuken stopcontact').click()
        await expect(page.locator('#eds-waterproof')).toBeChecked()
    })
    test('waterproof set on the eendraadschema shows on the situatieschema', async ({page, app, backend}) => {
        const doc = withItems([placed('S', 100, 100)])
        doc.een[0].tree[0].children[0].children[0].children[0].p = {h: true}
        await goto(page, app, backend, doc)
        await app.clickSheet(100, 100)
        await expect(page.locator('#sym-waterproof')).toBeChecked()
    })
    test('a double socket (aantal 2) is drawn as a double socket', async ({page, app, backend}) => {
        const single = withItems([placed('S', 100, 100)])
        const double = withItems([placed('S', 100, 100)])
        double.een[0].tree[0].children[0].children[0].children[0].p = {aantal: 2}
        await goto(page, app, backend, single)
        const a = await page.locator('svg.sheet g[style*="move"]').first().innerHTML()
        await app.open(backend, double)
        await app.tab('sit')
        const b = await page.locator('svg.sheet g[style*="move"]').first().innerHTML()
        expect(b).not.toBe(a)
    })
})

test.describe('the drawing area', () => {
    test('zoom buttons in the drawing', async ({page, app, backend}) => {
        await goto(page, app, backend, project())
        const sheet = page.locator('svg.sheet').first()
        const w0 = (await sheet.boundingBox()).width
        await page.locator('#sit-zoom-in').click()
        await expect.poll(async () => (await sheet.boundingBox()).width).toBeGreaterThan(w0)
        await page.locator('#sit-zoom-reset').click()
        await expect(page.locator('#sit-zoom-reset')).toHaveText('100%')
        await page.locator('#sit-zoom-out').click()
        await expect.poll(async () => (await sheet.boundingBox()).width).toBeLessThan(w0)
    })
    test('drawing still works while zoomed in', async ({page, app, backend}) => {
        await goto(page, app, backend, project())
        await page.locator('#sit-zoom-in').click()
        await tool(page, 'Kamer').click()
        // zoomed in around the middle of what was in view
        await app.clickSheet(120, 70)
        await app.clickSheet(180, 110)
        expect((await sit(app, backend)).walls).toHaveLength(4)
    })
    test('grid snapping is on by default; "Vrij" in the grid choice turns it off', async ({page, app, backend}) => {
        await goto(page, app, backend, project())
        const grid = page.locator('#sit-grid')
        await expect(grid).toHaveValue('5')
        await tool(page, 'Muur').click()
        await app.clickSheet(41.3, 40.2)
        await app.clickSheet(103.7, 40.2)
        let w = (await sit(app, backend)).walls[0]
        expect(Number.isInteger(w.x1 / 5) || Number.isInteger(w.x1)).toBe(true)
        await grid.selectOption('free')
        await tool(page, 'Muur').click()
        await app.clickSheet(41.3, 80.2)
        await app.clickSheet(103.7, 80.2)
        w = (await sit(app, backend)).walls[1]
        expect(Math.abs(w.x1 - 41.3)).toBeLessThan(1)
    })
})

test.describe('starter templates', () => {
    test('an empty sheet offers a template; the terraced house fills this sheet and adds a sheet for the first floor', async ({page, app, backend}) => {
        await goto(page, app, backend, project())
        await expect(page.locator('#sit-empty')).toBeVisible()
        await page.locator('#sit-empty-template').click()
        await expect(page.locator('#template-dialog')).toBeVisible()
        await expect(page.locator('#template-dialog .tplcard')).toHaveCount(4)
        await page.locator('#template-terraced-use').click()
        await expect(page.locator('#template-dialog')).toHaveCount(0)
        await expect(page.locator('#sit-empty')).toHaveCount(0)
        const doc = await app.save(backend)
        expect(doc.sit).toHaveLength(2)
        doc.sit.forEach((sheet) => {
            expect(sheet.walls.length).toBeGreaterThan(5)
            expect(sheet.items.some((item) => item.kind === 'door')).toBe(true)
            expect(sheet.items.some((item) => item.kind === 'text')).toBe(true)
        })
    })
    test('a template fills the sheet: the detached house of a project at 1:75 is drawn at 1:50', async ({page, app, backend}) => {
        const base = project()
        await goto(page, app, backend, {...base, footer: {...base.footer, schaal: '1:75'}})
        await page.locator('#sit-empty-template').click()
        await expect(page.locator('#template-detached-scale')).toHaveText('De schaal van het project wordt 1:50')
        await page.locator('#template-detached-use').click()
        const doc = await app.save(backend)
        expect(doc.footer.schaal).toBe('1:50')
        // 12 x 8 m: 240 x 160 mm of the 277 x 170 mm above the title block
        const xs = doc.sit[0].walls.flatMap((w) => [w.x1, w.x2]),
            ys = doc.sit[0].walls.flatMap((w) => [w.y1, w.y2])
        expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(240)
        expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(160)
    })
    test('on a sheet with a drawing the template goes on new sheets; Escape closes the dialog', async ({page, app, backend}) => {
        await goto(page, app, backend, project({sit: [{id: 's1', name: 'P', walls: [wall('w', 40, 40, 140, 40)], items: []}]}))
        await expect(page.locator('#sit-empty')).toHaveCount(0)
        await page.locator('#sit-template').click()
        await page.keyboard.press('Escape')
        await expect(page.locator('#template-dialog')).toHaveCount(0)
        await page.locator('#sit-template').click()
        await page.locator('#template-studio-use').click()
        const doc = await app.save(backend)
        expect(doc.sit).toHaveLength(2)
        expect(doc.sit[0].walls).toHaveLength(1)
        expect(doc.sit[1].walls.length).toBeGreaterThan(5)
    })
})

test.describe('the tool rail', () => {
    test('stands beside the drawing; pointing at a tool shows its name and key; a letter chooses the tool', async ({page, app, backend}) => {
        await goto(page, app, backend, project())
        const rail = await page.locator('#sit-tools').boundingBox(),
            sheet = await page.locator('#sit-sheet').boundingBox()
        // it hides nothing of the plan
        expect(rail.x + rail.width).toBeLessThanOrEqual(sheet.x)
        expect(rail.y).toBeLessThan(sheet.y + 20)
        const tip = page.locator('#sit-tool-room .railtip')
        await expect(tip).toBeHidden()
        await page.locator('#sit-tool-room').hover()
        await expect(tip).toBeVisible()
        await expect(tip.locator('.railtip-head')).toHaveText('KamerK')
        await expect(tip.locator('.railtip-help')).toContainText('Klik twee hoeken')
        await page.mouse.move(5, 5)
        await page.keyboard.press('m')
        await expect(page.locator('#sit-tool-wall')).toHaveClass(/on/)
        await expect(page.locator('#sit-help')).toHaveCount(0) // no help box on the drawing: it is in the tooltip
        // the wall tool works as before: two clicks and a click on the same point make a wall
        await app.clickSheet(60, 60)
        await app.clickSheet(120, 60)
        await app.clickSheet(120, 60)
        expect((await app.save(backend)).sit[0].walls).toHaveLength(1)
    })
    test('folds away to one button and stays folded after a reload; the keys still work', async ({page, app, backend}) => {
        await goto(page, app, backend, project())
        await page.locator('#sit-rail-toggle').click()
        await expect(page.locator('#sit-tool-wall')).toHaveCount(0)
        const folded = await page.locator('#sit-tools').boundingBox()
        expect(folded.height).toBeLessThan(60)
        // the drawing has the room of the rail
        expect((await page.locator('#sit-sheet').boundingBox()).x).toBeLessThan(folded.x)
        await page.keyboard.press('k')
        await page.reload()
        await app.tab('sit')
        await expect(page.locator('#sit-rail-toggle')).toHaveAttribute('aria-expanded', 'false')
        await page.locator('#sit-rail-toggle').click()
        await expect(page.locator('#sit-tool-select')).toBeVisible()
    })
    test('the components take the height of the window', async ({page, app, backend}) => {
        await goto(page, app, backend, project())
        const list = await page.locator('#sit-palette .pallist').boundingBox(),
            height = page.viewportSize().height
        expect(list.y + list.height).toBeGreaterThan(height - 30)
        // only the search, the size and the circuit are above it, not the tools
        expect(list.y).toBeLessThan(230)
    })
})


test('a sheet is renamed in its tab', async ({page, app, backend}) => {
    await goto(page, app, backend, withItems([placed('S', 100, 100)]))
    await page.locator('#sit-page-1').dblclick()
    await page.locator('#sit-page-name').fill('Gelijkvloers')
    await page.locator('#sit-page-name').press('Enter')
    await expect(page.locator('#sit-page-1')).toHaveText('Gelijkvloers')
    await page.locator('#sit-page-rename').click()
    await page.locator('#sit-page-name').fill('Weg')
    await page.locator('#sit-page-name').press('Escape')
    await expect(page.locator('#sit-page-1')).toHaveText('Gelijkvloers')
})

// A test of its own: opening a second project after the rename made the editor save the renamed one as the page went away, which made that
// one the newest on the real backend, and the editor opened it instead of the second one.
test('the arrows move a switch after ticking its indicator', async ({page, app, backend}) => {
    const loose = {id: 'iW', kind: 'sym', type: 'wissel', x: 150, y: 100, r: 0, s: 7}
    await goto(page, app, backend, withItems([loose]))
    await app.clickSheet(150, 100)
    await page.locator('#sym-indicator').check()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Shift+ArrowDown')
    expect((await sit(app, backend)).items[0]).toMatchObject({v: true, x: 155, y: 101})
})

test('a plan has a scale of its own, set in the Kaderinfo: the drawing keeps its sizes, the other plans and the project keep theirs', async ({page, app, backend}) => {
    const doc = withItems([placed('S', 150, 60)], [wall('w1', 50, 100, 250, 100)])
    doc.sit.push({id: 's2', name: 'Verdieping', walls: [], items: []})
    await goto(page, app, backend, doc)
    await page.locator('#sit-sheet-footer-schaal').click()
    await expect(page.locator('#footer-page-scale')).toContainText('Plattegrond 1')
    // with two plans the click on the scale is about this plan: its own scale has the focus, the one of the project says it is for all
    await expect(page.locator('#footer-page-scale-select')).toBeFocused()
    await expect(page.locator('#footer-schaal-all')).toBeVisible()
    await expect(page.locator('#footer-page-scale-keep')).toBeChecked()
    await page.locator('#footer-page-scale-select').selectOption('100')
    await page.locator('#footer-close').click()
    await expect(page.locator('#sit-sheet .sheet-scale')).toHaveText(t('sheet.cells.scale') + ' 1:100')
    const saved = await app.save(backend)
    expect(saved.footer.schaal).toBe('1:50')
    expect(saved.sit[0]).toMatchObject({schaal: '1:100', walls: [{x1: 100, x2: 200}]})
    // the symbol keeps its size on the sheet
    expect(saved.sit[0].items[0].s).toBe(7)
    await page.locator('#sit-page-2').click()
    await expect(page.locator('#sit-sheet .sheet-scale')).toHaveText(t('sheet.cells.scale') + ' 1:50')
    // the scale of the project changes the plans without a scale of their own only
    await page.locator('#sit-sheet-footer-schaal').click()
    await page.locator('#footer-schaal').fill('1:75')
    await page.locator('#footer-close').click()
    await expect(page.locator('#sit-sheet .sheet-scale')).toHaveText(t('sheet.cells.scale') + ' 1:75')
    await page.locator('#sit-page-1').click()
    await expect(page.locator('#sit-sheet .sheet-scale')).toHaveText(t('sheet.cells.scale') + ' 1:100')
})

test('points of a circuit: from the list onto the drawing with a click, and new ones with the next number, also in the eendraadschema', async ({page, app, backend}) => {
    const doc = project({sit: [{id: 's1', name: 'Gelijkvloers', walls: [], items: []}]})
    doc.een[0].tree = [node('A', 'aansluiting', [node('B', 'bord', [node('K', 'kring', [node('S1', 'stopcontact_pekid')], {label: 'A', p: {tekst: 'Living'}})])])]
    await goto(page, app, backend, doc)
    await page.locator('#unplaced-S1').click()
    await expect(page.locator('#sit-placing')).toContainText('A1')
    await app.clickSheet(80, 60)
    await page.locator('#sit-placing-more').click()
    await app.clickSheet(120, 60)
    await app.clickSheet(160, 60)
    await page.keyboard.press('Escape')
    await expect(page.locator('#sit-placing')).toHaveCount(0)
    const saved = await app.save(backend),
        circuit = saved.een[0].tree[0].children[0].children[0]
    expect(circuit.children.map((child) => child.type)).toEqual(['stopcontact_pekid', 'stopcontact_pekid', 'stopcontact_pekid'])
    expect(saved.sit[0].items.map((item) => [item.node, item.x, item.y])).toEqual(circuit.children.map((child, index) => [child.id, 80 + index * 40, 60]))
})
