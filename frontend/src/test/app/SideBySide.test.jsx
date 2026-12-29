// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Side by side: the switch in the top bar shows the two schemas next to each other; a cross on each half hides that half; a divider that is dragged or moved with the arrows, the keyboard for the half last
// clicked, kept in this browser; not on a phone.
import {act, fireEvent, render, waitFor} from '@testing-library/react'
import App from '../../app/App.jsx'
import standard from '../fixtures/standardSymbols.js'
import {byId, clickId, getById} from '../utils.jsx'
import {sheetPlan} from '../../model/boardLayout.js'
import {t} from '../../i18n/translate.js'

vi.mock('jspdf', () => ({jsPDF: class {}}))
vi.mock('svg2pdf.js', () => ({svg2pdf: async () => {}}))

const json = (body, status = 200) => ({ok: status < 400, status, json: async () => body})
const user = {id: 2, name: 'Jan', surname: 'Peeters', email: 'jan@example.be', admin: false, approved: true, restricted: false, ownedGroups: []}
// a circuit with a light point on the eendraadschema, a socket outlet on the plan
const PROJECT = {
    een: [{id: 'p1', name: 'Blad 1', tree: [{id: 'k1', type: 'kring', props: {}, children: [{id: 'l1', type: 'lichtpunt', props: {}, children: []}]}]}],
    sit: [{id: 's1', name: 'Plan 1', walls: [], items: [{id: 'i1', kind: 'sym', type: 'stopcontact', x: 100, y: 80, r: 0}]}],
    wire: [{id: 'w1', name: 'Bedrading 1', walls: [], items: [], wires: [], boxes: []}],
    footer: {},
}
const mount = async (project = PROJECT, waiting = null) => {
    global.fetch = vi.fn(async (url) => {
        if (url === '/api/auth/status') return json({setupRequired: false, adminEmail: 'admin@example.be', user})
        if (url === '/api/symbols') return json(standard)
        if (url === '/api/projects/summaries') return json([{id: 1, name: null, updated: '2026-12-10T10:00:00Z', mine: true, canManage: true, groups: []}])
        if (url === '/api/projects/1') return (await waiting, json(project))
        return json(null, 404)
    })
    render(<App />)
    await waitFor(() => getById('top-bar'))
    await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/projects/1', expect.anything()))
    await act(async () => {})
    if (!waiting) clickId('tab-een')
}

beforeEach(() => {
    localStorage.clear()
    // jsdom does not scroll
    Element.prototype.scrollBy = () => {}
    window.scrollBy = () => {}
    window.innerWidth = 1600
})

test('the switch in the top bar puts the plan next to the eendraadschema; the cross on a half hides that half', async () => {
    await mount()
    expect(byId('duo')).toBeNull()
    expect(byId('btn-duo-plan')).toBeNull()
    expect(getById('btn-duo')).toHaveAttribute('aria-pressed', 'false')
    clickId('btn-duo')
    expect(getById('btn-duo')).toHaveAttribute('aria-pressed', 'true')
    expect(getById('duo-een').querySelector('[id^="eds-"]')).toBeTruthy()
    expect(getById('duo-plan').querySelector('#sit-sheet')).toBeTruthy()
    expect(getById('tab-een')).toHaveClass('on')
    expect(getById('tab-sit')).toHaveClass('on')
    // each half has its own cross
    expect(getById('duo-plan').querySelector('#btn-duo-plan')).toHaveAttribute('title', t('app.hideSituation'))
    expect(getById('duo-een').querySelector('#btn-duo-een')).toHaveAttribute('title', t('app.hideOneWire'))
    // the bedradingsschema puts that plan next to the eendraadschema
    clickId('tab-wire')
    expect(getById('duo-plan').querySelector('#wire-sheet')).toBeTruthy()
    expect(getById('tab-sit')).not.toHaveClass('on')
    expect(getById('btn-duo-plan')).toHaveAttribute('title', t('app.hideWiring'))
    // the plan away: the eendraadschema takes the screen
    clickId('btn-duo-plan')
    expect(byId('duo')).toBeNull()
    expect(byId('wire-sheet')).toBeNull()
    expect(getById('tab-een')).toHaveClass('on')
})

test('from the situatieschema the switch puts the eendraadschema next to it; its cross leaves the plan', async () => {
    await mount()
    clickId('tab-sit')
    clickId('btn-duo')
    expect(getById('duo-plan').querySelector('#sit-sheet')).toBeTruthy()
    expect(getById('duo-een').querySelector('[id^="eds-"]')).toBeTruthy()
    clickId('btn-duo-een')
    expect(byId('duo')).toBeNull()
    expect(byId('sit-sheet')).toBeTruthy()
    expect(getById('tab-sit')).toHaveClass('on')
    expect(getById('tab-een')).not.toHaveClass('on')
})

