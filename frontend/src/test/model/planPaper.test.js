// SPDX-License-Identifier: AGPL-3.0-only
import {expect, test} from 'vitest'
import {setLanguage} from '../../i18n/translate.js'
import {
    A3_SYMBOL_FACTOR,
    PLAN_PAPERS,
    SHEET_SIZES,
    duplexPartsOf,
    duplexTitle,
    planForPaper,
    planPaperOf,
    sheetSizeOf,
    svgSheetSize,
    withPlanPaper,
} from '../../model/planPaper.js'
import {PLAN_WALL_WIDTH} from '../../model/planItems.js'
import {baseProject, node} from '../utils.jsx'

test('PLAN_PAPERS, planPaperOf and withPlanPaper keep planStyle clean', () => {
    expect(PLAN_PAPERS).toEqual(['a4', 'duplex', 'a3'])
    expect(planPaperOf({})).toBe('a4')
    expect(planPaperOf({planStyle: {paper: 'duplex'}})).toBe('duplex')
    expect(planPaperOf({planStyle: {paper: 'a3'}})).toBe('a3')
    expect(planPaperOf({planStyle: {paper: 'letter'}})).toBe('a4')

    const original = {name: 'Huis', planStyle: {colours: false}}
    const duplex = withPlanPaper(original, 'duplex')
    expect(duplex).toEqual({name: 'Huis', planStyle: {colours: false, paper: 'duplex'}})
    expect(original.planStyle.paper).toBeUndefined()

    // resetting to 'a4' drops the paper key while keeping the other planStyle keys
    const backToA4 = withPlanPaper(duplex, 'a4')
    expect(backToA4).toEqual({name: 'Huis', planStyle: {colours: false}})
    expect('paper' in backToA4.planStyle).toBe(false)

    // when no other planStyle keys exist, 'a4' omits planStyle altogether
    const plain = withPlanPaper({name: 'Huis', planStyle: {paper: 'a3'}}, 'a4')
    expect(plain).toEqual({name: 'Huis'})
    expect('planStyle' in plain).toBe(false)
    expect(withPlanPaper({name: 'Huis', planStyle: {paper: 'a3'}}, 'unknown')).toEqual({name: 'Huis'})
})

test('duplexPartsOf splits only pages that contain both groups of electrical kinds', () => {
    const project = baseProject()
    const socket = {id: 's1', kind: 'sym', type: 'stopcontact', x: 50, y: 50, s: 7}
    const appliance = {id: 'a1', kind: 'sym', type: 'oven', x: 70, y: 50, s: 7}
    const light = {id: 'l1', kind: 'sym', type: 'lichtpunt', x: 90, y: 50, s: 7}
    const control = {id: 'c1', kind: 'sym', type: 'schakelaar', x: 110, y: 50, s: 7}
    const furnishing = {id: 'f1', kind: 'sym', type: 'wc', x: 130, y: 50, s: 7}

    expect(duplexPartsOf(project, {items: []})).toBeNull()
    expect(duplexPartsOf(project, {items: [furnishing]})).toBeNull()
    expect(duplexPartsOf(project, {items: [socket, appliance, furnishing]})).toBeNull()
    expect(duplexPartsOf(project, {items: [light, control, furnishing]})).toBeNull()

    const parts = duplexPartsOf(project, {items: [socket, light]})
    expect(parts.map((part) => part.kinds)).toEqual([
        ['socket', 'appliance'],
        ['light', 'control'],
    ])
    expect(duplexPartsOf(project, {items: [appliance, control]})).toHaveLength(2)
})

