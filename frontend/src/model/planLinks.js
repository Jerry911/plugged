// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Which symbol on the situatieschema is which element of the eendraadschema. A linked symbol has `node` (the id of its element) and takes its
// type, marking and properties from it; a loose symbol has them itself. Here: linking and unlinking by hand, linking everything with the same
// marking in one go, and taking a marking of the plan over in the eendraadschema.
import {flatten} from './tree.js'
import {circuitMarks, looseSymbol, placeableNodes} from './project.js'
import {markKey} from './symbolLinks.js'
import {itemRooms} from './rooms.js'
import {circuitNames, parseMark} from './generateOneWire.js'

const changeItem = (project, itemId, change) => ({
    ...project,
    sit: project.sit.map((page) => (page.items.some((item) => item.id === itemId) ? {...page, items: page.items.map((item) => (item.id === itemId ? change(item) : item))} : page)),
})

/** The symbols on the plans linked to an element: [{item, page, pageIndex}]. */
export const symbolsOf = (project, nodeId) =>
    project.sit.flatMap((page, pageIndex) => page.items.filter((item) => item.kind === 'sym' && item.node === nodeId).map((item) => ({item, page, pageIndex})))

/** The loose symbols on the plans (drawn there, not an element of the eendraadschema): [{item, page, pageIndex}]. */
export const looseSymbols = (project) =>
    project.sit.flatMap((page, pageIndex) => page.items.filter((item) => item.kind === 'sym' && !item.node && item.type).map((item) => ({item, page, pageIndex})))

/** The project with symbol `itemId` loose again: it keeps how it looks and its marking; the element stays in the eendraadschema. */
export const unlinkSymbol = (project, itemId) => {
    const nodes = new Map(placeableNodes(project).map((node) => [node.id, node])),
        marks = circuitMarks(project)
    return changeItem(project, itemId, (item) => (nodes.has(item.node) ? looseSymbol(item, nodes.get(item.node), marks) : item))
}

/** The project with symbol `itemId` linked to element `nodeId`: its type, marking and properties are those of the element from now on. */
export const linkSymbol = (project, itemId, nodeId) =>
    changeItem(project, itemId, ({type: _type, mark: _mark, h: _h, v: _v, ...rest}) => ({...rest, node: nodeId}))

const pageOfNode = (project) => new Map(project.een.flatMap((page, index) => flatten(page.tree).map((node) => [node.id, index])))

/**
 * What a symbol of `type` can be linked to: [{node, mark, pageIndex, placed (how many symbols it has), sameType}], the ones with the same
 * marking first, then the same type that is on no plan yet, then the rest.
 */
export const linkTargets = (project, type, mark = '') => {
    const marks = circuitMarks(project),
        pages = pageOfNode(project),
        wanted = markKey(mark),
        placed = new Map()
    project.sit.forEach((page) => page.items.forEach((item) => item.kind === 'sym' && item.node && placed.set(item.node, (placed.get(item.node) || 0) + 1)))
    const rank = (target) => (target.sameType ? 0 : 4) + (wanted && markKey(target.mark) === wanted ? 0 : 2) + (target.placed ? 1 : 0)
    return placeableNodes(project)
        .map((node) => ({node, mark: marks.get(node.id) || '', pageIndex: pages.get(node.id), placed: placed.get(node.id) || 0, sameType: node.type === type}))
        .sort((a, b) => rank(a) - rank(b))
}

/**
 * Loose symbols that can be linked by their marking: {matches: [{item, page, pageIndex, node, mark, room}], left: [{..., reason}]}.
 * A symbol goes with an element of the same marking and the same type; an element takes as many symbols as its count (x4), less the ones it
 * has. left: the marking exists in the eendraadschema, but not for this type ('type') or not for this many ('count').
 */
