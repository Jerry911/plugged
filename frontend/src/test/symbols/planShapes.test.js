// SPDX-License-Identifier: AGPL-3.0-only
import {planShapesOf} from '../../symbols/planShapes.js'
import {unionBounds} from '../../symbols/shapeHit.js'
import {typeOf} from '../../symbols/symbolLibrary.js'

const arcs = (shapes) => shapes.filter((shape) => shape.t === 'arc'),
    single = typeOf({}, 'stopcontact_pekid')

test('one socket, and everything that is not a socket, is drawn as on the eendraadschema', () => {
    expect(planShapesOf(single)).toBe(single.shapes)
    const light = typeOf({}, 'lichtpunt')
    expect(planShapesOf(light, {aantal: 3})).toBe(light.shapes)
})
test('a multiple socket is one symbol: an arch of the normal size per socket, behind each other on one line away from the wall', () => {
    const shapes = planShapesOf(single, {aantal: 3}),
        three = arcs(shapes),
        [one] = arcs(single.shapes)
    expect(three.map((arc) => [arc.cx, arc.cy, arc.r])).toEqual([0, 9, 18].map((dx) => [one.cx + dx, one.cy, one.r]))
    // its foot stays on the wall and it takes no more room along the wall than a single one
    const [whole, alone] = [unionBounds(shapes), unionBounds(single.shapes)]
    expect([whole.x1, whole.y1, whole.y2]).toEqual([alone.x1, alone.y1, alone.y2])
    // the supply line runs on from arch to arch
    const along = shapes.filter((shape) => shape.t === 'line' && shape.y1 === 12 && shape.y2 === 12).sort((a, b) => a.x1 - b.x1)
    expect(along).toHaveLength(3)
    along.slice(1).forEach((line, index) => expect(line.x1).toBeLessThanOrEqual(three[index].cx))
})
test('a double, triple or quadruple socket of the library looks the same as the single one with that Aantal', () => {
    for (const n of [2, 3, 4]) expect(planShapesOf(typeOf({}, 'stopcontact' + n))).toEqual(planShapesOf(single, {aantal: n}))
})
test('the multiple sockets of the library too; a waterproof one keeps a single h at its first arch; a hanging one its number', () => {
    expect(['stopcontact2', 'stopcontact3', 'stopcontact4'].map((key) => arcs(planShapesOf(typeOf({}, key))).length)).toEqual([2, 3, 4])
    const [h, ...more] = planShapesOf(single, {aantal: 2, h: true}).filter((shape) => shape.t === 'text' && shape.s === 'h')
    expect(more).toEqual([])
    expect(h.x).toBeLessThan(arcs(single.shapes)[0].cx)
    expect(arcs(planShapesOf(single, {aantal: 2, hor: false}))).toHaveLength(1)
})
