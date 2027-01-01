// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The floor plan in the editor: types and real widths of doors and windows, wall thickness and the bend slider, fixtures, the link with the
// eendraadschema from both sides, the filter per circuit, zooming in on a room, and a CAD drawing as the plan behind the sheet.
import {fireEvent, render, waitFor} from '@testing-library/react'
import SituationSchema, {clearClipboard} from '../../../features/situation/SituationSchema.jsx'
import {SituationSheet} from '../../../features/situation/SituationSheet.jsx'
import OneWireDiagram from '../../../features/oneWire/OneWireDiagram.jsx'
import CadDialog from '../../../features/situation/CadDialog.jsx'
import {isCad, readCad} from '../../../features/situation/cadFile.js'
import {smallJpeg, whiteCanvas} from '../../../features/situation/underlayImage.js'
import {FIXTURE_TYPES} from '../../../model/fixtures.js'
import {OPENING_TYPES} from '../../../model/openings.js'
import {t} from '../../../i18n/translate.js'
import {baseProject, byId, clickId, getById, mount, node, typeInto} from '../../utils.jsx'

vi.mock('../../../features/situation/underlayImage.js', async (original) => ({...(await original()), smallJpeg: vi.fn(), whiteCanvas: vi.fn()}))

beforeEach(clearClipboard)
const wall = (id, x1, y1, x2, y2, extra = {}) => ({id, x1, y1, x2, y2, ...extra})
const sym = (id, extra) => ({id, kind: 'sym', x: 50, y: 50, r: 0, s: 7, ...extra})
const plan = (items = [], walls = [], een) => ({
    ...baseProject(),
    een: een || [{id: 'e1', name: 'Hoofd', tree: [node('A', 'aansluiting', [node('b', 'bord', [node('B', 'kring', [node('sw', 'schakelaar', [node('la', 'lichtpunt')]), node('so', 'stopcontact')], {p: {}}), node('K', 'kring', [node('k1', 'lichtpunt')], {p: {}})])])]}],
    sit: [{id: 's1', name: 'Gelijkvloers', walls, items}],
})
const sheet = (container) => container.querySelector('svg.sheet')
const clickAt = (container, x, y, extra = {}) => fireEvent.click(sheet(container), {clientX: x, clientY: y, ...extra})
const page = (spy) => spy.project.sit[0]
const select = (container, id, x = 50, y = 50) => {
    fireEvent.pointerDown(getById('sit-item-' + id), {clientX: x, clientY: y})
    fireEvent.pointerUp(sheet(container))
}
const selectWall = (container, id, x, y) => {
    fireEvent.pointerDown(getById('sit-wall-' + id), {clientX: x, clientY: y})
    fireEvent.pointerUp(sheet(container))
}

