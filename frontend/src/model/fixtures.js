// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Fixtures of a floor plan drawn to scale: stairs, kitchen and sanitary ware. An item {kind: 'fix', type, x, y, r, w, h, m?, n?}: x, y its
// middle, w its width along the wall and h its depth (mm on the sheet, real sizes at the scale of the page), its back at -h/2 (against the
// wall), m mirrored, n the number of steps of a stairs. Unlike symbols they follow the scale and are not part of the eendraadschema.
import {nearestOnWall, thicknessOf} from './wallArc.js'
import {round2} from './geometry.js'

/** Per group the fixtures with their real width and depth (m); steps: a stairs, with the number of steps of a new one. */
export const FIXTURE_GROUPS = [
    {
        id: 'stairs',
        types: [
            {id: 'stair', w: 0.9, h: 2.8, steps: 14},
            {id: 'stairL', w: 2.1, h: 2.1, steps: 14},
            {id: 'stairU', w: 1.9, h: 2.4, steps: 14},
            {id: 'stairSpiral', w: 1.6, h: 1.6, steps: 14},
        ],
    },
    {
        id: 'kitchen',
        types: [
            {id: 'counter', w: 1.8, h: 0.6},
            {id: 'sink', w: 1.2, h: 0.6},
            {id: 'hob', w: 0.6, h: 0.6},
            {id: 'tall', w: 0.6, h: 0.6},
            {id: 'island', w: 1.8, h: 0.9},
        ],
    },
    {
        id: 'sanitary',
        types: [
            {id: 'wc', w: 0.4, h: 0.65},
            {id: 'basin', w: 0.6, h: 0.48},
            {id: 'basin2', w: 1.2, h: 0.48},
            {id: 'shower', w: 0.9, h: 0.9},
            {id: 'bath', w: 1.7, h: 0.75},
            {id: 'bidet', w: 0.38, h: 0.56},
        ],
    },
]
export const FIXTURE_TYPES = Object.fromEntries(FIXTURE_GROUPS.flatMap((group) => group.types.map((type) => [type.id, {...type, group: group.id}])))

/** The key of a fixture in the palette: fix:<type>. */
export const FIXTURE_PREFIX = 'fix:'
export const isFixtureKey = (key) => typeof key === 'string' && key.startsWith(FIXTURE_PREFIX)
export const fixtureOfKey = (key) => (isFixtureKey(key) ? key.slice(FIXTURE_PREFIX.length) : null)
export const isFixture = (item) => item?.kind === 'fix'
export const isStairs = (item) => FIXTURE_TYPES[item?.type]?.group === 'stairs'
export const STEP_LIMITS = [3, 30]
export const stepsOf = (item) => Math.max(STEP_LIMITS[0], Math.min(STEP_LIMITS[1], Math.round(Number(item.n) || FIXTURE_TYPES[item.type]?.steps || 14)))

/** A new fixture of this type with its middle at `point`, at its real size at 1:scale. */
export const newFixture = (id, type, point, scale) => {
    const {w, h} = FIXTURE_TYPES[type]
    return {id, kind: 'fix', type, x: point.x, y: point.y, r: 0, w: round2((w * 1000) / scale), h: round2((h * 1000) / scale)}
}

/** Closer than this (mm) to the face of a wall the back of a fixture goes against it. */
const WALL_REACH = 4
// what stands free in the room
const FREE = new Set(['island', 'stairSpiral', 'stair', 'stairL', 'stairU'])

/** The fixture with its middle at `position`; its back against the wall when one is close by (stairs and an island stay as they are). */
export const placedFixture = (item, position, walls) => {
    const placed = {...item, x: round2(position.x), y: round2(position.y)}
    if (FREE.has(item.type)) return placed
    const near = walls.reduce((best, wall) => {
        const at = nearestOnWall(wall, position)
        return !best || at.distance - thicknessOf(wall) / 2 < best.gap ? {...at, wall, gap: at.distance - thicknessOf(wall) / 2} : best
    }, null)
    // on the line of the wall itself there is no side to choose
    if (!near || near.distance < 0.05 || near.gap > item.h / 2 + WALL_REACH) return placed
    const nx = (position.x - near.x) / near.distance,
        ny = (position.y - near.y) / near.distance,
        offset = thicknessOf(near.wall) / 2 + item.h / 2
    return {...placed, x: round2(near.x + nx * offset), y: round2(near.y + ny * offset), r: round2((Math.atan2(-nx, ny) * 180) / Math.PI) || 0}
}
