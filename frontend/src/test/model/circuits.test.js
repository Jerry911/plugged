// SPDX-License-Identifier: AGPL-3.0-only
// The circuits of an existing house as a list to work through: what is tested, the cables, and the jobs that are left.
import {checkOf, withCheck, withoutGoneChecks, withTest} from '../../model/checks.js'
import {circuitRows, matchesRow, nextToTest, pointsOf, ROW_FILTERS, testProgress} from '../../model/circuitRows.js'
import {cableProblem, differentialRows, proposedCable, withCircuitProperties, withDifferential} from '../../model/cables.js'
import {jobsOf, nextJobs, readiness, workList} from '../../model/workList.js'
import {verify} from '../../model/rules.js'
import {findNode} from '../../model/tree.js'
import {baseProject, node} from '../utils.jsx'

const sym = (id, x, extra) => ({id, kind: 'sym', x, y: 50, r: 0, s: 7, ...extra})
const box = [[0, 0, 100, 0], [100, 0, 100, 100], [100, 100, 0, 100], [0, 100, 0, 0]].map(([x1, y1, x2, y2], index) => ({id: 'w' + index, x1, y1, x2, y2}))
const house = () => ({
    ...baseProject(),
    een: [
        {
            id: 'e1',
            name: 'Kast garage',
            tree: [
                node('a', 'aansluiting', [
                    node('b', 'bord', [
                        node('k0', 'kring', [node('sb', 'subbord')], {p: {tekst: 'Naar berging', amp: 32, polen: 4}}),
                        node('d', 'diff', [
                            node('k1', 'kring', [node('s1', 'stopcontact', [node('f', 'koelkast', [], {label: 'frigo'})]), node('s2', 'stopcontact')], {p: {tekst: 'Keuken', amp: 20, polen: 2}}),
                            node('k2', 'kring', [node('r', 'relais', [node('l1', 'lichtpunt', [], {p: {aantal: 4}})], {label: 'VR1 A'})], {p: {tekst: 'Licht', amp: 16, polen: 2, kabel: 'XVB Cca 3G1,5', plaatsing: 'inwand'}}),
                        ], {info: '2P 40A 30mA'}),
                    ]),
                ]),
            ],
        },
        {id: 'e2', name: 'Kast berging', tree: [node('a2', 'aansluiting', [node('b2', 'bord', [node('k3', 'kring', [node('v', 'vrij')], {p: {tekst: 'Zonder label', amp: 16, polen: 2}}), node('k4', 'kring', [node('o', 'kookplaat', [], {label: 'plaat ?'})], {p: {tekst: 'Kookplaat', amp: 32, polen: 4}})])])]},
    ],
    sit: [{id: 'p', name: 'Gelijkvloers', walls: box, items: [{id: 't', kind: 'text', txt: 'Keuken', x: 40, y: 50, s: 4}, sym('i1', 20, {node: 's1'}), sym('i2', 60, {node: 'l1'}), sym('i3', 80, {type: 'lichtpunt', mark: '?'})]}],
})
const row = (project, id) => circuitRows(project).find((candidate) => candidate.id === id)

