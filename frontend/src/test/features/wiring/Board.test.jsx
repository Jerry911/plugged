// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Distribution boards on the bedradingsschema: a board asks its rows and modules, DIN components go on its rows, rails join their terminals,
// wires attach to the terminals, and a board goes (or is copied) with everything on it.
import {fireEvent} from '@testing-library/react'
import SituationSchema from '../../../features/situation/SituationSchema.jsx'
import {baseProject, byId, clickId, getById, mount} from '../../utils.jsx'
import {newBoard} from '../../../model/dinBoard.js'

const wiring = (items = [], wires = []) => ({
    ...baseProject(),
    wire: [{id: 'w1', name: 'Bedrading 1', walls: [], items, wires, boxes: []}],
})
const sheet = (container) => container.querySelector('svg.sheet')
const click = (container, x, y, extra = {}) => fireEvent.click(sheet(container), {clientX: x, clientY: y, ...extra})
const page = (spy) => spy.project.wire[0]
const open = (project) => mount(SituationSchema, project, {pageIndex: 0, listKey: 'wire'})
// a board of 2 rows of 12 modules at (20, 20): 8 mm a module; module m of row 0 has its middle at x 29.6 + (m + .5) * 8, y 66.4
const board = newBoard('b', {x: 20, y: 20}, 2, 12, 'Bord')
const moduleX = (mod) => 29.6 + (mod + 0.5) * 8
const ROW0 = 66.4
const mcb = (id, mod, extra = {}) => ({
    id,
    kind: 'din',
    board: 'b',
    row: 0,
    mod,
    type: 'mcb',
    poles: '1P+N',
    spec: 'C16',
    // compact breakers of one module; by default a 1P+N breaker is two modules wide (one per pole)
    w: 1,
    ...extra,
})

test('the palette starts with the distribution board group: the board, the rail and the DIN components', () => {
    const {container} = open(wiring())
    const group = getById('comp-category-din')
    expect(group.open).toBe(true)
    expect(group.querySelector('#comp-din-board')).toBeTruthy()
    expect(group.querySelector('#comp-din-rail')).toBeTruthy()
    expect(group.querySelector('#comp-din-rcd')).toBeTruthy()
    expect(group.querySelector('#comp-din-smart')).toBeTruthy()
    // the search filters it like the symbols
    fireEvent.change(getById('comp-filter'), {
        target: {value: 'differentieel'},
    })
    expect(container.querySelector('#comp-din-rcd')).toBeTruthy()
    expect(container.querySelector('#comp-din-board')).toBeNull()
})

test('a board asks its rows and modules per row, goes where the sheet was clicked and is selected', () => {
    const {container, spy} = open(wiring())
    clickId('comp-din-board')
    expect(getById('wire-board-hint').textContent).toMatch(/linkerbovenhoek/)
    click(container, 21, 19)
    fireEvent.change(getById('board-rows'), {target: {value: '3'}})
    clickId('board-mods-18')
    expect(getById('board-size').textContent).toBe('3 × 18 = 54 modules')
    fireEvent.change(getById('board-name'), {target: {value: 'Bord keuken'}})
    clickId('board-ok')
    expect(byId('board-dialog')).toBeNull()
    // three rows at the largest size would run off the sheet: it goes up a little
    expect(page(spy).items).toEqual([
        expect.objectContaining({
            kind: 'board',
            x: 20,
            y: 18.2,
            rows: 3,
            mods: 18,
            mw: 6,
            name: 'Bord keuken',
        }),
    ])
    expect(getById('wire-board-props')).toBeTruthy()
    expect(getById('wire-board-title').textContent).toMatch(/0 van 54/)
    expect(container.querySelectorAll('#wire-sheet .din-board .din-slot')).toHaveLength(54)
})

test('a board with too many rows or modules cannot be placed', () => {
    const {container} = open(wiring())
    clickId('comp-din-board')
    click(container, 20, 20)
    fireEvent.change(getById('board-mods', {}), {target: {value: '99'}})
    expect(getById('board-ok')).toBeDisabled()
    clickId('board-cancel')
    expect(byId('board-dialog')).toBeNull()
})

