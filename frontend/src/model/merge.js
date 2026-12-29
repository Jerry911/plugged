// SPDX-License-Identifier: AGPL-3.0-only
// Two people worked on the same project at the same time (or one of them without a connection): their work is put together, change by change,
// with the version both started from as the measure of who changed what. Pure.
//
// What one of them changed is taken from that one; what both changed the same way is no problem; what both changed differently is a conflict:
// `mine` wins until the user chooses otherwise. Elements are compared by their id, wherever they were moved to, so a circuit that one gives a
// cable and the other moves behind a differential ends up with both.
import {flatten} from './tree.js'
import {keepOrphanSymbols} from './project.js'
import {circuitInfo} from './boardLayout.js'
import {differentialInfo} from './differentialValues.js'

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
export const same = (a, b) => {
    if (a === b) return true
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((value, index) => same(value, b[index]))
    if (!isObject(a) || !isObject(b)) return false
    // a key without a value is the same as no key: JSON leaves it out
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((key) => same(a[key], b[key]))
}
const hasIds = (list) => Array.isArray(list) && list.length > 0 && list.every((entry) => isObject(entry) && entry.id != null)

// The text of a circuit or differential that is written from its properties says nothing by itself: one who changes the cable and one who changes
// the breaker would seem to disagree about it. It is written again from the properties of both.
// (Not one with more in it: a differential 'S' has that in its text only.)
const writtenText = (node) => (!node.p ? null : node.type === 'kring' ? circuitInfo(node.p) : node.type === 'diff' ? differentialInfo(node.p) : null)
const isWritten = (node) => !!node.info && node.info === writtenText(node)
const ROOT = '\u0000page:'

/** The order of `ids` when both may have moved things: the order of the one who changed it, with what the other added after its neighbour. */
const mergedOrder = (base, mine, theirs, keep) => {
    const common = (list, others) => list.filter((id) => others.every((other) => other.includes(id))),
        moved = !same(common(mine, [base, theirs]), common(base, [mine, theirs])),
        [first, second] = moved ? [mine, theirs] : [theirs, mine],
        result = first.filter((id) => keep.has(id))
    second.forEach((id, index) => {
        if (!keep.has(id) || result.includes(id)) return
        // after the nearest one before it that is there
        const before = second.slice(0, index).reverse().find((other) => result.includes(other))
        result.splice(before === undefined ? 0 : result.indexOf(before) + 1, 0, id)
    })
    return result
}

