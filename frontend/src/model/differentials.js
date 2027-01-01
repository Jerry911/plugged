// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Differentials of 30 mA that group circuits on a board (AREI 4.2.4.3 b): a new group, spreading the new circuits that are
// meant for one over groups, and moving a circuit in or out of a group. Pure: every function returns new nodes.
import {differentialInfo, differentialProperties} from './differentialValues.js'
import {appliesTo, parseInstallationDate} from './installationDate.js'
import {differentialSensitivity, finalCircuits, LIMITS, SINCE_2023} from './rules.js'
import {ancestorIdsOf, findNode, flatten, newId, updateNode} from './tree.js'

const BOARDS = new Set(['bord', 'subbord'])
/** A group for a home: two poles, 40 A, 30 mA, type A. */
const GROUP = {polen: 2, amp: 40, delta: 30, diffType: 'A'}

export {differentialInfo, differentialProperties}

/** Is this a differential of at most 30 mA (an element, or the protection of a circuit or the connection)? */
export const isSensitive = (node) => {
    const mA = differentialSensitivity(node)
    return mA != null && mA <= LIMITS.maxDifferentialMilliamps
}
export const newGroup = (circuits = []) => ({id: newId(), type: 'diff', label: '', info: differentialInfo(GROUP), p: {...GROUP}, children: circuits})

/** A car charger has a differential for itself (AREI 7.22.4.1). */
export const asksOwnDifferential = (symbolTypes) => symbolTypes.some((type) => type.k === 'laadpaal')

const isGroup = (node) => node.type === 'diff' && !node.children.some((child) => child.type === 'bord') && node.children.every((child) => child.type === 'kring')
const childrenOfNode = (node) => node.children

/**
 * How many circuits Plugged itself puts behind one differential of 30 mA: eight for an installation that is known to have started from
 * 01/06/2023 (AREI 4.2.4.3 b, 6.5.8.1; Kaderinfo -> Installatie), no limit for an older one or while the date is not (exactly enough) known.
 */
export const circuitsPerGroup = (project) => {
    const period = parseInstallationDate(project.footer?.installatiedatum)
    return period && appliesTo(SINCE_2023, period) === 'yes' ? LIMITS.circuitsPerDifferential : Infinity
}

/**
 * The children of a board with new circuits added: [{circuit, sensitive, alone}]. The sensitive ones go behind the differentials of 30 mA the
 * board has while there is room, the others over new groups of at most `limit` (circuitsPerGroup), evenly filled; `alone` gets a group for itself; the rest goes
 * straight on the board. The order of the circuits stays. childrenOf: what hangs under an element, also on other pages (model/boardFeeds.js).
 */
export const withCircuits = (children, fresh, childrenOf = childrenOfNode, limit = Infinity) => {
    const together = fresh.filter((entry) => entry.sensitive && !entry.alone),
        filled = children.map((child) => {
            if (!isGroup(child) || !isSensitive(child) || !child.children.length) return child
            const behind = finalCircuits(child, childrenOf),
                // a differential with a car charger keeps it for itself
                charger = behind.some((circuit) => flatten(circuit.children).some((element) => element.type === 'laadpaal')),
                added = charger ? [] : together.splice(0, Math.max(0, limit - behind.length))
            return added.length ? {...child, children: [...child.children, ...added.map((entry) => entry.circuit)]} : child
        }),
        groups = limit === Infinity ? Math.min(1, together.length) : Math.ceil(together.length / limit),
        groupOf = new Map()
    for (let index = 0, start = 0; index < groups; index++) {
        const size = Math.ceil((together.length - start) / (groups - index)),
            members = together.slice(start, start + size),
            group = newGroup(members.map((entry) => entry.circuit))
        members.forEach((entry) => groupOf.set(entry, group))
        start += size
    }
    const placed = new Set(),
        added = fresh.flatMap((entry) => {
            if (!entry.sensitive) return [entry.circuit]
            if (entry.alone) return [newGroup([entry.circuit])]
            const group = groupOf.get(entry)
            // (without a group: it went into one the board had)
            if (!group || placed.has(group)) return []
            placed.add(group)
            return [group]
        })
    return [...filled, ...added]
}

/**
 * Where a circuit hangs and what it can hang behind: {boardId, current: the id of the differential in front of it or null, groups: [the
 * differentials of that board that group circuits, the current one always among them]}, or null for a circuit that is not on a board (or
 * behind one of its differentials).
 */
export const placeOfCircuit = (tree, circuitId) => {
    const above = (ancestorIdsOf(tree, circuitId) || []).map((id) => findNode(tree, id)).reverse(),
        group = above[0]?.type === 'diff' ? above[0] : null,
        board = group ? above[1] : above[0]
    return board && BOARDS.has(board.type) ? {boardId: board.id, current: group?.id ?? null, groups: board.children.filter((child) => child === group || isGroup(child))} : null
}

/**
 * The circuit behind the differential `target` of its board (its id, 'new' for a new group of 30 mA, null: straight on the board). A
 * differential that has nothing behind it any more goes: it would not be drawn, and nobody would find it.
 */
export const moveBehind = (tree, circuitId, target) => {
    const place = placeOfCircuit(tree, circuitId)
    if (!place || target === place.current) return tree
    const circuit = findNode(tree, circuitId),
        from = place.current && findNode(tree, place.current),
        left = from ? from.children.filter((child) => child.id !== circuitId) : []
    // alone behind a differential of 30 mA already: a new one would be the same
    if (target === 'new' && from && !left.length && isSensitive(from)) return tree
    // the circuit (or a new group around it) comes where it was on the board, behind the differential it leaves
    const onBoard = target === 'new' ? [newGroup([circuit])] : target === null ? [circuit] : [],
        at = place.current ?? circuitId,
        moved = updateNode(tree, place.boardId, (board) => ({
            ...board,
            children: board.children.flatMap((child) => (child.id === at ? [...(left.length ? [{...child, children: left}] : []), ...onBoard] : [child])),
        }))
    return onBoard.length ? moved : updateNode(moved, target, (group) => ({...group, children: [...group.children, circuit]}))
}
