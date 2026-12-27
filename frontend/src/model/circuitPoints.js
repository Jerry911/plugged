// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Placing points on the situatieschema by circuit: which circuits there are, the next free number of one, and a new point that goes into the
// eendraadschema and on the plan at once. Pure: every function returns a new project (or a value) and leaves the given one untouched.
import {circuitLetter} from './boardLayout.js'
import {CONTROL_TYPES, LIGHT_TYPES, parseMark} from './generateOneWire.js'
import {circuitMarks} from './project.js'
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
            .filter((node) => node.type === 'kring' && node.label)
            .map((node) => ({id: node.id, letter: node.label, name: node.p?.tekst || '', page: page.name, pageIndex})),
    )

/** The first circuit letter that is used nowhere: not on any page of the eendraadschema and not in a text (B4) on the plans. */
export const freeCircuitLetter = (project) => {
    const used = new Set([...circuitsWithLetter(project).map((circuit) => circuit.letter.toUpperCase()), ...loosePlanMarks(project).map((mark) => parseMark(mark)?.letter)])
    let index = 0
    while (used.has(circuitLetter(index))) index++
    return circuitLetter(index)
}

/** The number of the next point of a circuit: one more than the highest number in use, in the eendraadschema or in a text on the plans. */
export const nextPointNumber = (project, letter) => {
    const wanted = letter.toUpperCase()
    return (
        Math.max(
            0,
            ...[...circuitMarks(project).values(), ...loosePlanMarks(project)]
                .map(parseMark)
                .filter((mark) => mark?.letter === wanted)
                .map((mark) => mark.number),
        ) + 1
    )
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
        number = nextPointNumber(project, circuit.label),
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

/** What an element is called by: Map of node id -> {circuit: {letter, name} or null, page: the name of its page}. */
export const nodePlaces = (project) => {
    const places = new Map(),
        walk = (nodes, page, circuit) =>
            nodes.forEach((node) => {
                const own = node.type === 'kring' && node.label ? {id: node.id, letter: node.label, name: node.p?.tekst || ''} : circuit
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