test('duplexTitle combines the page name and the side in nl, fr and en', () => {
    expect(duplexTitle({name: 'Gelijkvloers'}, 'power')).toBe('Gelijkvloers: stopcontacten en toestellen')
    expect(duplexTitle({name: 'Gelijkvloers'}, 'light')).toBe('Gelijkvloers: verlichting en bediening')
    // default page names are omitted, leaving only the capitalized side description
    expect(duplexTitle({name: 'Plattegrond 1'}, 'power')).toBe('Stopcontacten en toestellen')
    expect(duplexTitle({name: 'Plattegrond 1'}, 'light')).toBe('Verlichting en bediening')

    setLanguage('fr')
    try {
        expect(duplexTitle({name: 'Rez-de-chaussée'}, 'power')).toBe('Rez-de-chaussée : prises et appareils')
        expect(duplexTitle({name: 'Rez-de-chaussée'}, 'light')).toBe('Rez-de-chaussée : éclairage et commandes')
    } finally {
        setLanguage('nl')
    }
    setLanguage('en')
    try {
        expect(duplexTitle({name: 'Ground floor'}, 'power')).toBe('Ground floor: sockets and appliances')
    } finally {
        setLanguage('nl')
    }
})

test('planForPaper enlarges a floor plan to the largest PAGE_SCALES scale that fits A3, never shrinks, and centres it', () => {
    const project = {
        ...baseProject(),
        footer: {schaal: '1:100'},
        een: [{id: 'e1', name: 'Blad 1', tree: [node('A', 'aansluiting', [node('B', 'bord', [node('K', 'kring', [node('S', 'stopcontact_pekid')])])])]}],
    }
    // 260 x 150 mm house at 1:100: at 1:75 (factor 4/3) it is ~347 x 200 mm (fits A3), at 1:50 it is ~520 mm (too wide)
    const house = {
        id: 's1',
        name: 'Gelijkvloers',
        schaal: '1:100',
        symScale: 1,
        walls: [
            {id: 'w1', x1: 20, y1: 20, x2: 280, y2: 20},
            {id: 'w2', x1: 280, y1: 20, x2: 280, y2: 170},
            {id: 'w3', x1: 280, y1: 170, x2: 20, y2: 170},
            {id: 'w4', x1: 20, y1: 170, x2: 20, y2: 20},
        ],
        items: [
            // socket touching the left wall x = 20: foot reaches 11/24 * 5 = 2.29 mm + 0.8 wall half = 3.09 mm
            {id: 'i1', kind: 'sym', node: 'S', x: 23.09, y: 95, r: 0, s: 5},
            // ceiling light in the middle of the room
            {id: 'i2', kind: 'sym', type: 'lichtpunt', x: 150, y: 95, r: 0, s: 7},
            // furnishing scales with the building
            {id: 'i3', kind: 'sym', type: 'wc', x: 260, y: 150, r: 0, s: 7},
            {id: 'd1', kind: 'door', x: 150, y: 170, w: 10, r: 0},
            {id: 't1', kind: 'text', x: 140, y: 95, s: 4, txt: 'Leefruimte'},
        ],
    }

    const a3 = planForPaper(project, house, 'a3')
    expect(a3.paper).toBe('a3')
    expect(a3.scale).toBe(75)
    expect(a3.factor).toBeCloseTo(100 / 75, 5)
    expect(a3.symFactor).toBe(A3_SYMBOL_FACTOR)
    expect(a3.area).toEqual(SHEET_SIZES.a3.area)

    // walls and doors grow with factor; electrical symbols and texts grow only by A3_SYMBOL_FACTOR; furnishing grows with factor
    const leftWall = a3.page.walls.find((w) => w.id === 'w4'),
        rightWall = a3.page.walls.find((w) => w.id === 'w2'),
        socket = a3.page.items.find((i) => i.id === 'i1'),
        wc = a3.page.items.find((i) => i.id === 'i3'),
        door = a3.page.items.find((i) => i.id === 'd1'),
        text = a3.page.items.find((i) => i.id === 't1')

    expect(rightWall.x1 - leftWall.x1).toBeCloseTo(260 * (100 / 75), 1)
    expect(door.w).toBeCloseTo(10 * (100 / 75), 1)
    expect(wc.s).toBeCloseTo(7 * (100 / 75), 1)
    expect(socket.s).toBeCloseTo(5 * A3_SYMBOL_FACTOR, 2)
    expect(text.s).toBeCloseTo(4 * A3_SYMBOL_FACTOR, 2)

    // the socket still touches the scaled left wall surface (factor * 0.8 + symFactor * 2.29)
    const expectedWallDist = (PLAN_WALL_WIDTH / 2) * a3.factor + (23.09 - 20 - PLAN_WALL_WIDTH / 2) * A3_SYMBOL_FACTOR
    expect(socket.x - leftWall.x1).toBeCloseTo(expectedWallDist, 1)

    // horizontally centred on the A3 drawing area (x: 5..415, centre 210, allowing for exterior wall length labels)
    expect(Math.abs((leftWall.x1 + rightWall.x1) / 2 - 210)).toBeLessThan(2)

    // a large 1:50 drawing that does not fit at 1:25 stays at 1:50 (never shrinks below A4 scale) and is still centred
    const tight50 = {...house, schaal: '1:50'}
    const kept = planForPaper(project, tight50, 'a3')
    expect(kept.scale).toBe(50)
    expect(kept.factor).toBe(1)
    expect(Math.abs((kept.page.walls[3].x1 + kept.page.walls[1].x1) / 2 - 210)).toBeLessThan(2)

    // empty pages and A4 return untouched
    const empty = {id: 'empty', name: 'Leeg', walls: [], items: []}
    expect(planForPaper(project, empty, 'a3')).toMatchObject({page: empty, factor: 1, paper: 'a3'})
    expect(planForPaper(project, house, 'a4')).toMatchObject({page: house, factor: 1, scale: 100, paper: 'a4'})
})

