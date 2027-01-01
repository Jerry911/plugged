// SPDX-License-Identifier: AGPL-3.0-only
// What the pages of the work say is true: a circuit is not tested unless somebody saw it, and Overzicht and Kringen agree with Controleer.
import {fireEvent} from '@testing-library/react'
import CircuitsPage from '../../../features/circuits/CircuitsPage.jsx'
import OverviewPage from '../../../features/overview/OverviewPage.jsx'
import {t} from '../../../i18n/translate.js'
import {cableProblem, circuitProperties, proposedCable, readBreaker, withCircuitProperties} from '../../../model/cables.js'
import {withTest} from '../../../model/checks.js'
import {circuitRows, ROW_FILTERS} from '../../../model/circuitRows.js'
import {verify} from '../../../model/rules.js'
import {otherCandidates, withMovedPoint, withNewPoint} from '../../../model/testRound.js'
import {findNode} from '../../../model/tree.js'
import {workList} from '../../../model/workList.js'
import {baseProject, clickId, getById, mount as mountComponent, node, typeInto} from '../../utils.jsx'

beforeEach(() => {
    localStorage.clear()
    window.scrollTo = vi.fn()
})

describe('the tests of the circuits', () => {
    const house = () => ({
        ...baseProject(),
        name: 'Woning',
        een: [
            {
                id: 'e1',
                name: 'Kast',
                tree: [
                    node('a', 'aansluiting', [
                        node('b', 'bord', [
                            node('k1', 'kring', [node('s1', 'stopcontact_pekid', [], {label: 'spoelbak'}), node('s2', 'stopcontact_pekid', [], {label: 'kookeiland'})], {label: '', p: {tekst: 'Keuken', amp: 20, polen: 2}}),
                            node('k2', 'kring', [node('o', 'oven', [], {label: 'oven'})], {label: '', p: {tekst: 'Oven', amp: 20, polen: 2}}),
                        ]),
                    ]),
                ],
            },
        ],
        sit: [{id: 'p', name: 'Gelijkvloers', walls: [], items: [{id: 'i1', kind: 'sym', node: 's1', x: 50, y: 50, r: 0, s: 7}, {id: 'i2', kind: 'sym', node: 's2', x: 80, y: 50, r: 0, s: 7}]}],
    })

    test('a point that still worked and went to another circuit is no longer looked at here', () => {
        const onStatus = vi.fn(),
            {spy} = mountComponent(CircuitsPage, house(), {issues: [], onNavigate: vi.fn(), onStatus, onSave: vi.fn(), userName: 'Jan', narrow: true, restricted: false, target: {to: 'circuits', view: 'test', page: 0, circuit: 'k1', at: 1}})

        // Mark s1 off, s2 on, keep and go to k2
        fireEvent.click(document.querySelector('[data-point="s1"] [data-mark="off"]'))
        fireEvent.click(document.querySelector('[data-point="s2"] [data-mark="on"]'))
        clickId('test-later')

        // On k2: discover s2 actually belongs on k2 and move it there
        clickId('test-something-else')
        fireEvent.click(document.querySelector('[data-candidate="s2"]'))

        // Return to k1: s1 is off and s2 is no longer on k1!
        clickId('test-back')
        clickId('test-pick-k1')
        expect(document.querySelector('.problem')).toBeNull()
        // everything that is left was seen going off: only the button that says so makes it tested
        expect(spy.project.checks.k1.status).toBe('assumed')
        clickId('test-done')
        expect(spy.project.checks.k1).toMatchObject({status: 'tested', off: ['s1']})
        expect(onStatus).toHaveBeenLastCalledWith(t('testing.saved', {name: 'Keuken'}))
    })

    test('a tested circuit whose only point is moved away must no longer claim to be tested', () => {
        const tested = withTest(house(), 'k2', {pointIds: ['o'], off: ['o'], date: '2026-12-28', by: 'Jan'}),
            moved = withMovedPoint(tested, 'k1', 'o')
        const rowK2 = circuitRows(moved).find((r) => r.id === 'k2')
        expect(rowK2.points).toEqual([])
        expect(rowK2.status).not.toBe('tested')
    })

    test('withNewPoint must not throw on a circuit without a label property', () => {
        const project = {
            ...baseProject(),
            een: [{id: 'e1', name: 'Kast', tree: [{id: 'b', type: 'bord', label: 'Bord', children: [{id: 'k1', type: 'kring', p: {tekst: 'Keuken'}, children: []}]}]}],
        }
        expect(() => withNewPoint(project, 'k1', 'stopcontact_pekid', 'hoek')).not.toThrow()
    })

    test('otherCandidates must not offer a loose subbord that turns a circuit into a feeder when tapped', () => {
        const project = {
            ...house(),
            sit: [{id: 'p', name: 'Plan', walls: [], items: [{id: 'sub1', kind: 'sym', type: 'subbord', x: 50, y: 50, r: 0, s: 7}]}],
        }
        const candidates = otherCandidates(project, circuitRows(project), 'k1')
        expect(candidates.some((entry) => entry.id === 'sub1')).toBe(false)
    })
})

