// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The distribution boards of the bedradingsschema: where a board, its devices and rails lie, where a device may go, and what a rail joins.
import {
    barSpans,
    behindBands,
    boardEndPoint,
    boardGeometry,
    crossesRow,
    feedAt,
    deviceAt,
    deviceTerminals,
    DIN_TYPES,
    firstFree,
    fittingModuleWidth,
    isFree,
    newBoard,
    newRail,
    railTeeth,
    railBarAt,
    railGeometry,
    railTerminals,
    railWireStyle,
    terminalWireStyle,
    resizedBoard,
    shiftBoardItems,
    slotAt,
    spanOf,
    widthOf,
    withBoardBoxes,
} from '../../model/dinBoard.js'
import {itemBox} from '../../model/geometry.js'
import {splitBehind} from '../../model/wiring.js'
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
    // the connection points: one per conductor, at the left end
    expect(railTerminals(board, rail).map((terminal) => terminal.label)).toEqual(['L', 'N'])
    expect(railTerminals(board, rail)[0].x).toBe(29.6)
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

test('the connection points of a rail: at its left end by default, dragged along it in half modules, at most two modules past its ends', () => {
    const rail = newRail('r', board, 0, 2, 6)
    expect(railTerminals(board, rail)[0].x).toBeCloseTo(29.6 + 2 * 8)
    expect(feedAt(board, rail, {x: 29.6 + 4.3 * 8, y: 0})).toBe(2.5)
    expect(feedAt(board, rail, {x: 0, y: 0})).toBe(-2)
    expect(feedAt(board, rail, {x: 290, y: 0})).toBe(6)
    // past the right end, the bars run on to the connection points
    const moved = {...rail, feed: 5}
    expect(railTerminals(board, moved)[1]).toMatchObject({x: 29.6 + 7 * 8, label: 'N'})
    expect(itemBox(withBoardBoxes([board, moved])[1]).x1).toBeGreaterThan(29.6 + 7 * 8)
})

test('a wire from a rail takes the colour of its conductor and the thickness of the bar', () => {
    const items = [board, newRail('r', board, 0, 0, 4, 'L3N')]
    expect(railWireStyle(items, {item: 'r', pin: 0})).toEqual({color: 'brown', w: 1, style: 'solid'})
    expect(railWireStyle(items, {item: 'r', pin: 1})).toMatchObject({color: 'black'})
    expect(railWireStyle(items, {item: 'r', pin: 2})).toMatchObject({color: 'gray'})
    expect(railWireStyle(items, {item: 'r', pin: 3})).toMatchObject({color: 'blue'})
    // a small board: thinner bars, a thinner wire
    const small = {...board, mw: 3}
    expect(railWireStyle([small, items[1]], {item: 'r', pin: 3})).toMatchObject({w: 0.5})
    expect(railWireStyle(items, {x: 1, y: 2})).toBeNull()
    expect(railWireStyle(items, {item: 'b', pin: 0})).toBeNull()
})

test('a wire through the devices of a row is cut there: that part is drawn dotted (behind the DIN rail)', () => {
    const bands = behindBands([board])
    expect(bands).toEqual([
        {x0: 25.6, y0: 48.8, x1: 129.6, y1: 84},
        {x0: 25.6, y0: 117.6, x1: 129.6, y1: 152.8},
    ])
    // down from above the first row to below the second one: behind both rows
    const {front, behind} = splitBehind(
        [
            {x: 50, y: 40},
            {x: 50, y: 160},
        ],
        bands,
    )
    expect(behind).toEqual([
        [
            {x: 50, y: 48.8},
            {x: 50, y: 84},
        ],
        [
            {x: 50, y: 117.6},
            {x: 50, y: 152.8},
        ],
    ])
    expect(front).toHaveLength(3)
    // along the edge of the devices (a terminal): in front
    expect(
        splitBehind(
            [
                {x: 30, y: 84},
                {x: 60, y: 84},
            ],
            bands,
        ).behind,
    ).toEqual([])
    // a bend inside a band continues the dotted run
    expect(
        splitBehind(
            [
                {x: 10, y: 60},
                {x: 50, y: 60},
                {x: 50, y: 70},
                {x: 140, y: 70},
            ],
            bands,
        ).behind,
    ).toEqual([
        [
            {x: 25.6, y: 60},
            {x: 50, y: 60},
            {x: 50, y: 70},
            {x: 129.6, y: 70},
        ],
    ])
})

