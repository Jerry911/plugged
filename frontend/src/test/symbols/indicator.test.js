import {hasIndicator, placedShapesOf, withIndicator} from '../../symbols/symbolShapes.js'
import {typeOf} from '../../symbols/symbolLibrary.js'
import {billOfMaterials} from '../../model/materials.js'
import {t} from '../../i18n/translate.js'
import {baseProject, node} from '../utils.jsx'

test('the switches with a circle can have an indicator: a cross in their circle, drawn large enough to read as one', () => {
    const project = baseProject()
    const schakelaar2 = typeOf(project, 'schakelaar2')
    expect(['schakelaar', 'schakelaar2', 'wissel', 'kruis', 'dimmer', 'drukknop'].every((k) => hasIndicator(typeOf(project, k)))).toBe(true)
    expect(['stopcontact', 'lichtpunt', 'rolluik', 'verklikker'].some((k) => hasIndicator(typeOf(project, k)))).toBe(false)
    // the dot of the switch (r 1.75) becomes a white circle of r 3 with a thinner cross in it
    const shapes = withIndicator(schakelaar2.shapes),
        circle = shapes.find((shape) => shape.t === 'circle')
    expect(circle).toEqual({t: 'circle', cx: 11.5, cy: 12, r: 3, f: 2})
    expect(shapes.slice(-2)).toEqual([
        {t: 'line', x1: 9.64, y1: 10.14, x2: 13.36, y2: 13.86, sw: 0.8},
        {t: 'line', x1: 9.64, y1: 13.86, x2: 13.36, y2: 10.14, sw: 0.8},
    ])
    expect(placedShapesOf(schakelaar2, {v: true})).toEqual(shapes)
    // the verklikker symbol of the library: drawn the same as a tweepolige schakelaar with its indicator
    expect(placedShapesOf(typeOf(project, 'verklikker')).filter((shape) => shape.t !== 'line' || shape.sw)).toEqual(shapes.filter((shape) => shape.t !== 'line' || shape.sw))
    // a circle that is already large enough keeps its size
    expect(withIndicator(typeOf(project, 'drukknop').shapes).filter((shape) => shape.t === 'circle').map((shape) => shape.r)).toEqual([4.2, 3])
    expect(placedShapesOf(schakelaar2, {})).toBe(schakelaar2.shapes)
    expect(placedShapesOf(typeOf(project, 'lichtpunt'), {v: true})).toBe(typeOf(project, 'lichtpunt').shapes)
})

test('in the materiaallijst a switch with an indicator is a line of its own', () => {
    const project = {...baseProject(), een: [{id: 'e1', name: 'B', tree: [node('a', 'wissel'), node('b', 'wissel', [], {p: {v: true}}), node('c', 'wissel', [], {p: {v: true}})]}]}
    const rows = billOfMaterials(project).elements.filter((row) => row.type === 'wissel')
    expect(rows.map((row) => [row.name.includes(t('materials.indicator')), row.count]).sort()).toEqual([
        [false, 1],
        [true, 2],
    ])
})
