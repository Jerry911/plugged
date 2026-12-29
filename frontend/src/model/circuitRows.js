// SPDX-License-Identifier: AGPL-3.0-only
// The circuits as a list to work through: per board, with what hangs on each, in which rooms, its breaker and cable, and how certain it is. The
// page Kringen, the test round and the work list all read this. Pure.
import {circuitProperties, missingSpecs} from './cables.js'
import {circuitStatus, checkOf} from './checks.js'
import {itemRooms} from './rooms.js'
import {isFixedAppliance} from './rules.js'
import {circuitMarks} from './project.js'
import {flatten} from './tree.js'
import {LIGHT_TYPES} from './circuitTypes.js'
import {symbolName, typeOf} from '../symbols/symbolLibrary.js'

const BOARD_TYPES = new Set(['bord', 'subbord']),
    PLACEHOLDERS = new Set(['vrij', 'leeg'])

/** Does this circuit only feed another board or other circuits? Then nothing can be tested on it: that happens on the circuits behind it. */
export const isFeeder = (circuit) => flatten(circuit.children).some((node) => node.type === 'kring' || BOARD_TYPES.has(node.type))

/**
 * What loses its power when the breaker goes off, as somebody sees it in the house: every socket (with what is plugged into it), every lamp and
 * every appliance: [{id, type, name, controlledBy, plugged: [names], count, kind: 'socket' | 'light' | 'appliance'}]. Not the relays, the
 * transformers and the switches in between.
 */
export const pointsOf = (project, circuit) => {
    const points = [],
        nameOf = (node) => node.label?.trim() || '',
        walk = (nodes, control, socket) =>
            nodes.forEach((node) => {
                if (node.type === 'kring' || BOARD_TYPES.has(node.type) || PLACEHOLDERS.has(node.type)) return
                const symbol = typeOf(project, node.type),
                    kind = symbol.sock ? 'socket' : LIGHT_TYPES.has(node.type) ? 'light' : isFixedAppliance(node) ? 'appliance' : null
                // an appliance on a socket goes off with it: one thing to look at
                if (kind === 'appliance' && socket) return socket.plugged.push(nameOf(node) || symbolName(symbol)), walk(node.children, control, socket)
                if (!kind) return walk(node.children, nameOf(node) || control, socket)
                const point = {id: node.id, type: node.type, name: nameOf(node), typeName: symbolName(symbol), controlledBy: control, plugged: [], count: Number(node.p?.aantal) || 1, kind}
                points.push(point)
                walk(node.children, control, kind === 'socket' ? point : null)
            })
    walk(circuit.children, '', null)
    return points
}

/**
 * Every circuit: [{id, node, name, letter, title (letter and name), page (index), board (its name), feeder, points, rooms: [names], placed: the
 * number of points on a plan, unprotected (no breaker of its own), behind: the id of the circuit whose cable it goes on in when it has none itself, amp, curve, poles, cable, placement, conduit, group (the differential in front of it, or null), check,
 * status, date, by, added, stayedOn}] in the order of the eendraadschema.
 */
export const circuitRows = (project) => {
    const roomOf = itemRooms(project),
        marks = circuitMarks(project),
        places = new Map()
    project.sit.forEach((plan, page) => plan.items.forEach((item) => item.kind === 'sym' && item.node && places.set(item.node, [...(places.get(item.node) || []), {item: item.id, page, room: roomOf.get(item.id) || ''}])))
    const rows = [],
        walk = (nodes, page, index, group, above = null) =>
            nodes.forEach((node) => {
                const behind = node.type === 'diff' ? node : group
                if (node.type === 'kring') {
                    const points = pointsOf(project, node).map((point) => ({...point, mark: marks.get(point.id) || '', places: places.get(point.id) || []})),
                        p = circuitProperties(node),
                        // no breaker of its own: what may still be in its properties from before says nothing
                        unprotected = p.bescherming === 'geen',
                        letter = node.label?.trim() || '',
                        name = String(p.tekst || '').trim(),
                        {status, date, by, added, on} = circuitStatus(project, node, points.map((point) => point.id))
                    rows.push({
                        id: node.id,
                        node,
                        letter,
                        name,
                        title: [letter, name].filter(Boolean).join(' · '),
                        page: index,
                        board: page.name,
                        feeder: isFeeder(node),
                        points,
                        rooms: [...new Set(points.flatMap((point) => point.places.map((place) => place.room)).filter(Boolean))],
                        placed: points.filter((point) => point.places.length).length,
                        unprotected,
                        behind: above,
                        amp: unprotected ? '' : (p.amp ?? ''),
                        curve: unprotected ? '' : p.curve || '',
                        poles: Number(p.polen) || 2,
                        cable: String(p.kabel || '').trim(),
                        placement: p.plaatsing || '',
                        conduit: !!p.inbuis,
                        group: behind,
                        check: checkOf(project, node.id),
                        status,
                        date,
                        by,
                        added,
                        stayedOn: on,
                    })
                }
                // a circuit right behind another one goes on in its cable; behind a differential or a board it has one of its own (as in rules.js)
                walk(node.children, page, index, node.type === 'kring' ? null : behind, node.type !== 'kring' ? null : String(circuitProperties(node).kabel || '').trim() ? node.id : above)
            })
    project.een.forEach((page, index) => walk(page.tree, page, index, null))
    return rows
}

/** The rows per board: [{page, board, rows}]. */
export const perBoard = (rows) => {
    const boards = new Map()
    rows.forEach((row) => boards.set(row.page, [...(boards.get(row.page) || []), row]))
    return [...boards].map(([page, list]) => ({page, board: list[0].board, rows: list}))
}

/** How far the testing is: {tested, assumed, unknown, total} of the circuits that can be tested. */
export const testProgress = (rows) => {
    const count = {tested: 0, assumed: 0, unknown: 0, total: 0}
    rows.filter((row) => !row.feeder).forEach((row) => (count[row.status]++, count.total++))
    return count
}

/** The filters of the list, each with the circuits it keeps. */
export const ROW_FILTERS = {
    all: () => true,
    toTest: (row) => !row.feeder && row.status !== 'tested',
    tested: (row) => !row.feeder && row.status === 'tested',
    noCable: (row) => missingSpecs(row).length > 0,
    toFix: (row) => !!row.check?.fix,
    toAsk: (row) => !!row.check?.ask || row.stayedOn > 0 || row.added > 0,
}

/** Does a circuit match what was typed? Every word occurs in its name, letter, board, rooms, points or notes. */
export const matchesRow = (row, search) => {
    const text = [row.title, row.board, ...row.rooms, ...row.points.flatMap((point) => [point.name, point.typeName, point.controlledBy, ...point.plugged]), row.check?.sure, row.check?.ask, row.check?.fix]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
    return search.toLowerCase().split(/\s+/).filter(Boolean).every((word) => text.includes(word))
}

/** The next circuit to test after this one: first on the same board, then the other boards; null when all are done. */
export const nextToTest = (rows, afterId, boardIndex = rows.find((row) => row.id === afterId)?.page) => {
    const open = rows.filter(ROW_FILTERS.toTest).filter((row) => row.id !== afterId),
        position = rows.findIndex((row) => row.id === afterId),
        onBoard = open.filter((row) => boardIndex == null || row.page === boardIndex),
        later = onBoard.find((row) => rows.indexOf(row) > position)
    return later || onBoard[0] || open[0] || null
}