describe('doors and windows', () => {
    test('a new one has the real width of its type at the scale of the sheet', () => {
        const project = plan([], [wall('w', 20, 40, 200, 40)])
        project.footer.schaal = '1:100'
        const {container, spy} = mount(SituationSchema, project, {pageIndex: 0})
        clickId('sit-tool-door')
        clickAt(container, 50, 40)
        expect(page(spy).items[0]).toEqual({id: expect.any(String), kind: 'door', x: 50, y: 40, r: 0, w: 9})
        clickId('sit-tool-window')
        clickId('sit-pen-type-sliding')
        expect(getById('sit-pen-width').value).toBe('2,40 m')
        clickAt(container, 100, 40)
        expect(page(spy).items[1]).toMatchObject({kind: 'window', type: 'sliding', w: 24})
        // another width for the next ones
        fireEvent.change(getById('sit-pen-width'), {target: {value: '3'}})
        fireEvent.keyDown(getById('sit-pen-width'), {key: 'Enter'})
        clickAt(container, 150, 40)
        expect(page(spy).items[2].w).toBe(30)
    })
    test('the type of one that is there: its width follows while it is the usual one', () => {
        const {container, spy} = mount(SituationSchema, plan([{id: 'd', kind: 'door', x: 60, y: 40, r: 0, w: 18}, {id: 'v', kind: 'window', x: 120, y: 40, r: 0, w: 11}], [wall('w', 20, 40, 200, 40)]), {pageIndex: 0})
        select(container, 'd', 60, 40)
        clickId('sit-type-double')
        expect(page(spy).items[0]).toMatchObject({type: 'double', w: 32})
        expect(byId('sit-mirror')).toBeNull()
        clickId('sit-flip')
        expect(page(spy).items[0].f).toBe(true)
        clickId('sit-type-single')
        expect(page(spy).items[0]).toMatchObject({w: 18})
        expect(page(spy).items[0].type).toBeUndefined()
        // a slider up to 6 m
        expect(Number(getById('sit-size').max)).toBe(120)
        select(container, 'v', 120, 40)
        expect(byId('sit-flip')).toBeNull()
        clickId('sit-type-turntilt')
        expect(page(spy).items[1]).toMatchObject({type: 'turntilt', w: 11})
        expect(byId('sit-flip')).toBeTruthy()
    })
    test('every type is drawn, on an ordinary, a thick and a curved wall', () => {
        for (const extra of [{}, {t: 6}, {b: 20}])
            for (const kind of ['door', 'window'])
                for (const {id} of OPENING_TYPES[kind]) {
                    const project = plan([{id: 'o', kind, type: id, x: 60, y: extra.b ? 60 : 40, r: 0, w: 18, ...(extra.b ? {k: 0.02} : {})}], [wall('w', 20, 40, 100, 40, extra)]),
                        {container, unmount} = render(<SituationSheet project={project} page={project.sit[0]} number={1} total={1} />)
                    expect(container.innerHTML).not.toMatch(/NaN|undefined/)
                    unmount()
                }
    })
    test('they go along with their wall: dragged, pulled at an end, typed longer, moved with the arrows', () => {
        const {container, spy} = mount(SituationSchema, plan([{id: 'd', kind: 'door', x: 60, y: 40, r: 0, w: 18}], [wall('w', 20, 40, 120, 40)]), {pageIndex: 0})
        fireEvent.pointerDown(getById('sit-wall-w'), {clientX: 100, clientY: 40})
        fireEvent.pointerMove(sheet(container), {clientX: 100, clientY: 60})
        expect(page(spy).items[0]).toMatchObject({x: 60, y: 60})
        fireEvent.pointerMove(sheet(container), {clientX: 100, clientY: 70})
        expect(page(spy).items[0]).toMatchObject({x: 60, y: 70})
        fireEvent.pointerUp(sheet(container))
        fireEvent.keyDown(document.body, {key: 'ArrowUp'})
        expect(page(spy).items[0]).toMatchObject({x: 60, y: 65})
        // an end pulled in and out again during one drag: back where it was
        fireEvent.pointerDown(getById('sit-wall-w-b'), {clientX: 120, clientY: 65})
        fireEvent.pointerMove(sheet(container), {clientX: 45, clientY: 65})
        expect(page(spy).items[0].x).toBeLessThan(60)
        fireEvent.pointerMove(sheet(container), {clientX: 120, clientY: 65})
        expect(page(spy).items[0]).toMatchObject({x: 60, y: 65})
        fireEvent.pointerUp(sheet(container))
        fireEvent.change(getById('sit-wall-length'), {target: {value: '1,5'}})
        fireEvent.keyDown(getById('sit-wall-length'), {key: 'Enter'})
        expect(page(spy).items[0].x).toBe(41)
    })
})

