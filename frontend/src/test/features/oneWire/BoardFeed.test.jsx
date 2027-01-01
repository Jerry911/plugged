// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Gevoed door: the aansluiting of a page says which sub board of another page it is.
import {fireEvent} from '@testing-library/react'
import OneWireDiagram from '../../../features/oneWire/OneWireDiagram.jsx'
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