test('from a page that is no schema the switch opens both schemas', async () => {
    await mount()
    clickId('tab-home')
    expect(byId('duo')).toBeNull()
    clickId('btn-duo')
    expect(getById('duo')).toBeTruthy()
    expect(getById('tab-een')).toHaveClass('on')
})

test('the divider starts half and half, is dragged with the pointer or the arrows (20 to 80 percent), and starts half and half again', async () => {
    // a position left by an older version is not used
    localStorage.setItem('plugged.duoSplit', '30')
    await mount()
    clickId('btn-duo')
    const divider = getById('duo-divider'),
        duo = getById('duo')
    expect(divider).toHaveAttribute('aria-valuenow', '50')
    expect(duo.style.getPropertyValue('--duo-split')).toBe('50%')
    // dragged: the two halves are 1000 px wide together, from x 100
    duo.getBoundingClientRect = () => ({left: 100, top: 0, width: 1000, height: 800, right: 1100, bottom: 800})
    fireEvent.pointerDown(divider, {clientX: 600, pointerId: 1})
    fireEvent.pointerMove(divider, {clientX: 800, pointerId: 1})
    expect(divider).toHaveAttribute('aria-valuenow', '70')
    expect(duo.style.getPropertyValue('--duo-split')).toBe('70%')
    // not past 80 percent (or below 20)
    fireEvent.pointerMove(divider, {clientX: 1090, pointerId: 1})
    expect(divider).toHaveAttribute('aria-valuenow', '80')
    fireEvent.pointerMove(divider, {clientX: 110, pointerId: 1})
    expect(divider).toHaveAttribute('aria-valuenow', '20')
    fireEvent.pointerMove(divider, {clientX: 450, pointerId: 1})
    fireEvent.pointerUp(divider, {clientX: 450, pointerId: 1})
    expect(divider).toHaveAttribute('aria-valuenow', '35')
    // let go: moving the mouse no longer moves it
    fireEvent.pointerMove(divider, {clientX: 900, pointerId: 1})
    expect(divider).toHaveAttribute('aria-valuenow', '35')
    // the arrows, five percent a step
    fireEvent.keyDown(divider, {key: 'ArrowRight'})
    expect(divider).toHaveAttribute('aria-valuenow', '40')
    fireEvent.keyDown(divider, {key: 'ArrowLeft'})
    fireEvent.keyDown(divider, {key: 'ArrowLeft'})
    expect(divider).toHaveAttribute('aria-valuenow', '30')
    // a double click: half and half
    fireEvent.doubleClick(divider)
    expect(divider).toHaveAttribute('aria-valuenow', '50')
    // switching tabs side by side keeps the divider where it is
    fireEvent.keyDown(divider, {key: 'ArrowRight'})
    clickId('tab-sit')
    expect(getById('duo-divider')).toHaveAttribute('aria-valuenow', '55')
    // hidden and shown again: half and half
    clickId('btn-duo')
    clickId('btn-duo')
    expect(getById('duo-divider')).toHaveAttribute('aria-valuenow', '50')
    expect(localStorage.getItem('plugged.duo')).toBe('1')
})

test('only the half last clicked has the keyboard: Delete removes the selection there and not on the other side', async () => {
    await mount()
    clickId('btn-duo')
    // select the light point on the eendraadschema and the socket outlet on the plan
    fireEvent.pointerDown(getById('duo-plan'))
    fireEvent.pointerDown(getById('sit-item-i1'), {clientX: 100, clientY: 80})
    fireEvent.pointerUp(getById('sit-sheet'))
    expect(getById('duo-plan')).toHaveClass('active')
    fireEvent.keyDown(window, {key: 'Delete'})
    expect(byId('sit-item-i1')).toBeNull()
    // the eendraadschema keeps its elements while the plan has the keyboard
    const elements = document.querySelectorAll('#duo-een [data-nid]').length
    fireEvent.keyDown(window, {key: 'Delete'})
    expect(document.querySelectorAll('#duo-een [data-nid]').length).toBe(elements)
    fireEvent.pointerDown(getById('duo-een'))
    expect(getById('duo-een')).toHaveClass('active')
    expect(getById('duo-plan')).not.toHaveClass('active')
})

