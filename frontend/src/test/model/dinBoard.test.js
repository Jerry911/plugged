// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The distribution boards of the bedradingsschema: where a board, its devices and rails lie, where a device may go, and what a rail joins.
import {
    boardGeometry,
    deviceAt,
    deviceTerminals,
    DIN_TYPES,
    firstFree,
    fittingModuleWidth,
    isFree,
    newBoard,
    newRail,
    railTeeth,
    railTerminals,
    resizedBoard,
    shiftBoardItems,
    slotAt,
    spanOf,
    widthOf,
    withBoardBoxes,
} from '../../model/dinBoard.js'
import {itemBox} from '../../model/geometry.js'
import {rescaledPage} from '../../model/pageScale.js'

// a board of 2 rows of 12 modules at (20, 20): 8 mm a module, module 0 starts at x 29.6, the devices of row 0 from y 48.8 to 84
const board = newBoard('b', {x: 20, y: 20}, 2, 12, 'Bord')
// the breakers of these tests are compact ones of one module (w: 1); by default a 1P+N breaker is two modules wide (one per pole)
const din = (id, mod, type = 'mcb', extra = {}) => ({
    id,
    kind: 'din',
    board: 'b',
    row: 0,
    mod,
    type,
    poles: DIN_TYPES[type].def,
    ...(type === 'mcb' ? {w: 1} : {}),
    ...extra,
})

test('a new board fits on the drawing area: the module width shrinks for many rows or modules', () => {
    expect(board).toMatchObject({
        kind: 'board',
        x: 20,
        y: 20,
        rows: 2,
        mods: 12,
        mw: 8,
        name: 'Bord',
    })
    const g = boardGeometry(board)
    expect(g.x0).toBeCloseTo(29.6)
    expect(g.deviceTop(0)).toBeCloseTo(48.8)
    expect(g.deviceBottom(0)).toBeCloseTo(84)
    expect(fittingModuleWidth(4, 24)).toBeLessThan(fittingModuleWidth(1, 12))
    // a large board placed near the bottom right corner stays on the sheet
    const big = newBoard('big', {x: 250, y: 150}, 4, 36)
    const bigGeometry = boardGeometry(big)
    expect(big.x + bigGeometry.width).toBeLessThanOrEqual(292)
    expect(big.y + bigGeometry.height).toBeLessThanOrEqual(185)
})

test('a device goes on the module clicked, or the nearest free one of the row; none when the row is full', () => {
    const point = (mod, row = 0) => ({
        x: 29.6 + (mod + 0.5) * 8,
        y: boardGeometry(board).railY(row),
    })
    const first = deviceAt([board], point(3), 'mcb', 'd1')
    expect(first).toMatchObject({
        board: 'b',
        row: 0,
        mod: 3,
        type: 'mcb',
        poles: '1P+N',
        spec: 'C16',
    })
    // a differential of two modules clicked on the breaker lands beside it
    const second = deviceAt([board, first], point(3), 'rcd', 'd2')
    expect(second.mod === 1 || second.mod === 4).toBe(true)
    // a breaker of phase and neutral: two modules, one per pole, centred on the module clicked
    const twoPole = deviceAt([board], point(5, 1), 'mcb', 'd3')
    expect(twoPole).toMatchObject({row: 1, poles: '1P+N'})
    expect(widthOf(twoPole)).toBe(2)
    expect([4, 5]).toContain(twoPole.mod)
    // outside the rows: nothing
    expect(deviceAt([board], {x: 10, y: 10}, 'mcb', 'x')).toBeNull()
    const full = [board, ...Array.from({length: 12}, (_, mod) => din('f' + mod, mod))]
    expect(deviceAt(full, point(4), 'mcb', 'x')).toBeNull()
    expect(firstFree(full, board, 1)).toEqual({row: 1, mod: 0})
})

test('the terminals of a device: its poles on top, then at the bottom, spread over its width', () => {
    const terminals = deviceTerminals(board, din('d', 3))
    expect(terminals.map((terminal) => terminal.label)).toEqual(['L', 'N', 'L', 'N'])
    expect(terminals.map((terminal) => terminal.side)).toEqual(['top', 'top', 'bottom', 'bottom'])
    expect(terminals[0]).toMatchObject({x: 55.6, y: 48.8})
    expect(terminals[1]).toMatchObject({x: 59.6, y: 48.8})
    expect(terminals[2]).toMatchObject({x: 55.6, y: 84})
    // a smart relay has its own terminals; a blanking plate none
    expect(deviceTerminals(board, din('s', 0, 'smart')).map((terminal) => terminal.label)).toEqual(['L', 'N', 'SW', 'O'])
    expect(deviceTerminals(board, din('p', 0, 'blank'))).toEqual([])
    // another width spreads the terminals over it
    expect(widthOf(din('w', 0, 'mcb', {w: 2}))).toBe(2)
})