test('a DIN component goes on the module clicked; on a full place it goes beside it; outside a board nothing is placed', () => {
    const {container, spy} = open(wiring([board]))
    clickId('comp-din-mcb')
    click(container, moduleX(3), ROW0)
    expect(page(spy).items[1]).toMatchObject({
        kind: 'din',
        board: 'b',
        row: 0,
        mod: 3,
        type: 'mcb',
        poles: '1P+N',
        spec: 'C16',
    })
    clickId('comp-din-rcd')
    click(container, moduleX(3), ROW0)
    const rcd = page(spy).items[2]
    expect(rcd).toMatchObject({type: 'rcd', poles: '2P'})
    expect([1, 4]).toContain(rcd.mod)
    click(container, 250, 150)
    expect(page(spy).items).toHaveLength(3)
    expect(container.querySelectorAll('#wire-sheet .din-device')).toHaveLength(2)
})

test('the properties of a device: kind, poles, width, marking and label; a wider device must still fit', () => {
    const {spy} = open(wiring([board, mcb('a', 0), mcb('c', 2)]))
    fireEvent.pointerDown(getById('wire-item-a'), {
        clientX: moduleX(0),
        clientY: ROW0,
    })
    fireEvent.pointerUp(getById('wire-sheet'))
    expect(getById('wire-din-props')).toBeTruthy()
    fireEvent.change(getById('din-prop-mark'), {target: {value: 'A'}})
    fireEvent.change(getById('din-prop-spec'), {target: {value: 'B20'}})
    fireEvent.change(getById('din-prop-poles'), {target: {value: '2P'}})
    expect(page(spy).items[1]).toMatchObject({
        lbl: 'A',
        spec: 'B20',
        poles: '2P',
    })
    // three modules wide would run onto the breaker at module 2: refused
    const width = getById('din-prop-width')
    fireEvent.change(width, {target: {value: '3'}})
    fireEvent.keyDown(width, {key: 'Enter'})
    expect(page(spy).items[1].w).toBeUndefined()
    fireEvent.change(getById('din-prop-type'), {target: {value: 'rcbo'}})
    expect(page(spy).items[1]).toMatchObject({type: 'rcbo', poles: '1P+N'})
})

test('a rail takes two clicks on one row and joins the terminals of the devices above it', () => {
    const {container, spy} = open(wiring([board, mcb('a', 0), mcb('b2', 1), mcb('c', 2)]))
    clickId('comp-din-rail')
    fireEvent.change(getById('rail-pen-cond'), {target: {value: 'LN'}})
    click(container, moduleX(0), ROW0)
    expect(getById('wire-board-hint').textContent).toMatch(/laatste module/)
    click(container, moduleX(2), ROW0)
    expect(page(spy).items[4]).toMatchObject({
        kind: 'rail',
        board: 'b',
        row: 0,
        from: 0,
        to: 3,
        cond: 'LN',
        side: 'bottom',
    })
    // a tooth per terminal at the bottom: L and N of three breakers
    expect(container.querySelectorAll('#wire-sheet .din-rail line')).toHaveLength(6 + 2)
})

test('a rail under a selection of devices of one row', () => {
    const {spy} = open(wiring([board, mcb('a', 0), mcb('b2', 1), mcb('c', 4)]))
    fireEvent.pointerDown(getById('wire-item-a'), {
        clientX: moduleX(0),
        clientY: ROW0,
    })
    fireEvent.pointerUp(getById('wire-sheet'))
    fireEvent.pointerDown(getById('wire-item-c'), {
        clientX: moduleX(4),
        clientY: ROW0,
        shiftKey: true,
    })
    fireEvent.pointerUp(getById('wire-sheet'))
    fireEvent.change(getById('multi-rail-cond'), {target: {value: 'L3N'}})
    clickId('multi-add-rail')
    expect(page(spy).items.at(-1)).toMatchObject({
        kind: 'rail',
        from: 0,
        to: 5,
        cond: 'L3N',
    })
    expect(getById('wire-rail-props')).toBeTruthy()
})

