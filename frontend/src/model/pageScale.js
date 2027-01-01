// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The scale of one page (page.schaal, model/geometry.js pageScaleOf): a site plan at 1:200 next to floor plans at 1:50. When the scale of a
// page with a drawing changes, the drawing can keep its real sizes: it is redrawn larger or smaller on the sheet, around its middle. Symbols
// and texts keep their size on the paper (they are not drawn to scale); walls, doors, windows, wires, boxes and the plan behind it follow.

/** The scales offered for a page. */
export const PAGE_SCALES = [20, 25, 50, 75, 100, 200, 250, 500]

const round2 = (value) => Math.round(value * 100) / 100

/** The middle of what is drawn on a page (walls, items, wires, boxes), or null for an empty page. */
const middleOf = (page) => {
    const xs = [],
        ys = []
    const add = (point) => {
        if (Number.isFinite(point?.x) && Number.isFinite(point?.y)) xs.push(point.x), ys.push(point.y)
    }
    for (const wall of [...(page.walls || []), ...(page.boxes || [])]) add({x: wall.x1, y: wall.y1}), add({x: wall.x2, y: wall.y2})
    for (const item of page.items || []) add(item)
    for (const wire of page.wires || []) [wire.a, wire.b, ...(wire.points || [])].forEach((point) => point?.item == null && add(point))
    return xs.length ? {x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2} : null
}

/** Whether a page has something drawn on it (a new scale then asks what to do with the drawing). */
export const pageHasDrawing = (page) => !!middleOf(page)

/**
 * The page with its drawing `factor` times as large on the sheet (old scale / new scale: from 1:50 to 1:100 is 0.5), around its middle,
 * so the real sizes stay. The plan behind it (underlay) follows.
 */
export function rescaledPage(page, factor) {
    const underlay = page.underlay,
        middle = middleOf(page) || (underlay ? {x: underlay.x + underlay.w / 2, y: underlay.y + underlay.h / 2} : null)
    if (!middle || !(factor > 0) || factor === 1) return page
    const x = (value) => round2(middle.x + (value - middle.x) * factor),
        y = (value) => round2(middle.y + (value - middle.y) * factor),
        point = (end) => (end && end.item == null && Number.isFinite(end.x) ? {...end, x: x(end.x), y: y(end.y)} : end),
        line = (wall) => ({...wall, x1: x(wall.x1), y1: y(wall.y1), x2: x(wall.x2), y2: y(wall.y2), ...(wall.b ? {b: round2(wall.b * factor)} : {}), ...(wall.t ? {t: round2(wall.t * factor)} : {})})
    const scaled = {
        ...page,
        walls: (page.walls || []).map(line),
        items: (page.items || []).map((item) => {
            // the devices and rails of a distribution board follow their board
            if (item.kind === 'din' || item.kind === 'rail') return item
            const moved = {...item, x: x(item.x), y: y(item.y)}
            // a door or window: its width is a real width; on a curved wall its bend (1/radius) follows
            if (item.kind === 'door' || item.kind === 'window') return {...moved, w: round2((item.w || 10) * factor), ...(item.k ? {k: Math.round((item.k / factor) * 1e5) / 1e5} : {})}
            // a fixture (stairs, kitchen, sanitary ware) has a real width and depth
            if (item.kind === 'fix') return {...moved, w: round2(item.w * factor), h: round2(item.h * factor)}
            return moved
        }),
    }
    if (page.wires) scaled.wires = page.wires.map((wire) => ({...wire, a: point(wire.a), b: point(wire.b), points: (wire.points || []).map(point)}))
    if (page.boxes) scaled.boxes = page.boxes.map(line)
    if (page.underlay) scaled.underlay = {...page.underlay, x: x(page.underlay.x), y: y(page.underlay.y), w: round2(page.underlay.w * factor), h: round2(page.underlay.h * factor)}
    return scaled
}

/** The page with everything drawn on it moved by `(dx, dy)` mm on the sheet (e.g. to centre a plan on A3). */
export function translatedPage(page, dx, dy) {
    if (!dx && !dy) return page
    const x = (value) => round2(value + dx),
        y = (value) => round2(value + dy),
        point = (end) => (end && end.item == null && Number.isFinite(end.x) ? {...end, x: x(end.x), y: y(end.y)} : end),
        line = (wall) => ({...wall, x1: x(wall.x1), y1: y(wall.y1), x2: x(wall.x2), y2: y(wall.y2)})
    const moved = {
        ...page,
        walls: (page.walls || []).map(line),
        items: (page.items || []).map((item) => (item.kind === 'din' || item.kind === 'rail' ? item : {...item, x: x(item.x), y: y(item.y)})),
    }
    if (page.wires) moved.wires = page.wires.map((wire) => ({...wire, a: point(wire.a), b: point(wire.b), points: (wire.points || []).map(point)}))
    if (page.boxes) moved.boxes = page.boxes.map(line)
    if (page.underlay) moved.underlay = {...page.underlay, x: x(page.underlay.x), y: y(page.underlay.y)}
    return moved
}
