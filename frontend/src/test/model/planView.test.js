// SPDX-License-Identifier: AGPL-3.0-only
import {circuitsOnPlans, currentView, hiddenOnPage, isFiltered, isInCircuits, planPoints, toggledCircuit, toggledKind, UNKNOWN, WHOLE_PLAN, WITHOUT_CIRCUIT} from '../../model/planView.js'
import {itemsOfKinds} from '../../model/planItems.js'
import {baseProject, node} from '../utils.jsx'

const sym = (id, extra) => ({id, kind: 'sym', x: 50, y: 50, r: 0, s: 7, ...extra})
// two circuits: one with a letter, one known by its name only; the lamp hangs behind a relay
const project = () => ({
    ...baseProject(),
    een: [
        {
            id: 'e1',
            name: 'Kast garage',
            tree: [
                node('a', 'aansluiting', [
                    node('b', 'bord', [
                        node('k1', 'kring', [node('s1', 'stopcontact'), node('s2', 'stopcontact', [], {label: 'wasplaats ?'})], {label: 'B', p: {tekst: 'Keuken'}}),
                        node('k2', 'kring', [node('r', 'relais', [node('l1', 'lichtpunt')])], {label: '', p: {tekst: 'Verlichting buiten'}}),
                        node('k3', 'kring', [node('o', 'oven')], {label: 'C'}),
                    ]),
                ]),
            ],
        },
    ],
    sit: [
        {
            id: 's1',
            name: 'Gelijkvloers',
            walls: [],
            items: [
                sym('i1', {node: 's1'}),
                sym('i2', {node: 's2'}),
                sym('i3', {node: 'l1'}),
                sym('i4', {type: 'lichtpunt', mark: 'b 7'}),
                sym('i5', {type: 'lichtpunt', mark: '?'}),
                sym('i6', {type: 'beweging'}),
                sym('i7', {type: 'wc'}),
                {id: 't1', kind: 'text', txt: 'Hal', x: 1, y: 1},
            ],
        },
        {id: 's2', name: 'Verdieping', walls: [], items: [sym('i8', {node: 's1'})]},
    ],
})
const focused = (...circuits) => planPoints(project()).filter((point) => isInCircuits(point, circuits)).map((point) => point.id)

