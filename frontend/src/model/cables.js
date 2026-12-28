// SPDX-License-Identifier: AGPL-3.0-only
// The cables of many circuits at once: a proposal that goes with the breaker (never filled in by itself: what is in the wall is what counts), and
// the same cable, placement or conduit written on every circuit that was chosen, as one change. Pure.
import {circuitInfo} from './boardLayout.js'
import {differentialNote, differentialProperties, differentialText} from './differentialValues.js'
import {CABLE_FOR_BREAKER} from './generateOneWire.js'
import {LIMITS, parseSpecs} from './rules.js'
import {flatten} from './tree.js'

const MIN_SECTION_WITH_SOCKETS = LIMITS.minSectionWithSockets

/**
 * The cable that usually goes with this breaker, or '' when its rating is not known: at least 2,5 mm² with a socket on it (AREI 5.2.1.2), five
 * conductors behind a breaker of three or four poles.
 */
export const proposedCable = (row) => {
    const amp = Number(row.amp)
    let cable = CABLE_FOR_BREAKER[amp] || ''
    if (!cable) return ''
    if (row.points?.some((point) => point.kind === 'socket') && parseSpecs(cable).mm2 < MIN_SECTION_WITH_SOCKETS) cable = 'XVB Cca 3G2,5'
    return row.poles >= 3 ? cable.replace(/\b3G/, '5G') : cable
}

/** The largest breaker this cable may hang behind (A), or null when that cannot be told from its text. */
export const largestBreaker = (cable) => LIMITS.cable[parseSpecs(cable).mm2] ?? null

/** What is wrong with a cable on this circuit: 'thin' for its breaker, 'sockets' too thin for sockets, or null. */
export const cableProblem = (row, cable = row.cable) => {
    const section = parseSpecs(cable).mm2,
        largest = largestBreaker(cable)
    if (section == null) return null
    if (largest != null && Number(row.amp) > largest) return 'thin'
    return section < MIN_SECTION_WITH_SOCKETS && row.points?.some((point) => point.kind === 'socket') ? 'sockets' : null
}

const changeNodes = (project, change) => {
    const walk = (nodes) => {
        let changed = false
        const next = nodes.map((node) => {
            const children = walk(node.children),
                own = change(node),
                result = own === node && children === node.children ? node : {...own, children}
            if (result !== node) changed = true
            return result
        })
        return changed ? next : nodes
    }
    return {...project, een: project.een.map((page) => ({...page, tree: walk(page.tree)}))}
}

/** The circuits `ids` with these properties ({kabel, plaatsing, inbuis, amp, ...}; `patchOf(id)` for a value per circuit), as one change. */
export const withCircuitProperties = (project, ids, patchOf) => {
    const wanted = new Set(ids)
    return changeNodes(project, (node) => {
        if (node.type !== 'kring' || !wanted.has(node.id)) return node
        const patch = typeof patchOf === 'function' ? patchOf(node.id) : patchOf
        if (!patch || !Object.keys(patch).length) return node
        const p = {...node.p, ...patch}
        return {...node, p, info: circuitInfo(p)}
    })
}

/** The differentials that stand on their own on a board: [{id, node, page, board, name, circuits, amp, delta, diffType, poles}]. */
export const differentialRows = (project) =>
    project.een.flatMap((page, index) =>
        flatten(page.tree)
            .filter((node) => node.type === 'diff')
            .map((node) => {
                const p = differentialProperties(node)
                return {id: node.id, node, page: index, board: page.name, name: node.label?.trim() || '', circuits: flatten(node.children).filter((child) => child.type === 'kring').length, amp: p.amp || '', delta: p.delta || '', diffType: p.diffType || '', poles: p.polen || ''}
            }),
    )

/** The project with the values of one differential changed by `patch` ({amp, delta, diffType, polen}). */
export const withDifferential = (project, id, patch) =>
    changeNodes(project, (node) => {
        if (node.id !== id || node.type !== 'diff') return node
        const p = {...differentialProperties(node), ...patch}
        return {...node, p, info: differentialText(p, differentialNote(node))}
    })
