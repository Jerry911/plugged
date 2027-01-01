// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The models of the floor plan: doors and windows that follow their wall, wall thickness, fixtures, links with the eendraadschema, and
// CAD drawings as lines.
import {followOpenings, openingExtent, OPENING_TYPES, openingTypeOf, storedType} from '../../model/openings.js'
import {newFixture, placedFixture, stepsOf} from '../../model/fixtures.js'
import {linkMatches, linkSymbol, linkTargets, markDifferences, matchByMark, unlinkSymbol, withMarkOnElement} from '../../model/planLinks.js'
import {itemBox as labelItemBox, wallInBox} from '../../model/labelPlacement.js'
import {planForPaper} from '../../model/planPaper.js'
import {cadBounds, drawCad, flattenCad, likelyUnit, MAX_POINTS, plainText} from '../../model/cad.js'
import {cadUnderlay, scaleForSize} from '../../features/situation/CadDialog.jsx'
import {circuitMarks, keepOrphanSymbols} from '../../model/project.js'
import {roomArea, roomFaces} from '../../model/rooms.js'
import {rescaledPage} from '../../model/pageScale.js'
import {itemBox, rectangleWalls} from '../../model/geometry.js'
import {positionOnWall} from '../../model/wallArc.js'
import {verify} from '../../model/rules.js'
import {baseProject, node} from '../utils.jsx'

const wall = (id, x1, y1, x2, y2, extra = {}) => ({id, x1, y1, x2, y2, ...extra})
const door = (extra = {}) => ({id: 'd', kind: 'door', x: 40, y: 20, r: 0, w: 18, ...extra})

describe('doors and windows on a wall', () => {
    const before = [wall('w', 10, 20, 110, 20)]
    test('a moved wall takes them along; what is not on it, or is moved itself, stays', () => {
        const items = [door(), door({id: 'far', y: 60}), {id: 't', kind: 'text', x: 40, y: 20}],
            after = [wall('w', 15, 30, 115, 30)]
        expect(followOpenings(items, before, after)).toEqual([door({x: 45, y: 30}), items[1], items[2]])
        expect(followOpenings(items, before, after, new Set(['d']))[0]).toBe(items[0])
        expect(followOpenings(items, before, before)).toBe(items)
    })
    test('when one end moves the distance to the other end stays, turned along the wall and never past its end', () => {
        // the second end down: 30 mm from the first end, now vertical
        const [turned] = followOpenings([door()], before, [wall('w', 10, 20, 10, 120)])
        expect(turned).toMatchObject({x: 10, y: 50, r: 90})
        // the first end moves away: the distance to the second end stays 70
        expect(followOpenings([door()], before, [wall('w', -40, 20, 110, 20)])[0]).toMatchObject({x: 40, y: 20})
        // a shorter wall: against its end, then in its middle when it is narrower than the door
        expect(followOpenings([door({x: 90})], before, [wall('w', 10, 20, 60, 20)])[0].x).toBe(51)
        expect(followOpenings([door({x: 90})], before, [wall('w', 10, 20, 20, 20)])[0].x).toBe(15)
        // a door turned the other way on its wall stays so
        expect(followOpenings([door({r: 180})], before, [wall('w', 10, 20, 10, 120)])[0].r).toBe(270)
    })
    test('on a curved wall they keep their place along the arc', () => {
        const curved = [wall('w', 10, 20, 110, 20, {b: 20})],
            [moved] = followOpenings([door({x: 60, y: 40})], curved, [wall('w', 10, 20, 150, 20, {b: 20})])
        expect(moved.k).toBeTruthy()
        expect(positionOnWall(wall('w', 10, 20, 150, 20, {b: 20}), moved)).toBeGreaterThan(0.3)
    })
    test('types: an unknown one is the default one, and the default is not stored', () => {
        expect(openingTypeOf({kind: 'window', type: 'x'})).toBe('fixed')
        expect(openingTypeOf({kind: 'door', type: 'pocket'})).toBe('pocket')
        expect(storedType('door', 'single')).toBeUndefined()
        for (const kind of ['door', 'window'])
            for (const {id} of OPENING_TYPES[kind]) {
                const extent = openingExtent({kind, type: id, w: 20})
                expect(extent.y1).toBeLessThan(0)
                expect(extent.x2).toBe(10)
            }
    })
})