test('every symbol of the installation is a point with its kind, its page and its circuit; furniture is not', () => {
    const points = planPoints(project())
    expect(points.map((point) => [point.id, point.page, point.kind, point.circuit])).toEqual([
        ['i1', 0, 'socket', 'k1'],
        ['i2', 0, 'socket', 'k1'],
        ['i3', 0, 'light', 'k2'],
        ['i4', 0, 'light', 'k1'],
        ['i5', 0, 'light', null],
        ['i6', 0, 'control', null],
        ['i8', 1, 'socket', 'k1'],
    ])
})
test('a circuit stands out on every plan, also with a loose symbol that only has its letter', () => {
    expect(focused('k1')).toEqual(['i1', 'i2', 'i4', 'i8'])
    expect(focused()).toEqual([])
    expect(focused('k1', 'k2')).toEqual(['i1', 'i2', 'i3', 'i4', 'i8'])
    expect(focused('gone')).toEqual([])
})
test('what still has a question mark, and what belongs to no circuit', () => {
    expect(focused(UNKNOWN)).toEqual(['i2', 'i5'])
    expect(focused(WITHOUT_CIRCUIT)).toEqual(['i5', 'i6'])
})
test('the circuits on the plans go by their letter and name; one with nothing on a plan is left out', () => {
    expect(circuitsOnPlans(project())).toEqual([
        {id: 'k1', name: 'B · Keuken', page: 'Kast garage', count: 4},
        {id: 'k2', name: 'Verlichting buiten', page: 'Kast garage', count: 1},
    ])
})
test('kinds are switched on one by one; all of them on is everything', () => {
    const light = toggledKind(WHOLE_PLAN, 'light')
    expect(light.kinds).toEqual(['light'])
    const both = toggledKind(light, 'control')
    expect(both.kinds).toEqual(['light', 'control'])
    expect(toggledKind(both, 'light').kinds).toEqual(['control'])
    expect(toggledKind(toggledKind(both, 'socket'), 'appliance').kinds).toEqual([])
    expect(toggledKind({...WHOLE_PLAN, circuits: ['k1']}, 'light').circuits).toEqual(['k1'])
})
test('with some kinds only, the building, its furnishing and what is kept stay', () => {
    const p = project(),
        ids = (kinds, keep) => itemsOfKinds(p, p.sit[0].items, kinds, undefined, keep).map((item) => item.id)
    expect(ids(['light'])).toEqual(['i3', 'i4', 'i5', 'i7', 't1'])
    expect(ids(['light'], ['i1'])).toEqual(['i1', 'i3', 'i4', 'i5', 'i7', 't1'])
    expect(ids([])).toHaveLength(8)
    expect(ids(null)).toHaveLength(8)
})
test('a circuit whose name is still a question mark is something to find out', () => {
    const p = project()
    p.een[0].tree[0].children[0].children[0].label = '?'
    expect(planPoints(p).filter((point) => point.unknown).map((point) => point.id)).toEqual(['i1', 'i2', 'i5', 'i8'])
})
test('a chosen circuit that is gone from the plans is no longer chosen; the rest of the view stays', () => {
    const points = planPoints(project()),
        view = (...circuits) => currentView({...WHOLE_PLAN, kinds: ['light'], circuits}, points)
    expect(view('k1').circuits).toEqual(['k1'])
    expect(view(UNKNOWN, WITHOUT_CIRCUIT).circuits).toEqual([UNKNOWN, WITHOUT_CIRCUIT])
    expect(view('k3', 'k1').circuits).toEqual(['k1'])
    expect(view('k3')).toEqual({...WHOLE_PLAN, kinds: ['light']})
})
test('circuits are switched on one by one, and off again', () => {
    const one = toggledCircuit(WHOLE_PLAN, 'k1'),
        both = toggledCircuit(one, 'k2')
    expect([isFiltered(WHOLE_PLAN), isFiltered(one), isFiltered({...WHOLE_PLAN, building: false}), isFiltered({...WHOLE_PLAN, fade: true})]).toEqual([false, true, true, false])
    expect(both.circuits).toEqual(['k1', 'k2'])
    expect(toggledCircuit(both, 'k1').circuits).toEqual(['k2'])
})
test('with a circuit chosen the other symbols are hidden; faded they stay; the building goes when it is switched off', () => {
    const p = project()
    p.sit[0].walls = [{id: 'w1', x1: 0, y1: 0, x2: 50, y2: 0}]
    p.sit[0].items.push({id: 'f1', kind: 'fix', type: 'bath', x: 9, y: 9, r: 0, w: 34, h: 15})
    const points = planPoints(p),
        hidden = (view, options) => [...hiddenOnPage(p, p.sit[0], {...WHOLE_PLAN, ...view}, points, options)]
    expect(hidden({})).toEqual([])
    expect(hidden({circuits: ['k1']})).toEqual(['i3', 'i5', 'i6'])
    expect(hidden({circuits: ['k1'], kinds: ['light']})).toEqual(['i1', 'i2', 'i3', 'i5', 'i6'])
    expect(hidden({circuits: ['k1'], fade: true})).toEqual([])
    expect(hidden({circuits: ['k1'], building: false})).toEqual(['i3', 'i5', 'i6', 'i7', 't1', 'f1', 'w1'])
    // while a wall is drawn the building shows
    expect(hidden({circuits: ['k1'], building: false}, {building: true})).toEqual(['i3', 'i5', 'i6'])
})
test('a plan that is drawn before the eendraadschema has the circuits of its markings', () => {
    const p = {...project(), een: [{id: 'e1', name: 'Kast', tree: []}]}
    p.sit = [{id: 's1', name: 'G', walls: [], items: [sym('a', {type: 'lichtpunt', mark: 'F3'}), sym('b', {type: 'stopcontact', mark: 'a1'}), sym('c', {type: 'stopcontact', mark: 'A2'})]}]
    expect(circuitsOnPlans(p).map(({name, page, count}) => [name, page, count])).toEqual([['A', null, 2], ['F', null, 1]])
    const [a] = circuitsOnPlans(p)
    expect([...hiddenOnPage(p, p.sit[0], {...WHOLE_PLAN, circuits: [a.id]}, planPoints(p))]).toEqual(['a'])
})
