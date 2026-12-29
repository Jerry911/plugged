// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
import {fireEvent} from '@testing-library/react'
import SituationSchema from '../../../features/situation/SituationSchema.jsx'
import {SituationSheet} from '../../../features/situation/SituationSheet.jsx'
import {render} from '@testing-library/react'
import {circuitMarks} from '../../../model/project.js'
import {baseProject as base, byId, getById, mount, node} from '../../utils.jsx'

// a switch (A) and two light points without a marking, loose on the plan, far apart; one symbol linked to an element of the eendraadschema
const symbol = (id, type, x, y, extra = {}) => ({id, kind: 'sym', type, x, y, r: 0, s: 7, ...extra})
const project = (items, links) => ({
    ...base(),
    een: [{id: 'e1', name: 'B', tree: [node('a', 'aansluiting', [node('b', 'bord', [node('k', 'kring', [node('n1', 'stopcontact', [], {label: 'Keuken'})])])])]}],
    sit: [{id: 's1', name: 'Gelijkvloers', walls: [], items, ...(links ? {links} : {})}],
})
const plan = () =>
    project([symbol('sw', 'schakelaar', 50, 50, {mark: 'A'}), symbol('p1', 'lichtpunt', 120, 50), symbol('p2', 'lichtpunt', 120, 120), symbol('p3', 'lichtpunt', 200, 120)])
const sv = (container) => container.querySelector('svg.sheet')
const page = (spy) => spy.project.sit[0]
const markOf = (spy, id) => page(spy).items.find((item) => item.id === id).mark
// a drag with the Verbinden tool: down on one point, moving, up on another
const drag = (container, from, to) => {
    fireEvent.pointerDown(sv(container), {clientX: from.x, clientY: from.y})
    fireEvent.pointerMove(sv(container), {clientX: (from.x + to.x) / 2, clientY: (from.y + to.y) / 2})
    fireEvent.pointerMove(sv(container), {clientX: to.x, clientY: to.y})
    fireEvent.pointerUp(sv(container), {clientX: to.x, clientY: to.y})
}
const click = (container, at) => {
    fireEvent.pointerDown(sv(container), {clientX: at.x, clientY: at.y})
    fireEvent.pointerUp(sv(container), {clientX: at.x, clientY: at.y})
}

