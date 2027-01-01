// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Curved walls. A wall {x1, y1, x2, y2} may have a bend `b`: how far (sheet mm) the middle of the wall lies from the straight line between
// its ends, measured along the left normal of that line (-dy, dx). The wall is then the arc of a circle through both ends and that middle;
// without `b` (or nearly 0) it is straight. The rest of the editor works on walls through these functions: the drawing (an SVG arc), the
// rooms and their area (the arc as short straight pieces), box selection, the length (along the arc) and doors and windows on it.

/** Below this bend (mm) a wall is straight. */
export const STRAIGHT = 0.05
/** The pieces an arc is cut into where straight segments are needed (rooms, box selection). */
const PIECES = 24

const chordOf = (wall) => {
    const dx = wall.x2 - wall.x1,
        dy = wall.y2 - wall.y1,
        length = Math.hypot(dx, dy)
    return {dx, dy, length, mid: {x: (wall.x1 + wall.x2) / 2, y: (wall.y1 + wall.y2) / 2}, normal: length ? {x: -dy / length, y: dx / length} : {x: 0, y: 0}}
}

export const isCurved = (wall) => Math.abs(Number(wall.b) || 0) >= STRAIGHT && Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1) > 0.01

// the angle in (-π, π]
const normalised = (angle) => {
    let value = angle
    while (value <= -Math.PI) value += 2 * Math.PI
    while (value > Math.PI) value -= 2 * Math.PI
    return value
}

/** The circle of a curved wall: {cx, cy, r, start, sweep (signed angle from the first end to the second, through the middle), mid}; null when straight. */
export const arcOf = (wall) => {
    if (!isCurved(wall)) return null
    const b = Number(wall.b),
        {length, mid, normal} = chordOf(wall),
        r = (length * length) / 4 / (2 * Math.abs(b)) + Math.abs(b) / 2,
        top = {x: mid.x + normal.x * b, y: mid.y + normal.y * b},
        // the centre lies from the middle of the arc towards (and past) the chord, at distance r
        cx = top.x - Math.sign(b) * normal.x * r,
        cy = top.y - Math.sign(b) * normal.y * r,
        start = Math.atan2(wall.y1 - cy, wall.x1 - cx),
        half = normalised(Math.atan2(top.y - cy, top.x - cx) - start)
    return {cx, cy, r, start, sweep: 2 * half, mid: top}
}

/** The point of the wall at `t` (0 at the first end, 1 at the second), along the arc of a curved wall. */
export const pointOnWall = (wall, t) => {
    const arc = arcOf(wall)
    if (!arc) return {x: wall.x1 + (wall.x2 - wall.x1) * t, y: wall.y1 + (wall.y2 - wall.y1) * t}
    const angle = arc.start + arc.sweep * t
    return {x: arc.cx + arc.r * Math.cos(angle), y: arc.cy + arc.r * Math.sin(angle)}
}

/** The line weight a wall without a thickness of its own is drawn with (mm on the sheet). */
export const DEFAULT_THICKNESS = 1.6
/** How thick a wall is on the sheet (mm): its own thickness `t`, else the standard line. */
export const thicknessOf = (wall) => (Number(wall.t) > 0 ? Number(wall.t) : DEFAULT_THICKNESS)

/** Half of what a wall takes on the sheet; standard = that of a wall without a thickness of its own (on A3 that line is wider too). */
export const halfThickness = (wall, standard = DEFAULT_THICKNESS / 2) => (Number(wall.t) > 0 ? Number(wall.t) / 2 : standard)

/** Where along the wall (0 at the first end, 1 at the second) the point of the wall nearest to `point` is. */
export const positionOnWall = (wall, point) => {
    const arc = arcOf(wall)
    if (arc) return Math.max(0, Math.min(1, normalised(Math.atan2(point.y - arc.cy, point.x - arc.cx) - arc.start) / arc.sweep))
    const dx = wall.x2 - wall.x1,
        dy = wall.y2 - wall.y1
    return Math.max(0, Math.min(1, ((point.x - wall.x1) * dx + (point.y - wall.y1) * dy) / (dx * dx + dy * dy || 1)))
}

