// SPDX-License-Identifier: AGPL-3.0-only
import {isSound, mergeProjects, same} from '../../model/merge.js'
import {findNode, flatten, removeNode, updateNode} from '../../model/tree.js'
import {baseProject, node} from '../utils.jsx'

const sym = (id, extra) => ({id, kind: 'sym', x: 50, y: 50, r: 0, s: 7, ...extra})
const start = () => ({
    ...baseProject(),
    name: 'Woning',
    footer: {rev: '0.1'},
    hidden: ['s2'],
    checks: {k1: {status: 'assumed'}},
    een: [
        {id: 'e1', name: 'Kast', tree: [node('b', 'bord', [node('d', 'diff'), node('k1', 'kring', [node('s1', 'stopcontact'), node('s2', 'stopcontact')], {label: 'A', p: {amp: 20}}), node('k2', 'kring', [node('o', 'oven')], {label: 'B'})])]},
        {id: 'e2', name: 'Zolder', tree: [node('k9', 'kring', [], {label: 'Z'})]},
    ],
    sit: [{id: 'p1', name: 'Gelijkvloers', walls: [{id: 'w1', x1: 0, y1: 0, x2: 9, y2: 0}], items: [sym('i1', {node: 's1'}), sym('i2', {node: 'o'}), sym('i3', {type: 'lichtpunt', mark: '?'})]}],
})
const edit = (project, id, change, page = 0) => ({...project, een: project.een.map((sheet, index) => (index === page ? {...sheet, tree: updateNode(sheet.tree, id, change)} : sheet))})
const withP = (patch) => (element) => ({...element, p: {...element.p, ...patch}})
const items = (project, change) => ({...project, sit: project.sit.map((page) => ({...page, items: change(page.items)}))})
const tree = (project) => project.een.map((page) => page.tree)
const shape = (nodes) => nodes.map((element) => (element.children.length ? [element.id, shape(element.children)] : element.id))

