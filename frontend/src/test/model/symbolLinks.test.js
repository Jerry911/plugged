// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
import {connect, groupOf, linkPath, linked, linksWithout, markGroup, sameMarkLinks} from '../../model/symbolLinks.js'

const sym = (id, mark) => ({id, kind: 'sym', type: 'lichtpunt', x: 0, y: 0, ...(mark === undefined ? {} : {mark})})
const label = (item) => item.mark || ''

test('a connection is a curve beside the straight line, from the edge of one symbol to the edge of the other', () => {
    const path = linkPath({x: 0, y: 0}, {x: 100, y: 0}, 5, 5)
    const [, sx, sy, cx, cy, ex, ey] = path.match(/M(\S+) (\S+)Q(\S+) (\S+) (\S+) (\S+)/).map(Number)
    // the middle bends 15% of the length beside the line
    expect([cx, cy]).toEqual([50, 15])
    // it starts and ends 5 mm from the centres, towards the bend
    expect(Math.hypot(sx, sy)).toBeCloseTo(5)
    expect(Math.hypot(ex - 100, ey)).toBeCloseTo(5)
    expect(sy).toBeGreaterThan(0)
    // symbols that touch: no line
    expect(linkPath({x: 0, y: 0}, {x: 8, y: 0}, 4, 4)).toBeNull()
})
test('connected symbols form a group, through others too', () => {
    const links = [
        {id: 'l1', a: 's', b: 'p1'},
        {id: 'l2', a: 'p1', b: 'p2'},
        {id: 'l3', a: 'x', b: 'y'},
    ]
    expect([...groupOf(links, 'p2')].sort()).toEqual(['p1', 'p2', 's'])
    expect([...groupOf(links, 'z')]).toEqual(['z'])
    expect(linked(links, 'p1', 's')).toBe(true)
    expect(linked(links, 's', 'p2')).toBe(false)
})
test('connecting: the side without a marking takes over the marking of the other', () => {
    const items = [sym('s', 'A'), sym('p'), sym('q', 'B3'), sym('r')]
    // A on the switch, nothing on the light point: A on both
    let page = connect({items, links: []}, 's', 'p', label, 'l1')
    expect(page.items.find((item) => item.id === 'p').mark).toBe('A')
    expect(page.links).toEqual([{id: 'l1', a: 's', b: 'p'}])
    // the other way round too
    page = connect({items, links: []}, 'r', 'q', label, 'l2')
    expect(page.items.find((item) => item.id === 'r').mark).toBe('B3')
    // both with a marking: each keeps its own
    page = connect({items, links: []}, 's', 'q', label, 'l3')
    expect(page.items.map(label)).toEqual(['A', '', 'B3', ''])
    // neither: no marking, but connected
    page = connect({items, links: []}, 'p', 'r', label, 'l4')
    expect(page.items.map(label)).toEqual(['A', '', 'B3', ''])
    expect(page.links).toHaveLength(1)
    // ... and connecting that group to a marked symbol marks the whole group
    page = connect(page, 's', 'r', label, 'l5')
    expect(page.items.map(label)).toEqual(['A', 'A', 'B3', 'A'])
    // the same symbol, or a second time: nothing
    expect(connect(page, 's', 's', label, 'x')).toBeNull()
    expect(connect(page, 'r', 's', label, 'x')).toBeNull()
})
test('a new marking goes to every symbol of the group; a connection goes with its symbols', () => {
    const items = [sym('s'), sym('p1'), sym('p2'), sym('other', 'C')],
        links = [
            {id: 'l1', a: 's', b: 'p1'},
            {id: 'l2', a: 's', b: 'p2'},
        ]
    expect(markGroup({items, links}, 'p2', 'E1').map(label)).toEqual(['E1', 'E1', 'E1', 'C'])
    expect(linksWithout(links, new Set(['p1']))).toEqual([{id: 'l2', a: 's', b: 'p2'}])
    expect(linksWithout(links, new Set(['l2']))).toEqual([{id: 'l1', a: 's', b: 'p1'}])
    expect(linksWithout(links, new Set(['s']))).toEqual([])
})

test('symbols with the same marking are connected, each to the nearest; markings, other symbols and connections there are count', () => {
    let next = 0
    const id = () => 'n' + ++next,
        at = (key, x, y, mark, kind = 'sym') => ({id: key, kind, x, y, ...(mark === undefined ? {} : {mark})}),
        items = [
            // a switch and three light points E1: the light points in a row to the right
            at('s', 0, 0, 'E1'),
            at('p1', 50, 0, 'E1'),
            at('p2', 100, 0, ' e1 '),
            at('p3', 150, 0, 'E1'),
            // F1 alone, G without a marking, a text with E1
            at('f', 0, 100, 'F1'),
            at('g1', 50, 100),
            at('g2', 60, 100),
            at('txt', 10, 10, 'E1', 'text'),
        ]
    const added = sameMarkLinks(items, [], label, id)
    // the shortest lines: s-p1, p1-p2, p2-p3 (not s to every light point), capitals and spaces do not matter
    expect(added.map((link) => [link.a, link.b].sort().join('-')).sort()).toEqual(['p1-p2', 'p1-s', 'p2-p3'])
    expect(added.every((link) => /^n\d$/.test(link.id))).toBe(true)
    // with s-p3 and p1-p2 there already, one line joins the two groups: the shortest one between them
    const more = sameMarkLinks(items, [{id: 'x', a: 's', b: 'p3'}, {id: 'y', a: 'p1', b: 'p2'}], label, id)
    expect(more.map((link) => [link.a, link.b].sort().join('-'))).toEqual(['p1-s'])
    // all connected: nothing to add
    expect(sameMarkLinks(items, added, label, id)).toEqual([])
})