describe('walls', () => {
    test('a thickness: chosen, typed, for several walls, for new ones; drawn as an outline', () => {
        const {container, spy} = mount(SituationSchema, plan([], [wall('w', 20, 40, 120, 40), wall('v', 20, 40, 20, 100)]), {pageIndex: 0})
        expect(container.querySelector('.thick-walls')).toBeNull()
        selectWall(container, 'w', 60, 40)
        clickId('sit-wall-thickness-30')
        expect(page(spy).walls[0].t).toBe(6)
        expect(container.querySelectorAll('.thick-walls line')).toHaveLength(2)
        const typed = () => getById('sit-wall-thickness')
        fireEvent.change(typed(), {target: {value: '24 cm'}})
        fireEvent.blur(typed())
        expect(page(spy).walls[0].t).toBe(4.8)
        // 24 (metres) is a typing error
        fireEvent.change(typed(), {target: {value: '24'}})
        fireEvent.blur(typed())
        expect(page(spy).walls[0].t).toBe(4.8)
        expect(typed().value).toBe('0,24 m')
        fireEvent.keyDown(document.body, {key: 'a', ctrlKey: true})
        clickId('multi-wall-thickness-14')
        expect(page(spy).walls.map((each) => each.t)).toEqual([2.8, 2.8])
        clickId('multi-wall-thickness-standard')
        expect(page(spy).walls.some((each) => 't' in each)).toBe(false)
        clickId('sit-tool-wall')
        clickAt(container, 5, 150)
        clickId('sit-pen-thickness-20')
        clickAt(container, 50, 150)
        expect(page(spy).walls[2].t).toBe(4)
        clickId('sit-wall-pen-close')
        expect(getById('sit-tool-select')).toHaveClass('on')
    })
    test('the bend slider bends to both sides, straight close to the middle', () => {
        const {container, spy} = mount(SituationSchema, plan([], [wall('w', 20, 40, 120, 40)]), {pageIndex: 0})
        selectWall(container, 'w', 40, 40)
        const slider = () => getById('sit-wall-bend-slider')
        expect([slider().min, slider().max]).toEqual(['-50', '50'])
        fireEvent.change(slider(), {target: {value: '-20'}})
        expect(page(spy).walls[0].b).toBe(-20)
        expect(getById('sit-wall-bend').value).toBe('-1,00 m')
        fireEvent.change(slider(), {target: {value: '1'}})
        expect(page(spy).walls[0].b).toBeUndefined()
    })
})

describe('fixtures', () => {
    test('found with the search, placed at their real size against the wall, resized and turned; no part of the circuits', () => {
        const {container, spy} = mount(SituationSchema, plan([], [wall('w', 20, 40, 200, 40, {t: 6})]), {pageIndex: 0})
        typeInto('comp-filter', 'badkamer')
        expect(byId('comp-fix-stair')).toBeNull()
        clickId('comp-fix-bath')
        clickAt(container, 100, 50)
        expect(page(spy).items[0]).toMatchObject({kind: 'fix', type: 'bath', x: 100, y: 50.5, w: 34, h: 15})
        clickId('sit-tool-select')
        select(container, page(spy).items[0].id, 100, 50)
        fireEvent.change(getById('sit-fixture-w'), {target: {value: '1,8'}})
        fireEvent.blur(getById('sit-fixture-w'))
        fireEvent.change(getById('sit-fixture-h'), {target: {value: '80 cm'}})
        fireEvent.blur(getById('sit-fixture-h'))
        clickId('sit-mirror')
        expect(page(spy).items[0]).toMatchObject({w: 36, h: 16, m: true})
        // the arrows move it off the wall, a drag brings it back
        fireEvent.keyDown(document.body, {key: 'ArrowDown'})
        expect(page(spy).items[0].y).toBe(55.5)
        fireEvent.pointerDown(getById('sit-item-' + page(spy).items[0].id), {clientX: 100, clientY: 55})
        fireEvent.pointerMove(sheet(container), {clientX: 100, clientY: 52})
        fireEvent.pointerUp(sheet(container))
        expect(page(spy).items[0].y).toBe(51)
        expect(byId('sit-generate-box')).toBeNull()
    })
    test('stairs have a number of steps; every fixture is drawn', () => {
        const {container, spy} = mount(SituationSchema, plan([{id: 'f', kind: 'fix', type: 'stair', x: 60, y: 60, r: 0, w: 18, h: 50}]), {pageIndex: 0})
        select(container, 'f', 60, 60)
        fireEvent.change(getById('sit-fixture-steps'), {target: {value: '16'}})
        expect(page(spy).items[0].n).toBe(16)
        for (const type of [...Object.keys(FIXTURE_TYPES), 'unknown']) {
            const project = plan([{id: 'f', kind: 'fix', type, x: 60, y: 60, r: 0, w: 18, h: 18}]),
                view = render(<SituationSheet project={project} page={project.sit[0]} number={1} total={1} />)
            expect(view.container.innerHTML).not.toMatch(/NaN/)
            view.unmount()
        }
    })
})

