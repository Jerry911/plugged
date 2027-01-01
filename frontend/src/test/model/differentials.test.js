// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Differentials of 30 mA that group circuits: spreading new circuits, and moving a circuit in or out of a group.
import {asksOwnDifferential, circuitsPerGroup, differentialInfo, differentialProperties, moveBehind, placeOfCircuit, withCircuits} from '../../model/differentials.js'
import {differentialNote} from '../../model/differentialValues.js'
import {generateOneWire, planOneWire} from '../../model/generateOneWire.js'
import {verify} from '../../model/rules.js'
import {findNode, flatten} from '../../model/tree.js'
import {typeOf} from '../../symbols/symbolLibrary.js'
import {baseProject, node} from '../utils.jsx'

const types = (...keys) => keys.map((key) => typeOf(baseProject(), key))
const entry = (id, extra = {}) => ({circuit: node(id, 'kring', []), sensitive: true, alone: false, ...extra})
const group = (id, circuits, p = {delta: 30, amp: 40, polen: 2}) => node(id, 'diff', circuits.map((circuit) => node(circuit, 'kring', [])), {p})
const layout = (children) => children.map((child) => (child.type === 'diff' ? child.children.map((circuit) => circuit.id) : child.id))
const letters = (count, from = 0) => Array.from({length: count}, (_, index) => 'C' + (index + from))

test('a car charger asks for a differential of its own', () => {
    expect([types('laadpaal'), types('stopcontact_pekid')].map(asksOwnDifferential)).toEqual([true, false])
})
// the third argument: what hangs under an element, here on the same page
const under = (element) => element.children
test('at most eight circuits behind one differential when the rule applies, evenly over new ones; the rest straight on the board, in their order', () => {
    expect(layout(withCircuits([], [entry('A'), entry('B', {sensitive: false}), entry('C')], under, 8))).toEqual([['A', 'C'], 'B'])
    expect(layout(withCircuits([], letters(8).map((id) => entry(id)), under, 8))).toEqual([letters(8)])
    expect(layout(withCircuits([], letters(17).map((id) => entry(id)), under, 8)).map((circuits) => circuits.length)).toEqual([6, 6, 5])
    expect(layout(withCircuits([], [entry('A'), entry('L', {alone: true}), entry('B')], under, 8))).toEqual([['A', 'B'], ['L']])
})
test('a differential of 30 mA that is there is filled first; one of 300 mA, or the one of a car charger, is not', () => {
    expect(layout(withCircuits([group('d1', letters(6)), node('K', 'kring', [])], [entry('X'), entry('Y'), entry('Z')], under, 8))).toEqual([[...letters(6), 'X', 'Y'], 'K', ['Z']])
    expect(layout(withCircuits([group('d1', ['A'], {delta: 300})], [entry('X')], under, 8))).toEqual([['A'], ['X']])
    const charger = group('d1', ['A'])
    charger.children[0].children = [node('ev', 'laadpaal')]
    expect(layout(withCircuits([charger], [entry('X')], under, 8))).toEqual([['A'], ['X']])
})
test('the eight is a rule from 01/06/2023: without that date, or for an older installation, nothing is split', () => {
    const limit = (installatiedatum) => circuitsPerGroup({footer: {installatiedatum}})
    expect([limit(undefined), limit(''), limit('2015'), limit('2023'), limit('05/2023'), limit('06/2023'), limit('2026')]).toEqual([Infinity, Infinity, Infinity, Infinity, Infinity, 8, 8])
    expect(layout(withCircuits([], letters(10).map((id) => entry(id))))).toEqual([letters(10)])
    expect(layout(withCircuits([group('d1', letters(8))], [entry('X')]))).toEqual([[...letters(8), 'X']])
    const ten = Array.from({length: 10}, (_, index) => String.fromCharCode(65 + index)),
        groupsFor = (installatiedatum) => {
            const doc = withPlan(ten.map((letter) => sym('stopcontact_pekid', letter + '1')))
            const {project} = generateOneWire({...doc, footer: {...doc.footer, installatiedatum}}, typeOf, ticked(...ten))
            return {sizes: project.een[0].tree[0].children[0].children.map((child) => child.children.length), errors: verify(project).filter((issue) => issue.rule === 'diff.circuits').length}
        }
    expect(groupsFor('2026')).toEqual({sizes: [5, 5], errors: 0})
    expect(groupsFor('2015')).toEqual({sizes: [10], errors: 0})
    // no date filled in: not split, and Controleer, which then counts on a new installation, says so
    expect(groupsFor('')).toEqual({sizes: [10], errors: 1})
})
test('the specs of a differential: its properties, else its text', () => {
    expect(differentialInfo({polen: 2, amp: 40, delta: 30, diffType: 'A'})).toBe('2P 40A 30mA type A')
    expect(differentialInfo({polen: 2, amp: 40, curve: 'C', delta: 30})).toBe('2P C40 30mA')
    expect(differentialProperties({info: '4P 40A 30mA type A'})).toEqual({polen: 4, amp: 40, delta: 30, diffType: 'A'})
    expect(differentialProperties({info: '4P 40A 30mA', p: {delta: 100}})).toEqual({polen: 4, amp: 40, delta: 100})
})
test('a circuit goes behind a new differential, another one, or straight on the board; the others stay where they are', () => {
    const tree = [node('b', 'bord', [node('A', 'kring', [node('s', 'stopcontact')]), group('d1', ['B', 'C']), node('D', 'kring', [node('x', 'subbord', [node('E', 'kring', [])])])])]
    const board = (changed) => layout(changed[0].children)
    expect(placeOfCircuit(tree, 'A')).toMatchObject({boardId: 'b', current: null, groups: [{id: 'd1'}]})
    expect(placeOfCircuit(tree, 'B')).toMatchObject({boardId: 'b', current: 'd1'})
    expect(placeOfCircuit(tree, 'E')).toMatchObject({boardId: 'x', groups: []})
    expect(board(moveBehind(tree, 'A', 'd1'))).toEqual([['B', 'C', 'A'], 'D'])
    expect(findNode(moveBehind(tree, 'A', 'd1'), 's')).toBeTruthy()
    expect(board(moveBehind(tree, 'A', 'new'))).toEqual([['A'], ['B', 'C'], 'D'])
    expect(board(moveBehind(tree, 'B', null))).toEqual(['A', ['C'], 'B', 'D'])
    expect(board(moveBehind(tree, 'B', 'new'))).toEqual(['A', ['C'], ['B'], 'D'])
    // the last circuit leaves: its differential goes; alone behind 30 mA already, a new one would be the same
    const alone = [node('b', 'bord', [group('d1', ['A']), group('d2', ['B'])])]
    expect(board(moveBehind(alone, 'A', null))).toEqual(['A', ['B']])
    expect(board(moveBehind(alone, 'A', 'd2'))).toEqual([['B', 'A']])
    expect(moveBehind(alone, 'A', 'new')).toBe(alone)
    expect(board(moveBehind([node('b', 'bord', [group('d1', ['A'], {delta: 300})])], 'A', 'new'))).toEqual([['A']])
    // a differential with a sub board too: the circuit behind it can choose it, and leave it
    const mixed = [node('b', 'bord', [node('d1', 'diff', [node('A', 'kring', []), node('x', 'subbord', [])], {p: {delta: 30}})])]
    expect(placeOfCircuit(mixed, 'A')).toMatchObject({current: 'd1', groups: [{id: 'd1'}]})
    expect(board(moveBehind(mixed, 'A', null))).toEqual([['x'], 'A'])
    expect(moveBehind(tree, 'B', 'd1')).toBe(tree)
    expect(flatten(moveBehind(tree, 'E', 'new')).map((element) => element.id)).toHaveLength(flatten(tree).length + 1)
})

