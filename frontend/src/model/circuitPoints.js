// SPDX-License-Identifier: AGPL-3.0-only
// Which circuit and which page every element of the eendraadschema belongs to. Pure.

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
