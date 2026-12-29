// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
import {addPoint, circuitsWithLetter, countedOnPlans, currentCircuit, freeCircuitLetter, isPointOfItsOwn, markOf, matchesUnplaced, nextPointNumber, nodePlaces} from '../../model/circuitPoints.js'
import {generateOneWire} from '../../model/generateOneWire.js'
import {circuitMarks, nodeName} from '../../model/project.js'
import {findNode} from '../../model/tree.js'
import {typeOf} from '../../symbols/symbolLibrary.js'
import {baseProject, node} from '../utils.jsx'

const project = () => ({
    ...baseProject(),
    een: [
        {id: 'e1', name: 'Kast 1', tree: [node('b1', 'bord', [node('kA', 'kring', [node('a1', 'stopcontact_pekid'), node('a2', 'stopcontact_pekid')], {label: 'A', p: {tekst: 'Living'}})])]},
        {id: 'e2', name: 'Kast 2', tree: [node('b2', 'bord', [node('kC', 'kring', [node('r1', 'relais', [node('l1', 'lichtpunt')])], {label: 'C'}), node('kx', 'kring', [], {label: ''})])]},
    ],
    sit: [{id: 's1', name: 'Plan', walls: [], items: [{id: 'i1', kind: 'sym', type: 'lichtpunt', mark: 'B4', x: 10, y: 10}]}],
})