test('the switch pressed while the first project loads: both schemas are there when it is open', async () => {
    let arrive
    const waiting = new Promise((resolve) => (arrive = resolve))
    await mount(PROJECT, waiting)
    clickId('btn-duo')
    await act(async () => arrive())
    await waitFor(() => expect(getById('tab-een-errors')).toBeTruthy())
    expect(getById('btn-duo')).toHaveAttribute('aria-pressed', 'true')
    expect(byId('duo')).toBeTruthy()
})

test('on a phone there is no side by side: no button, one schema', async () => {
    window.innerWidth = 400
    localStorage.setItem('plugged.duo', '1')
    await mount()
    expect(byId('btn-duo')).toBeNull()
    expect(byId('duo')).toBeNull()
    clickId('tab-sit')
    expect(byId('duo')).toBeNull()
})

test('the schema of the tab keeps its panels; the one opened next to it shows only its drawing; the other tab swaps them', async () => {
    await mount()
    // from the eendraadschema: the situatieschema next to it as a drawing
    clickId('btn-duo')
    expect(getById('duo-een')).not.toHaveClass('drawing-only')
    expect(getById('duo-plan')).toHaveClass('drawing-only')
    // its sheets stay in reach
    expect(getById('duo-plan').querySelector('.pagebar')).toBeTruthy()
    // the situatieschema tab: now that one is edited, the eendraadschema is the drawing
    clickId('tab-sit')
    expect(getById('duo-een')).toHaveClass('drawing-only')
    expect(getById('duo-plan')).not.toHaveClass('drawing-only')
    clickId('tab-een')
    expect(getById('duo-plan')).toHaveClass('drawing-only')
})

// a large eendraadschema: 30 circuits of three light points on one distribution board take three sheets; a second page; two plan sheets
const circuit = (number) => ({
    id: 'k' + number,
    type: 'kring',
    p: {},
    children: [1, 2, 3].map((point) => ({id: `l${number}-${point}`, type: 'lichtpunt', p: {}, children: []})),
})
const board = (id, circuits) => [{id: 'a' + id, type: 'aansluiting', p: {}, children: [{id: 'b' + id, type: 'bord', p: {}, children: circuits}]}]
const LARGE = {
    een: [
        {id: 'p1', name: 'Gelijkvloers', tree: board(1, Array.from({length: 30}, (_, index) => circuit(index + 1)))},
        {id: 'p2', name: 'Garage', tree: board(2, [circuit(99)])},
    ],
    sit: [
        {id: 's1', name: 'Gelijkvloers', walls: [], items: [{id: 'i1', kind: 'sym', type: 'stopcontact', x: 100, y: 80, r: 0}]},
        {id: 's2', name: 'Verdieping', walls: [], items: [{id: 'i2', kind: 'sym', type: 'lichtpunt', x: 150, y: 60, r: 0}]},
    ],
    wire: [{id: 'w1', name: 'Bedrading 1', walls: [], items: [], wires: [], boxes: []}],
    footer: {},
}
const eendraadSheets = () => [...getById('duo-een').querySelectorAll('[id^="eds-sheet-"]')].filter((sheet) => /^eds-sheet-\d+$/.test(sheet.id))

test('side by side the eendraadschema shows all sheets of its page under each other, in its own half that scrolls', async () => {
    const expected = sheetPlan(LARGE, true).filter((sheet) => sheet.kind === 'een' && sheet.page === LARGE.een[0]).length
    expect(expected).toBeGreaterThan(1)
    await mount(LARGE)
    clickId('btn-duo')
    expect(eendraadSheets().map((sheet) => sheet.id)).toEqual(Array.from({length: expected}, (_, index) => `eds-sheet-${index + 1}`))
    // the half is a scroll container of its own (.duo-pane: overflow auto), the plan beside it stays where it is
    const half = getById('duo-een'),
        plan = getById('duo-plan')
    expect(half).toHaveClass('duo-pane')
    half.scrollTop = 900
    fireEvent.scroll(half)
    expect(half.scrollTop).toBe(900)
    expect(plan.scrollTop).toBe(0)
    // zooming a sheet keeps it in view by scrolling the half, not the window
    half.scrollBy = vi.fn()
    const windowScroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
    clickId(`eds-zoom-${expected}-in`)
    await act(async () => {})
    expect(half.scrollBy).toHaveBeenCalled()
    expect(windowScroll).not.toHaveBeenCalled()
    windowScroll.mockRestore()
})

