// SPDX-License-Identifier: AGPL-3.0-only
// Pure helpers for assigning circuit letters at the end of a project (never automatically) and generating breaker sticker labels per board.
// Letters follow the order of the boards (project.een), keep every existing letter, produce no duplicates, and explain every skipped letter.
import {circuitLetter, isDifferentialProtection, nextCircuitLetter} from './boardLayout.js'
import {circuitRoomNames} from './rooms.js'
import {parseSpecs} from './rules.js'
import {flatten} from './tree.js'
import {symbolName, typeOf} from '../symbols/symbolLibrary.js'

const BOUNDARY_TYPES = new Set(['kring', 'diff', 'bord', 'subbord', 'zekering'])
const CAPITAL_START = /^\p{Lu}/u

/** What a circuit feeds on its own (for a readable fallback name when p.tekst is empty). */
const ownDescription = (project, circuit) => {
    const subboard = (circuit.children || []).find((child) => child.type === 'subbord')
    if (subboard) return (subboard.p?.tekst || subboard.label || symbolName(typeOf(project, subboard.type))).trim()
    const names = [],
        visit = (nodes) =>
            (nodes || []).forEach((node) => {
                if (BOUNDARY_TYPES.has(node.type)) return
                const text = (node.label || '').trim() || symbolName(typeOf(project, node.type))
                if (text && !names.includes(text)) names.push(text)
                visit(node.children)
            })
    visit(circuit.children)
    if (!names.length) return ''
    return names.length <= 2 ? names.join(', ') : `${names[0]}, ${names[1]} (+${names.length - 2})`
}

/** Readable circuit name: the circuit's own text, else what hangs under it. */
export const circuitDisplayName = (project, circuit) => (circuit.p?.tekst || '').trim() || ownDescription(project, circuit)

/** Readable breaker rating for a board sticker label, e.g. '16 A', '25 A · 30 mA', or ''. */
export const circuitAmps = (circuit) => {
    const properties = circuit.p || {}
    if (properties.bescherming === 'geen') return ''
    const rawAmp = String(properties.amp ?? '').trim(),
        amp = rawAmp || (parseSpecs(circuit.info).amp != null ? String(parseSpecs(circuit.info).amp) : '')
    if (!amp) return ''
    const rating = /^\d+(?:[.,]\d+)?$/.test(amp) ? `${amp} A` : amp
    if (isDifferentialProtection(properties) && properties.delta) return `${rating} · ${properties.delta} mA`
    return rating
}

/** 0-based sequence index of a standard letter ('A' -> 0, 'Z' -> 25, 'AA' -> 26), or -1 for other marks like 'K2'. */
const letterIndex = (letter) => {
    if (!/^[A-Z]{1,2}$/.test(letter)) return -1
    return letter.length === 1 ? letter.charCodeAt(0) - 65 : (letter.charCodeAt(0) - 64) * 26 + (letter.charCodeAt(1) - 65)
}

/**
 * Proposes circuit letters across all boards in board order without mutating `project`.
 * - Every existing non-empty circuit label is kept untouched (action: 'keep').
 * - Every unlabeled circuit receives the next free letter via nextCircuitLetter / circuitLetter (action: 'assign'), with no duplicates.
 * - Pre-existing duplicates and existing letters skipped over during assignment are reported explicitly so nothing happens silently.
 */
export function proposeLetters(project) {
    const pages = project?.een || [],
        existingByKey = new Map(),
        allCircuits = []

    pages.forEach((page, pageIndex) => {
        const circuits = flatten(page.tree || []).filter((node) => node.type === 'kring')
        circuits.forEach((node) => {
            const current = (node.label || '').trim(),
                record = {
                    node,
                    nodeId: node.id,
                    pageIndex,
                    pageName: page.name || '',
                    current,
                    name: circuitDisplayName(project, node),
                    amp: circuitAmps(node),
                }
            allCircuits.push(record)
            if (current) {
                const key = current.toUpperCase()
                if (!existingByKey.has(key)) existingByKey.set(key, [])
                existingByKey.get(key).push({nodeId: node.id, pageIndex, pageName: record.pageName, name: record.name, label: current})
            }
        })
    })

    const duplicates = [...existingByKey.entries()]
        .filter(([, list]) => list.length > 1)
        .map(([letter, circuits]) => ({letter, circuits}))

    // Virtual pool of taken circuit labels so nextCircuitLetter advances cleanly without ever generating a duplicate.
    const takenNodes = [...existingByKey.keys()].map((label) => ({type: 'kring', label, children: []}))
    let maxAssignedIndex = -1

    const entries = allCircuits.map((record) => {
        if (record.current) {
            const key = record.current.toUpperCase()
            return {
                nodeId: record.nodeId,
                pageIndex: record.pageIndex,
                pageName: record.pageName,
                current: record.current,
                proposed: record.current,
                action: 'keep',
                reason: 'existing',
                duplicate: (existingByKey.get(key)?.length || 0) > 1,
                invalid: !CAPITAL_START.test(record.current),
                name: record.name,
                amp: record.amp,
            }
        }
        const proposed = nextCircuitLetter(takenNodes)
        takenNodes.push({type: 'kring', label: proposed, children: []})
        const idx = letterIndex(proposed)
        if (idx > maxAssignedIndex) maxAssignedIndex = idx
        return {
            nodeId: record.nodeId,
            pageIndex: record.pageIndex,
            pageName: record.pageName,
            current: '',
            proposed,
            action: 'assign',
            reason: 'missing',
            duplicate: false,
            invalid: false,
            name: record.name,
            amp: record.amp,
        }
    })

    // Explain every existing letter that fell inside the assigned range and was therefore passed over.
    const skippedLetters = []
    for (let index = 0; index < maxAssignedIndex; index++) {
        const letter = circuitLetter(index)
        if (existingByKey.has(letter)) skippedLetters.push({letter, usedBy: existingByKey.get(letter)})
    }

    const changes = entries.filter((entry) => entry.action === 'assign'),
        boards = pages
            .map((page, pageIndex) => {
                const boardEntries = entries.filter((entry) => entry.pageIndex === pageIndex)
                return {
                    pageIndex,
                    pageId: page.id,
                    pageName: page.name || '',
                    entries: boardEntries,
                    assignedCount: boardEntries.filter((entry) => entry.action === 'assign').length,
                    keptCount: boardEntries.filter((entry) => entry.action === 'keep').length,
                }
            })
            .filter((board) => board.entries.length > 0)

    return {
        entries,
        changes,
        boards,
        skippedLetters,
        duplicates,
        total: entries.length,
        assignedCount: changes.length,
        keptCount: entries.length - changes.length,
    }
}