test('Verbinden is a tool of the rail of the situatieschema, not of the bedradingsschema', () => {
    mount(SituationSchema, plan(), {pageIndex: 0})
    expect(getById('sit-tool-link')).toBeTruthy()
    fireEvent.click(getById('sit-tool-link'))
    expect(getById('sit-tool-link')).toHaveClass('on')
})
test('dragging from the switch to a light point connects them; the light point takes the marking A', () => {
    const {container, spy} = mount(SituationSchema, plan(), {pageIndex: 0})
    fireEvent.click(getById('sit-tool-link'))
    fireEvent.pointerDown(sv(container), {clientX: 51, clientY: 49})
    fireEvent.pointerMove(sv(container), {clientX: 90, clientY: 50})
    // while dragging a dotted line follows the pointer
    expect(byId('sit-link-draft')).toBeTruthy()
    fireEvent.pointerMove(sv(container), {clientX: 119, clientY: 51})
    fireEvent.pointerUp(sv(container))
    expect(byId('sit-link-draft')).toBeNull()
    expect(page(spy).links).toEqual([{id: expect.any(String), a: 'sw', b: 'p1'}])
    expect(markOf(spy, 'p1')).toBe('A')
    // the line is drawn curved and dotted, 70% visible
    const id = page(spy).links[0].id,
        line = getById('sit-link-' + id).previousSibling
    expect(line.getAttribute('d')).toMatch(/^M[\d.]+ [\d.]+Q/)
    expect(line.getAttribute('stroke-dasharray')).toBeTruthy()
    expect(line.getAttribute('opacity')).toBe('0.7')
})
test('the other way round, from a light point to the switch, works the same', () => {
    const {container, spy} = mount(SituationSchema, plan(), {pageIndex: 0})
    fireEvent.click(getById('sit-tool-link'))
    drag(container, {x: 120, y: 50}, {x: 50, y: 50})
    expect(markOf(spy, 'p1')).toBe('A')
})
test('a drag that does not end on another symbol connects nothing; nor does one that starts beside a symbol', () => {
    const {container, spy} = mount(SituationSchema, plan(), {pageIndex: 0})
    fireEvent.click(getById('sit-tool-link'))
    drag(container, {x: 50, y: 50}, {x: 90, y: 90})
    drag(container, {x: 80, y: 80}, {x: 120, y: 50})
    expect(page(spy).links || []).toEqual([])
    expect(byId('sit-link-draft')).toBeNull()
})
test('click one symbol, then the other: connected too; Esc stops a connection that waits for its second click', () => {
    const {container, spy} = mount(SituationSchema, plan(), {pageIndex: 0})
    fireEvent.click(getById('sit-tool-link'))
    click(container, {x: 50, y: 50})
    fireEvent.pointerMove(sv(container), {clientX: 100, clientY: 100})
    expect(byId('sit-link-draft')).toBeTruthy()
    click(container, {x: 120, y: 120})
    expect(page(spy).links).toHaveLength(1)
    expect(markOf(spy, 'p2')).toBe('A')
    click(container, {x: 120, y: 50})
    fireEvent.keyDown(document.body, {key: 'Escape'})
    expect(byId('sit-link-draft')).toBeNull()
    // the tool stays on: Esc first stops the connection
    expect(getById('sit-tool-link')).toHaveClass('on')
    click(container, {x: 200, y: 120})
    expect(page(spy).links).toHaveLength(1)
})
test('symbols without a marking stay without, but are bound: a marking typed on one goes to all of them', () => {
    const {container, spy} = mount(SituationSchema, plan(), {pageIndex: 0})
    fireEvent.click(getById('sit-tool-link'))
    // two light points on one switch without a number, and a third through the second
    drag(container, {x: 120, y: 50}, {x: 120, y: 120})
    drag(container, {x: 120, y: 120}, {x: 200, y: 120})
    expect(['p1', 'p2', 'p3'].map((id) => markOf(spy, id))).toEqual([undefined, undefined, undefined])
    // select one of them and type its number
    fireEvent.click(getById('sit-tool-select'))
    fireEvent.pointerDown(getById('sit-item-p3'), {clientX: 200, clientY: 120})
    fireEvent.pointerUp(sv(container))
    fireEvent.change(getById('sym-text'), {target: {value: 'E1'}})
    expect(['p1', 'p2', 'p3', 'sw'].map((id) => markOf(spy, id))).toEqual(['E1', 'E1', 'E1', 'A'])
    // connected to the switch now, they keep their own number (both sides have one)
    fireEvent.click(getById('sit-tool-link'))
    drag(container, {x: 50, y: 50}, {x: 120, y: 50})
    expect(['p1', 'sw'].map((id) => markOf(spy, id))).toEqual(['E1', 'A'])
    // ... and a change on the switch now goes to the whole group
    fireEvent.click(getById('sit-tool-select'))
    fireEvent.pointerDown(getById('sit-item-sw'), {clientX: 50, clientY: 50})
    fireEvent.pointerUp(sv(container))
    fireEvent.change(getById('sym-text'), {target: {value: 'E2'}})
    expect(['sw', 'p1', 'p2', 'p3'].map((id) => markOf(spy, id))).toEqual(['E2', 'E2', 'E2', 'E2'])
})
test('a symbol of the eendraadschema passes on its number', () => {
    const items = [symbol('s', 'stopcontact', 50, 50, {node: 'n1'}), symbol('p', 'lichtpunt', 120, 50)]
    const {container, spy} = mount(SituationSchema, project(items), {pageIndex: 0})
    fireEvent.click(getById('sit-tool-link'))
    drag(container, {x: 120, y: 50}, {x: 50, y: 50})
    expect(markOf(spy, 'p')).toBe(circuitMarks(spy.project).get('n1'))
    const mark = (id) => getById('sit-item-' + id).querySelector('.symbol-mark').textContent
    expect(mark('p')).toBe(mark('s'))
})
test('Wis removes a connection; deleting a symbol removes its connections; the lines follow a moved symbol', () => {
    const links = [
        {id: 'l1', a: 'sw', b: 'p1'},
        {id: 'l2', a: 'p1', b: 'p2'},
    ]
    const {container, spy} = mount(SituationSchema, project(plan().sit[0].items, links), {pageIndex: 0})
    const before = getById('sit-link-l1').getAttribute('d')
    fireEvent.pointerDown(getById('sit-item-sw'), {clientX: 50, clientY: 50})
    fireEvent.pointerMove(sv(container), {clientX: 50, clientY: 30})
    fireEvent.pointerUp(sv(container))
    expect(getById('sit-link-l1').getAttribute('d')).not.toBe(before)
    fireEvent.click(getById('sit-tool-erase'))
    fireEvent.click(getById('sit-link-l2'))
    expect(page(spy).links.map((link) => link.id)).toEqual(['l1'])
    fireEvent.click(getById('sit-item-p1'))
    expect(page(spy).links).toEqual([])
})
test('copying symbols copies the connections between them', () => {
    const links = [{id: 'l1', a: 'sw', b: 'p1'}]
    const {container, spy} = mount(SituationSchema, project(plan().sit[0].items, links), {pageIndex: 0})
    fireEvent.pointerDown(sv(container), {clientX: 40, clientY: 40})
    fireEvent.pointerMove(sv(container), {clientX: 130, clientY: 60})
    fireEvent.pointerUp(sv(container))
    fireEvent.keyDown(document.body, {key: 'd', ctrlKey: true})
    const copies = page(spy).items.slice(4).map((item) => item.id)
    expect(copies).toHaveLength(2)
    expect(page(spy).links).toHaveLength(2)
    expect(page(spy).links[1]).toMatchObject({a: copies[0], b: copies[1]})
})
test('the connections are printed, without the click areas', () => {
    const p = project(plan().sit[0].items, [{id: 'l1', a: 'sw', b: 'p1'}])
    const {container} = render(<SituationSheet project={p} page={p.sit[0]} number={1} total={1} />)
    const lines = container.querySelectorAll('.symbol-links path')
    expect(lines).toHaveLength(1)
    expect(lines[0].getAttribute('opacity')).toBe('0.7')
})

