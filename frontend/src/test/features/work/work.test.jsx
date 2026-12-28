// SPDX-License-Identifier: AGPL-3.0-only
// The pages of the work: Overzicht, Kringen (list, detail, test round, cables) and the question which version stays.
import {fireEvent, render, within} from '@testing-library/react'
import CircuitsPage from '../../../features/circuits/CircuitsPage.jsx'
import {cropAround, spread, today} from '../../../features/circuits/parts.jsx'
import MergeDialog from '../../../features/merge/MergeDialog.jsx'
import OverviewPage from '../../../features/overview/OverviewPage.jsx'
import {t} from '../../../i18n/translate.js'
import {findNode} from '../../../model/tree.js'
import {mergeProjects} from '../../../model/merge.js'
import {verify} from '../../../model/rules.js'
import {baseProject, byId, clickId, getById, mount, node, typeInto} from '../../utils.jsx'

const sym = (id, x, extra) => ({id, kind: 'sym', x, y: 50, r: 0, s: 7, ...extra})
const house = () => ({
    ...baseProject(),
    name: 'Woning',
    een: [
        {
            id: 'e1',
            name: 'Kast berging',
            tree: [
                node('a', 'aansluiting', [
                    node('b', 'bord', [
                        node('k1', 'kring', [node('s1', 'stopcontact_pekid', [], {label: 'spoelbak'}), node('s2', 'stopcontact_pekid', [], {label: ''})], {label: '', p: {tekst: 'Keuken', amp: 20, curve: 'C', polen: 2}}),
                        node('k2', 'kring', [node('o', 'oven', [], {label: ''})], {label: '', p: {tekst: 'Oven', amp: 20, curve: 'C', polen: 2}}),
                        node('k3', 'kring', [], {label: '', p: {tekst: 'Zonder label', amp: 16, polen: 2}}),
                        node('d', 'diff', [], {label: 'Rij 1', p: {delta: 30, amp: 40}}),
                    ]),
                ]),
            ],
        },
    ],
    sit: [{id: 'p', name: 'Gelijkvloers', walls: [], items: [sym('i1', 60, {node: 's1'}), sym('i2', 90, {node: 's2'}), sym('i3', 120, {type: 'lichtpunt', mark: '?'})]}],
})
const open = (Component, project = house(), props = {}) => {
    const onNavigate = vi.fn(),
        onStatus = vi.fn(),
        view = mount(Component, project, {issues: verify(project), onNavigate, onStatus, onSave: vi.fn(), userName: 'Jan', narrow: false, restricted: false, target: null, ...props})
    return {...view, onNavigate, onStatus}
}
const circuit = (spy, id) => findNode(spy.project.een[0].tree, id)
const mark = (point, state) => fireEvent.click(document.querySelector(`.testpoints [data-point="${point}"] [data-mark="${state}"]`))

beforeEach(() => {
    localStorage.clear()
    window.scrollTo = vi.fn()
})

describe('Overzicht', () => {
    test('says what comes next, how far it is and what is left, and leads there', () => {
        const {onNavigate} = open(OverviewPage)
        expect(getById('page-overview')).toHaveTextContent('Woning')
        expect(getById('next-house')).toHaveTextContent(t('work.test.title.many', {count: 3, board: 'Kast berging'}))
        fireEvent.click(getById('next-house').querySelector('button'))
        expect(onNavigate).toHaveBeenLastCalledWith({to: 'circuits', view: 'test', page: 0})
        expect(getById('meter-tested')).toHaveTextContent(t('work.of', {value: 0, total: 3}))
        clickId('meter-cables')
        expect(onNavigate).toHaveBeenLastCalledWith({to: 'circuits', view: 'cables'})
        fireEvent.click(document.querySelector('[data-job="cables"] .job-main'))
        expect(onNavigate).toHaveBeenLastCalledWith({to: 'circuits', view: 'cables'})
        // what waits until the end is folded away
        expect(getById('work-last').open).toBe(false)
        expect(getById('work-fill').open).toBe(true)
    })
    test('a remark tells where it comes from, and each circuit it is about can be opened', () => {
        const {onNavigate} = open(OverviewPage),
            job = document.querySelector('[data-job^="kring.sensitive"], [data-job^="kring.noDiff"]')
        fireEvent.click(within(job).getByText(t(job.querySelector('.btn').textContent === t('work.which') ? 'work.which' : 'work.why')))
        expect(job).toHaveTextContent('4.2.4.3 b')
        fireEvent.click(job.querySelector('.job-more .linklike'))
        expect(onNavigate).toHaveBeenLastCalledWith(expect.objectContaining({to: 'schema', page: 0}))
    })
    test('in the hand the house comes first, at the desk the drawing', () => {
        const order = () => [...document.querySelectorAll('.nextstep')].map((step) => step.id)
        const desk = open(OverviewPage)
        expect(order()).toEqual(['next-desk', 'next-house'])
        desk.unmount()
        open(OverviewPage, house(), {narrow: true})
        expect(order()).toEqual(['next-house', 'next-desk'])
    })
    test('without circuits it says how to begin', () => {
        const {onNavigate} = open(OverviewPage, baseProject())
        fireEvent.click(getById('overview-empty').querySelector('button'))
        expect(onNavigate).toHaveBeenCalledWith({to: 'schema'})
        expect(byId('next-house')).toBeNull()
    })
})