test('a wire attaches to a terminal of a device and follows the board when it moves', () => {
    const {container, spy} = open(wiring([board, mcb('a', 3)]))
    clickId('wire-tool-wire')
    // the terminals of the breaker are connection points: L and N on top and at the bottom
    expect(container.querySelectorAll('#wire-pins circle')).toHaveLength(4)
    click(container, 55.8, 48.6)
    click(container, 55.6, 10)
    click(container, 55.6, 10)
    // the free end stays straight above the terminal (55.6), not on the grid (55)
    expect(page(spy).wires[0]).toMatchObject({a: {item: 'a', pin: 0}, b: {x: 55.6, y: 10}})
    clickId('wire-tool-select')
    // dragging the board moves the device, and the wire stays on its terminal
    fireEvent.pointerDown(getById('wire-item-b'), {clientX: 22, clientY: 22})
    fireEvent.pointerMove(getById('wire-sheet'), {clientX: 32, clientY: 22})
    fireEvent.pointerUp(getById('wire-sheet'))
    expect(page(spy).items[0]).toMatchObject({x: 30, y: 20})
    expect(page(spy).items[1]).toMatchObject({board: 'b', row: 0, mod: 3})
    expect(page(spy).wires[0].a).toMatchObject({item: 'a', pin: 0})
    expect(container.querySelector('.wire path').getAttribute('d')).toMatch(/^M65\.6 48\.8/)
})

test('a device dragged along its row snaps to the modules and does not land on another one', () => {
    const {spy} = open(wiring([board, mcb('a', 0), mcb('c', 4)]))
    fireEvent.pointerDown(getById('wire-item-a'), {
        clientX: moduleX(0),
        clientY: ROW0,
    })
    fireEvent.pointerMove(getById('wire-sheet'), {
        clientX: moduleX(2),
        clientY: ROW0,
    })
    expect(page(spy).items[1].mod).toBe(2)
    fireEvent.pointerMove(getById('wire-sheet'), {
        clientX: moduleX(4),
        clientY: ROW0,
    })
    expect(page(spy).items[1].mod).toBe(2)
    // a row down
    fireEvent.pointerMove(getById('wire-sheet'), {
        clientX: moduleX(4),
        clientY: ROW0 + 8.6 * 8,
    })
    expect(page(spy).items[1]).toMatchObject({row: 1, mod: 4})
    fireEvent.pointerUp(getById('wire-sheet'))
    // the arrows move it a module
    fireEvent.keyDown(window, {key: 'ArrowRight'})
    expect(page(spy).items[1]).toMatchObject({row: 1, mod: 5})
})

test('a board is deleted with its devices and rails; a wire on them keeps a free end', () => {
    const wire = {
        id: 'w',
        a: {item: 'a', pin: 0},
        b: {x: 55, y: 10},
        points: [],
        style: 'solid',
        color: 'black',
        w: 0.35,
        ortho: true,
    }
    const {spy} = open(
        wiring(
            [
                board,
                mcb('a', 3),
                {
                    id: 'r',
                    kind: 'rail',
                    board: 'b',
                    row: 0,
                    from: 0,
                    to: 6,
                    cond: 'LN',
                    side: 'bottom',
                },
            ],
            [wire],
        ),
    )
    fireEvent.pointerDown(getById('wire-item-b'), {clientX: 22, clientY: 22})
    fireEvent.pointerUp(getById('wire-sheet'))
    clickId('board-prop-delete')
    expect(page(spy).items).toEqual([])
    expect(page(spy).wires[0].a).toEqual({x: 55.6, y: 48.8})
})

test('a board is copied with its devices and rails', () => {
    const {spy} = open(wiring([newBoard('b', {x: 20, y: 20}, 1, 12), mcb('a', 3), {id: 'r', kind: 'rail', board: 'b', row: 0, from: 0, to: 6, cond: 'LN'}]))
    fireEvent.pointerDown(getById('wire-item-b'), {clientX: 22, clientY: 22})
    fireEvent.pointerUp(getById('wire-sheet'))
    clickId('board-prop-duplicate')
    const items = page(spy).items
    expect(items).toHaveLength(6)
    const copy = items[3]
    expect(copy).toMatchObject({kind: 'board', x: 25, y: 25})
    expect(items.slice(4)).toEqual([
        expect.objectContaining({kind: 'din', board: copy.id, mod: 3}),
        expect.objectContaining({kind: 'rail', board: copy.id, from: 0, to: 6}),
    ])
})