describe('walls with a thickness', () => {
    test('the area of a room counts inside its walls; walls of the standard line to their middle', () => {
        const room = (t) => rectangleWalls({x: 0, y: 0}, {x: 80, y: 60}).map((side, index) => ({id: 'w' + index, ...side, ...(t ? {t} : {})}))
        expect(roomArea(roomFaces(room())[0], 50, room())).toBeCloseTo(12)
        // 30 cm at 1:50 is 6 mm: 3,7 x 2,7 m inside
        expect(roomArea(roomFaces(room(6))[0], 50, room(6))).toBeCloseTo(3.7 * 2.7)
        // one thick wall takes half its thickness off one side
        const one = room().map((side, index) => (index ? side : {...side, t: 6}))
        expect(roomArea(roomFaces(one)[0], 50, one)).toBeCloseTo(4 * 2.85)
    })
    test('another scale keeps the real thickness and the real size of a fixture', () => {
        const page = {walls: [wall('w', 0, 0, 100, 0, {t: 6})], items: [{id: 'f', kind: 'fix', type: 'bath', x: 50, y: 20, r: 0, w: 34, h: 15}]},
            half = rescaledPage(page, 0.5)
        expect(half.walls[0].t).toBe(3)
        expect(half.items[0]).toMatchObject({w: 17, h: 7.5})
    })
})

describe('fixtures', () => {
    test('at their real size, with the back against a wall close by', () => {
        const bath = newFixture('f', 'bath', {x: 50, y: 30}, 50)
        expect(bath).toMatchObject({kind: 'fix', w: 34, h: 15, r: 0})
        const walls = [wall('n', 0, 20, 200, 20, {t: 6}), wall('w', 0, 20, 0, 200)]
        expect(placedFixture(bath, {x: 50, y: 32}, walls)).toMatchObject({x: 50, y: 30.5, r: 0})
        // under the other side of the wall it turns round; against a wall on the left its back is there
        expect(Math.abs(placedFixture(bath, {x: 50, y: 8}, walls).r)).toBe(180)
        expect(placedFixture(bath, {x: 9, y: 100}, walls)).toMatchObject({x: 8.3, y: 100, r: -90})
        // far from a wall, and stairs anywhere: where it was put
        expect(placedFixture(bath, {x: 100, y: 100}, walls)).toMatchObject({x: 100, y: 100})
        expect(placedFixture(newFixture('s', 'stair', {x: 0, y: 0}, 50), {x: 50, y: 40}, walls)).toMatchObject({x: 50, y: 40, r: 0})
    })
    test('the box of a turned one, and its steps within limits', () => {
        const box = itemBox({kind: 'fix', x: 50, y: 50, w: 34, h: 15, r: 90})
        expect(box.x1 - box.x0).toBeCloseTo(15)
        expect(box.y1 - box.y0).toBeCloseTo(34)
        expect(stepsOf({type: 'stair', n: 100})).toBe(30)
        expect(stepsOf({type: 'stair'})).toBe(14)
    })
})

const sym = (id, extra) => ({id, kind: 'sym', x: 50, y: 50, r: 0, s: 7, ...extra})
// circuit B: B1 = a switch with an indicator and a light point under it, B2 = a socket; circuit K without a number of its own
const linked = (items = []) => ({
    ...baseProject(),
    een: [
        {
            id: 'e1',
            name: 'Hoofd',
            tree: [
                node('b', 'bord', [
                    node('B', 'kring', [node('sw', 'schakelaar', [node('la', 'lichtpunt')], {p: {v: true}}), node('so', 'stopcontact', [], {p: {h: true}})]),
                    node('K', 'kring', [node('k1', 'lichtpunt')]),
                ]),
            ],
        },
    ],
    sit: [{id: 's1', name: 'Plan 1', walls: [], items}],
})
const item = (project, id) => project.sit[0].items.find((candidate) => candidate.id === id)

