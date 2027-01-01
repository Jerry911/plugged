// SPDX-License-Identifier: AGPL-3.0-only
// What the situatieschema shows on the screen (the Filter above a plan): some kinds of symbols only, some circuits only, with or without the
// building. For somebody who walks through the house and switches a breaker off: what is on this one, and what is still to find out. Never part
// of the project and never printed. Pure.
import {circuitNames, parseMark} from './generateOneWire.js'
import {nodePlaces} from './circuitPoints.js'
import {circuitMarks, openQuestions, placeableNodes} from './project.js'
import {itemKindOf, itemTypeOf} from './planItems.js'
import {kindOfType, PLAN_KINDS} from './planKinds.js'

/**
 * kinds: the kinds that are shown ([] = all); circuits: the ids of the circuits that are shown, UNKNOWN and WITHOUT_CIRCUIT ([] = all);
 * fade: the symbols of the other circuits stay, in light grey; building: walls, doors, windows, texts, furnishing and the plan behind the sheet.
 */
export const WHOLE_PLAN = {kinds: [], circuits: [], fade: false, building: true}
/** The symbols with a question mark, and the ones that belong to no circuit yet. */
export const UNKNOWN = '?',
    WITHOUT_CIRCUIT = '-'
// a circuit that is only known by the markings on the plans (A4, while the eendraadschema has no A yet)
const LETTER = 'letter:'
/** Such a circuit as {id, letter}; null for one of the eendraadschema. */
export const looseCircuit = (id) => (id?.startsWith(LETTER) ? {id, letter: id.slice(LETTER.length)} : null)

/** Is anything left out or faded? */
export const isFiltered = (view) => view.kinds.length > 0 || view.circuits.length > 0 || !view.building

/** The view without the circuits that have no symbol on the plans (any more): deleted, undone, or changed by somebody else. Else nothing would be left. */
export const currentView = (view, points) => {
    const circuits = view.circuits.filter((circuit) => [UNKNOWN, WITHOUT_CIRCUIT].includes(circuit) || points.some((point) => point.circuit === circuit))
    return circuits.length === view.circuits.length ? view : {...view, circuits}
}

/** The view with a kind switched on or off. All kinds switched on is the same as none: everything shows. */
export const toggledKind = (view, kind) => {
    const kinds = PLAN_KINDS.filter((candidate) => (candidate === kind) !== view.kinds.includes(candidate))
    return {...view, kinds: kinds.length === PLAN_KINDS.length ? [] : kinds}
}

/** The view with a circuit switched on or off. */
export const toggledCircuit = (view, circuit) => ({
    ...view,
    circuits: view.circuits.includes(circuit) ? view.circuits.filter((other) => other !== circuit) : [...view.circuits, circuit],
})

/**
 * The symbols of the installation on every plan: [{id, page (index), kind, circuit (its id or null), linked, unknown}]. A symbol belongs to the
 * circuit of its element, a loose one to the circuit of its marking (B4), also when the eendraadschema does not have that circuit yet.
 */
export function planPoints(project) {
    const nodes = placeableNodes(project),
        places = nodePlaces(project),
        marks = circuitMarks(project),
        questions = new Set(openQuestions(project).map((question) => question.id)),
        byLetter = new Map([...places.values()].filter((place) => place.circuit?.letter).map((place) => [place.circuit.letter.toUpperCase(), place.circuit.id])),
        names = circuitNames(project),
        circuitOfMark = (mark) => {
            const letter = parseMark(mark || '', names)?.letter?.toUpperCase()
            return letter ? byLetter.get(letter) || LETTER + letter : null
        }
    return project.sit.flatMap((sheet, page) =>
        sheet.items
            .filter((item) => item.kind === 'sym')
            .map((item) => ({
                id: item.id,
                page,
                kind: kindOfType(itemTypeOf(project, item, nodes)),
                circuit: item.node ? places.get(item.node)?.circuit?.id || null : circuitOfMark(item.mark),
                linked: !!item.node,
                unknown: String(item.mark ?? marks.get(item.node) ?? '').includes('?') || (!!item.node && questions.has(item.node)),
            }))
            .filter((point) => point.kind !== 'furnishing'),
    )
}

/** Does a point belong to one of these circuits (see WHOLE_PLAN)? */
export const isInCircuits = (point, circuits) =>
    circuits.some((circuit) => (circuit === UNKNOWN ? point.unknown : circuit === WITHOUT_CIRCUIT ? !point.circuit && !point.linked : point.circuit === circuit))

/**
 * The circuits with a symbol on a plan: [{id, name, page (the name of its board's page; null: only known by markings on the plans), count}],
 * in the order of the eendraadschema.
 */
export function circuitsOnPlans(project, points = planPoints(project)) {
    const counts = new Map()
    points.forEach((point) => point.circuit && counts.set(point.circuit, (counts.get(point.circuit) || 0) + 1))
    const circuits = new Map()
    for (const {circuit, page} of nodePlaces(project).values())
        if (circuit && counts.has(circuit.id) && !circuits.has(circuit.id))
            circuits.set(circuit.id, {id: circuit.id, name: [circuit.letter, circuit.name].filter(Boolean).join(' · '), page, count: counts.get(circuit.id)})
    const loose = [...counts.keys()].filter((id) => id.startsWith(LETTER)).sort((a, b) => a.length - b.length || a.localeCompare(b))
    return [...circuits.values(), ...loose.map((id) => ({id, name: id.slice(LETTER.length), page: null, count: counts.get(id)}))]
}

/**
 * The ids of what is not drawn on a page with this view: a Set. points = planPoints(project); `building` true keeps the building whatever the
 * view says (while it is being drawn).
 */
export const hiddenOnPage = (project, page, view, points, {building = view.building, nodes = placeableNodes(project)} = {}) => {
    const hidden = new Set(),
        byId = new Map(points.map((point) => [point.id, point]))
    for (const item of page.items) {
        const kind = itemKindOf(project, item, nodes),
            point = byId.get(item.id)
        if (!kind || kind === 'furnishing' || !point) {
            if (!building) hidden.add(item.id)
        } else if ((view.kinds.length && !view.kinds.includes(kind)) || (view.circuits.length && !view.fade && !isInCircuits(point, view.circuits))) hidden.add(item.id)
    }
    if (!building) page.walls.forEach((wall) => hidden.add(wall.id))
    return hidden
}
