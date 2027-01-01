// SPDX-License-Identifier: AGPL-3.0-only
import {applyLetters, boardLabels, labelsCsv, proposeLetters} from '../../model/letters.js'
import {baseProject, node} from '../utils.jsx'

const board = (id, circuits) => [node('a' + id, 'aansluiting', [node('b' + id, 'bord', circuits)])]
const circuit = (id, label, tekst = '', p = {}, children = []) =>
    node(id, 'kring', children, {label, p: {polen: 2, amp: 16, curve: 'B', kabel: 'XVB Cca 3G2,5', tekst, ...p}})

describe('proposeLetters', () => {
    test('proposes A, B, C... in board order, keeping existing letters and skipping none silently', () => {
        const project = {
            ...baseProject(),
            een: [
                {
                    id: 'e1',
                    name: 'Kast garage',
                    tree: board('1', [circuit('k1', '', 'Oven', {amp: 20}), circuit('k2', '', 'Kookplaat', {amp: 32}), circuit('k3', '', 'Vaak')]),
                },
                {
                    id: 'e2',
                    name: 'Kast berging',
                    tree: board('2', [circuit('k4', 'B', 'Wasplaats'), circuit('k5', 'D', 'Droogkast'), circuit('k6', '', 'Diepvries')]),
                },
            ],
        }
        const proposal = proposeLetters(project)
        expect(proposal.total).toBe(6)
        expect(proposal.assignedCount).toBe(4)
        expect(proposal.keptCount).toBe(2)
        // B and D already exist on Kast berging: they stay untouched and are skipped in alphabetical order
        expect(proposal.entries.map((entry) => [entry.nodeId, entry.action, entry.proposed])).toEqual([
            ['k1', 'assign', 'A'],
            ['k2', 'assign', 'C'],
            ['k3', 'assign', 'E'],
            ['k4', 'keep', 'B'],
            ['k5', 'keep', 'D'],
            ['k6', 'assign', 'F'],
        ])
        expect(proposal.changes.map((change) => [change.nodeId, change.proposed])).toEqual([
            ['k1', 'A'],
            ['k2', 'C'],
            ['k3', 'E'],
            ['k6', 'F'],
        ])
        expect(proposal.skippedLetters.map((entry) => entry.letter)).toEqual(['B', 'D'])
        expect(proposal.skippedLetters[0].usedBy[0]).toMatchObject({nodeId: 'k4', pageName: 'Kast berging'})
        expect(proposal.duplicates).toEqual([])
        // never mutates the input project
        expect(project.een[0].tree[0].children[0].children[0].label).toBe('')
    })

    test('continues smoothly past Z into AA, AB... without duplicates, including circuits behind differentials and subboards', () => {
        const circuits = Array.from({length: 28}, (_, i) => circuit('k' + i, '', 'Kring ' + i))
        const project = {
            ...baseProject(),
            een: [
                {
                    id: 'e1',
                    name: 'Hoofdkast',
                    tree: board('1', [
                        node('d1', 'diff', circuits.slice(0, 15), {p: {delta: 30, amp: 40, polen: 2}}),
                        ...circuits.slice(15, 26),
                        circuit('feed', '', 'Onderbord', {}, [node('sb', 'subbord', circuits.slice(26), {label: 'Tuinhuis'})]),
                    ]),
                },
            ],
        }
        const proposal = proposeLetters(project)
        expect(proposal.total).toBe(29)
        const letters = proposal.entries.map((entry) => entry.proposed)
        expect(new Set(letters).size).toBe(29)
        expect(letters[0]).toBe('A')
        expect(letters[25]).toBe('Z')
        expect(letters[26]).toBe('AA')
        expect(letters[27]).toBe('AB')
        expect(letters[28]).toBe('AC')
    })

    test('detects pre-existing duplicates and non-capital labels without overwriting them', () => {
        const project = {
            ...baseProject(),
            een: [
                {
                    id: 'e1',
                    name: 'Kast 1',
                    tree: board('1', [circuit('k1', 'A', 'Eerste'), circuit('k2', 'a', 'Tweede'), circuit('k3', '1', 'Cijfer'), circuit('k4', '', 'Nieuw')]),
                },
            ],
        }
        const proposal = proposeLetters(project)
        expect(proposal.duplicates).toHaveLength(1)
        expect(proposal.duplicates[0].letter).toBe('A')
        expect(proposal.duplicates[0].circuits.map((c) => c.nodeId)).toEqual(['k1', 'k2'])
        expect(proposal.entries.find((e) => e.nodeId === 'k1')).toMatchObject({action: 'keep', proposed: 'A', duplicate: true, invalid: false})
        expect(proposal.entries.find((e) => e.nodeId === 'k2')).toMatchObject({action: 'keep', proposed: 'a', duplicate: true, invalid: true})
        expect(proposal.entries.find((e) => e.nodeId === 'k3')).toMatchObject({action: 'keep', proposed: '1', duplicate: false, invalid: true})
        expect(proposal.entries.find((e) => e.nodeId === 'k4')).toMatchObject({action: 'assign', proposed: 'B'})
    })

    test('handles empty projects cleanly', () => {
        const proposal = proposeLetters(baseProject())
        expect(proposal).toMatchObject({total: 0, assignedCount: 0, keptCount: 0, changes: [], entries: [], boards: [], skippedLetters: [], duplicates: []})
    })
})