describe('the link between a symbol and its element', () => {
    test('unlinking keeps how it looks and its marking; the element stays; linking takes the element over', () => {
        const project = linked([sym('i', {node: 'sw'}), sym('j', {node: 'so'})]),
            loose = unlinkSymbol(project, 'i')
        expect(item(loose, 'i')).toEqual(sym('i', {type: 'schakelaar', mark: 'B1', v: true}))
        expect(item(unlinkSymbol(project, 'j'), 'j')).toMatchObject({type: 'stopcontact', mark: 'B2', h: true})
        expect(loose.een).toBe(project.een)
        expect(item(linkSymbol(loose, 'i', 'la'), 'i')).toEqual(sym('i', {node: 'la'}))
        // nothing to unlink
        expect(item(unlinkSymbol(loose, 'i'), 'i')).toEqual(item(loose, 'i'))
    })
    test('an element that is deleted leaves the indicator of its switch on the plan', () => {
        const before = linked([sym('i', {node: 'sw'})]),
            after = {...before, een: [{...before.een[0], tree: []}]}
        expect(item(keepOrphanSymbols(before, after), 'i')).toMatchObject({type: 'schakelaar', mark: 'B1', v: true})
    })
    test('what to link to: the same marking and type first, what is placed already last', () => {
        const project = linked([sym('i', {node: 'la'})])
        expect(linkTargets(project, 'lichtpunt', 'b1').map((target) => target.node.id).slice(0, 2)).toEqual(['la', 'k1'])
        expect(linkTargets(project, 'stopcontact')[0]).toMatchObject({mark: 'B2', placed: 0, sameType: true})
    })
    test('by number: the same marking and type, as many symbols as the element counts', () => {
        const project = linked([
            sym('a', {type: 'schakelaar', mark: 'B1'}),
            sym('b', {type: 'lichtpunt', mark: 'b1 '}),
            sym('c', {type: 'lichtpunt', mark: 'B1'}),
            sym('d', {type: 'lichtpunt', mark: 'B2'}),
            sym('e', {type: 'lichtpunt', mark: 'Z9'}),
            sym('f', {type: 'lichtpunt'}),
        ])
        const {matches, left} = matchByMark(project)
        expect(matches.map((match) => [match.item.id, match.node.id])).toEqual([['a', 'sw'], ['b', 'la']])
        expect(left.map((entry) => [entry.item.id, entry.reason])).toEqual([['c', 'count'], ['d', 'type']])
        const after = linkMatches(project, matches)
        expect(item(after, 'a')).toEqual(sym('a', {node: 'sw'}))
        expect(item(after, 'c').type).toBe('lichtpunt')
        expect(matchByMark(after).matches).toEqual([])
    })
    test('another marking than the element: a check, and the number can go to the eendraadschema when it is free there', () => {
        const project = linked([sym('i', {node: 'la', mark: 'B4'}), sym('j', {node: 'sw', mark: 'B4'}), sym('k', {node: 'so', mark: 'b2'}), sym('l', {node: 'k1', mark: ''})])
        expect(markDifferences(project).map((entry) => [entry.item.id, entry.mark, entry.expected])).toEqual([['i', 'B4', 'B1'], ['j', 'B4', 'B1']])
        const issues = verify(project).filter((issue) => issue.rule === 'plan.mark')
        expect(issues.map((issue) => issue.itemId)).toEqual(['i', 'j'])
        expect(issues[0]).toMatchObject({level: 'warn', planPage: 0, nodeId: 'la'})
        expect(verify(project, {disabled: ['plan.mark']}).some((issue) => issue.rule === 'plan.mark')).toBe(false)
        // the whole point gets the number, its other elements keep theirs
        const pushed = withMarkOnElement(project, 'i')
        expect([...circuitMarks(pushed).entries()]).toEqual(expect.arrayContaining([['la', 'B4'], ['sw', 'B4'], ['so', 'B2']]))
        expect(markDifferences(pushed)).toEqual([])
        // in use, another circuit, no number, nothing different
        const as = (mark) => withMarkOnElement(linked([sym('i', {node: 'la', mark})]), 'i')
        expect([as('B2'), as('K3'), as('B'), as('B1')]).toEqual([null, null, null, null])
    })
})

