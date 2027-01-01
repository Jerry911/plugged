// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Finding the circuits of a house with the breaker: everything is on the plan without a number, one breaker goes off, and what has no power any
// more is tapped. Each socket and appliance becomes the next point of that circuit (B1, B2, ...); lamps and the switches that work them are one
// point together. Only the texts of the loose symbols change: Eendraadschema maken (model/generateOneWire.js) makes the circuits of them. Pure.
import {circuitNames, isCircuitElement, markOf, parseMark} from './generateOneWire.js'
import {itemTypeOf} from './planItems.js'
import {kindOfType} from './planKinds.js'
import {circuitMarks, placeableNodes} from './project.js'
import {nodePlaces} from './circuitPoints.js'
import {groupOf, linksOf, markGroup} from './symbolLinks.js'
import {flatten} from './tree.js'

// lights that burn by themselves: a point of their own, without a switch
const NO_SWITCH = new Set(['noodlicht'])

/**
 * The symbols of the installation on every plan: [{id, page (index), x, y, type, kind ('socket' | 'light' | 'control' | 'appliance'), letter, number
 * (null without a text like B4), linked (an element of the eendraadschema already), mark (what the plan shows)}].
 */
export const findablePoints = (project) => {
    const nodes = placeableNodes(project),
        names = circuitNames(project),
        marks = circuitMarks(project),
        places = nodePlaces(project)
    return project.sit.flatMap((sheet, page) =>
        sheet.items.flatMap((item) => {
            if (item.kind !== 'sym') return []
            const type = itemTypeOf(project, item, nodes)
            if (!type || !isCircuitElement(type)) return []
            const linked = !!item.node,
                mark = item.mark ?? (linked ? marks.get(item.node) || '' : ''),
                read = parseMark(mark, names)
            return [
                {
                    id: item.id,
                    page,
                    x: item.x,
                    y: item.y,
                    type: type.k,
                    kind: kindOfType(type) === 'light' && NO_SWITCH.has(type.k) ? 'appliance' : kindOfType(type),
                    letter: linked ? (places.get(item.node)?.circuit?.letter || '').toUpperCase() || null : read?.letter || null,
                    number: read?.number ?? null,
                    linked,
                    mark,
                },
            ]
        }),
    )
}

const upper = (letter) => String(letter || '').trim().toUpperCase()

/** The lowest number of this circuit that nothing has: no loose symbol and no point of the eendraadschema. */
export const freeNumber = (project, letter, points = findablePoints(project)) => {
    const wanted = upper(letter),
        used = new Set(points.filter((point) => point.letter === wanted).map((point) => point.number))
    project.een
        .flatMap((page) => flatten(page.tree))
        .filter((node) => node.type === 'kring' && upper(node.label) === wanted)
        .forEach((circuit) => circuit.children.forEach((point, index) => used.add(Number(point.p?.nr) || index + 1)))
    let number = 1
    while (used.has(number)) number++
    return number
}

/** What the point `number` of a circuit has: {points, lights, controls, others}. */
export const groupAt = (points, letter, number) => {
    const members = points.filter((point) => !point.linked && point.letter === upper(letter) && point.number === number),
        count = (kind) => members.filter((point) => point.kind === kind).length,
        lights = count('light'),
        controls = count('control')
    return {points: members, lights, controls, others: members.length - lights - controls}
}
/** A light point is complete with something that works it and something it works. */
export const isComplete = ({lights, controls, others}) => controls > 0 && lights + others > 0

const withMark = (project, {id, page}, mark) => ({
    ...project,
    sit: project.sit.map((sheet, index) => {
        if (index !== page) return sheet
        if (mark) return {...sheet, items: markGroup({items: sheet.items, links: linksOf(sheet)}, id, mark)}
        // connected symbols (Verbinden) share their text: it goes from all of them
        const group = groupOf(linksOf(sheet), id)
        return {...sheet, items: sheet.items.map((item) => (group.has(item.id) && !item.node ? {...item, mark: undefined} : item))}
    }),
})

/**
 * A tap on a symbol while breaker `letter` is off. open = the number of the light point that is being tapped together, or null.
 * {project, open, said}: `said` tells what happened: 'added' | 'joined' | 'removed' | 'reopened', or what stands in the way, with nothing changed:
 * 'linked' (an element of another circuit of the eendraadschema), 'taken' (another circuit has it: take = true takes it over), 'needSwitch' or
 * 'needLamp' (first the rest of the open point).
 */
export const tapSymbol = (project, letter, open, id, {take = false} = {}) => {
    const points = findablePoints(project),
        point = points.find((candidate) => candidate.id === id),
        wanted = upper(letter),
        unchanged = (said) => ({project, open, said, point})
    if (!point) return unchanged(null)
    if (point.linked) return unchanged(point.letter === wanted ? 'known' : 'linked')
    const group = open == null ? null : groupAt(points, wanted, open),
        complete = !!group && isComplete(group),
        // lamps without their switch wait for it
        waiting = !!group && group.points.length > 0 && !complete
    if (point.letter === wanted && point.number != null) {
        // part of the open point, or a point of one symbol: off again
        const own = groupAt(points, wanted, point.number)
        if (point.number !== open && (point.kind === 'light' || point.kind === 'control' || own.controls > 0)) {
            if (waiting) return unchanged(group.controls ? 'needLamp' : 'needSwitch')
            return {project, open: point.number, said: 'reopened', point}
        }
        const next = withMark(project, point, null),
            left = groupAt(findablePoints(next), wanted, point.number).points.length
        return {project: next, open: point.number === open && left ? open : point.number === open ? null : open, said: 'removed', point}
    }
    if (point.letter && point.number != null && !take) return unchanged('taken')
    const join = (number, said) => ({project: withMark(project, point, markOf(wanted, number)), open: number, said, point})
    if (point.kind === 'light' || point.kind === 'control') return open != null && group.points.length ? join(open, 'joined') : join(freeNumber(project, wanted, points), 'added')
    // a socket or an appliance: behind a switch that is open without a lamp (a fan), else a point of its own
    if (waiting && !group.controls) return unchanged('needSwitch')
    if (waiting) return point.kind === 'appliance' ? join(open, 'joined') : unchanged('needLamp')
    return {...join(freeNumber(project, wanted, points), 'added'), open: null}
}

/** The open point away again: its symbols have no text any more. */
export const dropPoint = (project, letter, number) =>
    groupAt(findablePoints(project), letter, number).points.reduce((current, point) => withMark(current, point, null), project)

/** The circuits found so far by the texts on the plans: [{letter, points (numbers), symbols}], A before B before AA. */
export const foundCircuits = (points) => {
    const circuits = new Map()
    points
        .filter((point) => !point.linked && point.letter && point.number != null)
        .forEach((point) => {
            const circuit = circuits.get(point.letter) || {letter: point.letter, numbers: new Set(), symbols: 0}
            circuit.numbers.add(point.number)
            circuit.symbols++
            circuits.set(point.letter, circuit)
        })
    return [...circuits.values()]
        .map(({letter, numbers, symbols}) => ({letter, points: numbers.size, symbols}))
        .sort((a, b) => a.letter.length - b.letter.length || a.letter.localeCompare(b.letter))
}
/** How far it is: {done, total} symbols that have a circuit. */
export const findProgress = (points) => ({done: points.filter((point) => point.linked || (point.letter && point.number != null)).length, total: points.length})
