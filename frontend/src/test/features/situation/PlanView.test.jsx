// SPDX-License-Identifier: AGPL-3.0-only
// What a plan looks like (the building in grey, the kinds in their colours) and what the Filter above it shows of it.
import {act, fireEvent, render} from '@testing-library/react'
import SituationSchema from '../../../features/situation/SituationSchema.jsx'
import {FOCUS_COLOUR, SituationSheet} from '../../../features/situation/SituationSheet.jsx'
import {KIND_COLOURS} from '../../../model/planKinds.js'
import {t} from '../../../i18n/translate.js'
import {baseProject, byId, clickId, getById, mount, node} from '../../utils.jsx'

const sym = (id, x, y, extra) => ({id, kind: 'sym', x, y, r: 0, s: 7, ...extra})
const project = () => ({
    ...baseProject(),
    een: [
        {
            id: 'e1',
            name: 'Kast',
            tree: [
                node('a', 'aansluiting', [
                    node('b', 'bord', [
                        node('k1', 'kring', [node('s1', 'stopcontact'), node('s2', 'stopcontact')], {label: 'B', p: {tekst: 'Keuken'}}),
                        node('k2', 'kring', [node('sw', 'schakelaar', [node('l1', 'lichtpunt')])], {label: '', p: {tekst: 'Buiten'}}),
                    ]),
                ]),
            ],
        },
    ],
    sit: [
        {
            id: 'p1',
            name: 'Gelijkvloers',
            dims: false,
            walls: [{id: 'w1', x1: 20, y1: 20, x2: 120, y2: 20}],
            items: [sym('i1', 40, 60, {node: 's1'}), sym('i2', 80, 60, {node: 'l1'}), sym('i3', 120, 60, {type: 'wc'}), {id: 't1', kind: 'text', txt: 'Hal', x: 60, y: 100, s: 4, r: 0}],
        },
        {id: 'p2', name: 'Verdieping', walls: [], items: [sym('i4', 40, 60, {node: 's2'})]},
    ],
})
// a choice in the Filter above the plan: its panel opens first (a click on the drawing closes it)
const pick = (id) => {
    if (!byId('sit-view-panel')) clickId('sit-view-filter')
    clickId(id)
}
const lineColour = (container, id) => container.querySelector(`#sit-item-${id} g[stroke]`).getAttribute('stroke')
const sheet = (container) => container.querySelector('svg.sheet')