/** Merges `mine` and `theirs`, which both started from `base`: {project, conflicts: [{key, path, mine, theirs}]}. `choices[key]` = 'theirs' takes the other one. */
export const mergeProjects = (base, mine, theirs, choices = {}) => {
    const conflicts = []
    const decide = (path, own, other) => {
        const key = path.join('/')
        conflicts.push({key, path, mine: own, theirs: other})
        return choices[key] === 'theirs' ? other : own
    }
    const merge = (was, own, other, path) => {
        if (same(own, other) || same(was, other)) return own
        if (same(was, own)) return other
        if (isObject(own) && isObject(other)) return mergeObjects(was, own, other, path)
        if (Array.isArray(own) && Array.isArray(other)) {
            if ([own, other].every((list) => !list.length || hasIds(list))) return mergeLists(Array.isArray(was) ? was : [], own, other, path)
            // a list of plain values (ids that are hidden, points that went off): a set
            if ([...own, ...other].every((value) => typeof value !== 'object')) {
                const before = Array.isArray(was) ? was : []
                return [...own.filter((value) => other.includes(value) || !before.includes(value)), ...other.filter((value) => !own.includes(value) && !before.includes(value))]
            }
        }
        return decide(path, own, other)
    }
    const mergeObjects = (was, own, other, path, skip = []) => {
        const before = isObject(was) ? was : {},
            result = {}
        for (const key of new Set([...Object.keys(own), ...Object.keys(other)])) {
            if (skip.includes(key)) continue
            const value = merge(before[key], own[key], other[key], [...path, key])
            if (value !== undefined) result[key] = value
        }
        return result
    }
    const mergeElement = (was, own, other, path) => {
        if (same(own, other) || same(was, own) || same(was, other) || !isWritten(own) || !isWritten(other)) return mergeObjects(was, own, other, path)
        const merged = mergeObjects(was, own, other, path, ['info'])
        return {...merged, info: writtenText(merged)}
    }
    // a list of things with an id: symbols, walls, wires, texts, own symbols
    const mergeLists = (was, own, other, path) => {
        const [before, a, b] = [was, own, other].map((list) => new Map(list.map((entry) => [entry.id, entry]))),
            result = new Map()
        for (const id of new Set([...a.keys(), ...b.keys()])) {
            const [w, m, o] = [before.get(id), a.get(id), b.get(id)]
            if (m && o) result.set(id, same(m, o) ? m : mergeObjects(w, m, o, [...path, id]))
            else if (!w) result.set(id, m || o)
            // one took it away; the other changed it in the meantime: it stays, unless the user says otherwise
            else if (!same(w, m || o)) {
                const kept = decide([...path, id], m, o)
                if (kept) result.set(id, kept)
            }
        }
        return mergedOrder([...before.keys()], [...a.keys()], [...b.keys()], result).map((id) => result.get(id))
    }

    // The eendraadschema: every element by its id with the element (or page) it hangs under, so one that was moved is still the same
    const index = (project) => {
        const nodes = new Map(),
            pages = new Map(),
            walk = (list, parent) => list.forEach(({children, ...own}) => (nodes.set(own.id, {own, parent, order: null}), walk(children || [], own.id)))
        ;(project.een || []).forEach(({tree, ...page}) => (pages.set(page.id, page), walk(tree || [], ROOT + page.id)))
        const children = new Map()
        nodes.forEach((node, id) => children.set(node.parent, [...(children.get(node.parent) || []), id]))
        return {nodes, pages, children}
    }
    const mergeTrees = () => {
        const [was, own, other] = [base, mine, theirs].map(index),
            pages = mergeLists([...was.pages.values()], [...own.pages.values()], [...other.pages.values()], ['een']),
            pageIds = new Set(pages.map((page) => ROOT + page.id)),
            kept = new Map(),
            restored = []
        for (const id of new Set([...own.nodes.keys(), ...other.nodes.keys()])) {
            const [w, m, o] = [was, own, other].map((side) => side.nodes.get(id))
            if (m && o) {
                const parent = m.parent === o.parent || w?.parent === o.parent ? m.parent : w?.parent === m.parent ? o.parent : decide(['een', id, 'parent'], m.parent, o.parent)
                kept.set(id, {own: mergeElement(w?.own, m.own, o.own, ['een', id]), parent})
            } else if (!w) kept.set(id, {...(m || o)})
            else if (!same(w.own, (m || o).own) || w.parent !== (m || o).parent) {
                // taken away by one, changed by the other: when it stays, so does what hung under it
                if (decide(['een', id], m?.own, o?.own)) {
                    kept.set(id, {...(m || o)})
                    restored.push({id, side: m ? own : other})
                }
            }
        }
        restored.forEach(({id, side}) => {
            const add = (parent) =>
                (side.children.get(parent) || []).forEach((child) => {
                    if (!kept.has(child)) kept.set(child, {...side.nodes.get(child)})
                    add(child)
                })
            add(id)
        })
        const all = [own, other, was]
        // what stays needs what it hangs under: a board that one took away while the other added a circuit to it is still there
        const restoreParents = () => {
            for (const [, node] of kept) {
                let parent = node.parent
                while (!parent.startsWith(ROOT) && !kept.has(parent)) {
                    const found = all.map((side) => side.nodes.get(parent)).find(Boolean)
                    if (!found) break
                    kept.set(parent, {...found})
                    parent = found.parent
                }
                if (parent.startsWith(ROOT) && !pageIds.has(parent)) {
                    const found = all.map((side) => side.pages.get(parent.slice(ROOT.length))).find(Boolean)
                    if (found) (pages.push(found), pageIds.add(parent))
                }
            }
        }
        const loops = (id) => {
            const seen = new Set()
            for (let at = id; at && !at.startsWith(ROOT); at = kept.get(at)?.parent) {
                if (seen.has(at)) return at === id
                seen.add(at)
            }
            return false
        }
        // two moves that hang things under each other: a tree has no circles, so one of them goes where it hung in one version, or else at the
        // top of the first page. That can bring back something it hung under, so look again.
        const tried = new Map()
        restoreParents()
        for (let again = true; again; ) {
            again = false
            for (const [id, node] of kept) {
                if (!loops(id)) continue
                const attempt = tried.get(id) || 0
                node.parent = [other, was, own][attempt]?.nodes.get(id)?.parent ?? (attempt < 3 ? node.parent : ROOT + pages[0].id)
                tried.set(id, attempt + 1)
                again = true
                break
            }
            if (again) restoreParents()
        }
        const childrenOf = new Map()
        kept.forEach((node, id) => childrenOf.set(node.parent, [...(childrenOf.get(node.parent) || []), id]))
        const build = (parent) => {
            const ids = childrenOf.get(parent) || [],
                order = mergedOrder(was.children.get(parent) || [], own.children.get(parent) || [], other.children.get(parent) || [], new Set(ids))
            // (one that hangs here in neither version: moved here by the repair above)
            return [...order, ...ids.filter((id) => !order.includes(id))].map((id) => ({...kept.get(id).own, children: build(id)}))
        }
        return pages.map((page) => ({...page, tree: build(ROOT + page.id)}))
    }

    // A symbol whose element one of them took away became a loose one there (keepOrphanSymbols). When the element is there after all, so is the link.
    const relinked = (project) => {
        const elements = new Set(project.een.flatMap((page) => flatten(page.tree)).map((node) => node.id)),
            linksOf = (side) => new Map(['sit', 'wire'].flatMap((list) => (side[list] || []).flatMap((page) => page.items || [])).filter((item) => item.node).map((item) => [item.id, item])),
            sides = [mine, theirs].map(linksOf),
            before = linksOf(base),
            relink = (item) => {
                const linked = !item.node && before.has(item.id) && sides.map((side) => side.get(item.id)).find((other) => other && elements.has(other.node))
                if (!linked) return item
                const {type: _type, mark: _mark, h: _h, ...rest} = item
                return {...rest, ...(linked.mark === undefined ? {} : {mark: linked.mark}), node: linked.node}
            }
        return Object.fromEntries(Object.entries(project).map(([key, value]) => [key, (key === 'sit' || key === 'wire') && Array.isArray(value) ? value.map((page) => ({...page, items: (page.items || []).map(relink)})) : value]))
    }

    // (`symbols` is a copy of the own symbols, made again with every save)
    const merged = mergeObjects(base, mine, theirs, [], ['een', 'symbols']),
        symbols = mine.symbols || theirs.symbols
    let project = relinked({...merged, ...(symbols ? {symbols} : {}), een: mergeTrees()})
    // symbols on the plans whose element is gone are loose again, as after any other change
    for (const side of [theirs, mine, base]) project = keepOrphanSymbols(side, project)
    return {project, conflicts}
}

/** Is this still a project to work with: pages, no element twice, nothing lost of what both have? */
export const isSound = (project, ...sides) => {
    // (each took away the sheet the other one kept: a project without sheets cannot be shown)
    if (!Array.isArray(project?.een) || !project.een.length || !project.sit?.length || (project.wire && !project.wire.length)) return false
    const ids = project.een.flatMap((page) => flatten(page.tree)).map((node) => node.id),
        present = new Set(ids)
    if (present.size !== ids.length) return false
    const [first, ...others] = sides.map((side) => new Set(side.een.flatMap((page) => flatten(page.tree)).map((node) => node.id)))
    return !first || [...first].every((id) => present.has(id) || others.some((other) => !other.has(id)))
}