test('what goes off with a breaker: sockets with what is plugged in, lamps with what switches them; not the relay', () => {
    const project = house(),
        points = pointsOf(project, findNode(project.een[0].tree, 'k1'))
    expect(points.map((point) => [point.id, point.kind, point.plugged])).toEqual([['s1', 'socket', ['frigo']], ['s2', 'socket', []]])
    expect(pointsOf(project, findNode(project.een[0].tree, 'k2'))).toMatchObject([{id: 'l1', kind: 'light', controlledBy: 'VR1 A', count: 4}])
    expect(pointsOf(project, findNode(project.een[1].tree, 'k3'))).toEqual([])
})
test('the list: board, rooms, differential, and only what was tested counts as tested', () => {
    const rows = circuitRows(house())
    expect(rows.map((entry) => [entry.id, entry.board, entry.feeder, entry.status])).toEqual([
        ['k0', 'Kast garage', true, 'assumed'],
        ['k1', 'Kast garage', false, 'assumed'],
        ['k2', 'Kast garage', false, 'assumed'],
        ['k3', 'Kast berging', false, 'unknown'],
        ['k4', 'Kast berging', false, 'assumed'],
    ])
    expect(rows[1]).toMatchObject({title: 'k1 · Keuken', rooms: ['Keuken'], placed: 1, cable: ''})
    expect(rows[1].group.id).toBe('d')
    expect(rows[4]).toMatchObject({group: null, poles: 4})
    // a circuit that only feeds another board is not to be tested
    expect(testProgress(rows)).toEqual({tested: 0, assumed: 3, unknown: 1, total: 4})
    expect(rows.filter((entry) => matchesRow(entry, 'keuken frigo')).map((entry) => entry.id)).toEqual(['k1'])
})
test('a test: everything went off is tested, with the date; something that stayed on, or was not looked at, is not', () => {
    const project = house(),
        done = {pointIds: ['s1', 's2'], date: '2026-12-28', by: 'Jan'}
    const tested = withTest(project, 'k1', {...done, off: ['s1', 's2'], texts: {sure: ' gezien '}})
    expect(row(tested, 'k1')).toMatchObject({status: 'tested', date: '2026-12-28', by: 'Jan', added: 0, stayedOn: 0})
    expect(checkOf(tested, 'k1').sure).toBe('gezien')
    expect(row(withTest(project, 'k1', {...done, off: ['s1']}), 'k1').status).toBe('assumed')
    expect(row(withTest(project, 'k1', {...done, off: ['s1'], on: ['s2']}), 'k1')).toMatchObject({status: 'assumed', stayedOn: 1})
    // a spare breaker: nothing hangs on it
    expect(row(withTest(project, 'k3', {pointIds: [], empty: true, date: '2026-12-28'}), 'k3').status).toBe('tested')
    // told by the user, without a list
    expect(row(withCheck(project, 'k1', {status: 'tested', date: '2026-12-28'}), 'k1')).toMatchObject({status: 'tested', added: 0})
})
test('a socket drawn after the test is counted; more new than seen is no longer tested', () => {
    let project = withTest(house(), 'k1', {pointIds: ['s1', 's2'], off: ['s1', 's2'], date: '2026-12-28'})
    const add = (id) => (project = {...project, een: [{...project.een[0], tree: JSON.parse(JSON.stringify(project.een[0].tree).replace('{"id":"s2"', '{"id":"' + id + '","type":"stopcontact","label":"","info":"","children":[]},{"id":"s2"'))}, project.een[1]]})
    add('n1')
    expect(row(project, 'k1')).toMatchObject({status: 'tested', added: 1})
    add('n2')
    add('n3')
    expect(row(project, 'k1')).toMatchObject({status: 'assumed', added: 3})
})
test('an emptied note leaves nothing behind, and the checks of a circuit that is gone go', () => {
    const project = withCheck(house(), 'k1', {ask: 'wat nog?'})
    expect(withCheck(project, 'k1', {ask: ''}).checks).toEqual({})
    expect(withoutGoneChecks(project)).toBe(project)
    expect(withoutGoneChecks(withCheck(project, 'weg', {ask: 'x'})).checks).toEqual({k1: {ask: 'wat nog?'}})
})
test('the next circuit to test: on on the same board, then the others', () => {
    let project = withCheck(house(), 'k2', {status: 'tested'})
    expect(nextToTest(circuitRows(project), 'k1').id).toBe('k3')
    expect(nextToTest(circuitRows(house()), 'k1').id).toBe('k2')
    for (const id of ['k1', 'k3', 'k4']) project = withCheck(project, id, {status: 'tested'})
    expect(nextToTest(circuitRows(project), 'k1')).toBeNull()
})
test('a cable goes with the breaker, the sockets and the poles; nothing without a rating', () => {
    const rows = circuitRows(house())
    expect(rows.map(proposedCable)).toEqual(['XVB Cca 5G6', 'XVB Cca 3G2,5', 'XVB Cca 3G1,5', 'XVB Cca 3G1,5', 'XVB Cca 5G6'])
    expect(proposedCable({amp: '?', points: [], poles: 2})).toBe('')
    expect(proposedCable({amp: 16, points: [{kind: 'socket'}], poles: 2})).toBe('XVB Cca 3G2,5')
    expect(cableProblem(rows[1], 'XVB Cca 3G1,5')).toBe('thin')
    expect(cableProblem({...rows[1], amp: 16}, 'XVB Cca 3G1,5')).toBe('sockets')
    expect(cableProblem(rows[1], 'XVB Cca 3G2,5')).toBeNull()
    expect(cableProblem(rows[1], '')).toBeNull()
})
test('the same cable on several circuits at once, with the text on the schema; the rest is untouched', () => {
    const project = house(),
        next = withCircuitProperties(project, ['k1', 'k4'], (id) => ({kabel: id === 'k4' ? 'XVB Cca 5G6' : 'XVB Cca 3G2,5', plaatsing: 'inwand'}))
    expect(findNode(next.een[0].tree, 'k1')).toMatchObject({p: {tekst: 'Keuken', kabel: 'XVB Cca 3G2,5', plaatsing: 'inwand'}, info: '20 2P XVB Cca 3G2,5'})
    expect(findNode(next.een[1].tree, 'k4').p.kabel).toBe('XVB Cca 5G6')
    expect(findNode(next.een[0].tree, 'k2')).toBe(findNode(project.een[0].tree, 'k2'))
    expect(findNode(project.een[0].tree, 'k1').p.kabel).toBeUndefined()
    // the differential keeps what its text said
    expect(differentialRows(project)).toMatchObject([{id: 'd', delta: 30, amp: 40, diffType: '', circuits: 2}])
    expect(findNode(withDifferential(project, 'd', {diffType: 'A'}).een[0].tree, 'd').info).toBe('2P 40A 30mA type A')
})
test('the work that is left: per board, in the group where it is done, without saying the same twice', () => {
    const project = withCheck(withCheck(house(), 'k1', {ask: 'Welke gaan uit?'}), 'k4', {fix: '30 mA plaatsen'}),
        rows = circuitRows(project),
        jobs = workList(project, rows, verify(project)),
        kinds = (group) => jobsOf(jobs, group).map((job) => job.key)
    expect(kinds('look')).toEqual(['test:0', 'test:1', 'ask', 'questions', 'loose'])
    expect(jobs.find((job) => job.key === 'test:0')).toMatchObject({count: 2, board: 'Kast garage', circuits: ['k1', 'k2'], action: {to: 'circuits', view: 'test', page: 0}})
    expect(kinds('fix')).toContain('fixes')
    expect(jobs.find((job) => job.key === 'cables').count).toBe(4)
    expect(jobs.find((job) => job.key === 'differentials').count).toBe(1)
    expect(kinds('last')).toEqual(expect.arrayContaining(['letters', 'footer']))
    // what has a job of its own is not listed as a remark as well
    expect(jobs.filter((job) => job.kind === 'rule').map((job) => job.rule)).not.toEqual(expect.arrayContaining(['footer']))
    expect(new Set(jobs.map((job) => job.key)).size).toBe(jobs.length)
    // every job leads somewhere
    jobs.forEach((job) => expect(job.action.to).toBeTruthy())
    expect(ROW_FILTERS.toFix(rows.find((entry) => entry.id === 'k4'))).toBe(true)
})
test('what to go on with: the board that was begun, and the cables at the desk', () => {
    const project = withCheck(house(), 'k4', {status: 'tested'}),
        rows = circuitRows(project),
        issues = verify(project),
        jobs = workList(project, rows, issues)
    expect(nextJobs(jobs, rows).house.key).toBe('test:1')
    expect(nextJobs(jobs, rows).desk).toBeTruthy()
    expect(readiness(rows, issues)).toMatchObject({tested: 1, total: 4})
    expect(nextJobs([], [])).toEqual({house: null, desk: null})
})
