// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Boards on pages of their own: an aansluiting (the top of a page) can say which sub board (onderbord) of another page it is (p.voeding =
// the id of that element). The pages stay separate drawings; Controleer then knows what lies in front of the board. Everything works per
// aansluiting: a page may have more than one, each with its own feed or none.
import {ancestorIdsOf, findNode, flatten} from './tree.js'
import {nodeName} from './project.js'

/** The tops of all pages: [{page, top}]. */
const topsOf = (project) => project.een.flatMap((page) => page.tree.map((top) => ({page, top})))

// what the aansluiting says, whether it makes sense or not: {page, top (of the page the board is on), board}
const saidFeed = (project, top) => {
    if (top.type !== 'aansluiting' || !top.p?.voeding) return null
    for (const other of topsOf(project)) {
        const board = other.top.id !== top.id && findNode([other.top], top.p.voeding)
        if (board) return {...other, board}
    }
    return null
}

/**
 * The sub board an aansluiting is: {page, top, board}, or null when it says nothing, when that board is gone, or when it would feed itself
 * through other boards (a circle is no link: each board in it is looked at as if it stood alone).
 */
export const feedOf = (project, top) => {
    const feed = saidFeed(project, top),
        seen = new Set()
    for (let next = feed; next && !seen.has(next.top.id); next = saidFeed(project, next.top)) {
        if (next.top.id === top.id) return null
        seen.add(next.top.id)
    }
    return feed
}

/**
 * The elements in front of an aansluiting, from the grid down to the sub board it is (that one included): what the ancestors of its elements
 * would be if it were drawn there. [] for one that is not linked.
 */
export const elementsBefore = (project, top) => {
    const feed = feedOf(project, top)
    if (!feed) return []
    const path = (ancestorIdsOf([feed.top], feed.board.id) || []).map((id) => findNode([feed.top], id))
    return [...elementsBefore(project, feed.top), ...path, feed.board]
}

// the ids of the tops that hang behind a top, directly or through others (itself included)
const topsBehind = (project, top, found = new Set()) => {
    if (found.has(top.id)) return found
    found.add(top.id)
    topsOf(project).forEach((other) => saidFeed(project, other.top)?.top.id === top.id && topsBehind(project, other.top, found))
    return found
}

/**
 * The sub boards an aansluiting can be, to choose from: [{id, name, page}]. Those under another aansluiting, without the ones behind this one
 * (a board cannot feed itself) and without the ones another aansluiting already is.
 */
export const feedChoices = (project, top) => {
    const behind = topsBehind(project, top),
        taken = new Set(
            topsOf(project)
                .filter((other) => other.top.id !== top.id)
                .map((other) => other.top.p?.voeding)
                .filter((id) => id && id !== top.p?.voeding),
        )
    return topsOf(project)
        .filter((other) => !behind.has(other.top.id))
        .flatMap((other) =>
            flatten([other.top])
                .filter((node) => node.type === 'subbord' && !taken.has(node.id))
                .map((node) => ({id: node.id, name: nodeName(project, node), page: other.page.name})),
        )
}

/** What hangs under an element, also on the pages a sub board is drawn on: (node) => its children. */
export const childrenAcrossPages = (project) => {
    const drawnAs = new Map()
    topsOf(project).forEach(({top}) => {
        const id = feedOf(project, top)?.board.id
        if (id) drawnAs.set(id, [...(drawnAs.get(id) || []), top])
    })
    return (node) => (drawnAs.has(node.id) ? [...node.children, ...drawnAs.get(node.id)] : node.children)
}

/** Copied elements without the feed they had: a copy of a board is another board, which is not that sub board. */
export const withoutFeeds = (nodes) =>
    nodes.map((node) => {
        if (node.type !== 'aansluiting' || !node.p?.voeding) return node
        const {voeding: _feed, ...p} = node.p
        return {...node, p}
    })