/** The middle of the wall: where its bend handle is. */
export const wallMiddle = (wall) => arcOf(wall)?.mid || chordOf(wall).mid

/** The wall as points along it: its two ends when straight, `pieces` + 1 points along the arc when curved. */
export const wallPoints = (wall, pieces = PIECES) =>
    isCurved(wall) ? Array.from({length: pieces + 1}, (_, index) => pointOnWall(wall, index / pieces)) : [{x: wall.x1, y: wall.y1}, {x: wall.x2, y: wall.y2}]

/** The wall as straight walls (itself when straight, short pieces of its arc when curved), for what works on straight segments. */
export const straightPieces = (wall) => {
    if (!isCurved(wall)) return [wall]
    const points = wallPoints(wall)
    return points.slice(1).map((point, index) => ({...wall, b: undefined, x1: points[index].x, y1: points[index].y, x2: point.x, y2: point.y}))
}

/** The SVG path of a wall: a line, or an arc. */
export const wallPath = (wall) => {
    const arc = arcOf(wall)
    if (!arc) return `M${wall.x1},${wall.y1}L${wall.x2},${wall.y2}`
    const large = Math.abs(arc.sweep) > Math.PI ? 1 : 0,
        sweep = arc.sweep > 0 ? 1 : 0
    return `M${wall.x1},${wall.y1}A${round(arc.r)},${round(arc.r)} 0 ${large} ${sweep} ${wall.x2},${wall.y2}`
}

/** The length of the wall on the sheet (mm): along the arc of a curved wall. */
export const wallLength = (wall) => {
    const arc = arcOf(wall)
    return arc ? Math.abs(arc.sweep) * arc.r : chordOf(wall).length
}

/**
 * The bend that puts the middle of the wall at `point` (a dragged handle): the distance of the point from the straight line between the
 * ends, along its left normal; 0 when that is less than `straightWithin` mm (back to a straight wall).
 */
export const bendTowards = (wall, point, straightWithin = 0.6) => {
    const {mid, normal, length} = chordOf(wall)
    if (!length) return 0
    const bend = (point.x - mid.x) * normal.x + (point.y - mid.y) * normal.y
    return Math.abs(bend) < straightWithin ? 0 : round(bend)
}

/**
 * The point of the wall nearest to `point`: {x, y, distance, angle (degrees, the direction of the wall there), curvature (1 / radius,
 * signed: positive when the centre lies to the right of that direction, as the y-axis of a door or window turned by `angle`; 0 when
 * straight)}.
 */
export const nearestOnWall = (wall, point) => {
    const arc = arcOf(wall)
    if (!arc) {
        const dx = wall.x2 - wall.x1,
            dy = wall.y2 - wall.y1,
            along = Math.max(0, Math.min(1, ((point.x - wall.x1) * dx + (point.y - wall.y1) * dy) / (dx * dx + dy * dy || 1))),
            x = wall.x1 + along * dx,
            y = wall.y1 + along * dy
        return {x, y, distance: Math.hypot(x - point.x, y - point.y), angle: (Math.atan2(dy, dx) * 180) / Math.PI, curvature: 0}
    }
    // the angle of the point seen from the centre, kept within the arc
    const t = Math.max(0, Math.min(1, normalised(Math.atan2(point.y - arc.cy, point.x - arc.cx) - arc.start) / arc.sweep)),
        angle = arc.start + arc.sweep * t,
        x = arc.cx + arc.r * Math.cos(angle),
        y = arc.cy + arc.r * Math.sin(angle),
        // the direction of travel along the arc (from the first end to the second)
        direction = angle + (arc.sweep > 0 ? Math.PI / 2 : -Math.PI / 2)
    return {
        x,
        y,
        distance: Math.hypot(x - point.x, y - point.y),
        angle: (direction * 180) / Math.PI,
        // turning right (clockwise on the screen, sweep > 0) puts the centre on the right: the +y side of the direction
        curvature: (arc.sweep > 0 ? 1 : -1) / arc.r,
    }
}

const round = (value) => Math.round(value * 100) / 100