test('the building is grey, each kind has its colour, and without colours the installation is black', () => {
    const p = project(),
        draw = (doc) => render(<SituationSheet project={doc} page={doc.sit[0]} number={1} total={2} />).container,
        symbolColours = (container) => [...container.querySelectorAll('[data-kind]')].map((group) => [group.dataset.kind, group.querySelector('g[stroke]').getAttribute('stroke')])
    expect(symbolColours(draw(p))).toEqual([
        // the building with its furnishing first, the installation over it
        ['furnishing', KIND_COLOURS.furnishing],
        ['socket', KIND_COLOURS.socket],
        ['light', KIND_COLOURS.light],
    ])
    expect(draw(p).querySelector('.plan-walls line').getAttribute('stroke')).not.toBe('#000')
    expect(symbolColours(draw({...p, planStyle: {colours: false}})).map(([, colour]) => colour)).toEqual([KIND_COLOURS.furnishing, '#000', '#000'])
})
test('a page of the bedradingsschema is drawn as before, in black', () => {
    const p = project(),
        page = {id: 'w', name: 'W', walls: p.sit[0].walls, items: p.sit[0].items, wires: [], boxes: []},
        {container} = render(<SituationSheet project={p} page={page} number={1} total={1} kinds={['light']} />)
    expect(container.querySelector('.plan-walls')).toBeNull()
    expect(container.querySelector('line[stroke-width="1.6"]').getAttribute('stroke')).toBe('#000')
    expect(container.querySelectorAll('[data-kind]')).toHaveLength(0)
})
test('the paper behind a marking hides the building, never a symbol or another marking', () => {
    const p = project(),
        {container} = render(<SituationSheet project={p} page={p.sit[0]} number={1} total={2} />),
        paper = container.querySelector('.mark-paper'),
        before = (element) => !!(element.compareDocumentPosition(paper) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(paper.querySelectorAll('rect')).toHaveLength(container.querySelectorAll('.symbol-mark').length)
    expect(before(container.querySelector('.plan-walls'))).toBe(true)
    expect(before(container.querySelector('[data-kind="furnishing"]'))).toBe(true)
    expect([...container.querySelectorAll('.symbol-mark, [data-kind="socket"], [data-kind="light"]')].some(before)).toBe(false)
})
test('a kind switched on in the Filter leaves out the others, on the screen only; a selected symbol stays', () => {
    const {container, spy} = mount(SituationSchema, project(), {pageIndex: 0}),
        before = spy.project
    pick('sit-view-light')
    expect(getById('sit-view-socket').querySelector('small')).toHaveTextContent('1')
    expect(getById('sit-view-light')).toHaveAttribute('aria-pressed', 'true')
    expect([byId('sit-item-i1'), byId('sit-item-i2'), byId('sit-item-i3'), byId('sit-item-t1')].map(Boolean)).toEqual([false, true, true, true])
    expect(spy.project).toBe(before)
    // Ctrl+A takes what can be seen
    fireEvent.keyDown(document.body, {key: 'a', ctrlKey: true})
    expect(getById('sit-multi-title')).toHaveTextContent(t('situation.multipleSelected', {count: 4}))
    expect(byId('sit-item-i1')).toBeNull()
    clickId('sit-view-all')
    expect(byId('sit-item-i1')).toBeTruthy()
    fireEvent.pointerDown(getById('sit-item-i1'), {clientX: 40, clientY: 60})
    fireEvent.pointerUp(sheet(container))
    pick('sit-view-light')
    expect(byId('sit-item-i1')).toBeTruthy()
})
test('a selection box does not take symbols that are not shown', () => {
    const {container} = mount(SituationSchema, project(), {pageIndex: 0})
    pick('sit-view-light')
    fireEvent.pointerDown(sheet(container), {clientX: 30, clientY: 45})
    fireEvent.pointerMove(sheet(container), {clientX: 95, clientY: 75})
    fireEvent.pointerUp(sheet(container))
    fireEvent.keyDown(document.body, {key: 'Delete'})
    clickId('sit-view-all')
    expect([byId('sit-item-i1'), byId('sit-item-i2')].map(Boolean)).toEqual([true, false])
})
test('while a component is placed everything shows', () => {
    mount(SituationSchema, project(), {pageIndex: 0})
    pick('sit-view-light')
    expect(byId('sit-item-i1')).toBeNull()
    clickId('sit-tool-sym')
    expect(byId('sit-item-i1')).toBeTruthy()
    // the buttons would do nothing now
    if (!byId('sit-view-panel')) clickId('sit-view-filter')
    expect(getById('sit-view-socket')).toBeDisabled()
    clickId('sit-tool-select')
    expect(byId('sit-item-i1')).toBeNull()
})
test('placing all that is on no plan yet shows them, also with one kind on', () => {
    const init = project()
    init.sit[1].items = []
    const {container} = mount(SituationSchema, init, {pageIndex: 0})
    pick('sit-view-light')
    clickId('sit-place-all')
    expect(byId('sit-item-i1')).toBeTruthy()
    expect(container.querySelectorAll('[data-kind="socket"]')).toHaveLength(2)
})
test('when the chosen circuit is gone, everything shows again', () => {
    const {container} = mount(SituationSchema, project(), {pageIndex: 0})
    pick('sit-view-circuit-k2')
    expect(byId('sit-item-i1')).toBeNull()
    fireEvent.pointerDown(getById('sit-item-i2'), {clientX: 80, clientY: 60})
    fireEvent.pointerUp(sheet(container))
    fireEvent.keyDown(document.body, {key: 'Delete'})
    expect(byId('sit-item-i1')).toBeTruthy()
    expect(byId('sit-view-all')).toBeNull()
    expect(getById('sit-view-filter')).toHaveTextContent(t('planView.filter'))
})
test('circuits chosen by their name: the others are hidden, or faded; where else they are, and the way back', () => {
    const onPageIndex = vi.fn(),
        {container} = mount(SituationSchema, project(), {pageIndex: 0, onPageIndex})
    clickId('sit-view-filter')
    expect([...getById('sit-view-circuits').querySelectorAll('button')].map((button) => button.textContent)).toEqual(['B · Keuken2', 'Buiten1'])
    clickId('sit-view-circuit-k1')
    expect([byId('sit-item-i1'), byId('sit-item-i2'), byId('sit-item-i3'), byId('sit-item-t1')].map(Boolean)).toEqual([true, false, true, true])
    expect(lineColour(container, 'i1')).toBe(KIND_COLOURS.socket)
    expect(getById('sit-view-filter')).toHaveTextContent('B · Keuken')
    clickId('sit-view-page-1')
    expect(onPageIndex).toHaveBeenCalledWith(1)
    clickId('sit-view-fade')
    expect(lineColour(container, 'i1')).toBe(FOCUS_COLOUR)
    expect(lineColour(container, 'i2')).not.toBe(KIND_COLOURS.light)
    expect(container.querySelectorAll('.focus-spot')).toHaveLength(1)
    // a second circuit with it
    clickId('sit-view-circuit-k2')
    expect(container.querySelectorAll('.focus-spot')).toHaveLength(2)
    clickId('sit-view-all')
    expect(lineColour(container, 'i2')).toBe(KIND_COLOURS.light)
    expect(byId('sit-view-all')).toBeNull()
})
test('the panel of the Filter closes with Esc and with a click beside it, not with a choice', () => {
    const {container} = mount(SituationSchema, project(), {pageIndex: 0})
    clickId('sit-view-filter')
    fireEvent.pointerDown(getById('sit-view-light'))
    expect(byId('sit-view-panel')).toBeTruthy()
    fireEvent.keyDown(document.body, {key: 'Escape'})
    expect(byId('sit-view-panel')).toBeNull()
    clickId('sit-view-filter')
    fireEvent.pointerDown(sheet(container), {clientX: 200, clientY: 150})
    expect(byId('sit-view-panel')).toBeNull()
})
test('the circuit of the selected symbol is in its Eigenschappen, with a button to show it', () => {
    const {container} = mount(SituationSchema, project(), {pageIndex: 0})
    fireEvent.pointerDown(getById('sit-item-i2'), {clientX: 80, clientY: 60})
    fireEvent.pointerUp(sheet(container))
    clickId('sym-show-circuit')
    expect(getById('sit-view-filter')).toHaveTextContent('Buiten')
    expect([byId('sit-item-i1'), byId('sit-item-i2')].map(Boolean)).toEqual([false, true])
    clickId('sym-show-circuit')
    expect(byId('sit-view-all')).toBeNull()
    expect(byId('sit-item-i1')).toBeTruthy()
})
test('the colours are switched off for the whole project, and on again', () => {
    const {spy} = mount(SituationSchema, project(), {pageIndex: 0})
    clickId('sit-view-colours')
    expect(spy.project.planStyle).toEqual({colours: false})
    clickId('sit-view-colours')
    expect(spy.project.planStyle).toBeUndefined()
})
test('the paper the plans are printed on is part of the project; A4 is the default', () => {
    const {spy} = mount(SituationSchema, project(), {pageIndex: 0}),
        paper = getById('sit-view-paper')
    expect(paper.value).toBe('a4')
    fireEvent.change(paper, {target: {value: 'duplex'}})
    expect(spy.project.planStyle).toEqual({paper: 'duplex'})
    fireEvent.change(paper, {target: {value: 'a4'}})
    expect(spy.project.planStyle).toBeUndefined()
})
test('an empty project and the bedradingsschema have no such bar', () => {
    mount(SituationSchema, baseProject(), {pageIndex: 0})
    expect(byId('sit-view')).toBeNull()
})

test('the grid only shows while something is drawn or moved, and for a moment after a step or another grid', () => {
    vi.useFakeTimers()
    try {
        const {container} = mount(SituationSchema, project(), {pageIndex: 0}),
            shown = () => getById('sit-gridlines').classList.contains('shown'),
            move = (x, y) => fireEvent.pointerMove(sheet(container), {clientX: x, clientY: y})
        move(60, 80)
        expect(shown()).toBe(false)
        // a wall: from the moment the pointer is on the sheet
        clickId('sit-tool-wall')
        expect(shown()).toBe(false)
        move(60, 80)
        expect(shown()).toBe(true)
        fireEvent.pointerLeave(sheet(container))
        clickId('sit-tool-select')
        expect(shown()).toBe(false)
        // a symbol: not on a click, but when it moves
        fireEvent.pointerDown(getById('sit-item-i1'), {clientX: 40, clientY: 60})
        expect(shown()).toBe(false)
        move(50, 60)
        expect(shown()).toBe(true)
        fireEvent.pointerUp(sheet(container))
        expect(shown()).toBe(false)
        fireEvent.keyDown(document.body, {key: 'ArrowRight'})
        expect(shown()).toBe(true)
        act(() => vi.advanceTimersByTime(2000))
        expect(shown()).toBe(false)
        fireEvent.change(getById('sit-grid'), {target: {value: '10'}})
        expect(shown()).toBe(true)
        // drawing without a grid: none to see either
        fireEvent.change(getById('sit-grid'), {target: {value: 'free'}})
        expect(shown()).toBe(false)
        clickId('sit-tool-wall')
        move(70, 80)
        expect(shown()).toBe(false)
    } finally {
        vi.useRealTimers()
    }
})