describe('Kringen', () => {
    test('finds and filters circuits; one opens beside the list with what hangs on it', () => {
        const {spy, onNavigate} = open(CircuitsPage)
        expect(document.querySelectorAll('.circuitrow')).toHaveLength(3)
        typeInto('circuits-search', 'spoel')
        expect([...document.querySelectorAll('.circuitrow')].map((row) => row.id)).toEqual(['circuit-k1'])
        typeInto('circuits-search', '')
        clickId('circuits-filter-tested')
        getById('circuits-none')
        clickId('circuits-filter-all')
        clickId('circuit-k1')
        expect(getById('circuit-detail')).toHaveTextContent('spoelbak')
        // the name is written when the field is left: one step to undo
        typeInto('circuit-name', 'Stopcontacten keuken')
        expect(circuit(spy, 'k1').p.tekst).toBe('Keuken')
        fireEvent.blur(getById('circuit-name'))
        expect(circuit(spy, 'k1').p.tekst).toBe('Stopcontacten keuken')
        clickId('circuit-to-plan')
        expect(onNavigate).toHaveBeenLastCalledWith({to: 'plan', page: 0, circuit: 'k1'})
        clickId('circuit-to-schema')
        expect(onNavigate).toHaveBeenLastCalledWith({to: 'schema', page: 0, node: 'k1'})
        clickId('circuit-detail-close')
        expect(byId('circuit-detail')).toBeNull()
    })
    test('notes, a cable and "sure already" go in the project', () => {
        const {spy} = open(CircuitsPage)
        clickId('circuit-k1')
        typeInto('circuit-ask', 'Ook de wasplaats?')
        fireEvent.blur(getById('circuit-ask'))
        expect(spy.project.checks.k1).toEqual({ask: 'Ook de wasplaats?'})
        clickId('circuit-cable-proposal')
        expect(circuit(spy, 'k1')).toMatchObject({p: {kabel: 'XVB Cca 3G2,5'}, info: 'C20 2P XVB Cca 3G2,5'})
        fireEvent.change(getById('circuit-placement'), {target: {value: 'inwand'}})
        fireEvent.click(getById('circuit-conduit'))
        expect(circuit(spy, 'k1').p).toMatchObject({plaatsing: 'inwand', inbuis: true})
        clickId('circuit-sure-already')
        expect(spy.project.checks.k1).toEqual({ask: 'Ook de wasplaats?', status: 'tested', date: today(), by: 'Jan'})
        clickId('circuit-not-sure')
        expect(spy.project.checks.k1).toEqual({ask: 'Ook de wasplaats?', status: 'assumed'})
    })
    test('on a phone the circuit is a sheet over the list; Escape closes it', () => {
        open(CircuitsPage, house(), {narrow: true})
        clickId('circuit-k2')
        expect(getById('circuit-detail')).toHaveAttribute('role', 'dialog')
        fireEvent.keyDown(getById('circuit-detail'), {key: 'Escape'})
        expect(byId('circuit-detail')).toBeNull()
    })
})

