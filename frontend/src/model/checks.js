// SPDX-License-Identifier: AGPL-3.0-only
// What is known for certain about the circuits of an existing house: which ones were tested by switching their breaker off, and what is still to
// look up or to put right. Kept in the project (project.checks, by the id of the circuit), so everybody who works on it sees the same. Pure.
//
// project.checks[id] = {status: 'tested' | 'assumed' | 'unknown', date: '2026-12-28', by, sure, ask, fix, off: [ids], on: [ids], empty: true}
//   sure / ask / fix: what is certain, what is still to look up, what is still to put right, in the words of the user
//   off / on: the elements that lost their power with the breaker off, and the ones that kept it; empty: nothing went off (a spare breaker)
import {flatten} from './tree.js'

export const TESTED = 'tested',
    ASSUMED = 'assumed',
    UNKNOWN_CIRCUIT = 'unknown'
export const CHECK_STATUSES = [TESTED, ASSUMED, UNKNOWN_CIRCUIT]
const TEXTS = ['sure', 'ask', 'fix']

export const checkOf = (project, circuitId) => project.checks?.[circuitId] || null

const isBlank = (value) => value == null || value === '' || value === false || (Array.isArray(value) && !value.length)

/** The project with what is known about a circuit changed by `patch`; an empty value takes the key out, nothing left takes the circuit out. */
export const withCheck = (project, circuitId, patch) => {
    const next = Object.fromEntries(Object.entries({...checkOf(project, circuitId), ...patch}).filter(([, value]) => !isBlank(value))),
        checks = {...project.checks}
    if (Object.keys(next).length) checks[circuitId] = next
    else delete checks[circuitId]
    return {...project, checks}
}

/**
 * What the drawing says about a circuit nobody tested: `assumed` when something is drawn on it, `unknown` when it is empty or only holds a
 * question. Never `tested`: that takes somebody who says so.
 */
const statusFromDrawing = (circuit) =>
    flatten(circuit.children).some((node) => node.type !== 'vrij' && node.type !== 'leeg') && !String(circuit.p?.tekst || '').trim().startsWith('?') ? ASSUMED : UNKNOWN_CIRCUIT

/**
 * {status, date, by, added, on} of a circuit. `added`: how many of its points (ids) came after the test, so were not seen going off; `on`: how
 * many of the points still on it kept their power. A test that saw something stay on, or that says nothing any more about half of the circuit,
 * is no proof: it counts as assumed.
 */
export const circuitStatus = (project, circuit, pointIds) => {
    const check = checkOf(project, circuit.id),
        status = CHECK_STATUSES.includes(check?.status) ? check.status : statusFromDrawing(circuit),
        ids = new Set(pointIds),
        seen = new Set([...(check?.off || []), ...(check?.on || [])]),
        on = (check?.on || []).filter((id) => ids.has(id)).length,
        // a test without a list of what went off (told by the user, or brought along from elsewhere) covers what is drawn
        // what was seen going off hangs on another circuit now: nothing is known about what is left
        moved = status === TESTED && seen.size > 0 && !check.empty && !pointIds.length,
        added = status === TESTED && (seen.size || check.empty) ? pointIds.filter((id) => !seen.has(id)).length : 0
    if (moved) return {status: statusFromDrawing(circuit), date: '', by: '', added: 0, on: 0}
    return {status: status === TESTED && (on > 0 || (added > 0 && added * 2 > pointIds.length)) ? ASSUMED : status, date: check?.date || '', by: check?.by || '', added, on}
}

/** Did the user write down that something is still to look up (ask) or to put right (fix)? */
export const openNotes = (project, key) =>
    Object.entries(project.checks || {})
        .filter(([, check]) => String(check?.[key] || '').trim())
        .map(([id, check]) => ({id, text: check[key].trim()}))

/**
 * The end of a test: `off` went dark, `on` kept its power. Everything seen and nothing stayed on, or nothing hangs on it (`empty`): tested.
 * Otherwise it is kept as far as it got. `texts`: {sure, ask, fix} as they are now.
 */
export const withTest = (project, circuitId, {pointIds, off = [], on = [], empty = false, texts = {}, date, by}) => {
    const drawn = new Set(pointIds),
        wentOff = off.filter((id) => drawn.has(id)),
        stayedOn = on.filter((id) => drawn.has(id)),
        complete = empty ? !pointIds.length : !stayedOn.length && wentOff.length === pointIds.length && pointIds.length > 0
    return withCheck(project, circuitId, {
        status: complete ? TESTED : ASSUMED,
        date,
        by,
        off: wentOff,
        on: stayedOn,
        empty,
        ...Object.fromEntries(TEXTS.filter((key) => key in texts).map((key) => [key, String(texts[key] || '').trim()])),
    })
}

/** The checks without those of circuits that are gone. The same object when there are none. */
export const withoutGoneChecks = (project) => {
    if (!project.checks) return project
    const circuits = new Set(project.een.flatMap((page) => flatten(page.tree)).filter((node) => node.type === 'kring').map((node) => node.id)),
        kept = Object.entries(project.checks).filter(([id]) => circuits.has(id))
    return kept.length === Object.keys(project.checks).length ? project : {...project, checks: Object.fromEntries(kept)}
}
