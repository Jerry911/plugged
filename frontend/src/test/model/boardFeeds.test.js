// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Boards on pages of their own that say which sub board of another page they are, and what Controleer makes of it.
import {childrenAcrossPages, elementsBefore, feedChoices, feedOf} from '../../model/boardFeeds.js'
import {verify} from '../../model/rules.js'
import {baseProject, node} from '../utils.jsx'

const circuit = (id, children, p = {}) => node(id, 'kring', children, {label: id, info: 'B20 2P XVB Cca 3G2,5', p: {polen: 2, amp: 20, curve: 'B', kabel: 'XVB Cca 3G2,5', plaatsing: 'inwand', ...p}})
const main = (children) => [node('net', 'aansluiting', [node('b1', 'bord', children, {p: {geaard: true}})], {label: 'Net', p: {teller: true, bescherming: 'differentieel', delta: 300, amp: 40, polen: 4, diffType: 'A', kabel: '4x16'}})]
const sub = (id, children, voeding) => [node(id, 'aansluiting', [node('b' + id, 'bord', children)], {label: 'Van ' + id, p: {bescherming: 'automatisch', amp: 32, polen: 4, ...(voeding ? {voeding} : {})}})]
/** three pages: the main board feeds the board of page 2 (sub board s2), which feeds that of page 3 (s3) behind a differential of 30 mA */
const project = ({linked = true} = {}) => ({
    ...baseProject(),
    een: [
        {id: 'e1', name: 'Garage', tree: main([circuit('F', [node('s2', 'subbord', [], {label: 'Berging'})])])},
        {id: 'e2', name: 'Kast berging', tree: sub('v2', [circuit('A', [node('oven1', 'oven')]), node('d2', 'diff', [circuit('G', [node('s3', 'subbord', [], {label: 'Kantoor'})])], {p: {delta: 30, amp: 40, polen: 2, diffType: 'A'}})], linked && 's2')},
        {id: 'e3', name: 'Kast kantoor', tree: sub('v3', [circuit('B', [node('st', 'stopcontact_pekid')])], linked && 's3')},
    ],
    sit: [{id: 's1', name: 'Plan', walls: [], items: []}],
})
const rulesOf = (doc, ...rules) => verify(doc).filter((issue) => rules.includes(issue.rule)).map((issue) => [issue.rule, issue.nodeId])

test('what lies in front of a page, through the pages between', () => {
    const doc = project()
    expect(elementsBefore(doc, doc.een[0])).toEqual([])
    expect(elementsBefore(doc, doc.een[2]).map((element) => element.id)).toEqual(['net', 'b1', 'F', 's2', 'v2', 'bv2', 'd2', 'G', 's3'])
    expect(feedOf(doc, doc.een[1])).toMatchObject({page: {id: 'e1'}, board: {id: 's2'}})
    expect(childrenAcrossPages(doc)(doc.een[0].tree[0].children[0].children[0].children[0]).map((child) => child.id)).toEqual(['v2'])
})
test('a link to an element that is gone, or a circle of pages, is no link', () => {
    const doc = project()
    doc.een[1].tree[0].p.voeding = 'weg'
    expect(feedOf(doc, doc.een[1])).toBeNull()
    const circle = project()
    circle.een[0].tree[0].p.voeding = 's3'
    expect(elementsBefore(circle, circle.een[0]).length).toBeGreaterThan(0)
    expect(() => verify(circle)).not.toThrow()
})
test('the boards to choose from: not the ones behind the page itself, nor the one of another page', () => {
    const doc = project({linked: false})
    expect(feedChoices(doc, doc.een[1])).toEqual([{id: 's2', name: 'Berging', page: 'Garage'}])
    expect(feedChoices(doc, doc.een[2]).map((choice) => choice.id)).toEqual(['s2', 's3'])
    const linked = project()
    // page 1 feeds the others: nothing is left for it, and page 3 only has its own
    expect(feedChoices(linked, linked.een[0])).toEqual([])
    expect(feedChoices(linked, linked.een[2]).map((choice) => choice.id)).toEqual(['s3'])
})
test('Controleer looks past the page: the differentials of the board that feeds it count', () => {
    // without the links both boards seem to have no differential in front of them, and the message says what may be missing
    const apart = project({linked: false})
    expect(rulesOf(apart, 'main.diff', 'kring.noDiff')).toEqual([
        ['main.diff', 'v2'],
        ['kring.noDiff', 'A'],
        ['main.diff', 'v3'],
        ['kring.noDiff', 'B'],
    ])
    expect(verify(apart).find((issue) => issue.rule === 'main.diff').msg).toContain('Gevoed door')
    expect(rulesOf(project(), 'main.diff', 'kring.noDiff', 'kring.sensitive')).toEqual([])
})
test('a socket behind only the 300 mA of another page is reported as such', () => {
    const doc = project()
    doc.een[2].tree[0].p.voeding = 's2'
    delete doc.een[1].tree[0].p.voeding
    expect(rulesOf(doc, 'kring.sensitive')).toEqual([['kring.sensitive', 'B']])
})
test('the circuits on the page of a sub board count for the differential in front of it', () => {
    const doc = project()
    doc.een[2].tree[0].children[0].children = Array.from({length: 9}, (_, index) => circuit('H' + index, [node('p' + index, 'stopcontact_pekid')]))
    expect(rulesOf(doc, 'diff.circuits')).toEqual([['diff.circuits', 'd2']])
})
test('many circuits without specs are one message, a few are a message each', () => {
    const doc = project(),
        bare = (count) => Array.from({length: count}, (_, index) => node('N' + index, 'kring', [node('q' + index, 'oven')], {label: 'N' + index, info: ''}))
    doc.een[1].tree[0].children[0].children.push(...bare(5))
    expect(rulesOf(doc, 'kring.specs')).toHaveLength(5)
    doc.een[1].tree[0].children[0].children.push(...bare(9).slice(5))
    expect(rulesOf(doc, 'kring.specs')).toEqual([['kring.specs', 'N0']])
    expect(verify(doc).find((issue) => issue.rule === 'kring.specs').msg).toContain('9 kringen: N0, N1')
})
test('a circuit without a letter goes by its text', () => {
    const doc = project()
    Object.assign(doc.een[0].tree[0].children[0].children[0], {label: '', p: {...doc.een[0].tree[0].children[0].children[0].p, tekst: 'Naar berging'}})
    expect(verify(doc).find((issue) => issue.rule === 'docs.letter').msg).toContain('Naar berging')
})
