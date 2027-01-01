// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Helpers on a whole project document: {name, footer, een: [eendraad pages], sit: [situatieschema pages], hidden, custom}.
// The keys of the document are those of the stored projects and exported files: they stay Dutch so older files keep opening.
import {symbolName, typeOf} from '../symbols/symbolLibrary.js'
import {flatten} from './tree.js'

/** The name an element is shown with: its own label, else (a circuit that has no letter yet) its text, else the name of its symbol. */
export const nodeName = (project, node) => node.label || (node.type === 'kring' && node.p?.tekst) || symbolName(typeOf(project, node.type))

/** All elements of the eendraadschema that belong on the situatieschema (their symbol is placeable). */
export const placeableNodes = (project) =>
    project.een.flatMap((page) => flatten(page.tree)).filter((node) => typeOf(project, node.type).place)

const placedNodeIds = (project) =>
    new Set(
        project.sit
            .flatMap((page) => page.items)
            .filter((item) => item.kind === 'sym')
            .map((item) => item.node),
    )

/** The placeable elements that are on no situatieschema page and that the user did not hide. */
export const unplacedNodes = (project) => {
    const placed = placedNodeIds(project),
        hidden = new Set(project.hidden || [])
    return placeableNodes(project).filter((node) => !placed.has(node.id) && !hidden.has(node.id))
}

/** The elements the user marked as not needed on the situatieschema (stored in the project, so it is saved with it). */
export const hiddenNodes = (project) => {
    const hidden = new Set(project.hidden || [])
    return placeableNodes(project).filter((node) => hidden.has(node.id))
}

/**
 * The marking of every element under a circuit, e.g. 'A7' = circuit A, point 7. Same numbering as drawn on the eendraadschema (the point's
 * own nr, else its position under the circuit). Everything hanging under a point (a switch and its lamp) shares its marking.
 */
export const circuitMarks = (project) => {
    const marks = new Map(),
        walk = (nodes, mark) =>
            nodes.forEach((node) => {
                if (mark) marks.set(node.id, mark)
                if (node.type === 'kring')
                    node.children.forEach((child, index) => walk([child], node.label?.trim() ? node.label.trim() + (child.p?.nr || index + 1) : null))
                else walk(node.children, mark)
            })
    project.een.forEach((page) => walk(page.tree, null))
    return marks
}

/**
 * The elements that still hold a question mark, in their text, their specs or one of their properties, in the order of the eendraadschema:
 * [{page: index, id}]. A schema of an existing installation is often drawn before everything is known; a ? marks what is still to look up.
 */
export const openQuestions = (project) =>
    project.een.flatMap((page, index) =>
        flatten(page.tree)
            .filter((node) => [node.label, node.info, ...Object.values(node.p || {})].some((value) => typeof value === 'string' && value.includes('?')))
            .map((node) => ({page: index, id: node.id})),
    )

// The waterproof socket used to be a symbol of its own (stopcontact_h). It is a normal socket with the property h now (p.h on the eendraadschema,
// h on a loose symbol of the situatieschema): projects made with the old symbol are converted when they are opened.
const OLD_WATERPROOF_TYPE = 'stopcontact_h'
const convertWaterproofNode = (node) => ({
    ...node,
    ...(node.type === OLD_WATERPROOF_TYPE ? {type: 'stopcontact', p: {...node.p, h: true}} : {}),
    children: (node.children || []).map(convertWaterproofNode),
})
export const migrateWaterproof = (project) => ({
    ...project,
    ...(project.een ? {een: project.een.map((page) => ({...page, tree: (page.tree || []).map(convertWaterproofNode)}))} : {}),
    ...(project.sit
        ? {
              sit: project.sit.map((page) => ({
                  ...page,
                  items: (page.items || []).map((item) => (item.type === OLD_WATERPROOF_TYPE ? {...item, type: 'stopcontact', h: true} : item)),
              })),
          }
        : {}),
})