test('a board only shrinks when nothing falls off it', () => {
    const {spy} = open(wiring([board, mcb('a', 10)]))
    fireEvent.pointerDown(getById('wire-item-b'), {clientX: 22, clientY: 22})
    fireEvent.pointerUp(getById('wire-sheet'))
    const mods = getById('board-prop-mods')
    fireEvent.change(mods, {target: {value: '8'}})
    fireEvent.keyDown(mods, {key: 'Enter'})
    expect(page(spy).items[0].mods).toBe(12)
    fireEvent.change(getById('board-prop-mods'), {target: {value: '16'}})
    fireEvent.keyDown(getById('board-prop-mods'), {key: 'Enter'})
    expect(page(spy).items[0].mods).toBe(16)
})

test('a breaker of phase and neutral takes two modules, one per pole; 4P four', () => {
    const {container, spy} = open(wiring([board]))
    clickId('comp-din-mcb')
    click(container, moduleX(3), ROW0)
    const placed = page(spy).items[1]
    expect(placed).toMatchObject({type: 'mcb', poles: '1P+N'})
    expect(placed.w).toBeUndefined()
    expect(container.querySelector('#wire-item-' + placed.id + ' rect').getAttribute('width')).toBe('16')
    clickId('wire-tool-select')
    fireEvent.pointerDown(getById('wire-item-' + placed.id), {clientX: moduleX(placed.mod), clientY: ROW0})
    fireEvent.pointerUp(getById('wire-sheet'))
    expect(getById('din-prop-width').value).toBe('2')
    fireEvent.change(getById('din-prop-poles'), {target: {value: '4P'}})
    expect(getById('din-prop-width').value).toBe('4')
})

test('the width changes as it is typed or stepped, without Enter: clicking the drawing right after keeps it', () => {
    const {spy} = open(wiring([board, mcb('a', 3)]))
    fireEvent.pointerDown(getById('wire-item-a'), {clientX: moduleX(3), clientY: ROW0})
    fireEvent.pointerUp(getById('wire-sheet'))
    fireEvent.change(getById('din-prop-width'), {target: {value: '2'}})
    expect(page(spy).items[1].w).toBe(2)
    // a click on an empty spot of the sheet closes the panel: the width stays
    fireEvent.pointerDown(getById('wire-sheet'), {clientX: 250, clientY: 170})
    fireEvent.pointerUp(getById('wire-sheet'))
    expect(page(spy).items[1].w).toBe(2)
    // the rows of a board: 16 modules typed as 1, 16 (1 is below the limit and waits)
    fireEvent.pointerDown(getById('wire-item-b'), {clientX: 22, clientY: 22})
    fireEvent.pointerUp(getById('wire-sheet'))
    fireEvent.change(getById('board-prop-mods'), {target: {value: '1'}})
    expect(page(spy).items[0].mods).toBe(12)
    fireEvent.change(getById('board-prop-mods'), {target: {value: '16'}})
    expect(page(spy).items[0].mods).toBe(16)
    // leaving the field shows the value in force again
    fireEvent.change(getById('board-prop-mods'), {target: {value: ''}})
    fireEvent.blur(getById('board-prop-mods'))
    expect(getById('board-prop-mods').value).toBe('16')
})

test('the connection points of a selected rail are dragged along it, without moving the rail', () => {
    const rail = {id: 'r', kind: 'rail', board: 'b', row: 0, from: 0, to: 6, cond: 'LN', side: 'bottom'}
    const {spy} = open(wiring([board, mcb('a', 0), rail]))
    fireEvent.pointerDown(getById('wire-item-r'), {clientX: moduleX(3), clientY: 90})
    fireEvent.pointerUp(getById('wire-sheet'))
    const handle = document.querySelector('#wire-sheet .din-rail-feed-handle')
    fireEvent.pointerDown(handle, {clientX: 29.6, clientY: 90})
    fireEvent.pointerMove(getById('wire-sheet'), {clientX: 29.6 + 3.1 * 8, clientY: 95})
    fireEvent.pointerUp(getById('wire-sheet'))
    expect(page(spy).items[2]).toMatchObject({from: 0, to: 6, feed: 3})
})