test('a wire end along a bar: found near the bar, straight under a preferred point or a terminal, resolved with the rail', () => {
    const rail = newRail('r', board, 0, 2, 6)
    const items = [board, din('a', 2), din('c', 4), rail]
    const nY = railGeometry(board, rail).bars[1].y
    // near a terminal of the row (N of the breaker at module 4: x 67.6): straight under it
    expect(railBarAt(items, {x: 66.5, y: nY + 0.4})).toEqual({end: {item: 'r', pin: 1, at: 2.75, x: 67.6, y: nY}, point: {x: 67.6, y: nY}})
    // a preferred point (the previous point of the wire) wins when it is nearer
    expect(railBarAt(items, {x: 70, y: nY}, [{x: 70.2, y: 10}]).end.x).toBe(70.2)
    // far from a bar, or far past the ends of the rail: nothing
    expect(railBarAt(items, {x: 66, y: nY + 3})).toBeNull()
    expect(railBarAt(items, {x: 120, y: nY})).toBeNull()
    // the wire end follows the rail
    expect(boardEndPoint(items)(rail, {item: 'r', pin: 1, at: 2.5})).toEqual({x: 65.6, y: nY})
    expect(boardEndPoint(items)(board, {item: 'b', pin: 0, at: 1})).toBeNull()
})

test('a bar runs from its first to its last tooth or wire; without teeth along the whole rail', () => {
    const rail = newRail('r', board, 0, 0, 6)
    const spans = barSpans(board, rail, [din('a', 1), din('c', 3)])
    expect(spans.map(({x0, x1}) => [x0, x1])).toEqual([
        [39.6, 55.6],
        [43.6, 59.6],
    ])
    expect(barSpans(board, rail, [din('a', 1)], [{pin: 0, x: 20}])[0]).toMatchObject({x0: 20, x1: 39.6})
    const empty = barSpans(board, rail, [])
    expect(empty[0].x0).toBeCloseTo(29.6 + 0.96)
    expect(empty[0].x1).toBeCloseTo(29.6 + 48 - 0.96)
})

test('a wire through a row: from a terminal on top to one at the bottom of a device of the same row', () => {
    const items = [board, din('a', 0), din('c', 2), {...din('r', 2), row: 1}, newRail('k', board, 0, 0, 4)]
    expect(crossesRow(items, {item: 'a', pin: 0}, {item: 'c', pin: 2})).toBe(true)
    expect(crossesRow(items, {item: 'a', pin: 2}, {item: 'a', pin: 1})).toBe(true)
    expect(crossesRow(items, {item: 'a', pin: 0}, {item: 'c', pin: 1})).toBe(false)
    expect(crossesRow(items, {item: 'a', pin: 0}, {item: 'r', pin: 2})).toBe(false)
    expect(crossesRow(items, {item: 'a', pin: 0}, {item: 'k', pin: 0, at: 1})).toBe(false)
    expect(crossesRow(items, {item: 'a', pin: 0}, {x: 1, y: 2})).toBe(false)
})

test('a wire on a terminal of a conductor takes its colour; other terminals do not', () => {
    const items = [board, din('a', 0), din('s', 2, 'smart'), din('t', 4, 'mcb', {poles: '3P'})]
    expect(terminalWireStyle(items, {item: 'a', pin: 0})).toEqual({color: 'brown', w: 1, style: 'solid'})
    expect(terminalWireStyle(items, {item: 'a', pin: 3})).toMatchObject({color: 'blue'})
    expect(terminalWireStyle(items, {item: 't', pin: 1})).toMatchObject({color: 'black'})
    expect(terminalWireStyle(items, {item: 't', pin: 2})).toMatchObject({color: 'gray'})
    // on a small board a thinner wire, as its rails
    expect(terminalWireStyle([{...board, mw: 3}, ...items.slice(1)], {item: 'a', pin: 0})).toMatchObject({w: 0.5})
    // SW and O of a smart module: the pen's colour
    expect(terminalWireStyle(items, {item: 's', pin: 2})).toBeNull()
    expect(terminalWireStyle(items, {item: 's', pin: 3})).toBeNull()
    expect(terminalWireStyle(items, {x: 1, y: 1})).toBeNull()
})