// The overvoltage protection of the main line is a setting of the aansluiting (p.overspanning). A symbol 'overspanning' in the main line itself
// (under the aansluiting, the meter, the main breaker or a differential: made by a previous version, with the board behind it) is converted when a
// project is opened: the symbol goes, what hangs under it moves up one level and the aansluiting gets the setting. A symbol under a board stays.
const MAIN_LINE = ['aansluiting', 'teller', 'hoofdschakelaar', 'diff']
const liftSurgeProtection = (node, found) => {
    const lift = (children) =>
        children.flatMap((child) => {
            if (child.type !== 'overspanning') return [child]
            found.value = true
            return lift(child.children || [])
        })
    return {...node, children: lift(node.children || []).map((child) => (MAIN_LINE.includes(child.type) ? liftSurgeProtection(child, found) : child))}
}
export const migrateSurgeProtection = (project) =>
    project.een
        ? {
              ...project,
              een: project.een.map((page) => ({
                  ...page,
                  tree: (page.tree || []).map((node) => {
                      if (node.type !== 'aansluiting') return node
                      const found = {value: false},
                          lifted = liftSurgeProtection(node, found)
                      return found.value ? {...lifted, p: {...lifted.p, overspanning: true}} : node
                  }),
              })),
          }
        : project

// change the properties p of one element of the eendraadschema, wherever it is in the project
const patchNodeProperties = (nodes, id, patch) =>
    nodes.map((node) => (node.id === id ? {...node, p: {...node.p, ...patch}} : {...node, children: patchNodeProperties(node.children || [], id, patch)}))

/** The project with the properties of element `id` changed by `patch`. */
export const setNodeProperties = (project, id, patch) => ({
    ...project,
    een: project.een.map((page) => ({...page, tree: patchNodeProperties(page.tree, id, patch)})),
})

/**
 * The symbol `item` of element `node` as a loose symbol: it looks the same (its type, waterproof, the indicator of a switch) and keeps the
 * marking it shows; marks = circuitMarks of the project.
 */
export const looseSymbol = (item, node, marks) => {
    const {node: _node, h: _h, v: _v, ...rest} = item
    return {
        ...rest,
        type: node.type,
        mark: item.mark ?? marks.get(node.id) ?? '',
        ...(node.p?.h ? {h: true} : {}),
        ...(node.p?.v ? {v: true} : {}),
    }
}

/**
 * `after` (a change of `before`) where the symbols on the plans whose element of the eendraadschema the change removed (a deleted sheet,
 * circuit or element) are loose symbols again: their type, the marking they had (B4) and the waterproof property stay, so they are still on
 * the plan and *Eendraadschema maken* makes them again. Otherwise they would point to nothing and no longer be drawn. Unchanged (the same
 * object) when the change removed no element that a symbol points to.
 */
export const keepOrphanSymbols = (before, after) => {
    if (!before || !after || before.een === after.een || !Array.isArray(before.een) || !Array.isArray(after.een)) return after
    const remaining = new Set(after.een.flatMap((page) => flatten(page.tree || [])).map((node) => node.id)),
        removed = new Map(
            before.een
                .flatMap((page) => flatten(page.tree || []))
                .filter((node) => !remaining.has(node.id))
                .map((node) => [node.id, node]),
        )
    if (!removed.size) return after
    let marks = null
    const loose = (item) => {
        if (item.kind !== 'sym' || !item.node || !removed.has(item.node)) return item
        marks ??= circuitMarks(before)
        return looseSymbol(item, removed.get(item.node), marks)
    }
    const change = (pages) => {
        if (!Array.isArray(pages)) return pages
        let changed = false
        const next = pages.map((page) => {
            const items = (page.items || []).map(loose)
            if (items.every((item, index) => item === page.items[index])) return page
            changed = true
            return {...page, items}
        })
        return changed ? next : pages
    }
    const sit = change(after.sit),
        wire = change(after.wire)
    return sit === after.sit && wire === after.wire ? after : {...after, sit, ...(after.wire ? {wire} : {})}
}
