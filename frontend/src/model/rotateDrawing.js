// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// A drawing (or a part of it) turned a quarter as a whole, around its middle: to turn a plan drawn tall so it fills the landscape sheet, or
// the other way round. Walls, doors, windows, symbols, wires, boxes and distribution boards all turn with it, and with the whole page the
// plan behind it (underlay) too. Texts and boards stay upright (they turn around their middle, so they stay readable), the devices and
// rails of a board follow their board, and the end of a wire on a symbol stays on its connection point.
import {itemBox, unionBox, wallBox} from './geometry.js'
import {boardGeometry, withBoardBoxes} from './dinBoard.js'

/** The drawing area of the sheet (above the title block), in mm: what is turned is kept on it when it can be. */
export const DRAWING_AREA = {x0: 2, y0: 2, x1: 295, y1: 183}

const round2 = (value) => Math.round(value * 100) / 100
const normalAngle = (degrees) => round2((((degrees % 360) + 360) % 360) % 360)
const isFreePoint = (end) => end && end.item == null && Number.isFinite(end.x) && Number.isFinite(end.y)
const onBoard = (item) => item.kind === 'din' || item.kind === 'rail'

/** The box around the elements of a page with these ids (all of them when `ids` is null), or null when there are none. */
export const drawingBox = (page, ids = null) => {
    const chosen = (element) => !ids || ids.has(element.id),
        boxes = []
    ;(page.walls || []).filter(chosen).forEach((wall) => boxes.push(wallBox(wall)))
    ;(page.boxes || []).filter(chosen).forEach((box) => boxes.push(wallBox(box)))
    withBoardBoxes(page.items || [])
        .filter((item) => chosen(item) && !onBoard(item))
        .forEach((item) => {
            const box = itemBox(item)
            if ([box.x0, box.y0, box.x1, box.y1].every(Number.isFinite)) boxes.push(box)
        })
    ;(page.wires || [])
        .filter(chosen)
        .forEach((wire) =>
            [wire.a, wire.b, ...(wire.points || [])].filter(isFreePoint).forEach((point) => boxes.push({x0: point.x, y0: point.y, x1: point.x, y1: point.y})),
        )
    return unionBox(boxes)
}

/** Whether a page has anything to turn. */
export const hasDrawing = (page) => !!drawingBox(page)

/**
 * The page with the elements of `ids` (everything when `ids` is null) turned `turns` quarters clockwise (-1: anticlockwise) around their
 * middle; `grid` (mm, 0 for none) keeps the middle on the raster so walls drawn on it stay on it. What is turned is shifted to stay on the
 * drawing area when it fits there. With the whole page the plan behind it turns too. Returns {page, fits}: fits is false when the turned
 * drawing is larger than the drawing area (a smaller scale of the page makes it fit).
 */