test('a rail joins the terminals of its side to the bars of their conductor; a three-phase rail turns the phases', () => {
    const devices = [din('a', 0), din('b', 1), din('c', 2), din('d', 6)]
    const rail = newRail('r', board, 0, 0, 3, 'LN')
    const teeth = railTeeth(board, rail, devices)
    // three breakers of L and N under the rail, the fourth is not
    expect(teeth).toHaveLength(6)
    expect(teeth.filter((tooth) => tooth.conductor === 'N')).toHaveLength(3)
    expect(teeth.every((tooth) => tooth.y1 === 84 && tooth.y2 > 84)).toBe(true)
    const threePhase = railTeeth(board, {...rail, cond: 'L3N'}, devices)
    expect(threePhase.filter((tooth) => tooth.conductor !== 'N').map((tooth) => tooth.conductor)).toEqual(['L1', 'L2', 'L3'])
    // on top: the teeth go up from the terminals on top
    const top = railTeeth(board, {...rail, side: 'top'}, devices)
    expect(top.every((tooth) => tooth.y1 === 48.8 && tooth.y2 < 48.8)).toBe(true)
    // the feed end: one connection point per conductor, left of the first module
    expect(railTerminals(board, rail).map((terminal) => terminal.label)).toEqual(['L', 'N'])
    expect(railTerminals(board, rail)[0].x).toBeLessThan(29.6)
})

test('devices move a module or a row when there is room; a rail spans the devices of one row', () => {
    const items = [board, din('a', 0), din('b', 1), din('c', 5)]
    const moved = shiftBoardItems(items, new Set(['b']), 0, 1)
    expect(moved.find((item) => item.id === 'b').mod).toBe(2)
    // onto another device, off the board: refused
    expect(shiftBoardItems(items, new Set(['b']), 0, -1)).toBeNull()
    expect(shiftBoardItems(items, new Set(['c']), 0, 7)).toBeNull()
    // two devices together make room for each other
    expect(shiftBoardItems(items, new Set(['a', 'b']), 0, 1)).not.toBeNull()
    expect(shiftBoardItems(items, new Set(['a']), 1, 0).find((item) => item.id === 'a')).toMatchObject({row: 1, mod: 0})
    expect(isFree(items, board, 0, 2, 3)).toBe(true)
    expect(isFree(items, board, 0, 3, 3)).toBe(false)
    expect(spanOf([items[1], items[3]])).toEqual({
        board: 'b',
        row: 0,
        from: 0,
        to: 6,
    })
    expect(spanOf([items[1], {...items[2], row: 1}])).toBeNull()
})

test('a board only shrinks when nothing falls off it', () => {
    const items = [board, din('a', 10)]
    expect(resizedBoard(items, board, {mods: 11})).toMatchObject({mods: 11})
    expect(resizedBoard(items, board, {mods: 10})).toBeNull()
    expect(resizedBoard(items, board, {rows: 1})).toMatchObject({rows: 1})
})

test('the box of a board, its devices and rails, for selecting them with a box', () => {
    const items = withBoardBoxes([board, din('a', 3), newRail('r', board, 0, 0, 4)])
    expect(itemBox(items[0])).toEqual({
        x0: 20,
        y0: 20,
        x1: 20 + 14.4 * 8,
        y1: 20 + 19.2 * 8,
    })
    expect(itemBox(items[1])).toEqual({x0: 53.6, y0: 48.8, x1: 61.6, y1: 84})
    expect(itemBox(items[2]).y0).toBeGreaterThan(83)
    expect(slotAt(items, {x: 57, y: 60})).toMatchObject({
        board: {id: 'b'},
        row: 0,
    })
})

test('a page with a board can take another scale: the devices and rails keep following their board', () => {
    const page = {
        id: 'w',
        walls: [],
        items: [board, din('a', 3), newRail('r', board, 0, 0, 4)],
        wires: [],
        boxes: [],
    }
    const scaled = rescaledPage(page, 0.5)
    expect(scaled.items[1]).toEqual(page.items[1])
    expect(scaled.items[2]).toEqual(page.items[2])
    expect(Number.isFinite(scaled.items[0].x)).toBe(true)
})