test('sheetSizeOf and svgSheetSize report A4 and A3 dimensions', () => {
    expect(sheetSizeOf('a4')).toMatchObject({width: 297, height: 210})
    expect(sheetSizeOf('a3')).toMatchObject({width: 420, height: 297})
    expect(svgSheetSize({getAttribute: () => '0 0 420 297'})).toEqual({width: 420, height: 297, format: 'a3'})
    expect(svgSheetSize({getAttribute: () => '0 0 297 210'})).toEqual({width: 297, height: 210, format: 'a4'})
    expect(svgSheetSize(null)).toEqual({width: 297, height: 210, format: 'a4'})
})

test('planForPaper handles curved walls, corner sockets and printable underlays on A3', () => {
    const project = {...baseProject(), footer: {schaal: '1:100'}}
    const page = {
        id: 's1',
        name: 'Hoek',
        schaal: '1:100',
        symScale: 1,
        walls: [
            {id: 'w1', x1: 50, y1: 50, x2: 150, y2: 50, b: 10},
            {id: 'w2', x1: 50, y1: 50, x2: 50, y2: 130},
        ],
        items: [
            // appliance snug in a corner touching both w1 and w2
            {id: 'a1', kind: 'sym', type: 'wasmachine', x: 54, y: 54, s: 7},
        ],
        underlay: {x: 40, y: 40, w: 120, h: 100, src: 'data:image/png;base64,x'},
    }
    const a3 = planForPaper(project, page, 'a3')
    expect(a3.scale).toBeLessThan(100)
    expect(a3.page.walls[0].b).toBeGreaterThan(10)
    expect(a3.page.underlay.w).toBeGreaterThan(120)
})

test('a page with only a plan behind it is enlarged with that plan, and says the scale it really has', () => {
    const underlay = {src: 'data:image/png;base64,x', x: 15, y: 15, w: 260, h: 160},
        project = {...baseProject(), footer: {schaal: '1:100'}, sit: [{id: 's', name: 'Plan', walls: [], items: [], underlay}]},
        {page, scale, factor} = planForPaper(project, project.sit[0], 'a3')
    expect(page.underlay.w).toBeCloseTo(260 * factor, 1)
    expect(scale).toBeCloseTo(100 / factor, 5)
    expect(page.underlay.w).toBeLessThanOrEqual(410)
})
