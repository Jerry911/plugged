import {hasIndicator, indicatorMark, placedShapesOf} from '../../symbols/symbolShapes.js'
import {typeOf} from '../../symbols/symbolLibrary.js'
import {billOfMaterials} from '../../model/materials.js'
import {t} from '../../i18n/translate.js'
import {baseProject, node} from '../utils.jsx'

test('the switches with a circle can have an indicator: the cross of the verklikkerlamp symbol, in their circle', () => {
    const project = baseProject()
    const verklikker = typeOf(project, 'verklikker'),
        schakelaar2 = typeOf(project, 'schakelaar2')
    expect(['schakelaar', 'schakelaar2', 'wissel', 'kruis', 'dimmer', 'drukknop'].every((k) => hasIndicator(typeOf(project, k)))).toBe(true)
    expect(['stopcontact', 'lichtpunt', 'rolluik', 'verklikker'].some((k) => hasIndicator(typeOf(project, k)))).toBe(false)
    // the same cross as the library draws in its 'Schakelaar met verklikkerlamp' (the same circle as the tweepolige schakelaar)
    const crosses = verklikker.shapes.slice(-2)
    expect(indicatorMark(schakelaar2.shapes)).toEqual(crosses.map(({t: type, x1, y1, x2, y2}) => ({t: type, x1, y1, x2, y2})))
    expect(placedShapesOf(schakelaar2, {v: true})).toHaveLength(schakelaar2.shapes.length + 2)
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