describe('applyLetters', () => {
    test('returns a brand new project with all proposed letters applied in one step without mutating the original', () => {
        const original = {
            ...baseProject(),
            een: [
                {id: 'e1', name: 'Kast 1', tree: board('1', [circuit('k1', '', 'Living'), circuit('k2', 'C', 'Keuken')])},
                {id: 'e2', name: 'Kast 2', tree: board('2', [circuit('k3', '', 'Garage')])},
            ],
        }
        const snapshot = JSON.stringify(original),
            proposal = proposeLetters(original),
            updated = applyLetters(original, proposal)

        expect(updated).not.toBe(original)
        expect(JSON.stringify(original)).toBe(snapshot)
        expect(updated.een[0].tree[0].children[0].children.map((c) => c.label)).toEqual(['A', 'C'])
        expect(updated.een[1].tree[0].children[0].children.map((c) => c.label)).toEqual(['B'])
        // Applying again is a no-op returning the same reference
        const second = proposeLetters(updated)
        expect(second.assignedCount).toBe(0)
        expect(applyLetters(updated, second)).toBe(updated)
    })
})

describe('boardLabels and labelsCsv', () => {
    test('builds sticker labels per board with letter, name, amps and room from the situatieschema', () => {
        const project = {
            ...baseProject(),
            een: [
                {
                    id: 'e1',
                    name: 'Hoofdkast',
                    tree: board('1', [
                        circuit('k1', 'A', 'Stopcontacten', {amp: 20}, [node('s1', 'stopcontact')]),
                        circuit('k2', 'B', '', {amp: 16, bescherming: 'differentieel', delta: 30}, [node('ov', 'oven', [], {label: 'Stoomoven'})]),
                        circuit('k3', '', 'Reserve', {bescherming: 'geen', amp: ''}),
                    ]),
                },
                {id: 'e2', name: 'Leeg blad', tree: board('2', [])},
            ],
            sit: [
                {
                    id: 'p1',
                    name: 'Gelijkvloers',
                    walls: [
                        {id: 'w1', x1: 10, y1: 10, x2: 110, y2: 10},
                        {id: 'w2', x1: 110, y1: 10, x2: 110, y2: 110},
                        {id: 'w3', x1: 110, y1: 110, x2: 10, y2: 110},
                        {id: 'w4', x1: 10, y1: 110, x2: 10, y2: 10},
                    ],
                    items: [
                        {id: 't1', kind: 'text', txt: 'Keuken', x: 40, y: 40, s: 5},
                        {id: 'i1', kind: 'sym', node: 's1', x: 60, y: 60, r: 0, s: 7},
                    ],
                },
            ],
        }
        const boards = boardLabels(project)
        expect(boards).toHaveLength(1)
        expect(boards[0].kast).toBe('Hoofdkast')
        expect(boards[0].labels).toEqual([
            {nodeId: 'k1', letter: 'A', naam: 'Stopcontacten', ampère: '20 A', plaats: 'Keuken'},
            {nodeId: 'k2', letter: 'B', naam: 'Stoomoven', ampère: '16 A · 30 mA', plaats: ''},
            {nodeId: 'k3', letter: '', naam: 'Reserve', ampère: '', plaats: ''},
        ])

        const csv = labelsCsv(project)
        expect(csv.startsWith('\uFEFF')).toBe(true)
        expect(csv).toContain('Kast;Letter;Naam;Ampère;Plaats\r\n')
        expect(csv).toContain('Hoofdkast;A;Stopcontacten;20 A;Keuken\r\n')
        expect(csv).toContain('Hoofdkast;B;Stoomoven;16 A · 30 mA;\r\n')
    })

    test('escapes semicolons, quotes and newlines properly in CSV', () => {
        const csv = labelsCsv(
            [{kast: 'Kast "A";1', labels: [{letter: 'A', naam: 'Licht; hal', ampère: '16 A', plaats: 'Hal\nTrap'}]}],
            ['Board', 'Letter', 'Name', 'Amps', 'Room'],
        )
        expect(csv).toBe('\uFEFFBoard;Letter;Name;Amps;Room\r\n"Kast ""A"";1";A;"Licht; hal";16 A;"Hal\nTrap"\r\n')
    })
})