describe('the link with the eendraadschema', () => {
    test('on the plan: linked, shown there, unlinked, linked again to the proposed element', () => {
        const onShowElement = vi.fn(),
            onSelectElement = vi.fn(),
            {container, spy} = mount(SituationSchema, plan([sym('i', {node: 'la'})]), {pageIndex: 0, onShowElement, onSelectElement})
        select(container, 'i')
        expect(onSelectElement).toHaveBeenLastCalledWith('la')
        expect(getById('sym-link-state')).toHaveTextContent('B1')
        clickId('sym-link-show')
        expect(onShowElement).toHaveBeenCalledWith('la')
        clickId('sym-unlink')
        expect(page(spy).items[0]).toMatchObject({type: 'lichtpunt', mark: 'B1'})
        expect(onSelectElement).toHaveBeenLastCalledWith(null)
        expect(getById('sym-link-target').value).toBe('la')
        clickId('sym-link-ok')
        expect(page(spy).items[0]).toEqual(sym('i', {node: 'la'}))
        // to another element
        clickId('sym-unlink')
        fireEvent.change(getById('sym-link-target'), {target: {value: 'k1'}})
        clickId('sym-link-ok')
        expect(page(spy).items[0].node).toBe('k1')
    })
    test('another marking on the plan: taken from the element, or given to it', () => {
        const {container, spy} = mount(SituationSchema, plan([sym('i', {node: 'la', mark: 'B5'})]), {pageIndex: 0})
        select(container, 'i')
        expect(getById('sym-link-difference')).toHaveTextContent('B5')
        clickId('sym-link-push')
        expect(byId('sym-link-difference')).toBeNull()
        expect(getById('sym-text').value).toBe('B5')
        expect(page(spy).items[0].mark).toBeUndefined()
        typeInto('sym-text', 'K7')
        expect(byId('sym-link-push')).toBeNull()
        clickId('sym-link-take')
        expect(getById('sym-text').value).toBe('B5')
    })
    test('furniture has no link', () => {
        const {container} = mount(SituationSchema, plan([sym('i', {type: 'zetel'})]), {pageIndex: 0})
        select(container, 'i')
        expect(byId('sym-link')).toBeNull()
    })
    test('by number: the dialog shows what fits, one is left out', () => {
        const {spy} = mount(SituationSchema, plan([sym('i', {type: 'lichtpunt', mark: 'B1'}), sym('j', {type: 'stopcontact', mark: 'B2'}), sym('l', {type: 'spot', mark: 'B2'})]), {pageIndex: 0})
        clickId('sit-linkmarks')
        expect(getById('linkmarks-left')).toHaveTextContent(t('plan.linkMarks.reasons.type'))
        clickId('linkmarks-j')
        expect(getById('linkmarks-ok')).toHaveTextContent(t('plan.linkMarks.ok', {count: 1}))
        clickId('linkmarks-ok')
        expect(byId('linkmarks-dialog')).toBeNull()
        expect(page(spy).items.map((item) => item.node)).toEqual(['la', undefined, undefined])
        clickId('sit-linkmarks')
        fireEvent.keyDown(getById('linkmarks-dialog'), {key: 'Escape'})
        expect(byId('linkmarks-dialog')).toBeNull()
    })
    test('in the eendraadschema: its symbols, shown on the plan, unlinked, a loose one linked', () => {
        const onShowOnPlan = vi.fn(),
            onStatus = vi.fn(),
            onSelectElement = vi.fn(),
            {spy, container} = mount(OneWireDiagram, plan([sym('i', {node: 'la'}), sym('z', {type: 'zetel'})]), {pageIndex: 0, onShowOnPlan, onStatus, onSelectElement, counterpart: 'so'})
        expect(container.querySelectorAll('.counterpart')).toHaveLength(1)
        fireEvent.click(container.querySelector('[data-nid="la"]'))
        expect(onSelectElement).toHaveBeenLastCalledWith('la')
        clickId('eds-plan-show-i')
        expect(onShowOnPlan).toHaveBeenCalledWith([{itemId: 'i', pageIndex: 0}])
        clickId('eds-plan-unlink-i')
        expect(onStatus).toHaveBeenLastCalledWith(t('plan.link.unlinkedNow'))
        expect(page(spy).items[0]).toMatchObject({type: 'lichtpunt', mark: 'B1'})
        // the loose one with the same number is proposed; furniture is not offered
        expect(getById('eds-plan-symbol').value).toBe('i')
        expect(getById('eds-plan-symbol').options).toHaveLength(2)
        clickId('eds-plan-link')
        expect(page(spy).items[0].node).toBe('la')
        // a circuit is not on the plan
        fireEvent.click(container.querySelector('[data-nid="B"]'))
        expect(byId('eds-plan')).toBeNull()
    })
    test('symbols to show are selected, also when the filter hid them; the element selected next to it is marked', () => {
        const onFocused = vi.fn(),
            project = plan([sym('i', {node: 'la'}), sym('j', {node: 'k1', x: 100})]),
            {container, rerender} = render(<SituationSchema project={project} setProject={() => {}} pageIndex={0} counterpart="k1" onFocused={onFocused} />)
        expect(container.querySelectorAll('.counterpart')).toHaveLength(1)
        clickId('sit-rail-filter')
        clickId('sit-filter-B')
        expect(byId('sit-item-j')).toBeNull()
        rerender(<SituationSchema project={project} setProject={() => {}} pageIndex={0} focus={{itemIds: ['j']}} onFocused={onFocused} />)
        expect(byId('sit-filter-bar')).toBeNull()
        expect(getById('sym-link-state')).toHaveTextContent('K1')
        expect(onFocused).toHaveBeenCalled()
    })
})

