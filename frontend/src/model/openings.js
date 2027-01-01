// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Doors and windows of a floor plan: their types, their real default widths and how they follow the wall they are on. An opening is an item
// {kind: 'door' | 'window', x, y, r, w, type?, f?, m?, k?}: w its width on the sheet (mm), f = opens to the other side of the wall, m = the
// hinge (or the side it slides to) on the other end, k = the curvature of a curved wall there. Without `type` it is what older projects
// have: an ordinary door with one leaf, or a fixed window.
import {nearestOnWall, pointOnWall, positionOnWall, wallLength} from './wallArc.js'
import {fromSheet, round2} from './geometry.js'

/** The types to choose from, the first one the default (it is not stored); width = the real width (m) of a new one. */
export const OPENING_TYPES = {
    door: [
        {id: 'single', width: 0.9},
        {id: 'double', width: 1.6},
        {id: 'sliding', width: 0.9},
        {id: 'pocket', width: 0.9},
        {id: 'folding', width: 0.9},
        {id: 'garage', width: 2.5},
        {id: 'open', width: 1},
    ],
    window: [
        {id: 'fixed', width: 1.2},
        {id: 'turn', width: 0.9},
        {id: 'tilt', width: 0.9},
        {id: 'turntilt', width: 0.9},
        {id: 'double', width: 1.4},
        {id: 'sliding', width: 2.4},
    ],
}
/** The range of the width slider (real metres). */
export const OPENING_WIDTHS = {min: 0.4, max: 6, step: 0.05}

export const isOpening = (item) => item?.kind === 'door' || item?.kind === 'window'
export const defaultOpeningType = (kind) => OPENING_TYPES[kind][0].id
/** The type of a door or window (a type this version does not know is drawn as the default one). */
export const openingTypeOf = (item) =>
    OPENING_TYPES[item.kind].some((type) => type.id === item.type) ? item.type : defaultOpeningType(item.kind)
/** The real width (m) of a new door or window of this type. */
export const defaultWidth = (kind, type) => (OPENING_TYPES[kind].find((candidate) => candidate.id === type) || OPENING_TYPES[kind][0]).width
/** The `type` to store: nothing for the default one, so plans look the same to an older Plugged. */
export const storedType = (kind, type) => (type === defaultOpeningType(kind) ? undefined : type)

// the types where turning the opening round (f: the other side of the wall) or mirroring it (m: the other end) changes the drawing
export const canFlip = (item) => !(item.kind === 'window' && ['fixed', 'sliding'].includes(openingTypeOf(item))) && !(item.kind === 'door' && ['pocket', 'open'].includes(openingTypeOf(item)))
export const canMirror = (item) => {
    const type = openingTypeOf(item)
    return item.kind === 'door' ? ['single', 'sliding', 'pocket', 'folding'].includes(type) : ['turn', 'turntilt', 'sliding'].includes(type)
}

/** The height of the triangle of a tilting window (mm), kept small: it stands for the direction, not for a size. */
export const tiltDepth = (width) => Math.min(5, Math.max(1.5, width * 0.25))
/** What an opening covers in its own frame (the wall along x, opening to -y): {x1, y1, x2, y2}. */
export const openingExtent = (item) => {
    const w = item.w || 10,
        half = w / 2,
        type = openingTypeOf(item),
        depth =
            item.kind === 'door'
                ? {single: w, double: half, sliding: 3, pocket: 1, folding: w / 4, garage: w * 0.8, open: 1}[type]
                : {fixed: 1, sliding: 1, turn: w * 0.71 + 1, tilt: tiltDepth(w) + 1, turntilt: w * 0.71 + 1, double: half * 0.71 + 1}[type]
    return {x1: type === 'pocket' ? -half - w : -half, y1: -depth, x2: half, y2: item.kind === 'door' ? 0 : 1}
}

/** An opening is on a wall when its middle is this close to it (mm). */
const ON_WALL = 0.5
const sameWall = (a, b) => a.x1 === b.x1 && a.y1 === b.y1 && a.x2 === b.x2 && a.y2 === b.y2 && (a.b || 0) === (b.b || 0)

/**
 * The items after the walls changed from `before` to `after`: a door or window stays on its wall. A wall that moved takes it along; when one
 * end moved, it keeps its distance to the other end (and stays within the wall). `except` = ids that are placed already (moved themselves).
 */
export const followOpenings = (items, before, after, except = new Set()) => {
    const next = new Map(after.map((wall) => [wall.id, wall]))
    if (!before.some((wall) => next.has(wall.id) && !sameWall(wall, next.get(wall.id)))) return items
    return items.map((item) => {
        if (!isOpening(item) || except.has(item.id)) return item
        const host = before.reduce((best, wall) => {
            const near = nearestOnWall(wall, item)
            return near.distance <= ON_WALL && (!best || near.distance < best.near.distance) ? {wall, near} : best
        }, null)
        const wall = host && next.get(host.wall.id)
        if (!wall || sameWall(host.wall, wall)) return item
        const old = host.wall,
            dx = wall.x1 - old.x1,
            dy = wall.y1 - old.y1
        if (Math.abs(wall.x2 - old.x2 - dx) < 1e-6 && Math.abs(wall.y2 - old.y2 - dy) < 1e-6 && (wall.b || 0) === (old.b || 0))
            return {...item, x: round2(item.x + dx), y: round2(item.y + dy)}
        const oldLength = wallLength(old),
            length = wallLength(wall)
        if (!length || !oldLength) return item
        const along = positionOnWall(old, item) * oldLength,
            startMoved = Math.hypot(dx, dy) > 1e-6,
            endMoved = Math.hypot(wall.x2 - old.x2, wall.y2 - old.y2) > 1e-6,
            wanted = !startMoved ? along : !endMoved ? length - (oldLength - along) : (along / oldLength) * length,
            half = (item.w || 10) / 2,
            place = length <= 2 * half ? length / 2 : Math.max(half, Math.min(length - half, wanted)),
            point = pointOnWall(wall, place / length),
            now = nearestOnWall(wall, point),
            turned = Math.round(((item.r || 0) - host.near.angle) / 180) % 2 !== 0,
            {k: _bend, ...rest} = item
        return {
            ...rest,
            x: round2(point.x),
            y: round2(point.y),
            r: round2(now.angle + (turned ? 180 : 0)),
            ...(now.curvature ? {k: Math.round((turned ? -1 : 1) * now.curvature * 1e5) / 1e5} : {}),
        }
    })
}

/** The real width (m) of an opening at the scale of its page. */
export const realWidth = (item, scale) => fromSheet(item.w || 10, scale)
