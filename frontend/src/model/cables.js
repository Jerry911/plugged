// SPDX-License-Identifier: AGPL-3.0-only
// The cables of many circuits at once: a proposal that goes with the breaker (never filled in by itself: what is in the wall is what counts), and
// the same cable, placement or conduit written on every circuit that was chosen, as one change. Pure.
import {circuitInfo, isDifferentialProtection} from './boardLayout.js'
import {differentialNote, differentialProperties, differentialText} from './differentialValues.js'
import {CABLE_FOR_BREAKER} from './generateOneWire.js'
import {cableTypeOf, hasConductorCount, LIMITS, parseSpecs} from './rules.js'
import {flatten} from './tree.js'

/**
 * The properties of a circuit: its own, completed from its text where they are missing (an older project, or one drawn by hand, has 'B16 2,5mm²'
 * there and nothing else). Without this, writing the cable would wipe the breaker out of that text.
 */
export const circuitProperties = (node) => {
    const p = node.p || {},
        info = node.info || '',
        curve = /\b([BCDK])\s*(\d{1,3})\b/.exec(info),
        poles = /\b(\d)\s*P\b/i.exec(info),
        amp = curve?.[2] ?? parseSpecs(info).amp,
        rest = info
            .replace(/\b[BCDK]\s*\d{1,3}\b/, '')
            .replace(/\b\d\s*P\b/i, '')
            .replace(/^\s*\d{1,3}\s*A?\b(?!\s*(?:mm|[Gg]\d|[xX]\s*\d|[,.]\d))/, '')
            .trim(),
        read = {...(curve ? {curve: curve[1]} : {}), ...(amp ? {amp: Number(amp)} : {}), ...(poles ? {polen: Number(poles[1])} : {}), ...(rest ? {kabel: rest} : {})}
    // (an empty property is a choice of the user, a missing one is not)
    return {...Object.fromEntries(Object.entries(read).filter(([key]) => p[key] === undefined)), ...p}
}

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

/** What is wrong with a cable on this circuit: 'thin' for its breaker, 'sockets' too thin for sockets, 'small' for any circuit, or null. */
export const cableProblem = (row, cable = row.cable) => {
    const section = parseSpecs(cable).mm2,
        largest = largestBreaker(cable)
    if (section == null) return null
    if (largest != null && Number(row.amp) > largest) return 'thin'
    if (section < MIN_SECTION_WITH_SOCKETS && row.points?.some((point) => point.kind === 'socket')) return 'sockets'
    return section < LIMITS.minSection ? 'small' : null
}

/** What the schema still has to say about a circuit (AREI 3.1.2.2 a): its breaker, the cable with its type, conductors and section, and how it is placed. */
export const missingSpecs = (row) => {
    // a circuit in series behind another one goes on in the cable of that one
    if (row.behind && !row.cable) return []
    return [
        ...(!row.unprotected && !Number(row.amp) ? ['breaker'] : []),
        ...(!row.cable || !cableTypeOf(row.cable) || !hasConductorCount(row.cable) || parseSpecs(row.cable).mm2 == null ? ['cable'] : []),
        ...(row.placement ? [] : ['placement']),
    ]
}
/** 'C20', 'C 20 A' or '20' as {curve, amp}; null when it is neither. */
export const readBreaker = (text) => {
    const match = /^\s*([BCDK])?\s*(\d{1,3})\s*A?\s*$/i.exec(text)
    return match ? {...(match[1] ? {curve: match[1].toUpperCase()} : {}), amp: Number(match[2])} : null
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
        const p = {...circuitProperties(node), ...patch}
        return {...node, p, info: circuitInfo(p)}
    })
}

/**
 * Every differential: one of its own on a board, the one of the connection (main) and one that protects a single circuit: [{id, node, page,
 * board, name, kind: 'diff' | 'main' | 'circuit', circuits, amp, delta, diffType, poles}].
 */
export const differentialRows = (project) =>
    project.een.flatMap((page, index) =>
        flatten(page.tree)
            .filter((node) => node.type === 'diff' || ((node.type === 'aansluiting' || node.type === 'kring') && isDifferentialProtection(node.p)))
            .map((node) => {
                const p = node.type === 'diff' ? differentialProperties(node) : node.p,
                    kind = {diff: 'diff', aansluiting: 'main', kring: 'circuit'}[node.type]
                return {id: node.id, node, page: index, board: page.name, name: node.label?.trim() || p.tekst || '', kind, circuits: flatten(node.children).filter((child) => child.type === 'kring').length, amp: p.amp || '', delta: p.delta || '', diffType: p.diffType || '', poles: p.polen || ''}
            }),
    )

/** The project with the values of one differential changed by `patch` ({amp, delta, diffType, polen}). */
export const withDifferential = (project, id, patch) =>
    changeNodes(project, (node) => {
        if (node.id !== id) return node
        if (node.type !== 'diff') {
            const own = {...node.p, ...patch}
            return {...node, p: own, ...(node.type === 'kring' ? {info: circuitInfo(own)} : {})}
        }
        const p = {...differentialProperties(node), ...patch}
        return {...node, p, info: differentialText(p, differentialNote(node))}
    })
