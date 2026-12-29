// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Gevoed door: the aansluiting of a page says which sub board of another page it is.
import {fireEvent} from '@testing-library/react'
import OneWireDiagram from '../../../features/oneWire/OneWireDiagram.jsx'
import {setSimpleView} from '../../../hooks/useSimpleView.js'
import {t} from '../../../i18n/translate.js'
import {baseProject, byId, getById, mount, node} from '../../utils.jsx'

const page = (id, name, children) => ({id, name, tree: [node('v' + id, 'aansluiting', [node('b' + id, 'bord', children)], {label: 'Net', p: {bescherming: 'automatisch'}})]})
const project = () => ({...baseProject(), een: [page('1', 'Garage', [node('F', 'kring', [node('s2', 'subbord', [], {label: 'Berging'})])]), page('2', 'Kast berging', [node('A', 'kring', [])])]})

test('the board that feeds a page is chosen at its aansluiting, and taken back', () => {
    const {spy} = mount(OneWireDiagram, project(), {pageIndex: 1})
    fireEvent.click(getById('eds-tree-v2'))
    const choice = getById('eds-feed')
    expect([...choice.options].map((option) => option.textContent)).toEqual([t('oneWire.feedNone'), t('oneWire.feedOption', {board: 'Berging', page: 'Garage'})])
    fireEvent.change(choice, {target: {value: 's2'}})
    expect(spy.project.een[1].tree[0].p.voeding).toBe('s2')
    expect(getById('eds-feed')).toHaveValue('s2')
    fireEvent.change(getById('eds-feed'), {target: {value: ''}})
    expect(spy.project.een[1].tree[0].p.voeding).toBeUndefined()
})
test('the page that feeds the others has nothing to choose', () => {
    mount(OneWireDiagram, project(), {pageIndex: 0})
    fireEvent.click(getById('eds-tree-v1'))
    expect(getById('eds-props')).toBeInTheDocument()
    expect(byId('eds-feed')).toBeNull()
})
test('a circuit is put behind a differentieel in its Eigenschappen; a board gets a group of 30 mA; its values are edited one by one', () => {
    const {spy} = mount(OneWireDiagram, project(), {pageIndex: 1})
    const board = () => spy.project.een[1].tree[0].children[0].children
    fireEvent.click(getById('eds-tree-A'))
    fireEvent.change(getById('eds-behind'), {target: {value: 'new'}})
    expect(board().map((element) => [element.type, element.children.map((circuit) => circuit.id)])).toEqual([['diff', ['A']]])
    expect(getById('eds-behind')).toHaveValue(board()[0].id)
    fireEvent.change(getById('eds-behind'), {target: {value: ''}})
    // (the differentieel with nothing behind it any more goes along)
    expect(board().map((element) => element.type)).toEqual(['kring'])
    fireEvent.click(getById('eds-tree-b2'))
    fireEvent.click(getById('eds-add-group'))
    expect(board().at(-1)).toMatchObject({type: 'diff', info: '2P 40A 30mA type A', children: [{type: 'kring'}]})
    fireEvent.click(getById('eds-tree-' + board().at(-1).id))
    fireEvent.change(getById('eds-field-delta'), {target: {value: '300'}})
    expect(board().at(-1)).toMatchObject({info: '2P 40A 300mA type A', p: {delta: '300'}})
    expect(byId('eds-specs')).toBeNull()
})
test('editing a differentieel that was typed as a text keeps what the text says: the breaker, the type and a note', () => {
    const doc = project()
    doc.een[1].tree[0].children[0].children = [node('d1', 'diff', [node('A', 'kring', [])], {info: '2P C40 30mA type B+ S ?', p: {polen: undefined, amp: undefined, diffType: ''}})]
    const {spy} = mount(OneWireDiagram, doc, {pageIndex: 1})
    const diff = () => spy.project.een[1].tree[0].children[0].children[0]
    fireEvent.click(getById('eds-tree-d1'))
    expect(['polen', 'amp', 'delta', 'diffType'].map((key) => getById('eds-field-' + key).value)).toEqual(['2', '40', '30', 'B+'])
    expect(getById('eds-note')).toHaveValue('S ?')
    fireEvent.change(getById('eds-field-polen'), {target: {value: '4'}})
    expect(diff()).toMatchObject({info: '4P C40 30mA type B+ S ?', p: {polen: '4', amp: 40, curve: 'C', delta: 30, diffType: 'B+'}})
    // the note is cleared and typed again without its field going away
    fireEvent.change(getById('eds-note'), {target: {value: ''}})
    expect(diff().info).toBe('4P C40 30mA type B+')
    fireEvent.change(getById('eds-note'), {target: {value: 'S'}})
    expect(diff().info).toBe('4P C40 30mA type B+ S')
})
describe('the simple view', () => {
    beforeEach(() => setSimpleView(true))
    afterEach(() => setSimpleView(false))
    test('keeps a field while its text is cleared, turns a turned symbol back, and gives a fuse its specs', () => {
        const doc = project()
        doc.een[1].tree[0].children[0].children = [
            node('A', 'kring', [node('m', 'motor', [], {info: '1 kW ?'}), node('s', 'stopcontact', [], {r: 90}), node('o', 'oven')]),
            node('z', 'zekering', [node('B', 'kring', [])]),
        ]
        mount(OneWireDiagram, doc, {pageIndex: 1})
        fireEvent.click(getById('eds-tree-m'))
        fireEvent.change(getById('eds-specs'), {target: {value: ''}})
        expect(getById('eds-specs')).toBeInTheDocument()
        expect(byId('eds-rotate-cw')).toBeNull()
        fireEvent.click(getById('eds-tree-s'))
        expect(getById('eds-rotate-ccw')).toBeInTheDocument()
        fireEvent.click(getById('eds-tree-o'))
        expect(byId('eds-specs')).toBeNull()
        fireEvent.click(getById('eds-tree-z'))
        expect(getById('eds-specs')).toBeInTheDocument()
    })
})
