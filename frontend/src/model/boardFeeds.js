// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Boards on pages of their own: the aansluiting at the top of a page can say which sub board (onderbord) of another page it is
// (p.voeding = the id of that element). The pages stay separate drawings; Controleer then knows what lies in front of the board.
import {ancestorIdsOf, findNode, flatten} from './tree.js'
import {nodeName} from './project.js'

/** The aansluiting of a page that says which board feeds it, and that board: {connection, page (of the board), board}, or null. */
export const feedOf = (project, page) => {
    const connection = page.tree.find((node) => node.type === 'aansluiting' && node.p?.voeding)
    if (!connection) return null
    for (const other of project.een) {
        const board = other !== page && findNode(other.tree, connection.p.voeding)
        if (board) return {connection, page: other, board}
    }
    return null
}

/**
 * The elements in front of a page, from the grid down to the sub board it is (that one included): what the ancestors of its elements would
 * be if it were drawn there. [] for a page that is not linked; a circle of pages stops where it closes.
 */
export const elementsBefore = (project, page, seen = new Set()) => {
    const feed = seen.has(page) ? null : feedOf(project, page)
    if (!feed) return []
    const inFront = elementsBefore(project, feed.page, new Set([...seen, page])),
        path = (ancestorIdsOf(feed.page.tree, feed.board.id) || []).map((id) => findNode(feed.page.tree, id))
    return [...inFront, ...path, feed.board]
}

/** The pages that hang behind a page, directly or through others (the page itself included). */
const pagesBehind = (project, page, found = new Set()) => {
    if (found.has(page)) return found
    found.add(page)
    project.een.forEach((other) => feedOf(project, other)?.page === page && pagesBehind(project, other, found))
    return found
}

/**
 * The sub boards a page can be, to choose from: [{id, name, page}]. Those of the other pages, without the pages behind this one (a board
 * cannot feed itself) and without the ones another page already is.
 */
export const feedChoices = (project, page) => {
    const behind = pagesBehind(project, page),
        taken = new Set(project.een.filter((other) => other !== page).map((other) => feedOf(project, other)?.board.id))
    return project.een
        .filter((other) => !behind.has(other))
        .flatMap((other) =>
            flatten(other.tree)
                .filter((node) => node.type === 'subbord' && !taken.has(node.id))
                .map((node) => ({id: node.id, name: nodeName(project, node), page: other.name})),
        )
}

/** What hangs under an element, also on the page a sub board is drawn on: (node) => its children. */
export const childrenAcrossPages = (project) => {
    const drawnOn = new Map(project.een.map((page) => [feedOf(project, page)?.board.id, page.tree]))
    drawnOn.delete(undefined)
    return (node) => (drawnOn.has(node.id) ? [...node.children, ...drawnOn.get(node.id)] : node.children)
}