test('Kring tonen: only the symbols of the chosen circuits, on the next sheet too; new ones stay in view; printing shows all', () => {
    const project = plan([sym('i', {node: 'la'}), sym('j', {node: 'k1', x: 100}), {id: 't', kind: 'text', x: 20, y: 20, txt: 'Hal', s: 4}], [wall('w', 20, 40, 120, 40)]),
        {container, spy, unmount} = mount(SituationSchema, project, {pageIndex: 0})
    clickId('sit-rail-filter')
    clickId('sit-filter-B')
    expect([byId('sit-item-i'), byId('sit-item-j'), byId('sit-item-t'), byId('sit-wall-w')].map(Boolean)).toEqual([true, false, true, true])
    expect(getById('sit-filter-bar')).toHaveTextContent('B')
    clickId('sit-filter-plan')
    expect([byId('sit-item-i'), byId('sit-item-t'), byId('sit-wall-w')].map(Boolean)).toEqual([true, false, false])
    // what is hidden is not selected with everything
    fireEvent.keyDown(document.body, {key: 'a', ctrlKey: true})
    fireEvent.keyDown(document.body, {key: 'Delete'})
    expect(page(spy).items.map((item) => item.id)).toEqual(['j', 't'])
    clickId('comp-spot')
    clickAt(container, 60, 100)
    expect(byId('sit-item-' + page(spy).items.at(-1).id)).toBeTruthy()
    const after = spy.project
    unmount()
    const again = mount(SituationSchema, after, {pageIndex: 0})
    expect(byId('sit-item-j')).toBeNull()
    clickId('sit-filter-clear')
    expect(byId('sit-item-j')).toBeTruthy()
    again.unmount()
    mount(SituationSchema, plan(), {pageIndex: 0})
    clickId('sit-rail-filter')
    expect(getById('sit-rail-filter-panel')).toHaveTextContent(t('plan.filter.none'))
})