test('a wire drawn from a rail takes the colour and thickness of that conductor', () => {
    const rail = {id: 'r', kind: 'rail', board: 'b', row: 0, from: 0, to: 6, cond: 'LN', side: 'bottom'}
    const {container, spy} = open(wiring([board, rail]))
    clickId('wire-tool-wire')
    // its connection points: the left end of the bars (the N bar is the second one)
    const n = container.querySelectorAll('#wire-pins circle')[1]
    const x = +n.getAttribute('cx'),
        y = +n.getAttribute('cy')
    click(container, x, y)
    click(container, x, 170)
    click(container, x, 170)
    expect(page(spy).wires[0]).toMatchObject({a: {item: 'r', pin: 1}, color: 'blue', w: 1, style: 'solid'})
})

test('a wire attaches anywhere along a bar, straight under the terminal it comes from; the bar reaches to it', () => {
    // a rail under breakers at modules 2 and 3; a breaker at module 0 to feed it from
    const rail = {id: 'r', kind: 'rail', board: 'b', row: 0, from: 2, to: 4, cond: 'LN', side: 'bottom'}
    const {container, spy} = open(wiring([board, mcb('f', 0), mcb('a', 2), mcb('c', 3), rail]))
    const bars = () =>
        [...container.querySelectorAll('#wire-sheet .din-rail line[stroke-linecap="round"]')].map((line) => [
            +line.getAttribute('x1'),
            +line.getAttribute('x2'),
        ])
    // no stub: each bar from its first to its last tooth (L at 47.6 and 55.6, N at 51.6 and 59.6)
    expect(bars()).toEqual([
        [47.6, 55.6],
        [51.6, 59.6],
    ])
    clickId('wire-tool-wire')
    // from the bottom N terminal of the breaker at module 0 (x 35.6) down to the N bar, clicked a little off: it goes straight down
    const nBar = 84 + (0.55 + 0.4) * 8
    click(container, 35.6, 84)
    click(container, 36.4, nBar + 0.3)
    expect(page(spy).wires[0]).toMatchObject({a: {item: 'f', pin: 3}, b: {item: 'r', pin: 1, at: -1.25}, color: 'blue'})
    expect(container.querySelector('.wire path').getAttribute('d')).toBe(`M35.6 84 L35.6 ${nBar}`)
    // the N bar now reaches to the wire
    expect(bars()[1]).toEqual([35.6, 59.6])
})

test('a wire through the devices of a row is drawn dotted there: it runs behind the DIN rail', () => {
    const wire = {id: 'w', a: {x: 60, y: 30}, b: {x: 60, y: 100}, points: [], style: 'solid', color: 'brown', w: 0.5, ortho: false}
    const {container} = open(wiring([board, mcb('a', 3)], [wire]))
    const behind = container.querySelector('.wire .wire-behind')
    expect(behind.getAttribute('d')).toBe('M60 48.8 L60 84')
    expect(behind.getAttribute('stroke-dasharray')).toBeTruthy()
    expect(container.querySelector('.wire path').getAttribute('d')).toBe('M60 30 L60 48.8 M60 84 L60 100')
})

test('a wire from the top of one device to the bottom of another in the same row runs straight behind the DIN rail (dotted)', () => {
    const rcd = (id, mod) => ({id, kind: 'din', board: 'b', row: 0, mod, type: 'rcd', poles: '2P'})
    const {container, spy} = open(wiring([board, rcd('d1', 0), rcd('d2', 2)]))
    clickId('wire-tool-wire')
    // the top L of the first differential (x 33.6) to the bottom L of the second one (x 49.6)
    click(container, 33.6, 48.8)
    click(container, 49.6, 84)
    // L to L: brown, as the L of a rail
    expect(page(spy).wires[0]).toMatchObject({a: {item: 'd1', pin: 0}, b: {item: 'd2', pin: 2}, ortho: false, color: 'brown', w: 1})
    expect(container.querySelector('.wire .wire-behind').getAttribute('d')).toBe('M33.6 48.8 L49.6 84')
    // top to top in a row stays at right angles
    click(container, 41.6, 48.8)
    click(container, 57.6, 48.8)
    expect(page(spy).wires[1].ortho).toBe(true)
})