const mapTree = (nodes, assignments) => {
    let changed = false
    const next = (nodes || []).map((node) => {
        const nextChildren = node.children?.length ? mapTree(node.children, assignments) : node.children,
            proposed = node.type === 'kring' ? assignments.get(node.id) : undefined,
            labelChanged = proposed !== undefined && proposed !== node.label
        if (!labelChanged && nextChildren === node.children) return node
        changed = true
        return {...node, ...(labelChanged ? {label: proposed} : {}), ...(nextChildren !== node.children ? {children: nextChildren} : {})}
    })
    return changed ? next : nodes
}

/**
 * Applies a letter proposal (the object returned by `proposeLetters`, or a list of `{nodeId, proposed}` / `{id, letter}` entries)
 * in a single immutable update so `setProject` records one undo step. Never mutates `project`.
 */
export function applyLetters(project, proposal) {
    if (!project || !proposal) return project
    const list = Array.isArray(proposal) ? proposal : proposal.changes || []
    const assignments = new Map()
    list.forEach((entry) => {
        const id = entry?.nodeId ?? entry?.id,
            letter = String(entry?.proposed ?? entry?.letter ?? '').trim()
        if (id != null && letter) assignments.set(id, letter)
    })
    if (!assignments.size) return project

    let changed = false
    const een = (project.een || []).map((page) => {
        const nextTree = mapTree(page.tree, assignments)
        if (nextTree === page.tree) return page
        changed = true
        return {...page, tree: nextTree}
    })
    return changed ? {...project, een} : project
}

/**
 * Generates sticker label rows per distribution board (one entry per board that has circuits):
 * `[{pageIndex, pageId, kast, labels: [{nodeId, letter, naam, ampère, plaats}]}]`.
 */
export function boardLabels(project) {
    const pages = project?.een || []
    return pages
        .map((page, pageIndex) => {
            const circuits = flatten(page.tree || []).filter((node) => node.type === 'kring')
            return {
                pageIndex,
                pageId: page.id,
                kast: page.name || '',
                labels: circuits.map((circuit) => ({
                    nodeId: circuit.id,
                    letter: (circuit.label || '').trim(),
                    naam: circuitDisplayName(project, circuit),
                    ampère: circuitAmps(circuit),
                    plaats: circuitRoomNames(project, circuit),
                })),
            }
        })
        .filter((board) => board.labels.length > 0)
}

const csvCell = (value) => {
    const text = value == null ? '' : String(value)
    return /[;"\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
}

const DEFAULT_CSV_HEADERS = ['Kast', 'Letter', 'Naam', 'Ampère', 'Plaats']

/**
 * Exports board sticker labels as CSV (UTF-8 BOM, `;` separator, CRLF — opens straight in columns in Belgian Excel).
 * Accepts either the result of `boardLabels(project)` or a `project` directly.
 */
export function labelsCsv(boardsOrProject, headers = DEFAULT_CSV_HEADERS) {
    const boards = Array.isArray(boardsOrProject) ? boardsOrProject : boardLabels(boardsOrProject),
        rows = [headers]
    boards.forEach((board) => {
        board.labels.forEach((row) => {
            rows.push([board.kast, row.letter, row.naam, row.ampère, row.plaats])
        })
    })
    return '\uFEFF' + rows.map((cells) => cells.map(csvCell).join(';')).join('\r\n') + '\r\n'
}
