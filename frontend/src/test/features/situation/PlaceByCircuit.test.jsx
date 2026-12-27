// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Placing points by circuit: from the list 'nergens geplaatst', and from the palette with the next number of a circuit.
import {fireEvent} from '@testing-library/react'
import SituationSchema from '../../../features/situation/SituationSchema.jsx'
import {circuitMarks} from '../../../model/project.js'
import {findNode, flatten} from '../../../model/tree.js'
import {t} from '../../../i18n/translate.js'
import {baseProject, byId, getById, mount, node} from '../../utils.jsx'

const project = () => ({
    ...baseProject(),
    een: [
        {
            id: 'e1',
            name: 'Kast 1',
            tree: [
                node('b1', 'bord', [
                    node('kA', 'kring', [node('a1', 'stopcontact_pekid', [], {label: 'aantal ?'}), node('a2', 'wasmachine')], {label: 'A', p: {tekst: 'Living'}}),
                    node('kB', 'kring', [node('sw', 'schakelaar', [node('l1', 'lichtpunt')])], {label: 'B', p: {tekst: 'Licht'}}),
                    node('kC', 'kring', ['c1', 'c2', 'c3', 'c4', 'c5'].map((id) => node(id, 'stopcontact_pekid')), {label: 'C', p: {tekst: 'Keuken'}}),
                ]),
            ],
        },
    ],
    sit: [{id: 's1', name: 'Plan', walls: [], items: []}, {id: 's2', name: 'Plan 2', walls: [], items: []}],
})
const open = (doc = project()) => {
    const {container, spy} = mount(SituationSchema, doc, {pageIndex: 0})
    return {
        spy,
        items: () => spy.project.sit[0].items,
        click: (x, y) => fireEvent.click(container.querySelector('svg.sheet'), {clientX: x, clientY: y}),
        listed: () => [...container.querySelectorAll('.unprow .compbtn')].map((button) => button.id.replace('unplaced-', '')),
        headings: () => [...container.querySelectorAll('.unpheading')].map((heading) => heading.textContent),
    }
}
const press = (id) => fireEvent.click(getById(id))