describe('a CAD drawing as lines', () => {
    const point = (x, y) => ({x, y, z: 0})
    const database = (entities, blocks = [], header = {INSUNITS: 5}) => ({
        header,
        tables: {
            LAYER: {entries: [{name: '0'}, {name: 'MUREN'}, {name: 'UIT', off: true}]},
            BLOCK_RECORD: {entries: [{name: '*Model_Space', entities}, ...blocks]},
        },
    })
    const line = (x1, y1, x2, y2, extra = {}) => ({type: 'LINE', layer: 'MUREN', startPoint: point(x1, y1), endPoint: point(x2, y2), ...extra})
    const points = (cad, index = 0) => [...cad.lines[index].points].map((value) => Math.round(value * 100) / 100)

    test('lines, polylines with arcs, circles, ellipses, splines and hatches per layer', () => {
        const cad = flattenCad(
            database([
                line(0, 0, 1000, 0),
                {type: 'LWPOLYLINE', layer: 'MUREN', flag: 512, vertices: [{x: 0, y: 0, bulge: 1}, {x: 10, y: 0, bulge: 0}]},
                {type: 'ARC', layer: 'MUREN', center: point(0, 0), radius: 10, startAngle: 0, endAngle: Math.PI / 2},
                {type: 'CIRCLE', layer: 'MUREN', center: point(5, 5), radius: 2},
                {type: 'ELLIPSE', layer: 'MUREN', center: point(0, 0), majorAxisEndPoint: point(10, 0), axisRatio: 0.5, startAngle: 0, endAngle: 2 * Math.PI},
                {type: 'SPLINE', layer: 'MUREN', degree: 2, knots: [0, 0, 0, 1, 1, 1], controlPoints: [point(0, 0), point(5, 10), point(10, 0)]},
                {type: 'SPLINE', layer: 'MUREN', degree: 3, knots: [], controlPoints: [], fitPoints: [point(0, 0), point(1, 1)]},
                {type: 'POLYLINE2D', layer: 'MUREN', flag: 1, vertices: [point(0, 0), point(1, 0), point(1, 1)]},
                {type: 'MLINE', layer: 'MUREN', flags: 0, vertices: [{vertex: point(0, 0)}, {vertex: point(9, 9)}]},
                {type: '3DFACE', layer: 'MUREN', corner1: point(0, 0), corner2: point(1, 0), corner3: point(1, 1), corner4: point(0, 1)},
                {type: 'SOLID', layer: 'MUREN', corner1: point(0, 0), corner2: point(1, 0), corner3: point(0, 1), corner4: point(1, 1)},
                {type: 'HATCH', layer: 'MUREN', solidFill: 1, boundaryPaths: [{vertices: [point(0, 0), point(4, 0), point(4, 4)]}, {edges: [{type: 1, start: point(1, 1), end: point(2, 1)}, {type: 2, center: point(2, 2), radius: 1, startAngle: 0, endAngle: 3, isCCW: false}]}]},
                {type: 'HATCH', layer: 'MUREN', solidFill: 0, boundaryPaths: []},
                {type: 'XLINE', layer: 'MUREN'},
                line(NaN, 0, 1, 1),
                line(0, 0, 1, 1, {isVisible: false}),
            ]),
        )
        expect(points(cad)).toEqual([0, 0, 1000, 0])
        // the bulge 1 is half a circle under the chord, then straight back
        expect(Math.min(...points(cad, 1))).toBe(-5)
        expect(points(cad, 1).slice(-2)).toEqual([0, 0])
        expect(points(cad, 2).slice(-2)).toEqual([0, 10])
        // the top of the parabola
        expect(Math.max(...points(cad, 5).filter((_, index) => index % 2))).toBe(5)
        expect(cad.lines).toHaveLength(10)
        expect(cad.fills).toHaveLength(2)
        expect(cad.layers).toMatchObject([{name: '0', count: 0}, {name: 'MUREN', count: 12}, {name: 'UIT', off: true}])
        expect(cad.unit).toBe('cm')
    })
    test('blocks: placed, turned, scaled, in rows, on the layer they are placed on; dimensions; missing ones are named', () => {
        const blocks = [
                {name: 'DEUR', basePoint: point(1, 0), entities: [line(1, 0, 11, 0, {layer: '0'}), line(1, 0, 1, 5, {layer: 'UIT'})]},
                {name: '*D1', entities: [line(0, 0, 3, 0)]},
                {name: 'ZELF', entities: [{type: 'INSERT', name: 'ZELF', layer: '0', insertionPoint: point(0, 0)}]},
            ],
            cad = flattenCad(
                database(
                    [
                        {type: 'INSERT', layer: 'MUREN', name: 'deur', insertionPoint: point(100, 100), xScale: 2, yScale: 2, rotation: Math.PI / 2, attribs: [{flags: 0, text: {text: 'D1', startPoint: point(5, 5), textHeight: 3}}, {flags: 1, text: {text: 'geheim', startPoint: point(5, 5), textHeight: 3}}]},
                        {type: 'INSERT', layer: 'MUREN', name: 'DEUR', insertionPoint: point(0, 0), columnCount: 2, columnSpacing: 50},
                        {type: 'DIMENSION', layer: 'MUREN', name: '*D1'},
                        {type: 'INSERT', layer: 'MUREN', name: 'WEG', insertionPoint: point(0, 0)},
                        {type: 'INSERT', layer: 'MUREN', name: 'ZELF', insertionPoint: point(0, 0)},
                    ],
                    blocks,
                    {INSUNITS: 0},
                ),
            )
        expect(points(cad)).toEqual([100, 100, 100, 120])
        expect(cad.layers[cad.lines[0].layer].name).toBe('MUREN')
        expect(cad.layers[cad.lines[1].layer].name).toBe('UIT')
        expect(points(cad, 4)).toEqual([50, 0, 60, 0])
        expect(cad.lines).toHaveLength(7)
        expect(cad.texts.map((text) => text.text)).toEqual(['D1'])
        expect(cad.missing).toEqual(['WEG'])
        expect(cad.unit).toBeNull()
    })
    test('texts without their codes; a mirrored entity; a layout when the model is empty; too large a drawing is cut off', () => {
        expect(plainText('{\\fArial|b0;Keuken}\\P\\H2.5x;12%%d')).toBe('Keuken\n12°')
        const cad = flattenCad(
            database([
                {type: 'TEXT', layer: 'MUREN', text: 'Hal', startPoint: point(1, 2), textHeight: 5, rotation: 0},
                {type: 'MTEXT', layer: 'MUREN', text: 'Een\\PTwee', insertionPoint: point(0, 0), textHeight: 10, direction: point(1, 0), attachmentPoint: 1},
                {type: 'CIRCLE', layer: 'MUREN', center: point(5, 5), radius: 1, extrusionDirection: {x: 0, y: 0, z: -1}},
            ]),
        )
        expect(cad.texts.map((text) => [text.text, text.y])).toEqual([['Hal', 2], ['Een', -10], ['Twee', -26]])
        expect(Math.max(...points(cad).filter((_, index) => !(index % 2)))).toBe(-4)
        const layout = database([], [{name: '*Paper_Space', entities: [line(0, 0, 5, 5)]}])
        expect(flattenCad(layout).lines).toHaveLength(1)
        const huge = {type: 'LWPOLYLINE', layer: '0', flag: 0, vertices: Array.from({length: MAX_POINTS / 10}, (_, index) => ({x: index, y: 0, bulge: 0}))}
        expect(flattenCad(database(Array(13).fill(huge))).cut).toBe(true)
        expect(flattenCad({}).lines).toEqual([])
    })
    test('its size without stray points, its unit, and the scale of the sheet it fits at', () => {
        const cad = flattenCad(database([...Array.from({length: 200}, (_, index) => line(index * 5, 0, index * 5, 800)), line(-1e6, -1e6, -1e6 + 1, -1e6)])),
            shown = new Set([1]),
            bounds = cadBounds(cad, shown)
        expect(bounds.x0).toBeGreaterThan(-200)
        expect(bounds.x1).toBeCloseTo(995)
        expect(cadBounds(cad, new Set())).toBeNull()
        const house = {x0: 0, y0: 0, x1: 1000, y1: 800}
        expect([likelyUnit('cm', house), likelyUnit(null, house), likelyUnit('m', {...house, x1: 12000}), likelyUnit(null, {...house, x1: 12, y1: 8})]).toEqual(['cm', 'cm', 'mm', 'm'])
        expect([scaleForSize(10, 8, 50), scaleForSize(20, 8, 50), scaleForSize(10, 8, 200), scaleForSize(900, 900, 50)]).toEqual([50, 75, 200, 500])
        expect(cadUnderlay('src', 10, 8, 50, 'a.dwg')).toMatchObject({w: 200, h: 160, x: 48.5, y: 13})
    })
    test('drawn on a canvas: only the layers that are shown', () => {
        const calls = {moveTo: 0, fillText: 0, fill: 0},
            context = new Proxy({}, {get: (target, key) => target[key] ?? (() => key in calls && calls[key]++), set: (target, key, value) => ((target[key] = value), true)}),
            cad = flattenCad(
                database([
                    line(0, 0, 10, 10),
                    line(0, 0, 10, 10, {layer: 'UIT'}),
                    {type: 'TEXT', layer: 'MUREN', text: 'Hal', startPoint: point(1, 2), textHeight: 5},
                    {type: 'SOLID', layer: 'MUREN', corner1: point(0, 0), corner2: point(1, 0), corner3: point(0, 1), corner4: point(1, 1)},
                ]),
            )
        drawCad(context, cad, new Set([1]), {x0: 0, y0: 0, x1: 10, y1: 10}, 100, 100)
        expect(calls).toEqual({moveTo: 2, fillText: 1, fill: 1})
    })
})

