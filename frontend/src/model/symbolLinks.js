// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Situatieschema: the connections drawn between symbols (a switch and the light points it switches), as a slightly curved dotted line.
// A page keeps them in `links: [{id, a, b}]` (a and b are ids of symbols on the page). Symbols that are connected, directly or through
// others, form a group that shares one marking (A, A3, ...): connecting a symbol without a marking to one with a marking gives it that
// marking, and changing the marking of one symbol of a group changes it on all of them.

/** The connections of a page. */
export const linksOf = (page) => page.links || []

/** How far a connection bends: its middle lies this part of its length beside the straight line. */
export const LINK_BEND = 0.15

const unit = (from, to) => {
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    return length ? {x: (to.x - from.x) / length, y: (to.y - from.y) / length} : {x: 0, y: 0}
}
const round2 = (value) => Math.round(value * 100) / 100

/**
 * The path of a connection from a to b (points with the centre of a symbol), starting `startGap` and ending `endGap` mm from them (the
 * line stops at the edge of the symbols). It bends a little to the left of the way from a to b. Null when the symbols touch.
 */
export const linkPath = (a, b, startGap = 0, endGap = 0) => {
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (length <= startGap + endGap + 0.5) return null
    const bend = length * LINK_BEND,
        control = {x: (a.x + b.x) / 2 + ((a.y - b.y) / length) * bend, y: (a.y + b.y) / 2 + ((b.x - a.x) / length) * bend},
        toStart = unit(a, control),
        toEnd = unit(b, control),
        start = {x: a.x + toStart.x * startGap, y: a.y + toStart.y * startGap},
        end = {x: b.x + toEnd.x * endGap, y: b.y + toEnd.y * endGap}
    return `M${round2(start.x)} ${round2(start.y)}Q${round2(control.x)} ${round2(control.y)} ${round2(end.x)} ${round2(end.y)}`
}

/** The ids of the symbols connected with `id`, directly or through others, `id` included. */
export const groupOf = (links, id) => {
    const group = new Set([id]),
        todo = [id]
    while (todo.length) {
        const current = todo.pop()
        links.forEach((link) => {
            const other = link.a === current ? link.b : link.b === current ? link.a : null
            if (other != null && !group.has(other)) {
                group.add(other)
                todo.push(other)
            }
        })
    }
    return group
}

/** Whether a and b are connected by a connection of their own. */
export const linked = (links, a, b) => links.some((link) => (link.a === a && link.b === b) || (link.a === b && link.b === a))

/**
 * The items and links of a page after connecting symbol a to symbol b. labelOf(item) = the marking a symbol shows ('' = none). When one
 * side has a marking and the other has none, the symbols without a marking on that other side get it. Null when there is nothing to do
 * (the same symbol, or already connected).
 */
export const connect = ({items, links}, a, b, labelOf, id) => {
    if (a === b || linked(links, a, b)) return null
    const byId = new Map(items.map((item) => [item.id, item])),
        first = byId.get(a),
        second = byId.get(b)
    if (!first || !second) return null
    const labelA = labelOf(first),
        labelB = labelOf(second),
        // the marking to hand on, and the group that gets it
        [mark, receivers] = labelA && !labelB ? [labelA, groupOf(links, b)] : labelB && !labelA ? [labelB, groupOf(links, a)] : [null, new Set()]
    return {
        items: mark ? items.map((item) => (receivers.has(item.id) && !labelOf(item) ? {...item, mark} : item)) : items,
        links: [...links, {id, a, b}],
    }
}

/** The items of a page with `mark` on symbol `id` and on every symbol connected with it. */
export const markGroup = ({items, links}, id, mark) => {
    const group = groupOf(links, id)
    return items.map((item) => (group.has(item.id) ? {...item, mark} : item))
}

/** The links that are left when the elements with these ids are gone (a connection goes with either of its symbols). */
export const linksWithout = (links, ids) => links.filter((link) => !ids.has(link.id) && !ids.has(link.a) && !ids.has(link.b))

/** The key two markings are compared by: without spaces around it, capitals and small letters the same ('' = no marking). */
export const markKey = (label) => String(label ?? '').trim().toUpperCase()

/**
 * The connections to add on a page so that its symbols with the same marking are connected (for plans drawn before Verbinden existed).
 * Per marking the symbols are joined by the shortest lines that connect them all (each symbol to its nearest neighbour, as a person draws
 * it: a switch to its light point, the next light point to the nearest one), without lines between symbols that are already connected,
 * directly or through others. Symbols without a marking are left alone. makeId() gives the id of a new connection.
 */
export const sameMarkLinks = (items, links, labelOf, makeId) => {
    const symbols = items.filter((item) => item.kind === 'sym'),
        // which group of connected symbols each symbol is in (union-find), starting from the connections there are
        parent = new Map(symbols.map((item) => [item.id, item.id])),
        root = (id) => {
            while (parent.get(id) !== id) id = parent.get(id)
            return id
        },
        join = (a, b) => parent.set(root(a), root(b))
    links.forEach((link) => parent.has(link.a) && parent.has(link.b) && join(link.a, link.b))
    const byMark = new Map()
    symbols.forEach((item) => {
        const key = markKey(labelOf(item))
        if (key) byMark.set(key, [...(byMark.get(key) || []), item])
    })
    const added = []
    byMark.forEach((group) => {
        if (group.length < 2) return
        // all pairs, shortest first: a pair of two groups that are not connected yet gets a line (Kruskal)
        const pairs = []
        for (let i = 0; i < group.length; i++)
            for (let j = i + 1; j < group.length; j++) pairs.push([Math.hypot(group[i].x - group[j].x, group[i].y - group[j].y), group[i], group[j]])
        pairs
            .sort((first, second) => first[0] - second[0])
            .forEach(([, a, b]) => {
                if (root(a.id) === root(b.id)) return
                join(a.id, b.id)
                added.push({id: makeId(), a: a.id, b: b.id})
            })
    })
    return added
}