describe('plans from before Verbinden: connecting equal numbers', () => {
    const old = () => {
        const doc = project([symbol('sw', 'schakelaar', 50, 50, {mark: 'E1'}), symbol('p1', 'lichtpunt', 120, 50, {mark: 'E1'}), symbol('p2', 'lichtpunt', 200, 50, {mark: 'E1'}), symbol('q', 'lichtpunt', 120, 120, {mark: 'F1'})])
        doc.sit.push({id: 's2', name: 'Verdieping', walls: [], items: [symbol('a', 'schakelaar', 50, 50, {mark: 'G1'}), symbol('b', 'lichtpunt', 90, 90, {mark: 'G1'})]})
        return doc
    }
    test('the Verbinden tool offers it when there is something to connect: on this sheet or on all sheets', () => {
        const {spy} = mount(SituationSchema, old(), {pageIndex: 0})
        expect(byId('sit-panel-link')).toBeNull()
        fireEvent.click(getById('sit-tool-link'))
        expect(getById('sit-panel-link')).toBeTruthy()
        expect(getById('sit-link-same-here').textContent).toContain('2')
        expect(getById('sit-link-same-all').textContent).toContain('3')
        fireEvent.click(getById('sit-link-same-here'))
        expect(spy.project.sit[0].links.map((link) => [link.a, link.b].sort().join('-')).sort()).toEqual(['p1-p2', 'p1-sw'])
        expect(spy.project.sit[1].links).toBeUndefined()
        // the panel closes; chosen again, only the other sheet has something left
        expect(byId('sit-panel-link')).toBeNull()
        fireEvent.click(getById('sit-tool-select'))
        fireEvent.click(getById('sit-tool-link'))
        expect(getById('sit-link-same-here')).toBeDisabled()
        fireEvent.click(getById('sit-link-same-all'))
        expect(spy.project.sit[1].links).toEqual([{id: expect.any(String), a: 'a', b: 'b'}])
        expect(spy.project.sit[0].links).toHaveLength(2)
        // all done: the panel only has the switch to show or hide the connections
        fireEvent.click(getById('sit-tool-select'))
        fireEvent.click(getById('sit-tool-link'))
        expect(getById('sit-toggle-links')).toBeTruthy()
        expect(byId('sit-link-same-here')).toBeNull()
        expect(byId('sit-link-same-all')).toBeNull()
    })
    test('the cross closes the panel; the tool still draws connections', () => {
        const {container, spy} = mount(SituationSchema, old(), {pageIndex: 0})
        fireEvent.click(getById('sit-tool-link'))
        fireEvent.click(getById('sit-panel-link-close'))
        expect(byId('sit-panel-link')).toBeNull()
        drag(container, {x: 120, y: 120}, {x: 120, y: 50})
        expect(spy.project.sit[0].links).toHaveLength(1)
    })
})