test('the circuits with a letter of every page, and the first letter that is used nowhere', () => {
    expect(circuitsWithLetter(project())).toEqual([
        {id: 'kA', letter: 'A', name: 'Living', page: 'Kast 1', pageIndex: 0},
        {id: 'kC', letter: 'C', name: '', page: 'Kast 2', pageIndex: 1},
    ])
    // A and C are circuits, B is a text on the plan
    expect(freeCircuitLetter(project())).toBe('D')
})
test('the next number counts the eendraadschema and the texts on the plans', () => {
    const p = project()
    expect([nextPointNumber(p, 'A'), nextPointNumber(p, 'B'), nextPointNumber(p, 'c'), nextPointNumber(p, 'D')]).toEqual([3, 5, 2, 1])
    p.sit[0].items.push({id: 'i2', kind: 'sym', type: 'stopcontact', mark: 'A7', x: 20, y: 10})
    expect(nextPointNumber(p, 'A')).toBe(8)
})
test('a new point goes to the end of its circuit; a number that is not its place is written on it', () => {
    const before = project(),
        {project: after, id} = addPoint(before, 'kA', 'stopcontact_pekid')
    expect(findNode(after.een[0].tree, 'kA').children.map((child) => child.id)).toEqual(['a1', 'a2', id])
    expect(findNode(after.een[0].tree, id)).toEqual({id, type: 'stopcontact_pekid', label: '', info: '', children: []})
    expect(circuitMarks(after).get(id)).toBe('A3')
    expect(findNode(before.een[0].tree, 'kA').children).toHaveLength(2)
    before.sit[0].items.push({id: 'i2', kind: 'sym', type: 'stopcontact', mark: 'A7', x: 20, y: 10})
    const later = addPoint(before, 'kA', 'stopcontact_pekid')
    expect(circuitMarks(later.project).get(later.id)).toBe('A8')
})
test('a socket is a point of its own; a lamp, a switch or a table is not', () => {
    const own = (key) => isPointOfItsOwn(typeOf(project(), key))
    expect(['stopcontact_pekid', 'wasmachine', 'lichtpunt', 'schakelaar', 'lavabo'].map(own)).toEqual([true, true, false, false, false])
})
test('the count of an element grows with its symbols on the plans and is never lowered', () => {
    const p = project(),
        item = (id) => ({id, kind: 'sym', node: 'l1', x: 5, y: 5})
    p.sit[0].items.push(item('x1'))
    expect(findNode(countedOnPlans(p, 'l1').een[1].tree, 'l1').p?.aantal).toBeUndefined()
    p.sit[0].items.push(item('x2'), item('x3'))
    expect(findNode(countedOnPlans(p, 'l1').een[1].tree, 'l1').p.aantal).toBe(3)
    findNode(p.een[1].tree, 'l1').p = {aantal: '6'}
    expect(findNode(countedOnPlans(p, 'l1').een[1].tree, 'l1').p.aantal).toBe('6')
})
test('where an element is, and the search over it', () => {
    const places = nodePlaces(project())
    expect(places.get('l1')).toEqual({circuit: {id: 'kC', letter: 'C', name: ''}, page: 'Kast 2'})
    expect(places.get('b1')).toEqual({circuit: null, page: 'Kast 1'})
    expect(matchesUnplaced(['Stopcontact', 'A1', 'Living', undefined], 'a1 liv')).toBe(true)
    expect(matchesUnplaced(['Stopcontact', 'A1'], 'b')).toBe(false)
    expect(matchesUnplaced(['x'], '  ')).toBe(true)
})
test('a circuit that has no letter yet goes by its name', () => {
    const p = {...project(), een: [{id: 'e1', name: 'Kast', tree: [node('b', 'bord', [
        node('k', 'kring', [node('x1', 'stopcontact')], {label: '', p: {tekst: 'Stopcontact living'}}),
        node('n', 'kring', [node('y1', 'stopcontact')], {label: ''}),
    ])]}]}
    expect(nodePlaces(p).get('x1').circuit).toEqual({id: 'k', letter: '', name: 'Stopcontact living'})
    expect(nodePlaces(p).get('y1').circuit).toBeNull()
    expect(circuitMarks(p).get('x1')).toBeUndefined()
    expect(nodeName(p, findNode(p.een[0].tree, 'k'))).toBe('Stopcontact living')
    expect(nodeName(p, findNode(p.een[0].tree, 'n'))).toBe('Kring (automaat)')
    // no letter: no number to place a next point with
    expect(circuitsWithLetter(p)).toEqual([])
})
test('the name of a circuit may be anything: K1, LAADPAAL, with a space behind it', () => {
    const p = {...project(), een: [{id: 'e1', name: 'Kast', tree: [node('b', 'bord', [
        node('k', 'kring', [node('x1', 'stopcontact'), node('x2', 'stopcontact')], {label: 'K'}),
        node('k1', 'kring', [node('y1', 'stopcontact'), node('y2', 'stopcontact'), node('y3', 'stopcontact')], {label: 'K1 '}),
        node('l', 'kring', [node('z1', 'stopcontact', [], {p: {nr: '4'}})], {label: 'LAADPAAL'}),
    ])]}]}
    expect(circuitsWithLetter(p).map((circuit) => circuit.letter)).toEqual(['K', 'K1', 'LAADPAAL'])
    expect([['K', 'k'], ['K1', 'k1'], ['LAADPAAL', 'l']].map(([letter, id]) => nextPointNumber(p, letter, id))).toEqual([3, 4, 5])
    const {project: after, id} = addPoint(p, 'k1', 'stopcontact')
    expect(findNode(after.een[0].tree, id).p).toBeUndefined()
    // two circuits with the same letter: each its own numbers
    p.een.push({id: 'e2', name: 'Kast 2', tree: [node('b2', 'bord', [node('k2', 'kring', [], {label: 'K'})])]})
    expect([nextPointNumber(p, 'K', 'k2'), nextPointNumber(p, 'K', 'k'), nextPointNumber(p, 'K')]).toEqual([1, 3, 3])
})
test('the chosen circuit follows the eendraadschema: renamed, made from the plan, gone', () => {
    const p = project()
    expect(currentCircuit(p, null)).toBeNull()
    expect(currentCircuit(p, {id: 'kA', letter: 'Z', keep: true})).toEqual({id: 'kA', letter: 'A', keep: true})
    expect(currentCircuit(p, {id: null, letter: 'c'})).toEqual({id: 'kC', letter: 'C'})
    expect(currentCircuit(p, {id: null, letter: 'D'})).toEqual({id: null, letter: 'D'})
    expect(currentCircuit(p, {id: 'weg', letter: 'A'})).toBeNull()
    expect(currentCircuit(p, {id: 'kx', letter: 'A'})).toBeNull() // it has no letter any more
})
test('loose lamps of circuits named K1, LAADPAAL or with a space find their own circuit, and do not count for another one', () => {
    const lamp = (id, mark) => ({id, kind: 'sym', type: 'lichtpunt', mark, x: 5, y: 5}),
        doc = {
            ...project(),
            een: [{id: 'e1', name: 'Kast', tree: [node('b', 'bord', [['k', 'K', 2], ['k1', 'K1', 1], ['l', 'LAADPAAL', 1], ['a', 'A ', 1]].map(([id, label, count]) => node(id, 'kring', Array.from({length: count}, (_, index) => node(id + 'p' + index, 'stopcontact')), {label})))]}],
            sit: [{id: 's1', name: 'Plan', walls: [], items: [lamp('i1', markOf('K1', 2)), lamp('i2', markOf('LAADPAAL', 2)), lamp('i3', markOf('A', 2)), lamp('i4', 'K12')]}],
        }
    expect(doc.sit[0].items.map((item) => item.mark)).toEqual(['K1-2', 'LAADPAAL2', 'A2', 'K12'])
    // K12 is point 12 of K; K1-2 is not a point of K
    expect([nextPointNumber(doc, 'K', 'k'), nextPointNumber(doc, 'K1', 'k1'), nextPointNumber(doc, 'LAADPAAL', 'l'), nextPointNumber(doc, 'A', 'a')]).toEqual([13, 3, 3, 3])
    const {project: made, plan} = generateOneWire(doc, typeOf)
    expect(plan.skipped).toEqual([])
    expect(circuitsWithLetter(made)).toHaveLength(4)
    expect(Object.fromEntries(['k', 'k1', 'l', 'a'].map((id) => [id, findNode(made.een[0].tree, id).children.length]))).toEqual({k: 3, k1: 2, l: 2, a: 2})
    expect(circuitMarks(made).get('ap0')).toBe('A1')
})