export function rotatedDrawing(page, ids = null, turns = 1, grid = 0) {
    // a page with only the plan behind it turns around the middle of the plan
    const underlay = !ids && page.underlay,
        box =
            drawingBox(page, ids) ||
            (underlay
                ? {
                      x0: underlay.x,
                      y0: underlay.y,
                      x1: underlay.x + underlay.w,
                      y1: underlay.y + underlay.h,
                  }
                : null)
    if (!box) return {page, fits: true}
    const quarter = ((Math.round(turns) % 4) + 4) % 4
    if (!quarter) return {page, fits: true}
    const snap = (value) => (grid > 0 ? Math.round(value / grid) * grid : round2(value)),
        centre = {x: snap((box.x0 + box.x1) / 2), y: snap((box.y0 + box.y1) / 2)},
        // a quarter clockwise on the sheet (y points down): right of the middle goes below it
        turnOnce = ({x, y}) => ({
            x: centre.x - (y - centre.y),
            y: centre.y + (x - centre.x),
        }),
        turn = (point) => {
            let turned = point
            for (let step = 0; step < quarter; step++) turned = turnOnce(turned)
            return turned
        },
        degrees = quarter * 90,
        chosen = (element) => !ids || ids.has(element.id)

    // first turned around the middle, then shifted onto the drawing area: shift() is applied at the end
    let shift = {x: 0, y: 0}
    const at = (point) => ({
        x: round2(point.x + shift.x),
        y: round2(point.y + shift.y),
    })
    const build = () => {
        const line = (wall) => {
            const a = at(turn({x: wall.x1, y: wall.y1})),
                b = at(turn({x: wall.x2, y: wall.y2}))
            // the bend of a wall is on the same side of it after a turn: it stays as it is
            return {...wall, x1: a.x, y1: a.y, x2: b.x, y2: b.y}
        }
        const shownItems = withBoardBoxes(page.items || [])
        const items = (page.items || []).map((item, index) => {
            if (!chosen(item) || onBoard(item)) return item
            if (item.kind === 'board') {
                const g = boardGeometry(item),
                    middle = at(turn({x: item.x + g.width / 2, y: item.y + g.height / 2}))
                return {
                    ...item,
                    x: round2(middle.x - g.width / 2),
                    y: round2(middle.y - g.height / 2),
                }
            }
            if (item.kind === 'text') {
                // upright: its middle turns, the text keeps its angle
                const textBox = itemBox(shownItems[index]),
                    middle = {
                        x: (textBox.x0 + textBox.x1) / 2,
                        y: (textBox.y0 + textBox.y1) / 2,
                    },
                    moved = at(turn(middle))
                return {
                    ...item,
                    x: round2(item.x + moved.x - middle.x),
                    y: round2(item.y + moved.y - middle.y),
                }
            }
            const position = at(turn(item))
            return {...item, ...position, r: normalAngle((item.r || 0) + degrees)}
        })
        const turned = {
            ...page,
            walls: (page.walls || []).map((wall) => (chosen(wall) ? line(wall) : wall)),
            items,
        }
        const point = (end) => (isFreePoint(end) ? {...end, ...at(turn(end))} : end)
        if (page.wires)
            turned.wires = page.wires.map((wire) =>
                chosen(wire)
                    ? {
                          ...wire,
                          a: point(wire.a),
                          b: point(wire.b),
                          points: (wire.points || []).map(point),
                      }
                    : wire,
            )
        if (page.boxes) turned.boxes = page.boxes.map((box) => (chosen(box) ? line(box) : box))
        if (!ids && page.underlay) {
            const {underlay} = page,
                middle = at(
                    turn({
                        x: underlay.x + underlay.w / 2,
                        y: underlay.y + underlay.h / 2,
                    }),
                ),
                r = normalAngle((underlay.r || 0) + degrees),
                {r: _old, ...rest} = underlay
            turned.underlay = {
                ...rest,
                x: round2(middle.x - underlay.w / 2),
                y: round2(middle.y - underlay.h / 2),
                ...(r ? {r} : {}),
            }
        }
        return turned
    }

    // shift what was turned onto the drawing area, or centre it there when it is too large
    const turnedBox = drawingBox(build(), ids),
        area = DRAWING_AREA,
        along = (low, high, areaLow, areaHigh) =>
            high - low > areaHigh - areaLow
                ? (areaLow + areaHigh) / 2 - (low + high) / 2
                : low < areaLow
                  ? areaLow - low
                  : high > areaHigh
                    ? areaHigh - high
                    : 0
    if (!turnedBox) return {page: build(), fits: true}
    const fits = turnedBox.x1 - turnedBox.x0 <= area.x1 - area.x0 && turnedBox.y1 - turnedBox.y0 <= area.y1 - area.y0
    shift = {
        x: along(turnedBox.x0, turnedBox.x1, area.x0, area.x1),
        y: along(turnedBox.y0, turnedBox.y1, area.y0, area.y1),
    }
    // a shift of whole raster steps keeps walls drawn on the raster on it
    const steps = (value) => Math.sign(value) * Math.ceil(Math.abs(value) / grid - 1e-9) * grid
    if (grid > 0 && fits) shift = {x: steps(shift.x), y: steps(shift.y)}
    return {page: build(), fits}
}
