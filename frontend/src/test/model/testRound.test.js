// SPDX-License-Identifier: AGPL-3.0-only
import {canMove, controlsOf, otherCandidates, typeOfNew, usualSocket, withLoosePoint, withMovedPoint, withNewPoint, withoutPoint} from '../../model/testRound.js'
import {circuitRows} from '../../model/circuitRows.js'
import {verify} from '../../model/rules.js'
import {findNode, flatten} from '../../model/tree.js'
import {baseProject, node} from '../utils.jsx'

const project = () => ({
    ...baseProject(),
    een: [
        {id: 'e1', name: 'Kast', tree: [node('b', 'bord', [node('k1', 'kring', [node('s1', 'stopcontact_pekid')], {label: ''}), node('k2', 'kring', [node('s2', 'stopcontact_pekid', [node('o', 'oven')], {p: {nr: '7', h: true}}), node('r', 'relais', [node('l', 'lichtpunt')])], {label: '', p: {tekst: 'Oven'}})])]},
    ],
    sit: [{id: 'p', name: 'Gelijkvloers', walls: [], items: [{id: 'i1', kind: 'sym', type: 'stopcontact', h: true, mark: '?', x: 10, y: 10, s: 7, r: 90}, {id: 'i2', kind: 'sym', type: 'tafel', x: 1, y: 1}, {id: 'i3', kind: 'sym', node: 's2', x: 5, y: 5}]}],
})
const circuit = (doc, id) => findNode(doc.een[0].tree, id)

test('something not drawn yet: a new point with its name, of the kind this house uses', () => {
    const {project: next, id} = withNewPoint(project(), 'k1', typeOfNew(project(), 'socket'), ' achter de kast ')
    expect(circuit(next, 'k1').children.at(-1)).toMatchObject({id, type: 'stopcontact_pekid', label: 'achter de kast'})
    expect(usualSocket(baseProject())).toBe('stopcontact_pekid')
    expect(typeOfNew(project(), 'light')).toBe('lichtpunt')
    expect(typeOfNew(project(), 'oven')).toBe('oven')
})
test('a lamp hangs behind what switches it; not known yet: a switch with a question mark, so the schema stays right', () => {
    const doc = project(),
        unknown = withNewPoint(doc, 'k1', 'lichtpunt', 'trap')
    expect(circuit(unknown.project, 'k1').children.at(-1)).toMatchObject({type: 'schakelaar', label: '?', children: [{id: unknown.id, type: 'lichtpunt', label: 'trap'}]})
    expect(verify(unknown.project).filter((issue) => issue.rule === 'hierarchy')).toHaveLength(verify(doc).filter((issue) => issue.rule === 'hierarchy').length)
    expect(controlsOf(doc, circuit(doc, 'k2'))).toEqual([{id: 'r', name: 'r'}])
    const known = withNewPoint(doc, 'k2', 'lichtpunt', '', 'r')
    expect(circuit(known.project, 'r').children.map((child) => child.id)).toEqual(['l', known.id])
    // a spot may hang under a circuit itself
    expect(circuit(withNewPoint(doc, 'k1', 'spot').project, 'k1').children.at(-1).type).toBe('spot')
})
test('a loose symbol of the plan gets its circuit and stays where it is', () => {
    const {project: next, id} = withLoosePoint(project(), 'k1', 'i1')
    expect(circuit(next, id)).toMatchObject({type: 'stopcontact', p: {h: true}})
    expect(next.sit[0].items[0]).toEqual({id: 'i1', kind: 'sym', node: id, x: 10, y: 10, s: 7, r: 90})
})
test('a point of another circuit moves with what is behind it; one behind a relay does not', () => {
    const doc = project()
    expect(canMove(doc, 's2')).toBe(true)
    expect(canMove(doc, 'l')).toBe(false)
    const next = withMovedPoint(doc, 'k1', 's2')
    expect(circuit(next, 'k1').children.map((child) => child.id)).toEqual(['s1', 's2'])
    expect(circuit(next, 's2').children.map((child) => child.id)).toEqual(['o'])
    // its number was that of the other circuit
    expect(circuit(next, 's2').p).toEqual({h: true})
    expect(circuit(next, 'k2').children.map((child) => child.id)).toEqual(['r'])
    expect(flatten(next.een[0].tree)).toHaveLength(flatten(doc.een[0].tree).length)
    expect(withMovedPoint(doc, 'k1', 'l')).toBe(doc)
    expect(circuit(withoutPoint(doc, 's1'), 'k1').children).toEqual([])
})
test('what else may have gone off: loose symbols first, then other circuits; no furniture', () => {
    const doc = project()
    expect(otherCandidates(doc, circuitRows(doc), 'k1').map((entry) => [entry.kind, entry.id, entry.circuit, entry.movable])).toEqual([
        ['loose', 'i1', '', true],
        ['point', 's2', 'Oven', true],
        ['point', 'l', 'Oven', false],
    ])
})