test('side by side the pages of the eendraadschema are changed with its own sheet tabs; the plan does not change', async () => {
    await mount(LARGE)
    clickId('btn-duo')
    expect(getById('duo-een').querySelector('#eds-page-1')).toHaveClass('on')
    expect(eendraadSheets().length).toBeGreaterThan(1)
    clickId('eds-page-2')
    expect(getById('eds-page-2')).toHaveClass('on')
    // the page Garage: one circuit, one sheet (numbered on from the sheets of Gelijkvloers, as printed)
    const first = sheetPlan(LARGE, true).filter((sheet) => sheet.kind === 'een' && sheet.page === LARGE.een[0]).length
    expect(eendraadSheets().map((sheet) => sheet.id)).toEqual([`eds-sheet-${first + 1}`])
    expect(getById('duo-een').querySelector('[data-nid="k99"]')).toBeTruthy()
    expect(getById('duo-een').querySelector('[data-nid="k1"]')).toBeNull()
    // the plan beside it still shows its first sheet
    expect(getById('sit-page-1')).toHaveClass('on')
    expect(byId('sit-item-i1')).toBeTruthy()
})

test('side by side the sheets of the situatieschema are changed with its own sheet tabs, also while it shows only its drawing', async () => {
    await mount(LARGE)
    clickId('btn-duo')
    // opened from the eendraadschema: the plan shows only its drawing, its sheet tabs stay
    expect(getById('duo-plan')).toHaveClass('drawing-only')
    expect(getById('duo-plan').querySelector('#sit-page-2')).toBeTruthy()
    expect(byId('sit-item-i1')).toBeTruthy()
    clickId('sit-page-2')
    expect(getById('sit-page-2')).toHaveClass('on')
    expect(byId('sit-item-i1')).toBeNull()
    expect(byId('sit-item-i2')).toBeTruthy()
    // the eendraadschema beside it stays on its page
    expect(getById('eds-page-1')).toHaveClass('on')
    expect(eendraadSheets().length).toBeGreaterThan(1)
    // and back with its tab
    clickId('sit-page-1')
    expect(byId('sit-item-i1')).toBeTruthy()
    // opened from the situatieschema it has its panels and the same tabs
    clickId('tab-sit')
    expect(getById('duo-plan')).not.toHaveClass('drawing-only')
    clickId('sit-page-2')
    expect(byId('sit-item-i2')).toBeTruthy()
})


// two circuits: one on the ground floor, one upstairs
const FOLLOW = {
    een: [
        {id: 'p1', name: 'Kast', tree: board(1, [{id: 'k1', type: 'kring', p: {tekst: 'Keuken'}, children: [{id: 's1', type: 'stopcontact', p: {}, children: []}]}])},
        {id: 'p2', name: 'Zolder', tree: board(2, [{id: 'k2', type: 'kring', p: {tekst: 'Zolder'}, children: [{id: 's2', type: 'stopcontact', p: {}, children: []}]}])},
    ],
    sit: [
        {id: 'g', name: 'Gelijkvloers', walls: [], items: [{id: 'i1', kind: 'sym', node: 's1', x: 100, y: 80, r: 0}]},
        {id: 'v', name: 'Verdieping', walls: [], items: [{id: 'i2', kind: 'sym', node: 's2', x: 120, y: 60, r: 0}]},
    ],
    footer: {},
}
test('side by side a circuit chosen in the eendraadschema stands out on the plan, on its floor; letting go of it shows everything again', async () => {
    await mount(FOLLOW)
    clickId('btn-duo')
    clickId('eds-tree-k1')
    expect(getById('sit-view-circuit')).toHaveValue('k1')
    // the circuit of the other board is upstairs
    clickId('eds-page-2')
    clickId('eds-tree-k2')
    expect(getById('sit-page-2')).toHaveClass('on')
    expect(getById('sit-view-circuit')).toHaveValue('k2')
    clickId('eds-close')
    expect(getById('sit-view-circuit')).toHaveValue('')
    // another page of the schema: nothing is chosen there
    clickId('eds-tree-k2')
    clickId('eds-page-1')
    expect(getById('sit-view-circuit')).toHaveValue('')
})
test('a symbol chosen on the plan is shown in the eendraadschema, on its page, and the plan does not fade', async () => {
    await mount(FOLLOW)
    clickId('btn-duo')
    clickId('eds-page-2')
    fireEvent.pointerDown(getById('duo-plan'))
    fireEvent.pointerDown(getById('sit-item-i1'), {clientX: 100, clientY: 80})
    fireEvent.pointerUp(getById('sit-sheet'))
    expect(getById('eds-page-1')).toHaveClass('on')
    await waitFor(() => expect(getById('eds-props')).toBeInTheDocument())
    expect(getById('sit-view-circuit')).toHaveValue('')
})
test('one schema on the screen: a choice changes nothing on the other', async () => {
    await mount(FOLLOW)
    clickId('eds-tree-k1')
    clickId('tab-sit')
    expect(getById('sit-view-circuit')).toHaveValue('')
})