test('changes in different places come together, without a question', () => {
    const base = start(),
        mine = {...edit(base, 'k1', withP({kabel: 'XVB Cca 3G2,5'})), checks: {k1: {status: 'tested', off: ['s1', 's2']}}},
        theirs = {...items(edit(base, 'k2', withP({plaatsing: 'inwand'})), (list) => list.map((item) => (item.id === 'i2' ? {...item, x: 99} : item))), footer: {rev: '0.1', straat: 'Dorp 1'}},
        {project, conflicts} = mergeProjects(base, mine, theirs)
    expect(conflicts).toEqual([])
    expect(findNode(project.een[0].tree, 'k1').p).toEqual({amp: 20, kabel: 'XVB Cca 3G2,5'})
    expect(findNode(project.een[0].tree, 'k2').p).toEqual({plaatsing: 'inwand'})
    expect(project.sit[0].items[1].x).toBe(99)
    expect(project.footer).toEqual({rev: '0.1', straat: 'Dorp 1'})
    expect(project.checks.k1.status).toBe('tested')
    expect(isSound(project, mine, theirs)).toBe(true)
})
test('one side changed nothing: the other side as it is; the same change twice is no conflict', () => {
    const base = start(),
        mine = edit(base, 'k1', withP({amp: 16}))
    expect(same(mergeProjects(base, mine, base).project, mine)).toBe(true)
    expect(same(mergeProjects(base, base, mine).project, mine)).toBe(true)
    expect(mergeProjects(base, mine, JSON.parse(JSON.stringify(mine)))).toEqual({project: mine, conflicts: []})
})
test('two different values for the same thing: mine, until the other one is chosen', () => {
    const base = start(),
        mine = edit(base, 'k1', withP({amp: 16})),
        theirs = edit(base, 'k1', withP({amp: 25})),
        {project, conflicts} = mergeProjects(base, mine, theirs)
    expect(conflicts).toEqual([{key: 'een/k1/p/amp', path: ['een', 'k1', 'p', 'amp'], mine: 16, theirs: 25}])
    expect(findNode(project.een[0].tree, 'k1').p.amp).toBe(16)
    expect(findNode(mergeProjects(base, mine, theirs, {'een/k1/p/amp': 'theirs'}).project.een[0].tree, 'k1').p.amp).toBe(25)
})
test('a circuit moved by one and changed by the other is moved and changed, once', () => {
    const base = start(),
        circuit = findNode(base.een[0].tree, 'k1'),
        // behind the differential
        mine = {...base, een: [{...base.een[0], tree: updateNode(removeNode(base.een[0].tree, 'k1'), 'd', (element) => ({...element, children: [circuit]}))}, base.een[1]]},
        theirs = edit(base, 'k1', (element) => ({...withP({kabel: 'XVB'})(element), children: [...element.children, node('s3', 'stopcontact')]})),
        {project, conflicts} = mergeProjects(base, mine, theirs)
    expect(conflicts).toEqual([])
    expect(shape(project.een[0].tree)).toEqual([['b', [['d', [['k1', ['s1', 's2', 's3']]]], ['k2', ['o']]]]])
    expect(findNode(project.een[0].tree, 'k1').p.kabel).toBe('XVB')
})
test('elements added by both at the same place are both there, in the order of each', () => {
    const base = start(),
        added = (id) => (element) => ({...element, children: [element.children[0], node(id, 'stopcontact'), element.children[1]]}),
        {project, conflicts} = mergeProjects(base, edit(base, 'k1', added('m')), edit(base, 'k1', added('t')))
    expect(conflicts).toEqual([])
    expect(findNode(project.een[0].tree, 'k1').children.map((child) => child.id).sort()).toEqual(['m', 's1', 's2', 't'])
    expect(findNode(project.een[0].tree, 'k1').children.at(-1).id).toBe('s2')
})
test('taken away by one: gone, also on the plan; changed by the other in the meantime: a question', () => {
    const base = start(),
        mine = {...base, een: [{...base.een[0], tree: removeNode(base.een[0].tree, 'k2')}, base.een[1]]}
    const quiet = mergeProjects(base, mine, {...base, name: 'Huis'})
    expect(findNode(quiet.project.een[0].tree, 'k2')).toBeFalsy()
    expect(quiet.project.name).toBe('Huis')
    // the symbol of the oven stays on the plan, loose
    expect(quiet.project.sit[0].items[1]).toMatchObject({id: 'i2', type: 'oven'})
    expect(quiet.project.sit[0].items[1].node).toBeUndefined()
    const theirs = edit(base, 'k2', withP({amp: 25})),
        asked = mergeProjects(base, mine, theirs)
    expect(asked.conflicts.map((conflict) => conflict.key)).toEqual(['een/k2'])
    expect(findNode(asked.project.een[0].tree, 'k2')).toBeFalsy()
    // the other one: the circuit with everything that hung under it
    const chosen = mergeProjects(base, mine, theirs, {'een/k2': 'theirs'}).project
    expect(shape([findNode(chosen.een[0].tree, 'k2')])).toEqual([['k2', ['o']]])
})
test('a circuit added to a page that the other one removed keeps that page', () => {
    const base = start(),
        mine = {...base, een: [base.een[0]]},
        theirs = edit(base, 'k9', (element) => ({...element, children: [node('new', 'stopcontact')]}), 1),
        {project} = mergeProjects(base, mine, theirs)
    expect(shape(project.een[1].tree)).toEqual([['k9', ['new']]])
    expect(isSound(project, mine, theirs)).toBe(true)
})
test('lists of ids are sets; the order of the sheets follows who changed it', () => {
    const base = start(),
        mine = {...base, hidden: ['s2', 'o'], een: [base.een[1], base.een[0]]},
        theirs = {...base, hidden: ['s1'], een: [...base.een, {id: 'e3', name: 'Tuin', tree: []}]},
        {project, conflicts} = mergeProjects(base, mine, theirs)
    expect(conflicts).toEqual([])
    expect([...project.hidden].sort()).toEqual(['o', 's1'])
    expect(project.een.map((page) => page.id)).toEqual(['e2', 'e3', 'e1'])
})
test('two moves that would hang two circuits under each other do not lose them', () => {
    const base = start(),
        move = (id, under) => {
            const moved = findNode(base.een[0].tree, id)
            return {...base, een: [{...base.een[0], tree: updateNode(removeNode(base.een[0].tree, id), under, (element) => ({...element, children: [...element.children, moved]}))}, base.een[1]]}
        },
        mine = move('k1', 'k2'),
        theirs = move('k2', 'k1'),
        {project} = mergeProjects(base, mine, theirs)
    expect(isSound(project, mine, theirs)).toBe(true)
})
test('the copy of the own symbols that goes along with a save is no reason to ask anything', () => {
    const base = {...start(), symbols: [{k: 'custom:a', name: 'A'}]},
        mine = {...edit(base, 'k1', withP({amp: 16})), symbols: [{k: 'custom:a', name: 'A'}, {k: 'custom:b', name: 'B'}]},
        theirs = {...edit(base, 'k2', withP({amp: 25})), symbols: [{k: 'custom:c', name: 'C'}]}
    expect(mergeProjects(base, mine, theirs).conflicts).toEqual([])
})
test('whatever two people do, nothing is there twice and nothing gets lost that both still have', () => {
    // a small random generator with a seed: the same runs every time
    let seed = 7
    const random = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n
    const scramble = (project, who) => {
        let next = project
        for (let step = 0; step < 6; step++) {
            const page = random(next.een.length),
                ids = flatten(next.een[page].tree).map((element) => element.id),
                pick = ids[random(ids.length)],
                set = (sheetTree) => (next = {...next, een: next.een.map((sheet, index) => (index === page ? {...sheet, tree: sheetTree} : sheet))}),
                sheetTree = next.een[page].tree
            if (!pick) continue
            const action = random(5),
                target = ids[random(ids.length)],
                subject = findNode(sheetTree, pick)
            if (action === 0) set(updateNode(sheetTree, pick, withP({['v' + random(3)]: who + step})))
            else if (action === 1) set(updateNode(sheetTree, pick, (element) => ({...element, children: [...element.children, node(who + step + random(1e6), 'stopcontact')]})))
            else if (action === 2 && pick !== 'b') set(removeNode(sheetTree, pick))
            else if (action === 3 && !flatten([subject]).some((element) => element.id === target)) set(updateNode(removeNode(sheetTree, pick), target, (element) => ({...element, children: [subject, ...element.children]})))
            else next = items(next, (list) => list.map((item) => (item.id === 'i1' ? {...item, y: random(100)} : item)))
        }
        return next
    }
    for (let run = 0; run < 400; run++) {
        const base = start(),
            mine = scramble(base, 'm'),
            theirs = scramble(base, 't'),
            {project, conflicts} = mergeProjects(base, mine, theirs),
            theirChoice = mergeProjects(base, mine, theirs, Object.fromEntries(conflicts.map((conflict) => [conflict.key, 'theirs']))).project
        expect(isSound(project, mine, theirs), 'run ' + run).toBe(true)
        expect(isSound(theirChoice, mine, theirs), 'run ' + run + ' with theirs').toBe(true)
        // every symbol of the plan points to an element that is there
        const ids = new Set(tree(project).flatMap(flatten).map((element) => element.id))
        project.sit[0].items.filter((item) => item.node).forEach((item) => expect(ids.has(item.node)).toBe(true))
    }
})