describe('on larger paper', () => {
    const project = {
        ...baseProject(),
        sit: [
            {
                id: 'p',
                name: 'P',
                dims: true,
                walls: [
                    {id: 'w', x1: 100, y1: 60, x2: 160, y2: 60, t: 6},
                    {id: 'v', x1: 160, y1: 60, x2: 160, y2: 110},
                ],
                // a socket against the face of the thick wall, and a bath with its real size
                items: [
                    {id: 's', kind: 'sym', type: 'stopcontact', x: 120, y: 66, r: 0, s: 7, mark: 'A1'},
                    {id: 'b', kind: 'fix', type: 'bath', x: 140, y: 75, r: 0, w: 34, h: 15},
                    {id: 'd', kind: 'door', x: 130, y: 60, r: 0, w: 18},
                ],
            },
        ],
    }
    test('on A3 a wall with a thickness, a fixture and a door grow with the building; a legend keeps clear of them', () => {
        const {page, factor} = planForPaper(project, project.sit[0], 'a3'),
            [wall] = page.walls,
            bath = page.items.find((item) => item.id === 'b')
        expect(factor).toBeGreaterThan(1)
        expect(wall.t).toBeCloseTo(6 * factor, 1)
        expect([bath.w, bath.h]).toEqual([34 * factor, 15 * factor])
        expect(page.items.find((item) => item.id === 'd').w).toBeCloseTo(18 * factor, 1)
        // the bath stays where it is between the walls
        expect((bath.y - wall.y1) / factor).toBeCloseTo(15, 1)
    })
    test('a marking stands clear of a thick wall, and a fixture has its own box', () => {
        const marking = {x1: 120, y1: 56, x2: 124, y2: 57.5}
        expect(wallInBox({x1: 100, y1: 60, x2: 160, y2: 60}, marking)).toBe(0)
        expect(wallInBox({x1: 100, y1: 60, x2: 160, y2: 60, t: 6}, marking)).toBeGreaterThan(0)
        expect(labelItemBox(project.sit[0].items[1], 34)).toEqual({x1: 123, y1: 67.5, x2: 157, y2: 82.5})
    })
})