describe('the test round', () => {
    const start = (props) => {
        const view = open(CircuitsPage, house(), {narrow: true, ...props})
        clickId('circuits-view-test')
        clickId('test-board-0')
        clickId('test-start')
        return view
    }
    test('board, circuit, tap what is off: tested with the date, and on to the next one', () => {
        const {spy, onStatus} = start()
        expect(document.querySelector('.testcircuit')).toHaveAttribute('data-circuit', 'k1')
        // both points are numbered on the piece of plan; a tap there is the same
        expect(document.querySelectorAll('.planpoint')).toHaveLength(2)
        fireEvent.click(document.querySelectorAll('.planpoint')[0])
        // every tap is in the project at once, and is not a test yet
        expect(spy.project.checks.k1).toEqual({status: 'assumed', off: ['s1']})
        clickId('test-all-off')
        clickId('test-done')
        expect(spy.project.checks.k1).toEqual({status: 'tested', off: ['s1', 's2'], date: today(), by: 'Jan'})
        expect(onStatus).toHaveBeenLastCalledWith(t('testing.saved', {name: 'Keuken'}))
        expect(document.querySelector('.testcircuit')).toHaveAttribute('data-circuit', 'k2')
    })
    test('something that still works keeps the circuit on not tested; tapped again it is undecided', () => {
        const {spy, onStatus} = start()
        mark('s1', 'off')
        mark('s2', 'on')
        expect(byId('test-done')).toBeNull()
        clickId('test-later')
        expect(spy.project.checks.k1).toMatchObject({status: 'assumed', off: ['s1'], on: ['s2']})
        expect(onStatus).toHaveBeenLastCalledWith(t('testing.kept', {name: 'Keuken'}))
        clickId('test-back')
        clickId('test-pick-k1')
        mark('s2', 'on')
        expect(spy.project.checks.k1.on).toBeUndefined()
    })
    test('something else went off: a loose symbol gets this circuit, a new socket is drawn, a point of another circuit moves', () => {
        const {spy} = start()
        clickId('test-something-else')
        fireEvent.click(document.querySelector('[data-candidate="i3"]'))
        expect(byId('test-else')).toBeNull()
        // a lamp behind a switch that is still to be found
        const [lamp] = circuit(spy, 'k1').children.at(-1).children
        expect(lamp.type).toBe('lichtpunt')
        expect(spy.project.sit[0].items[2]).toMatchObject({id: 'i3', node: lamp.id})
        expect(spy.project.checks.k1.off).toEqual([lamp.id])
        clickId('test-something-else')
        typeInto('test-new-name', 'achter de frigo')
        clickId('test-new-add')
        expect(circuit(spy, 'k1').children.at(-1)).toMatchObject({type: 'stopcontact_pekid', label: 'achter de frigo'})
        clickId('test-something-else')
        typeInto('test-else-search', 'oven')
        fireEvent.click(document.querySelector('[data-candidate="o"]'))
        expect(circuit(spy, 'k1').children.map((child) => child.id)).toContain('o')
        expect(circuit(spy, 'k2').children).toEqual([])
        expect(spy.project.checks.k1.off).toHaveLength(3)
    })
    test('a spare breaker: nothing goes off, and that is a test too', () => {
        const {spy} = open(CircuitsPage, house(), {narrow: true, target: {to: 'circuits', view: 'test', page: 0, circuit: 'k3', at: 1}})
        clickId('test-empty')
        expect(spy.project.checks.k3).toEqual({status: 'tested', empty: true, date: today(), by: 'Jan'})
    })
    test('a circuit that was tested is only started again when asked', () => {
        const project = {...house(), checks: {k1: {status: 'tested', date: '2026-12-28', by: 'Jan', off: ['s1', 's2']}}},
            {spy} = open(CircuitsPage, project, {narrow: true, target: {to: 'circuits', view: 'test', circuit: 'k1', at: 1}})
        expect(document.querySelector('.testpoints [data-mark]')).toBeNull()
        fireEvent.click(document.querySelector('.planpoint'))
        expect(spy.project.checks.k1.status).toBe('tested')
        clickId('test-again')
        expect(spy.project.checks.k1).toEqual({status: 'assumed'})
        expect(document.querySelectorAll('.testpoints [data-mark="off"]')).toHaveLength(2)
    })
    test('it goes on where it was after looking at something else, and ends when the list is opened', () => {
        const {unmount} = start()
        unmount()
        const again = open(CircuitsPage, house(), {narrow: true})
        expect(document.querySelector('.testcircuit')).toHaveAttribute('data-circuit', 'k1')
        clickId('test-back')
        clickId('circuits-view-list')
        again.unmount()
        open(CircuitsPage, house(), {narrow: true})
        getById('circuit-k1')
    })
})

