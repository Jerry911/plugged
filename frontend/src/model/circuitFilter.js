// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Showing one circuit (or a few) on the situatieschema: which circuit a symbol belongs to and what is hidden. Only for the screen: it is not
// part of the project, and printing always shows everything.
import {circuitMarks} from './project.js'
import {markKey} from './symbolLinks.js'

/** The circuit of every element of the eendraadschema that hangs under one: Map(element id -> letter of the circuit). */
export const circuitLetters = (project) => {
    const letters = new Map(),
        walk = (nodes, letter) =>
            nodes.forEach((node) => {
                const own = node.type === 'kring' ? markKey(node.label) || null : letter
                if (own) letters.set(node.id, own)
                walk(node.children, own)
            })
    project.een.forEach((page) => walk(page.tree, null))
    return letters
}

/** The circuit a marking names: A7 -> A, LAADPAAL1 -> LAADPAAL, A -> A; '' for none. */
export const circuitOfMark = (mark) => {
    const key = markKey(mark)
    return /^(.*?[^\d\s.-])[\s.-]*\d+$/.exec(key)?.[1] || (/^\d*$/.test(key) ? '' : key)
}

/** circuitOf(item): the circuit of a symbol as the plan shows it: by its own marking, else by its element. '' when it has none. */
export const circuitReader = (project) => {
    const letters = circuitLetters(project),
        marks = circuitMarks(project)
    return (item) => {
        if (item.kind !== 'sym') return ''
        if (item.mark !== undefined && item.mark !== marks.get(item.node)) return circuitOfMark(item.mark)
        return (item.node && letters.get(item.node)) || ''
    }
}

/** A before B, Z before AA. */
const byLetter = (a, b) => a.length - b.length || a.localeCompare(b)

/** The circuits drawn on a page: [{letter, count}]. */
export const circuitsOnPage = (project, page) => {
    const circuitOf = circuitReader(project),
        counts = new Map()
    page.items.forEach((item) => {
        const letter = circuitOf(item)
        if (letter) counts.set(letter, (counts.get(letter) || 0) + 1)
    })
    return [...counts.entries()].sort(([a], [b]) => byLetter(a, b)).map(([letter, count]) => ({letter, count}))
}

/**
 * The ids of what is hidden while only `circuits` (letters) are shown: the symbols of other circuits and without one; with `plan` false the
 * floor plan (walls, doors, windows, texts, fixtures) too. `known` = the ids that were on the page when the filter was set: what is drawn
 * after that stays in view, also before it has a marking.
 */
export const hiddenByFilter = (project, page, {circuits, plan = true, known}) => {
    const circuitOf = circuitReader(project),
        hidden = new Set()
    page.items.forEach((item) => {
        if (known && !known.has(item.id)) return
        if (item.kind === 'sym' ? !circuits.includes(circuitOf(item)) : !plan) hidden.add(item.id)
    })
    if (!plan) page.walls.forEach((wall) => (!known || known.has(wall.id)) && hidden.add(wall.id))
    return hidden
}