describe('Overzicht and Kringen next to Controleer', () => {
    const validBase = () => ({
        ...baseProject(),
        footer: {straat: 'A', postcode: '9000', gemeente: 'Gent', eigenaar: 'Jan', tekenaar: 'Jan', stelsel: '230V', rev: 'A', datum: '2026-12-28'},
        een: [
            {
                id: 'e1',
                name: 'Kast',
                tree: [
                    node('a', 'aansluiting', [
                        node('b', 'bord', [
                            node('d', 'diff', [
                                node('k1', 'kring', [node('s1', 'stopcontact_pekid')], {
                                    label: 'A',
                                    info: 'B20 2P XVB Cca 3G2,5',
                                    p: {amp: 20, curve: 'B', polen: 2, kabel: 'XVB Cca 3G2,5', plaatsing: 'inwand', kortsl: 3},
                                }),
                            ], {label: 'Diff 1', p: {amp: 40, polen: 2, delta: 30, diffType: 'A'}, info: '2P 40A 30mA type A'}),
                        ], {p: {geaard: true}}),
                    ], {p: {bescherming: 'differentieel', amp: 40, polen: 2, delta: 300, diffType: 'A', kortsl: 3}}),
                ],
            },
        ],
        sit: [{id: 'p1', name: 'Plan', walls: [], items: [{id: 'i1', kind: 'sym', node: 's1', x: 10, y: 10, r: 0, s: 7}, {id: 'i2', kind: 'sym', node: 'b', x: 20, y: 10, r: 0, s: 7}]}],
    })

    test('OverviewPage must not say earth resistance is "not filled in" when it is 120 Ω (AREI 5.4.1 error)', () => {
        const high120 = {...validBase(), footer: {...validBase().footer, aardingsweerstand: '120'}},
            issues120 = verify(high120)
        expect(issues120.some((issue) => issue.rule === 'measure.earth' && issue.level === 'error')).toBe(true)
        mountComponent(OverviewPage, high120, {issues: issues120, onNavigate: vi.fn(), narrow: false, restricted: false})
        expect(getById('page-overview').textContent).not.toContain('De aardingsweerstand is nog niet ingevuld')
    })

    test('earth resistance 45 Ω without 2x 30mA diffs (AREI 4.2.4.3 b) must be in group "fix", not "last"', () => {
        const high45 = {...validBase(), footer: {...validBase().footer, aardingsweerstand: '45'}},
            jobs45 = workList(high45, circuitRows(high45), verify(high45))
        expect(jobs45.find((job) => job.rule === 'measure.earth').group).toBe('fix')
    })

    test('workList must not hide docs.diffType when missing on aansluiting (main differential) or differential kring', () => {
        const noMainDiffType = validBase()
        noMainDiffType.een[0].tree[0].p.diffType = ''
        const issues = verify(noMainDiffType)
        expect(issues.some((issue) => issue.rule === 'docs.diffType')).toBe(true)
        const jobs = workList(noMainDiffType, circuitRows(noMainDiffType), issues)
        expect(jobs.some((job) => job.kind === 'differentials' || job.rule === 'docs.diffType')).toBe(true)
    })

    test('workList must not hide kring.specs and docs.cableType when cable lacks type or amp is empty', () => {
        const badSpecs = validBase()
        const k1 = findNode(badSpecs.een[0].tree, 'k1')
        k1.p.amp = ''
        k1.p.kabel = '3G2,5'
        k1.info = '2P 3G2,5'
        const issues = verify(badSpecs)
        expect(issues.map((issue) => issue.rule)).toEqual(expect.arrayContaining(['kring.specs', 'docs.cableType']))
        const jobs = workList(badSpecs, circuitRows(badSpecs), issues)
        expect(jobs.some((job) => job.kind === 'cables' || job.rule === 'kring.specs' || job.rule === 'docs.cableType')).toBe(true)
    })

    test('cableProblem must flag section < 1.5 mm² without sockets (AREI 5.2.1.2 table 5.1)', () => {
        const thinLight = validBase()
        const k1 = findNode(thinLight.een[0].tree, 'k1')
        k1.children = [node('s1', 'lichtpunt')]
        k1.p = {amp: 10, curve: 'B', polen: 2, kabel: 'XVB Cca 3G1', plaatsing: 'inwand', kortsl: 3}
        k1.info = 'B10 2P XVB Cca 3G1'
        expect(verify(thinLight).some((issue) => issue.rule === 'kring.section')).toBe(true)
        expect(cableProblem(circuitRows(thinLight)[0])).not.toBeNull()
    })

    test('unprotected circuit (bescherming: "geen") with residual amp must not propose a cable or flag "thin"', () => {
        const unprotected = validBase()
        const k1 = findNode(unprotected.een[0].tree, 'k1')
        k1.children = [node('s1', 'lichtpunt')]
        k1.p = {bescherming: 'geen', amp: 20, curve: 'B', polen: 2, kabel: 'XVB Cca 3G1,5', plaatsing: 'inwand'}
        k1.info = 'B20 2P XVB Cca 3G1,5'
        expect(verify(unprotected).some((issue) => issue.rule === 'kring.cable')).toBe(false)
        const row = circuitRows(unprotected)[0]
        expect({proposed: proposedCable(row), problem: cableProblem(row)}).toEqual({proposed: '', problem: null})
    })

    test('withCircuitProperties must not wipe breaker specs stored only in node.info', () => {
        const legacy = {
            ...baseProject(),
            een: [{id: 'e1', name: 'Kast', tree: [node('b', 'bord', [node('k1', 'kring', [], {label: 'A', info: 'B20 2P'})])]}],
        }
        const updated = withCircuitProperties(legacy, ['k1'], {plaatsing: 'inwand'})
        expect(findNode(updated.een[0].tree, 'k1').info).toContain('B20')
    })

    test('the text of a circuit is read where the properties are missing, and only there', () => {
        expect(circuitProperties({info: 'B16 2P XVB Cca 3G2,5'})).toEqual({curve: 'B', amp: 16, polen: 2, kabel: 'XVB Cca 3G2,5'})
        expect(circuitProperties({info: 'B16 2,5mm²'})).toEqual({curve: 'B', amp: 16, kabel: '2,5mm²'})
        expect(circuitProperties({info: '6 2P XVB 3G1,5', p: {amp: 6, curve: ''}})).toEqual({amp: 6, curve: '', polen: 2, kabel: 'XVB 3G1,5'})
        // emptied by the user: it stays empty
        expect(circuitProperties({info: 'C20 2P XVB', p: {amp: '', curve: 'C', polen: 2, kabel: ''}})).toEqual({amp: '', curve: 'C', polen: 2, kabel: ''})
        expect(['C20', ' b 16 A', '32', 'C?', ''].map(readBreaker)).toEqual([{curve: 'C', amp: 20}, {curve: 'B', amp: 16}, {amp: 32}, null, null])
    })
    test('a breaker that is not known counts as missing, and is filled in right there', () => {
        const project = validBase()
        findNode(project.een[0].tree, 'k1').p.amp = '?'
        expect(circuitRows(project).filter(ROW_FILTERS.noCable).map((row) => row.id)).toEqual(['k1'])
        const {spy} = mountComponent(CircuitsPage, project, {issues: verify(project), onNavigate: vi.fn(), onStatus: vi.fn(), narrow: false, target: {to: 'circuits', view: 'cables', at: 1}})
        typeInto('cables-breaker-k1', 'weet niet')
        fireEvent.blur(getById('cables-breaker-k1'))
        expect(findNode(spy.project.een[0].tree, 'k1').p.amp).toBe('?')
        expect(getById('cables-breaker-k1')).toHaveClass('wrong')
        typeInto('cables-breaker-k1', 'c20')
        fireEvent.blur(getById('cables-breaker-k1'))
        expect(findNode(spy.project.een[0].tree, 'k1')).toMatchObject({p: {amp: 20, curve: 'C'}, info: 'C20 2P XVB Cca 3G2,5'})
        expect(verify(spy.project).some((issue) => issue.rule === 'kring.specs')).toBe(false)
    })
    test('a circuit right behind another one goes on in its cable; one behind a differential on that circuit does not', () => {
        const project = validBase(),
            bare = (id) => node(id, 'kring', [node('x' + id, 'lichtpunt')], {label: '', p: {tekst: id, amp: 16, curve: 'C', polen: 2, plaatsing: 'inwand', kabel: ''}})
        findNode(project.een[0].tree, 'k1').children.push(bare('serie'), node('d2', 'diff', [bare('eigen')]))
        const missing = circuitRows(project).filter(ROW_FILTERS.noCable).map((row) => row.id)
        expect(missing).toEqual(['eigen'])
        // as Controleer says
        const told = verify(project).find((issue) => issue.rule === 'docs.cableType')
        expect(told.msg).toContain('eigen')
        expect(told.msg).not.toContain('serie')
    })
    test('a rule that is switched off gives no job', () => {
        const project = validBase()
        project.footer = {}
        const jobs = (disabled) => workList(project, circuitRows(project), verify(project, {disabled})).map((job) => job.key)
        expect(jobs([])).toContain('footer')
        expect(jobs(['footer'])).not.toContain('footer')
    })
})
