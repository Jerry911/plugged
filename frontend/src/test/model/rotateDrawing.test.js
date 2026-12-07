// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// A drawing turned a quarter as a whole: walls, symbols, wires, boxes, boards and the plan behind it turn around the middle; texts and
// boards stay upright; what is turned stays on the drawing area.
import {drawingBox, rotatedDrawing} from '../../model/rotateDrawing.js'
import {newBoard} from '../../model/dinBoard.js'

// a tall room: 40 wide, 100 high, its middle at (100, 90)
const tall = () => ({
    id: 'p',
    walls: [
        {id: 'w1', x1: 80, y1: 40, x2: 120, y2: 40},
        {id: 'w2', x1: 120, y1: 40, x2: 120, y2: 140, b: 3},
    ],
    items: [
        {id: 's', kind: 'sym', type: 'socket', x: 120, y: 90, r: 90, s: 7},
        {id: 'd', kind: 'door', x: 100, y: 40, r: 0, w: 10},
        {id: 't', kind: 'text', x: 90, y: 60, txt: 'Keuken', s: 4, r: 0},
    ],
})

test('a tall drawing turned clockwise lies across the middle: walls, symbols and doors turn, a wall keeps its bend', () => {
    const {page, fits} = rotatedDrawing(tall(), null, 1, 5)
    expect(fits).toBe(true)
    // the top wall (y 40) becomes the right wall, the right wall the bottom one
    expect(page.walls[0]).toMatchObject({x1: 150, y1: 70, x2: 150, y2: 110})
    expect(page.walls[1]).toMatchObject({
        x1: 150,
        y1: 110,
        x2: 50,
        y2: 110,
        b: 3,
    })
    expect(page.items[0]).toMatchObject({x: 100, y: 110, r: 180})
    expect(page.items[1]).toMatchObject({x: 150, y: 90, r: 90})
    // the text stays upright
    expect(page.items[2].r).toBe(0)
    const box = drawingBox(page)
    expect(box.x1 - box.x0).toBeGreaterThan(box.y1 - box.y0)
})

test('four quarters bring everything back; anticlockwise undoes clockwise', () => {
    let page = tall()
    for (let turn = 0; turn < 4; turn++) page = rotatedDrawing(page, null, 1, 5).page
    expect(page.walls).toEqual(tall().walls)
    expect(page.items.map(({x, y, r}) => ({x, y, r: r % 360}))).toEqual(tall().items.map(({x, y, r}) => ({x, y, r: r % 360})))
    const back = rotatedDrawing(rotatedDrawing(tall(), null, 1, 5).page, null, -1, 5).page
    expect(back.walls).toEqual(tall().walls)
})

test('only the selection turns, around its own middle', () => {
    const {page} = rotatedDrawing(tall(), new Set(['w1']), 1, 0)
    expect(page.walls[0]).toMatchObject({x1: 100, y1: 20, x2: 100, y2: 60})
    expect(page.walls[1]).toEqual(tall().walls[1])
    expect(page.items).toEqual(tall().items)
})

test('the turned drawing is kept on the drawing area; too large for it, it says so', () => {
    // a wide drawing near the top: turned it would run off the top of the sheet
    const wide = {
        id: 'p',
        walls: [{id: 'w', x1: 20, y1: 20, x2: 190, y2: 20}],
        items: [],
    }
    const {page, fits} = rotatedDrawing(wide, null, 1, 5)
    expect(fits).toBe(true)
    expect(Math.min(page.walls[0].y1, page.walls[0].y2)).toBeGreaterThanOrEqual(2)
    expect(Math.abs(page.walls[0].y2 - page.walls[0].y1)).toBe(170)
    const huge = {
        id: 'p',
        walls: [{id: 'w', x1: 10, y1: 100, x2: 280, y2: 100}],
        items: [],
    }
    expect(rotatedDrawing(huge, null, 1, 5).fits).toBe(false)
})

test('wires: free ends and bends turn, an end on a symbol stays on it; boxes turn; a board turns upright with its devices', () => {
    const board = newBoard('b', {x: 100, y: 50}, 1, 12)
    const page = {
        id: 'w',
        walls: [],
        items: [
            board,
            {
                id: 'd',
                kind: 'din',
                board: 'b',
                row: 0,
                mod: 2,
                type: 'mcb',
                poles: '1P+N',
            },
        ],
        wires: [
            {
                id: 'x',
                a: {item: 'd', pin: 0},
                b: {x: 60, y: 40},
                points: [{x: 60, y: 60}],
            },
        ],
        boxes: [{id: 'k', x1: 40, y1: 30, x2: 70, y2: 70}],
    }
    const turned = rotatedDrawing(page, null, 1, 0).page
    expect(turned.items[0]).toMatchObject({kind: 'board', rows: 1, mods: 12})
    expect(turned.items[0].x).not.toBe(board.x)
    expect(turned.items[1]).toEqual(page.items[1])
    expect(turned.wires[0].a).toEqual({item: 'd', pin: 0})
    expect(turned.wires[0].b).not.toEqual(page.wires[0].b)
    // the box is now wider than high
    const box = turned.boxes[0]
    expect(Math.abs(box.x2 - box.x1)).toBeCloseTo(40)
    expect(Math.abs(box.y2 - box.y1)).toBeCloseTo(30)
})

test('the plan behind a page turns with the whole drawing, not with a selection', () => {
    const page = {
        ...tall(),
        underlay: {src: 'data:', x: 60, y: 30, w: 80, h: 120, opacity: 0.5},
    }
    const whole = rotatedDrawing(page, null, 1, 5).page
    expect(whole.underlay).toMatchObject({w: 80, h: 120, r: 90})
    const part = rotatedDrawing(page, new Set(['w1']), 1, 5).page
    expect(part.underlay).toEqual(page.underlay)
    // a page with only a plan turns the plan
    const plain = rotatedDrawing({id: 'p', walls: [], items: [], underlay: page.underlay}, null, -1, 5).page
    expect(plain.underlay.r).toBe(270)
})
