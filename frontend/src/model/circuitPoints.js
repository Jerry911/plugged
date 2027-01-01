// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Placing points on the situatieschema by circuit: which circuits there are, the next free number of one, and a new point that goes into the
// eendraadschema and on the plan at once. Pure: every function returns a new project (or a value) and leaves the given one untouched.
import {circuitLetter} from './boardLayout.js'
import {circuitNames, CONTROL_TYPES, LIGHT_TYPES, markOf, parseMark} from './generateOneWire.js'
import {flatten, newId, updateNode} from './tree.js'

const loosePlanMarks = (project) =>
    project.sit
        .flatMap((page) => page.items)
        .filter((item) => item.kind === 'sym' && !item.node && item.mark)
        .map((item) => item.mark)

/** The circuits with a letter: [{id, letter, name (its text), page (the name of its page), pageIndex}], in the order of the eendraadschema. */
export const circuitsWithLetter = (project) =>
    project.een.flatMap((page, pageIndex) =>
        flatten(page.tree)
            .filter((node) => node.type === 'kring' && node.label?.trim())
            .map((node) => ({id: node.id, letter: node.label.trim(), name: node.p?.tekst || '', page: page.name, pageIndex})),
    )

/** The first circuit letter that is used nowhere: not on any page of the eendraadschema and not in a text (B4) on the plans; `after`: one that comes after this letter. */
export const freeCircuitLetter = (project, after = '') => {
    const used = new Set([...circuitsWithLetter(project).map((circuit) => circuit.letter.toUpperCase()), ...loosePlanMarks(project).map((mark) => parseMark(mark, circuitNames(project))?.letter)])
    let index = 0
    // (A..Z before AA)
    const before = (letter) => letter.length < after.length || (letter.length === after.length && letter <= after)
    while (used.has(circuitLetter(index)) || (after && before(circuitLetter(index)))) index++
    return circuitLetter(index)
}

// the number a point of a circuit is drawn with: its own, else its place (model/project.js: circuitMarks)
const pointNumbers = (circuit) => circuit.children.map((point, index) => Number(point.p?.nr) || index + 1)
/**
 * The number of the next point of a circuit: one more than the highest number in use, in the eendraadschema or in a text on the plans. With
 * `circuitId` that circuit only (its name may be anything: K1, LAADPAAL), else every circuit with this letter.
 */
export const nextPointNumber = (project, letter, circuitId = null) => {
    const wanted = (letter || '').trim().toUpperCase(),
        names = circuitNames(project),
        marks = loosePlanMarks(project).map((mark) => parseMark(mark, names)),
        circuits = project.een
            .flatMap((page) => flatten(page.tree))
            .filter((node) => node.type === 'kring' && (circuitId ? node.id === circuitId : node.label?.trim().toUpperCase() === wanted))
    return Math.max(0, ...circuits.flatMap(pointNumbers), ...marks.filter((mark) => mark?.letter === wanted).map((mark) => mark.number)) + 1
}

/**
 * The circuit chosen for the next symbols as it is now: with its present letter; the circuit of the eendraadschema when a letter became one;
 * null when it is gone or has no letter any more.
 */
export const currentCircuit = (project, chosen) => {
    if (!chosen) return null
    const circuits = circuitsWithLetter(project)
    if (chosen.id) {
        const found = circuits.find((circuit) => circuit.id === chosen.id)
        return found ? {...chosen, letter: found.letter} : null
    }
    const found = circuits.find((circuit) => circuit.letter.toUpperCase() === chosen.letter.toUpperCase())
    return found ? {...chosen, id: found.id, letter: found.letter} : chosen
}

const isLighting = (type) => LIGHT_TYPES.has(type) || CONTROL_TYPES.has(type)

/**
 * Can a symbol of this type be a point of its own, right under a circuit? Not a lamp or a switch: a switch and its lamps are one point
 * together, which *Eendraadschema maken* puts in order from their texts.
 */
export const isPointOfItsOwn = (symbolType) => !isLighting(symbolType.k) && (symbolType.parents || []).includes('kring')

/** Is this the kind of point of which several symbols are one point with a count (four spots: one spot, x4)? */
export const canRepeat = (type) => LIGHT_TYPES.has(type)

/** A new point of this type at the end of a circuit: {project, id (of the new element)}. */
export const addPoint = (project, circuitId, type) => {
    const circuit = project.een.flatMap((page) => flatten(page.tree)).find((node) => node.id === circuitId),
        number = nextPointNumber(project, circuit.label, circuit.id),
        // a number that is not the place of the point is written on it, as Eendraadschema maken does
        point = {id: newId(), type, label: '', info: '', children: [], ...(number === circuit.children.length + 1 ? {} : {p: {nr: String(number)}})}
    return {
        project: {
            ...project,
            een: project.een.map((page) => ({...page, tree: updateNode(page.tree, circuitId, (node) => ({...node, children: [...node.children, point]}))})),
        },
        id: point.id,
    }
}

/** The project with the count (Aantal) of an element at least the number of its symbols on the plans. */
export const countedOnPlans = (project, nodeId) => {
    const drawn = project.sit.flatMap((page) => page.items).filter((item) => item.kind === 'sym' && item.node === nodeId).length
    return {
        ...project,
        een: project.een.map((page) => ({
            ...page,
            tree: updateNode(page.tree, nodeId, (node) => (drawn > (Number(node.p?.aantal) || 1) ? {...node, p: {...node.p, aantal: drawn}} : node)),
        })),
    }
}

/**
 * What an element is called by: Map of node id -> {circuit: {id, letter, name} or null, page: the name of its page}. A circuit that has no
 * letter yet is known by its name (letter '').
 */
export const nodePlaces = (project) => {
    const places = new Map(),
        walk = (nodes, page, circuit) =>
            nodes.forEach((node) => {
                const own = node.type === 'kring' && (node.label?.trim() || node.p?.tekst) ? {id: node.id, letter: node.label?.trim() || '', name: node.p?.tekst || ''} : circuit
                places.set(node.id, {circuit: own, page})
                walk(node.children, page, own)
            })
    project.een.forEach((page) => walk(page.tree, page.name, null))
    return places
}

/** Does an unplaced element match what was typed? Every word must occur in its name, type, number, circuit or page. */
export const matchesUnplaced = (texts, search) => {
    const haystack = texts.filter(Boolean).join(' ').toLowerCase()
    return search
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
        .every((word) => haystack.includes(word))
}

export {circuitNames, markOf}