let next = 0
const sym = (type, mark) => ({id: 'i' + ++next, kind: 'sym', type, x: 10 * next, y: 20, r: 0, s: 7, mark})
const withPlan = (items, een) => ({...baseProject(), ...(een ? {een} : {}), sit: [{id: 's1', name: 'Plan', walls: [], items}]})
const fromPlan = [sym('stopcontact_pekid', 'A1'), sym('schakelaar', 'B1'), sym('lichtpunt', 'B1'), sym('vaatwas', 'C1'), sym('kookplaat', 'D1'), sym('laadpaal', 'E1')]

// the circuits whose 30 mA is ticked in the dialog
const ticked = (...marks) => Object.fromEntries(marks.map((letter) => [letter, {sensitive: true}]))

test('Eendraadschema maken puts no circuit behind 30 mA by itself: that is for the user, and Controleer tells it', () => {
    const {project, plan} = generateOneWire(withPlan(fromPlan), typeOf)
    expect(project.een[0].tree[0].children[0].children.map((child) => [child.type, child.label])).toEqual(['A', 'B', 'C', 'D', 'E'].map((letter) => ['kring', letter]))
    expect(plan.circuits.some((circuit) => circuit.sensitive)).toBe(false)
    expect(verify(project).some((issue) => issue.rule === 'kring.sensitive')).toBe(true)
})
test('with 30 mA ticked where it is needed the schema has no errors about the differentials', () => {
    const {project} = generateOneWire(withPlan(fromPlan), typeOf, ticked('A', 'B', 'C', 'E'))
    expect(layout(project.een[0].tree[0].children[0].children.map((child) => ({...child, id: child.label, children: child.children.map((circuit) => ({...circuit, id: circuit.label}))})))).toEqual([['A', 'B', 'C'], 'D', ['E']])
    const about = ['kring.sensitive', 'kring.noDiff', 'ev.differential', 'diff.circuits', 'main.diff']
    expect(verify(project).filter((issue) => about.includes(issue.rule))).toEqual([])
})
test('the choice in the dialog counts; a board behind 30 mA gets no groups; the circuits can go under another board', () => {
    const {project} = generateOneWire(withPlan(fromPlan), typeOf, ticked('B', 'C', 'D', 'E'))
    expect(project.een[0].tree[0].children[0].children.map((child) => child.label || child.children.map((circuit) => circuit.label).join(''))).toEqual(['A', 'BCD', 'E'])
    const een = [
        {id: 'e1', name: '1', tree: [node('v1', 'aansluiting', [node('b1', 'bord', [node('F', 'kring', [node('s2', 'subbord')], {label: 'F'})])], {p: {bescherming: 'differentieel', delta: 300}})]},
        {id: 'e2', name: '2', tree: [node('v2', 'aansluiting', [node('b2', 'bord', [])], {p: {bescherming: 'differentieel', delta: 30, voeding: 's2'}})]},
    ]
    const other = generateOneWire(withPlan([sym('stopcontact_pekid', 'A1')], een), typeOf, ticked('A'), {boardId: 'b2'}).project
    expect(other.een[1].tree[0].children[0].children.map((child) => child.type)).toEqual(['kring'])
    expect(other.een[0].tree[0].children[0].children).toHaveLength(1)
    expect(planOneWire(withPlan(fromPlan), typeOf, ticked('A', 'B', 'C', 'E')).circuits.map((circuit) => [circuit.letter, circuit.sensitive, circuit.alone])).toEqual([['A', true, false], ['B', true, false], ['C', true, false], ['D', false, false], ['E', true, true]])
})
test('no errors about the differentials either on a board behind 30 mA, next to a sub board with circuits, or with a charger deep in a circuit', () => {
    const about = (doc) => verify(doc).filter((issue) => ['ev.differential', 'diff.circuits', 'kring.sensitive'].includes(issue.rule)).map((issue) => issue.rule),
        sockets = (prefix, count) => Array.from({length: count}, (_, index) => node(prefix + index, 'kring', [node(prefix + 's' + index, 'stopcontact_pekid')], {label: prefix + index})),
        p30 = {p: {delta: 30, amp: 40, polen: 2}},
        net = {p: {bescherming: 'differentieel', delta: 300, amp: 40}}
    // the garage hangs behind 30 mA on page 1: a car charger there still gets a differential for itself
    const behind = [
        {id: 'e1', name: '1', tree: [node('v1', 'aansluiting', [node('b1', 'bord', [node('d1', 'diff', [node('F', 'kring', [node('s2', 'subbord')], {label: 'F'})], p30)])], net)]},
        {id: 'e2', name: 'Garage', tree: [node('v2', 'aansluiting', [node('b2', 'bord', [])], {p: {voeding: 's2'}})]},
    ]
    const garage = generateOneWire(withPlan([sym('laadpaal', 'E1'), sym('stopcontact_pekid', 'G1')], behind), typeOf, ticked('E', 'G'), {boardId: 'b2'}).project
    expect(garage.een[1].tree[0].children[0].children.map((child) => child.type)).toEqual(['diff', 'kring'])
    expect(about(garage)).toEqual([])
    // six circuits on the page of a sub board count for the room behind the differential in front of it
    const full = structuredClone(behind)
    full[0].tree[0].children[0].children[0].children.unshift(...sockets('H', 1))
    full[1].tree[0].children[0].children = sockets('I', 6)
    expect(about(generateOneWire({...withPlan([sym('stopcontact_pekid', 'X1'), sym('stopcontact_pekid', 'Y1')], full), footer: {installatiedatum: '2026'}}, typeOf, ticked('X', 'Y')).project)).toEqual([])
    // a charger behind a relay keeps its differential for itself
    const charger = [{id: 'e1', name: '1', tree: [node('v1', 'aansluiting', [node('b1', 'bord', [node('d1', 'diff', [node('L', 'kring', [node('r', 'relais', [node('ev', 'laadpaal')])], {label: 'L'})], p30)])], net)]}]
    expect(about(generateOneWire(withPlan([sym('stopcontact_pekid', 'A1')], charger), typeOf, ticked('A')).project)).toEqual([])
})
test('the values of a differential: only what is filled in counts, and nothing of its text is lost', () => {
    expect(differentialProperties({info: '2P C40 30mA type B+', p: {amp: undefined, diffType: '', kabel: 'x'}})).toEqual({polen: 2, amp: 40, curve: 'C', delta: 30, diffType: 'B+', kabel: 'x'})
    expect(['2P 40A 30mA type A', '4P 40A 300mA S type A', '40A ?', 'zie foto', ''].map((info) => differentialNote({info}))).toEqual(['', 'S', '?', 'zie foto', ''])
    expect(differentialNote({info: '2P ?A 30mA', p: {polen: 2, amp: '?', delta: 30}})).toBe('')
})