describe('the button Verbindingen shows or hides the connections; printing and the PDF follow it', () => {
    const withLinks = () => project(plan().sit[0].items, [{id: 'l1', a: 'sw', b: 'p1'}])
    test('the switch is in the panel of Verbinden when the sheet has connections; off hides the lines, on shows them again', () => {
        const {unmount} = mount(SituationSchema, project(plan().sit[0].items), {pageIndex: 0})
        fireEvent.click(getById('sit-tool-link'))
        expect(byId('sit-toggle-links')).toBeNull()
        unmount()
        const {container, spy: spy2} = mount(SituationSchema, withLinks(), {pageIndex: 0})
        // not in the bar at the top right any more: under the Verbinden tool
        expect(byId('sit-toggle-links')).toBeNull()
        fireEvent.click(getById('sit-tool-link'))
        expect(getById('sit-panel-link')).toContainElement(getById('sit-toggle-links'))
        expect(getById('sit-toggle-links')).toHaveAttribute('aria-pressed', 'true')
        expect(container.querySelectorAll('.symbol-links path')).not.toHaveLength(0)
        fireEvent.click(getById('sit-toggle-links'))
        expect(page(spy2).hideLinks).toBe(true)
        expect(getById('sit-toggle-links')).toHaveAttribute('aria-pressed', 'false')
        expect(container.querySelector('.symbol-links')).toBeNull()
        // the connections stay in the project
        expect(page(spy2).links).toHaveLength(1)
        fireEvent.click(getById('sit-toggle-links'))
        expect(page(spy2).hideLinks).toBe(false)
        expect(container.querySelectorAll('.symbol-links path')).not.toHaveLength(0)
    })
    test('a new connection shows the connections again, so it is not drawn unseen', () => {
        const doc = withLinks()
        doc.sit[0].hideLinks = true
        const {container, spy} = mount(SituationSchema, doc, {pageIndex: 0})
        fireEvent.click(getById('sit-tool-link'))
        expect(getById('sit-toggle-links')).toHaveAttribute('aria-pressed', 'false')
        drag(container, {x: 120, y: 120}, {x: 200, y: 120})
        expect(page(spy).hideLinks).toBe(false)
        expect(getById('sit-toggle-links')).toHaveAttribute('aria-pressed', 'true')
    })
    test('the printed sheet (print and PDF) leaves hidden connections out', () => {
        const doc = withLinks()
        const shown = render(<SituationSheet project={doc} page={doc.sit[0]} number={1} total={1} />)
        expect(shown.container.querySelectorAll('.symbol-links path')).toHaveLength(1)
        const hidden = render(<SituationSheet project={doc} page={{...doc.sit[0], hideLinks: true}} number={1} total={1} />)
        expect(hidden.container.querySelector('.symbol-links')).toBeNull()
    })
})

test('a click on the active Verbinden tool opens its panel again after it was closed, and closes it with the next click', () => {
    const {container, spy} = mount(SituationSchema, project(plan().sit[0].items, [{id: 'l1', a: 'sw', b: 'p1'}]), {pageIndex: 0})
    fireEvent.click(getById('sit-tool-link'))
    expect(getById('sit-panel-link')).toBeTruthy()
    // closed with the cross: the tool stays on, a click on it brings the panel back
    fireEvent.click(getById('sit-panel-link-close'))
    expect(byId('sit-panel-link')).toBeNull()
    fireEvent.click(getById('sit-tool-link'))
    expect(getById('sit-panel-link')).toBeTruthy()
    expect(getById('sit-tool-link')).toHaveClass('on')
    // a second click closes it again
    fireEvent.click(getById('sit-tool-link'))
    expect(byId('sit-panel-link')).toBeNull()
    // the Meten menu closes the panel; the tool brings it back and closes the menu
    fireEvent.click(getById('sit-tool-link'))
    fireEvent.click(getById('sit-rail-measure'))
    expect(byId('sit-panel-link')).toBeNull()
    expect(getById('sit-rail-measure-panel')).toBeTruthy()
    fireEvent.click(getById('sit-tool-link'))
    expect(getById('sit-panel-link')).toBeTruthy()
    expect(byId('sit-rail-measure-panel')).toBeNull()
    // the switch in the reopened panel still works, and the tool still draws
    fireEvent.click(getById('sit-toggle-links'))
    expect(page(spy).hideLinks).toBe(true)
    drag(container, {x: 120, y: 120}, {x: 200, y: 120})
    expect(page(spy).links).toHaveLength(2)
})
