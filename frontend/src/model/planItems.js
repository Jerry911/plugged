// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The symbols on a plan: what they are and how large they are drawn, for the sheet, the paper it is printed on and its legend.
import {allTypes, typeOf} from '../symbols/symbolLibrary.js'
import {placeableNodes} from './project.js'
import {kindOfType} from './planKinds.js'

/** The default size (mm on the sheet) of each kind of item, and the default size of the symbols of a page (page.symScale). */
export const PLAN_DEFAULT_SIZE = {sym: 7, text: 4, door: 10, window: 10}
export const PLAN_SYMBOL_SCALE_DEFAULT = 1.5
/** The thickness (mm) of a wall. */
export const PLAN_WALL_WIDTH = 1.6
// Line weights in the 24 grid of a symbol. The furnishing keeps thin lines.
export const PLAN_STROKE_WIDTH = 1.4
export const FURNISHING_STROKE_WIDTH = 0.7
// the cross of a light point, a spot and a led take much less room in their square than the other symbols: larger on a plan, with thinner
// lines where they lie close together
export const PLAN_FACTOR = {lichtpunt: 1.25, wandlamp: 1.25, spot: 1.5, led: 2}
export const PLAN_WEIGHT = {spot: 0.8, led: 0.45}

const embeddedSymbol = (project, key) => (Array.isArray(project?.symbols) ? project.symbols.find((symbolType) => symbolType?.k === key && Array.isArray(symbolType.shapes)) : null)

/**
 * The symbol type of a symbol item: the one of its element of the eendraadschema, or its own (a loose symbol; also one of somebody else's
 * library, of which the project carries a copy); null when it is gone.
 */
export const itemTypeOf = (project, item, nodes = placeableNodes(project)) => {
    if (item.kind !== 'sym') return null
    const node = item.node ? nodes.find((candidate) => candidate.id === item.node) : null
    if (node) return typeOf(project, node.type)
    return (item.type && (allTypes(project).find((symbolType) => symbolType.k === item.type) || embeddedSymbol(project, item.type))) || null
}

/** The kind of a symbol on a plan (model/planKinds.js): 'socket', 'light', ...; null for a door, a window or a text. */
export const itemKindOf = (project, item, nodes = placeableNodes(project)) => (item.kind === 'sym' ? kindOfType(itemTypeOf(project, item, nodes)) : null)

/**
 * The items that are drawn when only some `kinds` are asked for (null or [] = everything). The building and its furnishing always are, and so are
 * the items with an id in `keep` (what is selected does not disappear).
 */
export const itemsOfKinds = (project, items, kinds, nodes = placeableNodes(project), keep = []) =>
    !kinds?.length ? items : items.filter((item) => keep.includes(item.id) || [null, 'furnishing', ...kinds].includes(itemKindOf(project, item, nodes)))