test('an element of the list goes where the drawing is clicked, then the next one of its circuit', () => {
    const {items, click} = open()
    press('unplaced-a1')
    expect(items()).toEqual([])
    expect(getById('unplaced-a1')).toHaveClass('on')
    expect(getById('sit-placing')).toHaveTextContent('A1 aantal ?')
    click(40, 60)
    expect(items()).toEqual([expect.objectContaining({kind: 'sym', node: 'a1', x: 40, y: 60})])
    expect(getById('unplaced-a2')).toHaveClass('on')
    click(80, 60)
    expect(items().map((item) => item.node)).toEqual(['a1', 'a2'])
    // the circuit is done: the last one is selected and no click places anything any more
    click(100, 100)
    expect(items()).toHaveLength(2)
})
test('skip leaves an element for later, Esc and the cross stop', () => {
    const {items, click} = open()
    press('unplaced-c1')
    press('sit-placing-skip')
    click(30, 30)
    expect(items().map((item) => item.node)).toEqual(['c2'])
    expect(getById('unplaced-c3')).toHaveClass('on')
    fireEvent.keyDown(document.body, {key: 'Escape'})
    expect(byId('sit-placing')).toBeNull()
    click(60, 30)
    expect(items()).toHaveLength(1)
    press('unplaced-c4')
    press('sit-placing-stop')
    expect(byId('sit-placing')).toBeNull()
})
test('a second click on the same element puts it in the middle of the sheet, selected', () => {
    const {items} = open()
    press('unplaced-a1')
    press('unplaced-a1')
    expect(items()).toHaveLength(1)
    expect(getById('sit-props')).toBeInTheDocument()
})
test('after the last socket of a circuit: a new point goes on the plan and into the eendraadschema, with the next number', () => {
    const doc = project()
    doc.een[0].tree[0].children[0].children.pop() // only the socket A1
    const {spy, items, click} = open(doc)
    press('unplaced-a1')
    click(40, 60)
    expect(getById('sit-placing-more')).toHaveTextContent(t('placing.more', {mark: 'A2'}))
    press('sit-placing-more')
    expect(getById('sit-placing')).toHaveTextContent(t('placing.direct'))
    click(60, 60)
    click(80, 60)
    const circuit = findNode(spy.project.een[0].tree, 'kA'),
        marks = circuitMarks(spy.project)
    expect(circuit.children.map((child) => [child.type, marks.get(child.id)])).toEqual([
        ['stopcontact_pekid', 'A1'],
        ['stopcontact_pekid', 'A2'],
        ['stopcontact_pekid', 'A3'],
    ])
    expect(items().map((item) => marks.get(item.node))).toEqual(['A1', 'A2', 'A3'])
    // the other plan stays as it is
    expect(spy.project.sit[1].items).toEqual([])
})
test('one more of a lamp is the same point with a count', () => {
    const {spy, items, click} = open()
    press('unplaced-l1')
    click(40, 60)
    expect(byId('sit-placing-more')).toBeNull()
    press('sit-placing-again')
    click(60, 60)
    click(80, 60)
    expect(items().map((item) => item.node)).toEqual(['l1', 'l1', 'l1'])
    expect(findNode(spy.project.een[0].tree, 'l1').p.aantal).toBe(3)
})
test('a long list has headings per circuit and a search over number, circuit, name and sheet', () => {
    const {spy, listed, headings, items} = open()
    expect(headings()).toEqual(['Kast 1', 'A · Living', 'B · Licht', 'C · Keuken'])
    fireEvent.change(getById('sit-unplaced-search'), {target: {value: 'keuken'}})
    expect(listed()).toEqual(['c1', 'c2', 'c3', 'c4', 'c5'])
    press('sit-place-all')
    expect(items().map((item) => item.node)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5'])
    fireEvent.change(getById('sit-unplaced-search'), {target: {value: 'zzz'}})
    expect(getById('sit-unplaced-none')).toHaveTextContent(t('placing.noneFound'))
    expect(getById('sit-place-all')).toBeDisabled()
    fireEvent.change(getById('sit-unplaced-search'), {target: {value: 'licht'}})
    press('sit-hide-shown')
    expect(spy.project.hidden).toEqual(['sw', 'l1'])
    expect(listed()).toEqual([])
})
test('the palette numbers the symbols of a chosen circuit; a socket goes into the eendraadschema at once', () => {
    const {spy, items, click} = open()
    fireEvent.change(getById('sit-circuit-select'), {target: {value: 'c:kC'}})
    press('comp-stopcontact_pekid')
    expect(getById('sit-circuit-next')).toHaveTextContent('C6')
    click(40, 60)
    expect(getById('sit-circuit-next')).toHaveTextContent('C7')
    expect(findNode(spy.project.een[0].tree, 'kC').children).toHaveLength(6)
    expect(circuitMarks(spy.project).get(items()[0].node)).toBe('C6')
})
test('a switch and its lamps keep one number; a new circuit waits on the plan for Eendraadschema maken', () => {
    const {spy, items, click} = open()
    fireEvent.change(getById('sit-circuit-select'), {target: {value: 'l:D'}})
    press('comp-schakelaar')
    expect(getById('sit-placing')).toHaveTextContent(t('placing.later'))
    click(40, 60)
    fireEvent.click(getById('sit-circuit-keep'))
    press('comp-lichtpunt')
    click(60, 60)
    click(80, 60)
    fireEvent.click(getById('sit-circuit-keep'))
    click(90, 60)
    expect(items().map((item) => [item.type, item.mark])).toEqual([
        ['schakelaar', 'D1'],
        ['lichtpunt', 'D1'],
        ['lichtpunt', 'D1'],
        ['lichtpunt', 'D2'],
    ])
    expect(flatten(spy.project.een[0].tree).some((element) => element.label === 'D')).toBe(false)
    // furniture gets no number
    press('comp-lavabo')
    click(100, 60)
    expect(items().at(-1)).toMatchObject({type: 'lavabo'})
    expect(items().at(-1).mark).toBeUndefined()
})
test('an armed element that is deleted, hidden or placed another way waits for nothing any more', () => {
    const {spy, items, click} = open()
    press('unplaced-a1')
    press('hide-a1')
    expect(byId('sit-placing')).toBeNull()
    click(40, 60)
    expect(items()).toEqual([])
    press('unplaced-c1')
    press('sit-place-all')
    const count = items().length
    click(40, 60)
    expect(items()).toHaveLength(count)
    // one more of a lamp that is deleted meanwhile
    expect(spy.project.een[0].tree[0].children).toHaveLength(3)
})
test('a template chosen while an element waits: the element no longer waits', () => {
    const {items, click} = open()
    press('unplaced-a1')
    press('sit-template')
    fireEvent.click(document.querySelector('#template-dialog .accent'))
    const count = items().length
    click(40, 60)
    expect(items().filter((item) => item.node === 'a1')).toEqual([])
    expect(items()).toHaveLength(count)
})
test('keeping the number ends with a socket in between, so the next switch gets a number of its own', () => {
    const {items, click} = open()
    fireEvent.change(getById('sit-circuit-select'), {target: {value: 'c:kA'}})
    press('comp-schakelaar')
    click(40, 60)
    fireEvent.click(getById('sit-circuit-keep'))
    press('comp-lichtpunt')
    click(50, 60)
    press('comp-stopcontact_pekid')
    click(60, 60)
    press('comp-schakelaar')
    expect(getById('sit-circuit-keep')).not.toBeChecked()
    click(70, 60)
    expect(items().map((item) => item.mark ?? 'linked')).toEqual(['A3', 'A3', 'linked', 'A5'])
})
test('Esc puts the bar after the last element away; the keys choose a tool right after the circuit was chosen', () => {
    const {click} = open()
    press('unplaced-sw')
    click(40, 60)
    click(60, 60)
    expect(getById('sit-placing-again')).toBeInTheDocument()
    fireEvent.keyDown(document.body, {key: 'Escape'})
    expect(byId('sit-placing')).toBeNull()
    fireEvent.change(getById('sit-circuit-select'), {target: {value: 'l:D'}})
    press('comp-schakelaar')
    const keep = getById('sit-circuit-keep')
    fireEvent.click(keep)
    fireEvent.keyDown(keep, {key: 'm'})
    expect(getById('sit-tool-wall')).toHaveClass('on')
})
test('after one more of a lamp: on with the next element of its circuit', () => {
    const doc = project()
    doc.een[0].tree[0].children[1].children.push(node('sw2', 'schakelaar'))
    const {items, click} = open(doc)
    press('unplaced-l1')
    click(40, 60)
    press('sit-placing-again')
    click(60, 60)
    press('sit-placing-next')
    click(80, 60)
    expect(items().map((item) => item.node)).toEqual(['l1', 'l1', 'sw2'])
})