test('a double tap in a room zooms in on it, another one back; Passend shows the drawing', () => {
    const room = [wall('a', 100, 40, 160, 40), wall('b', 160, 40, 160, 80), wall('c', 160, 80, 100, 80), wall('d', 100, 80, 100, 40)],
        {container} = mount(SituationSchema, plan([{id: 't', kind: 'text', x: 120, y: 60, txt: 'Bad', s: 4}], room), {pageIndex: 0}),
        zoom = () => parseInt(getById('sit-zoom-reset').textContent),
        doubleTap = (x, y) => [0, 1].forEach(() => clickAt(container, x, y))
    clickAt(container, 130, 70)
    expect(zoom()).toBe(100)
    // too far from the first tap
    clickAt(container, 200, 150)
    expect(zoom()).toBe(100)
    doubleTap(130, 70)
    const inRoom = zoom()
    expect(inRoom).toBeGreaterThan(150)
    doubleTap(130, 70)
    expect(zoom()).toBe(100)
    // on the name of the room
    ;[0, 1].forEach(() => fireEvent.click(getById('sit-item-t'), {clientX: 122, clientY: 62}))
    expect(zoom()).toBe(inRoom)
    clickId('sit-zoom-in')
    clickId('sit-zoom-fit')
    expect(zoom()).not.toBe(100)
    // where there is no room: on that place
    clickId('sit-zoom-reset')
    doubleTap(250, 150)
    expect(zoom()).toBeGreaterThan(110)
    // not while drawing
    clickId('sit-zoom-reset')
    clickId('sit-tool-text')
    vi.spyOn(window, 'prompt').mockReturnValue(null)
    doubleTap(130, 70)
    expect(zoom()).toBe(100)
})

