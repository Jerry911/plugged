// SPDX-License-Identifier: AGPL-3.0-only
// What a test with a breaker off brings to light puts the drawing right: something went off that was not drawn on this circuit (a loose symbol of
// a plan, a point of another circuit, or something not drawn yet), or something drawn on it kept its power. Pure.
import {addPoint} from './circuitPoints.js'
import {pointsOf} from './circuitRows.js'
import {itemRooms} from './rooms.js'
import {findNode, flatten, removeNode, updateNode} from './tree.js'
import {symbolName, typeOf} from '../symbols/symbolLibrary.js'

const SOCKET = 'stopcontact_pekid',
    LAMP = 'lichtpunt'

/** The kind of socket this project uses most: what a new one most likely is. */
export const usualSocket = (project) => {
    const counts = new Map()
    project.een.flatMap((page) => flatten(page.tree)).filter((node) => typeOf(project, node.type).sock).forEach((node) => counts.set(node.type, (counts.get(node.type) || 0) + 1))
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || SOCKET
}
/** The type of a new point: 'socket', 'light', or the type of an appliance itself. */
export const typeOfNew = (project, kind) => (kind === 'socket' ? usualSocket(project) : kind === 'light' ? LAMP : kind)

/** A point that was not drawn yet, at the end of the circuit: {project, id}. */
export const withNewPoint = (project, circuitId, type, name = '') => {
    const {project: next, id} = addPoint(project, circuitId, type)
    return {project: {...next, een: next.een.map((page) => ({...page, tree: updateNode(page.tree, id, (node) => ({...node, label: name.trim()}))}))}, id}
}

/** A loose symbol of a plan becomes a point of the circuit, at its place on the plan: {project, id}. */
export const withLoosePoint = (project, circuitId, itemId) => {
    const item = project.sit.flatMap((page) => page.items).find((candidate) => candidate.id === itemId),
        {project: added, id} = withNewPoint(project, circuitId, item.type)
    return {
        project: {
            ...added,
            ...(item.h ? {een: added.een.map((page) => ({...page, tree: updateNode(page.tree, id, (node) => ({...node, p: {...node.p, h: true}}))}))} : {}),
            sit: added.sit.map((page) => ({
                ...page,
                items: page.items.map((candidate) => {
                    if (candidate.id !== itemId) return candidate
                    const {type: _type, mark: _mark, h: _h, ...rest} = candidate
                    return {...rest, node: id}
                }),
            })),
        },
        id,
    }
}

const circuitAbove = (project, id) => {
    for (const page of project.een) {
        const circuit = flatten(page.tree).find((node) => node.type === 'kring' && node.children.some((child) => child.id === id))
        if (circuit) return circuit
    }
    return null
}
/** Can this point go to another circuit as it is? Not one behind a switch, a relay or another socket: that needs a look at the drawing. */
export const canMove = (project, id) => !!circuitAbove(project, id)

/** A point that hangs right under its circuit, with everything behind it, at the end of another circuit. */
export const withMovedPoint = (project, circuitId, id) => {
    const from = circuitAbove(project, id)
    if (!from || from.id === circuitId) return project
    const {p, ...point} = findNode([from], id),
        // its number was its place on the other circuit
        {nr: _nr, ...properties} = p || {},
        moved = Object.keys(properties).length ? {...point, p: properties} : point
    return {
        ...project,
        een: project.een.map((page) => ({...page, tree: updateNode(removeNode(page.tree, id), circuitId, (circuit) => ({...circuit, children: [...circuit.children, moved]}))})),
    }
}

/** A point off its circuit: its symbol stays on the plan, without a circuit (App.jsx, keepOrphanSymbols). */
export const withoutPoint = (project, id) => ({...project, een: project.een.map((page) => ({...page, tree: removeNode(page.tree, id)}))})

/**
 * What else may have gone off: [{kind: 'loose' | 'point', id, name, room, sheet, circuit (title), circuitId, movable}]: the symbols of the plans
 * without a circuit first, then the points of the other circuits. rows: circuitRows(project).
 */
export const otherCandidates = (project, rows, circuitId) => {
    const roomOf = itemRooms(project),
        elements = new Set(project.een.flatMap((page) => flatten(page.tree)).map((node) => node.id)),
        loose = project.sit.flatMap((page) =>
            page.items
                .filter((item) => item.kind === 'sym' && !elements.has(item.node) && item.type && (typeOf(project, item.type).parents || []).includes('kring'))
                .map((item) => ({kind: 'loose', id: item.id, name: item.txt || symbolName(typeOf(project, item.type)), room: roomOf.get(item.id) || '', sheet: page.name, circuit: '', circuitId: null, movable: true})),
        ),
        points = rows
            .filter((row) => row.id !== circuitId && !row.feeder)
            .flatMap((row) => row.points.map((point) => ({kind: 'point', id: point.id, name: point.name || point.plugged[0] || point.typeName, room: point.places[0]?.room || '', sheet: '', circuit: row.title, circuitId: row.id, movable: canMove(project, point.id)})))
    return [...loose, ...points]
}
export {pointsOf}
