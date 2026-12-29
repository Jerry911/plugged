// SPDX-License-Identifier: AGPL-3.0-only
// What the situatieschema shows on the screen: some kinds of symbols only, and one circuit that stands out while the rest fades. For somebody
// who walks through the house and switches a breaker off: what is on this one, and what is still to find out. Never part of the project and never
// printed. Pure.
import {circuitNames, parseMark} from './generateOneWire.js'
import {nodePlaces} from './circuitPoints.js'
import {circuitMarks, openQuestions, placeableNodes} from './project.js'
import {itemTypeOf} from './planItems.js'
import {kindOfType, PLAN_KINDS} from './planKinds.js'

/** kinds: the kinds that are shown ([] = all); circuit: the id of the circuit that stands out, UNKNOWN, WITHOUT_CIRCUIT or '' (none). */
export const WHOLE_PLAN = {kinds: [], circuit: ''}
/** The symbols with a question mark, and the ones that belong to no circuit yet. */
export const UNKNOWN = '?',
    WITHOUT_CIRCUIT = '-'

/** The view without a circuit that has no symbol on the plans (any more): deleted, undone, or changed by somebody else. Else everything would fade. */
export const currentView = (view, points) => (!view.circuit || [UNKNOWN, WITHOUT_CIRCUIT].includes(view.circuit) || points.some((point) => point.circuit === view.circuit) ? view : {...view, circuit: ''})

/** The view with a kind switched on or off. All kinds switched on is the same as none: everything shows. */
export const toggledKind = (view, kind) => {
    const kinds = PLAN_KINDS.filter((candidate) => (candidate === kind) !== view.kinds.includes(candidate))
    return {...view, kinds: kinds.length === PLAN_KINDS.length ? [] : kinds}
}

/**
 * The symbols of the installation on every plan: [{id, page (index), kind, circuit (its id or null), unknown}]. A symbol belongs to the circuit
 * of its element, a loose one to the circuit of its marking (B4).
 */
export function planPoints(project) {
    const nodes = placeableNodes(project),
        places = nodePlaces(project),
        names = circuitNames(project),
        marks = circuitMarks(project),
        questions = new Set(openQuestions(project).map((question) => question.id)),
        byLetter = new Map([...places.values()].filter((place) => place.circuit?.letter).map((place) => [place.circuit.letter.toUpperCase(), place.circuit.id]))
    return project.sit.flatMap((sheet, page) =>
        sheet.items
            .filter((item) => item.kind === 'sym')
            .map((item) => ({
                id: item.id,
                page,
                kind: kindOfType(itemTypeOf(project, item, nodes)),
                circuit: item.node ? places.get(item.node)?.circuit?.id || null : byLetter.get(parseMark(item.mark || '', names)?.letter) || null,
                linked: !!item.node,
                unknown: String(item.mark ?? marks.get(item.node) ?? '').includes('?') || (!!item.node && questions.has(item.node)),
            }))
            .filter((point) => point.kind !== 'furnishing'),
    )
}

/** Does a point stand out when `circuit` (see WHOLE_PLAN) is chosen? */
export const isInFocus = (point, circuit) =>
    circuit === UNKNOWN ? point.unknown : circuit === WITHOUT_CIRCUIT ? !point.circuit && !point.linked : !!circuit && point.circuit === circuit

/** The circuits with a symbol on a plan: [{id, name, page (the name of its board's page), count}], in the order of the eendraadschema. */
export function circuitsOnPlans(project, points = planPoints(project)) {
    const counts = new Map()
    points.forEach((point) => point.circuit && counts.set(point.circuit, (counts.get(point.circuit) || 0) + 1))
    const circuits = new Map()
    for (const {circuit, page} of nodePlaces(project).values())
        if (circuit && counts.has(circuit.id) && !circuits.has(circuit.id))
            circuits.set(circuit.id, {id: circuit.id, name: [circuit.letter, circuit.name].filter(Boolean).join(' · '), page, count: counts.get(circuit.id)})
    return [...circuits.values()]
}
