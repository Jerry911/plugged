import {pageScaleOf, scaleNumberOf} from '../../model/geometry.js'
import {pageHasDrawing, rescaledPage} from '../../model/pageScale.js'
import {estimateLength} from '../../model/calculations.js'

test('a page has its own scale, or that of the project', () => {
    const project = {footer: {schaal: '1:50'}}
    expect(pageScaleOf(project, {})).toBe(50)
    expect(pageScaleOf(project, {schaal: '1:200'})).toBe(200)
    expect(pageScaleOf(project, {schaal: 'rubbish'})).toBe(50)
    expect(pageScaleOf({footer: {}}, null)).toBe(50)
    expect(scaleNumberOf('1/75')).toBe(75)
    expect(scaleNumberOf('')).toBeNull()
})

test('a new scale with the sizes kept redraws the drawing around its middle; symbols keep their size', () => {
    const page = {
        id: 's',
        walls: [{id: 'w', x1: 100, y1: 100, x2: 200, y2: 100, b: 10}],
        items: [
            {id: 'd', kind: 'door', x: 150, y: 100, w: 10, r: 0, k: 0.01},
            {id: 'i', kind: 'sym', x: 150, y: 140, s: 7},
        ],
        underlay: {x: 90, y: 90, w: 120, h: 60, src: 'x'},
    }
    expect(pageHasDrawing(page)).toBe(true)
    expect(pageHasDrawing({walls: [], items: []})).toBe(false)
    // 1:50 → 1:100: half as large, around the middle (150, 120)
    const half = rescaledPage(page, 0.5)
    expect(half.walls[0]).toMatchObject({x1: 125, y1: 110, x2: 175, y2: 110, b: 5})
    expect(half.items[0]).toMatchObject({x: 150, y: 110, w: 5, k: 0.02})
    expect(half.items[1]).toMatchObject({x: 150, y: 130, s: 7})
    expect(half.underlay).toMatchObject({x: 120, y: 105, w: 60, h: 30})
    expect(rescaledPage(page, 1)).toBe(page)
    // wires: the free ends and bends follow, an end on a symbol stays on it
    const wiring = rescaledPage({walls: [], items: [{id: 'i', kind: 'sym', x: 0, y: 0}], wires: [{id: 'x', a: {item: 'i'}, b: {x: 100, y: 0}, points: [{x: 50, y: 50}]}], boxes: []}, 2)
    expect(wiring.wires[0]).toMatchObject({a: {item: 'i'}, b: {x: 150, y: -25}, points: [{x: 50, y: 75}]})
})

test('the cable estimate measures every page at its own scale', () => {
    const tree = [{id: 'k', type: 'kring', children: [{id: 'a', type: 'stopcontact', children: []}]}]
    const project = (schaal) => ({
        footer: {schaal: '1:50'},
        een: [{id: 'e', tree}],
        sit: [{id: 's', schaal, walls: [], items: [{id: 'b', kind: 'sym', type: 'bord', x: 0, y: 0}, {id: 'p', kind: 'sym', node: 'a', x: 100, y: 0}]}],
    })
    // 100 mm at 1:50 = 5 m, at 1:100 = 10 m (plus 1.5 m down at the board and at the point)
    expect(estimateLength(project(undefined), tree[0])).toBe(8)
    expect(estimateLength(project('1:100'), tree[0])).toBe(13)
})