describe('the cables', () => {
    const table = () => {
        const view = open(CircuitsPage, house())
        clickId('circuits-view-cables')
        return view
    }
    test('a proposal counts only when it is taken over; many circuits at once', () => {
        const {spy, onStatus} = table()
        expect(getById('cables-cable-k1')).toHaveValue('')
        expect(getById('cables-cable-k1')).toHaveAttribute('placeholder', t('cables.usually', {cable: 'XVB Cca 3G2,5'}))
        clickId('cables-take-k1')
        expect(circuit(spy, 'k1').p.kabel).toBe('XVB Cca 3G2,5')
        expect(circuit(spy, 'k2').p.kabel).toBeUndefined()
        clickId('cables-board-0')
        fireEvent.change(getById('cables-bulk-placement'), {target: {value: 'opwand'}})
        clickId('cables-bulk-apply')
        expect(['k1', 'k2', 'k3'].map((id) => circuit(spy, id).p.plaatsing)).toEqual(['opwand', 'opwand', 'opwand'])
        // the cable stayed as it was
        expect(circuit(spy, 'k2').p.kabel).toBeUndefined()
        expect(onStatus).toHaveBeenLastCalledWith(t('cables.changed.many', {count: 3}))
        expect(byId('cables-bulk')).toBeNull()
        clickId('cables-board-0')
        clickId('cables-bulk-proposals')
        expect(['k1', 'k2', 'k3'].map((id) => circuit(spy, id).p.kabel)).toEqual(['XVB Cca 3G2,5', 'XVB Cca 3G2,5', 'XVB Cca 3G1,5'])
    })
    test('a cable that is too thin says so; a circuit stays in view while it is filled in', () => {
        const {spy} = table()
        clickId('cables-only-missing')
        typeInto('cables-cable-k1', 'XVB Cca 3G1,5')
        fireEvent.keyDown(getById('cables-cable-k1'), {key: 'Enter'})
        expect(document.querySelector('[data-circuit="k1"]')).toHaveTextContent(t('cables.problem.thin', {amp: 20, largest: 16}))
        fireEvent.change(getById('cables-placement-k1'), {target: {value: 'inwand'}})
        expect(circuit(spy, 'k1').p).toMatchObject({kabel: 'XVB Cca 3G1,5', plaatsing: 'inwand'})
        getById('cables-cable-k1')
    })
    test('the type of a differential', () => {
        const {spy} = table()
        expect(getById('diff-delta-d')).toHaveValue('30')
        fireEvent.change(getById('diff-type-d'), {target: {value: 'A'}})
        expect(circuit(spy, 'd')).toMatchObject({p: {diffType: 'A', delta: 30}, info: '40A 30mA type A'})
    })
})

describe('both changed the same thing', () => {
    test('one choice per thing; what is not chosen stays as it is here', () => {
        const base = house(),
            change = (patch) => ({...base, een: [{...base.een[0], tree: JSON.parse(JSON.stringify(base.een[0].tree), (key, value) => (value?.id === 'k1' ? {...value, p: {...value.p, ...patch}} : value))}]}),
            mine = {...change({amp: 16, kabel: 'A'}), name: 'Huis'},
            theirs = {...change({amp: 25, kabel: 'B'}), name: 'Thuis'},
            {conflicts} = mergeProjects(base, mine, theirs),
            onDone = vi.fn()
        render(<MergeDialog question={{base, theirs, conflicts, name: 'Els'}} mine={mine} onDone={onDone} onClose={() => {}} />)
        const things = [...getById('merge-dialog').querySelectorAll('[data-conflict]')]
        expect(things).toHaveLength(2)
        const kitchen = things.find((thing) => thing.dataset.conflict === 'een/k1')
        expect(kitchen).toHaveTextContent('Keuken')
        expect(kitchen.querySelector('[data-side="theirs"]')).toHaveTextContent(t('merge.fields.amp') + ': 25')
        fireEvent.click(kitchen.querySelector('[data-side="theirs"]'))
        clickId('merge-done')
        const choices = onDone.mock.calls[0][0],
            {project} = mergeProjects(base, mine, theirs, choices)
        expect(findNode(project.een[0].tree, 'k1').p).toMatchObject({amp: 25, kabel: 'B'})
        expect(project.name).toBe('Huis')
    })
})

test('the piece of plan holds every point; numbers that would cover each other move apart', () => {
    const crop = cropAround([{x: 20, y: 20}, {x: 60, y: 40}], 1.5)
    expect(crop.width / crop.height).toBeCloseTo(1.5)
    for (const [x, y] of [[20, 20], [60, 40]]) {
        expect(x).toBeGreaterThan(crop.x)
        expect(x).toBeLessThan(crop.x + crop.width)
        expect(y).toBeGreaterThan(crop.y)
        expect(y).toBeLessThan(crop.y + crop.height)
    }
    // all over the house: never more than the sheet
    expect(cropAround([{x: 5, y: 5}, {x: 290, y: 200}], 1.5)).toMatchObject({x: 0, width: 297})
    const [a, b, c] = spread([{x: 10, y: 10}, {x: 10, y: 10}, {x: 40, y: 40}], 6)
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(6)
    expect(c).toEqual({x: 40, y: 40})
})