export const matchByMark = (project) => {
    const marks = circuitMarks(project),
        rooms = itemRooms(project),
        byMark = new Map()
    placeableNodes(project).forEach((node) => {
        const key = markKey(marks.get(node.id))
        if (!key) return
        const room = Math.max(1, Math.round(Number(node.p?.aantal)) || 1) - symbolsOf(project, node.id).length
        byMark.set(key, [...(byMark.get(key) || []), {node, room}])
    })
    const matches = [],
        left = []
    looseSymbols(project).forEach((entry) => {
        const candidates = byMark.get(markKey(entry.item.mark))
        if (!candidates) return
        const same = candidates.filter((candidate) => candidate.node.type === entry.item.type),
            free = same.find((candidate) => candidate.room > 0),
            found = {...entry, mark: String(entry.item.mark).trim(), room: rooms.get(entry.item.id) || ''}
        if (!free) return left.push({...found, reason: same.length ? 'count' : 'type'})
        free.room--
        matches.push({...found, node: free.node})
    })
    return {matches, left}
}

/** The project with these matches (of matchByMark) linked. */
export const linkMatches = (project, matches) => {
    const targets = new Map(matches.map((match) => [match.item.id, match.node.id]))
    return {
        ...project,
        sit: project.sit.map((page) => ({
            ...page,
            items: page.items.map((item) => {
                if (!targets.has(item.id)) return item
                const {type: _type, mark: _mark, h: _h, v: _v, ...rest} = item
                return {...rest, node: targets.get(item.id)}
            }),
        })),
    }
}

/** The linked symbols whose marking on the plan is another one than in the eendraadschema: [{item, page, pageIndex, node, mark, expected}]. */
export const markDifferences = (project) => {
    const marks = circuitMarks(project),
        nodes = new Map(placeableNodes(project).map((node) => [node.id, node]))
    return project.sit.flatMap((page, pageIndex) =>
        page.items
            .filter((item) => item.kind === 'sym' && nodes.has(item.node) && markKey(item.mark) && marks.get(item.node) && markKey(item.mark) !== markKey(marks.get(item.node)))
            .map((item) => ({item, page, pageIndex, node: nodes.get(item.node), mark: String(item.mark).trim(), expected: marks.get(item.node)})),
    )
}

/**
 * The project where the element of a linked symbol gets the marking the symbol has on the plan (its number: B1 becomes B3), or null when
 * that cannot be: another circuit (the element would have to move), no number, or a number another point of the circuit has.
 */
export const withMarkOnElement = (project, itemId) => {
    const difference = markDifferences(project).find((entry) => entry.item.id === itemId),
        wanted = difference && parseMark(difference.mark, circuitNames(project))
    if (!wanted) return null
    // the circuit of the element and the point of it the element hangs under
    const pointOf = (nodes) => {
        for (const node of nodes) {
            const deeper = pointOf(node.children)
            if (deeper) return deeper
            if (node.type !== 'kring') continue
            const point = node.children.find((child) => flatten([child]).some((candidate) => candidate.id === difference.node.id))
            if (point) return {circuit: node, point}
        }
        return null
    }
    const found = project.een.map((page) => pointOf(page.tree)).find(Boolean)
    if (!found || markKey(found.circuit.label) !== wanted.letter) return null
    const numberOf = (child, index) => String(child.p?.nr || index + 1)
    if (found.circuit.children.some((child, index) => child !== found.point && numberOf(child, index) === String(wanted.number))) return null
    const inPoint = new Set(flatten([found.point]).map((node) => node.id)),
        renumber = (nodes) => nodes.map((node) => (node.id === found.point.id ? {...node, p: {...node.p, nr: String(wanted.number)}} : {...node, children: renumber(node.children)}))
    return {
        ...project,
        een: project.een.map((page) => ({...page, tree: renumber(page.tree)})),
        // the symbols of that point follow the eendraadschema again
        sit: project.sit.map((page) => ({
            ...page,
            items: page.items.map((item) => {
                if (!inPoint.has(item.node) || markKey(item.mark) !== markKey(difference.mark)) return item
                const {mark: _mark, ...rest} = item
                return rest
            }),
        })),
    }
}