describe('a CAD drawing', () => {
    const cad = () => ({
        layers: [{name: 'MUREN', count: 2, off: false}, {name: 'UIT', count: 1, off: true}, {name: 'LEEG', count: 0, off: false}],
        lines: [{layer: 0, points: Float64Array.from([0, 0, 1000, 0])}, {layer: 0, points: Float64Array.from([1000, 0, 1000, 800])}, {layer: 1, points: Float64Array.from([0, 0, 4000, 800])}],
        fills: [],
        texts: [],
        unit: 'cm',
        cut: true,
        missing: ['xref'],
    })
    beforeEach(() => {
        const context = new Proxy({}, {get: () => () => {}, set: () => true})
        HTMLCanvasElement.prototype.getContext = () => context
        whiteCanvas.mockReturnValue({canvas: {width: 2400, height: 1920}, context})
        smallJpeg.mockReturnValue({src: 'data:image/jpeg;base64,AAAA', width: 2400, height: 1920})
    })
    test('layers, unit and scale; it comes on the sheet at its true size', () => {
        const onChoose = vi.fn()
        render(<CadDialog cad={cad()} name="huis.dwg" scale={50} onChoose={onChoose} onClose={() => {}} />)
        expect(getById('cad-size')).toHaveTextContent('10,00 × 8,00')
        expect(getById('cad-layer-1')).not.toBeChecked()
        expect(byId('cad-layer-2')).toBeNull()
        expect(getById('cad-missing')).toHaveTextContent('xref')
        expect(getById('cad-cut')).toBeTruthy()
        clickId('cad-ok')
        expect(onChoose).toHaveBeenLastCalledWith(expect.objectContaining({w: 200, h: 160, name: 'huis.dwg'}), 50)
        // the wide layer needs a larger scale
        clickId('cad-layer-1')
        expect(getById('cad-scale').value).toBe('200')
        clickId('cad-layers-none')
        expect(getById('cad-ok')).toBeDisabled()
        clickId('cad-layers-all')
        fireEvent.change(getById('cad-scale'), {target: {value: '50'}})
        expect(getById('cad-size')).toHaveClass('genwarn')
        fireEvent.change(getById('cad-unit'), {target: {value: 'mm'}})
        expect(getById('cad-size')).toHaveTextContent('4,00 × 0,80')
        // still too large as a picture
        smallJpeg.mockReturnValue(null)
        clickId('cad-ok')
        expect(getById('cad-error')).toHaveTextContent(t('underlay.imageTooLarge'))
    })
    test('a frame on the preview takes a part of it; a tiny one does nothing', () => {
        render(<CadDialog cad={cad()} name="huis.dwg" scale={50} fixedScale onChoose={() => {}} onClose={() => {}} />)
        const canvas = getById('cad-preview')
        canvas.getBoundingClientRect = () => ({left: 0, top: 0, width: 560, height: 400})
        const frame = (from, to) => {
            fireEvent.pointerDown(canvas, {clientX: from[0], clientY: from[1]})
            fireEvent.pointerMove(canvas, {clientX: to[0], clientY: to[1]})
            fireEvent.pointerUp(canvas)
        }
        frame([10, 10], [14, 14])
        expect(byId('cad-whole')).toBeNull()
        frame([40, 10], [280, 200])
        expect(getById('cad-size')).toHaveTextContent('5,00 × 3,96')
        expect(getById('cad-scale')).toBeDisabled()
        clickId('cad-whole')
        expect(getById('cad-size')).toHaveTextContent('10,00 × 8,00')
    })
    test('read in a worker; its errors are told; the dialog opens and the sheet gets its scale', async () => {
        const workers = []
        let answer = {cad: cad()}
        vi.stubGlobal(
            'Worker',
            class {
                constructor() {
                    workers.push(this)
                    this.terminate = vi.fn()
                }
                postMessage(message) {
                    this.message = message
                    setTimeout(() => (answer ? this.onmessage({data: answer}) : this.onerror({message: 'x'})))
                }
            },
        )
        const file = (name = 'huis.DWG') => Object.assign(new File(['x'], name), {arrayBuffer: async () => new ArrayBuffer(1)})
        expect([isCad(file()), isCad(file('a.dxf')), isCad(file('a.pdf'))]).toEqual([true, true, false])
        await expect(readCad(file(), t)).resolves.toMatchObject({unit: 'cm'})
        expect(workers[0].message.dxf).toBe(false)
        expect(workers[0].terminate).toHaveBeenCalled()
        answer = {error: 'bad'}
        await expect(readCad(file(), t)).rejects.toThrow(t('cad.unreadable'))
        answer = null
        await expect(readCad(file(), t)).rejects.toThrow(t('cad.unreadable'))
        answer = {cad: {...cad(), lines: []}}
        await expect(readCad(file(), t)).rejects.toThrow(t('cad.empty'))
        await expect(readCad({name: 'a.dwg', size: 30 * 1024 * 1024}, t)).rejects.toThrow('30')
        // in the editor
        answer = {cad: {...cad(), layers: cad().layers.map((layer) => ({...layer, off: false}))}}
        const onStatus = vi.fn(),
            {spy} = mount(SituationSchema, plan(), {pageIndex: 0, onStatus})
        fireEvent.change(getById('sit-underlay-file'), {target: {files: [file()]}})
        await waitFor(() => getById('cad-ok'))
        clickId('cad-ok')
        expect(page(spy)).toMatchObject({schaal: '1:200', underlay: {w: 200, h: 40, name: 'huis.DWG'}})
        expect(onStatus).toHaveBeenLastCalledWith(t('cad.added', {scale: 200}))
        vi.unstubAllGlobals()
    })
})
