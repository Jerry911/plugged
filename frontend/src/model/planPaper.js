// SPDX-License-Identifier: AGPL-3.0-only
// How the situatieschema pages are printed: A4 as drawn (default), A4 recto-verso (sockets & appliances on the front, lighting & controls on
// the back, halving the density per side), or A3 (drawn larger on a 420 x 297 mm landscape sheet at the largest standard scale that fits).
// The editor and the saved page stay on A4: only the printed sheets follow project.planStyle.paper.
import {t} from '../i18n/translate.js'
import {planShapesOf} from '../symbols/planShapes.js'
import {unionBounds} from '../symbols/shapeHit.js'
import {formatLength, pageScaleOf} from './geometry.js'
import {centredTextBox, itemBox, symbolExtent} from './labelPlacement.js'
import {PAGE_SCALES, pageHasDrawing, rescaledPage, translatedPage} from './pageScale.js'
import {pageTitle} from './pageTitle.js'
import {
    FURNISHING_STROKE_WIDTH,
    itemKindOf,
    itemTypeOf,
    PLAN_DEFAULT_SIZE,
    PLAN_FACTOR,
    PLAN_STROKE_WIDTH,
    PLAN_SYMBOL_SCALE_DEFAULT,
    PLAN_WALL_WIDTH,
    PLAN_WEIGHT,
} from './planItems.js'
import {kindOfType, withPlanStyle} from './planKinds.js'
import {placeableNodes} from './project.js'
import {halfThickness, isCurved, nearestOnWall, wallLength, wallMiddle, wallPoints} from './wallArc.js'

/** The paper choices for printing the floor plans: A4 (default), A4 recto-verso ('duplex'), or A3 ('a3'). */
export const PLAN_PAPERS = ['a4', 'duplex', 'a3']

/** Sheet dimensions in mm and the drawing area above the 20 mm title block (5 mm frame margin all around). */
export const SHEET_SIZES = {
    a4: {width: 297, height: 210, footerTop: 185, area: {x1: 5, y1: 5, x2: 292, y2: 185}},
    a3: {width: 420, height: 297, footerTop: 272, area: {x1: 5, y1: 5, x2: 415, y2: 272}},
}

/** The two sides of a recto-verso floor plan: front = sockets & appliances, back = lighting & controls. */
export const DUPLEX_GROUPS = [
    {id: 'power', kinds: ['socket', 'appliance']},
    {id: 'light', kinds: ['light', 'control']},
]

// On A3 the extra room between symbols is the point: symbols, marks and texts grow only a little while the building grows with the scale.
export const A3_SYMBOL_FACTOR = 1.1

const A3_MARGIN_SIDE = 4,
    A3_MARGIN_TOP = 4,
    // leave room at the bottom for the page name (baseline at footerTop - 2)
    A3_MARGIN_BOTTOM = 8,
    // extra breathing room around symbols when checking if a scale fits (for their markings)
    MARK_ALLOWANCE = 4,
    // a symbol whose edge was within this distance (mm) of a wall surface on A4 is treated as mounted on that wall
    WALL_TOUCH_TOLERANCE = 0.6,
    LENGTH_FONT_SIZE = 2.4

const round2 = (value) => Math.round(value * 100) / 100

/** The chosen paper for printing floor plans: 'a4' (default and for any unknown value), 'duplex', or 'a3'. */
export const planPaperOf = (project) => (PLAN_PAPERS.includes(project?.planStyle?.paper) ? project.planStyle.paper : 'a4')

/** A copy of `project` with `planStyle.paper` set; keeps other keys of `planStyle` and omits `paper` for the default 'a4'. */
export const withPlanPaper = (project, paper) => withPlanStyle(project, 'paper', PLAN_PAPERS.includes(paper) && paper !== 'a4' ? paper : undefined)

/** The physical sheet dimensions for 'a4' or 'a3' (anything else = 'a4'). */
export const sheetSizeOf = (paper) => SHEET_SIZES[paper === 'a3' ? 'a3' : 'a4']

/** Sheet dimensions and jsPDF format read from a rendered `<svg class="sheet">` element's viewBox (falls back to A4). */
export const svgSheetSize = (svg) => {
    const parts = String(svg?.getAttribute?.('viewBox') || '')
        .trim()
        .split(/[\s,]+/)
        .map(Number)
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
        const format = parts[2] > 350 ? 'a3' : 'a4'
        return {width: parts[2], height: parts[3], format}
    }
    return {width: SHEET_SIZES.a4.width, height: SHEET_SIZES.a4.height, format: 'a4'}
}

/**
 * The two recto-verso parts of a plan page when it contains electrical symbols from BOTH groups (sockets/appliances AND lighting/controls);
 * null when it only has one group or none (stays a single sheet).
 */
export const duplexPartsOf = (project, page, nodes = placeableNodes(project)) => {
    let hasPower = false,
        hasLight = false
    for (const item of page?.items || []) {
        const kind = itemKindOf(project, item, nodes)
        if (kind === 'socket' || kind === 'appliance') hasPower = true
        else if (kind === 'light' || kind === 'control') hasLight = true
        if (hasPower && hasLight) return DUPLEX_GROUPS
    }
    return null
}

/** The printed title of one side of a recto-verso floor plan (e.g. "Gelijkvloers: stopcontacten en toestellen"). */
export const duplexTitle = (page, partId) => {
    const base = pageTitle(page),
        part = t('planPrint.duplex.' + partId)
    if (!base) return part ? part[0].toUpperCase() + part.slice(1) : ''
    return t('planPrint.duplex.title', {title: base, part})
}

const pageSymScale = (page) => (page.wires ? 1 : Number(page.symScale) || PLAN_SYMBOL_SCALE_DEFAULT)

const symbolShapesOf = (project, item, nodes) => {
    const node = item.node ? nodes.find((candidate) => candidate.id === item.node) : null,
        symbolType = itemTypeOf(project, item, nodes)
    if (!symbolType) return null
    const properties = node ? node.p : {h: item.h, v: item.v}
    return planShapesOf(symbolType, properties)
}

const symbolDrawnSize = (page, item, symbolType) =>
    (item.s || PLAN_DEFAULT_SIZE.sym) * pageSymScale(page) * (PLAN_FACTOR[symbolType?.k] || 1)

const symbolStrokeWidth = (symbolType) =>
    kindOfType(symbolType) === 'furnishing' ? FURNISHING_STROKE_WIDTH : PLAN_WEIGHT[symbolType?.k] || PLAN_STROKE_WIDTH

/**
 * When a plan is scaled up by `factor` on A3 while electrical symbols only grow by `symFactor`, a symbol that touched a wall on A4 would
 * drift `(factor - symFactor) * (dist - wallHalf)` mm away from the wall surface. Pulling it back along the wall normal(s) it touched
 * keeps every socket, wall lamp or board flush against its wall while keeping the extra spacing along the wall.
 */
const wallPullback = (origWalls, origItem, extent, factor, symFactor) => {
    if (factor <= symFactor || !origWalls.length) return {dx: 0, dy: 0}
    const hits = []
    for (const wall of origWalls) {
        const near = nearestOnWall(wall, origItem),
            wallHalf = halfThickness(wall, PLAN_WALL_WIDTH / 2),
            dx = origItem.x - near.x,
            dy = origItem.y - near.y,
            dist = Math.hypot(dx, dy)
        if (dist <= wallHalf + 1e-4) continue
        const ux = dx / dist,
            uy = dy / dist,
            // how far the symbol's drawn lines reach from its centre towards this wall (-u)
            reach = (ux > 0 ? -extent.x1 * ux : extent.x2 * -ux) + (uy > 0 ? -extent.y1 * uy : extent.y2 * -uy),
            gap = dist - wallHalf - reach
        if (gap <= WALL_TOUCH_TOLERANCE) hits.push({gap, off: dist - wallHalf, ux, uy})
    }
    if (!hits.length) return {dx: 0, dy: 0}
    hits.sort((a, b) => a.gap - b.gap)
    // apply the closest touching wall, plus a second nearly-orthogonal wall if the symbol sits snug in a corner (never double-shift collinear walls)
    const applied = []
    let shiftX = 0,
        shiftY = 0
    for (const hit of hits) {
        if (applied.some((prev) => Math.abs(prev.ux * hit.ux + prev.uy * hit.uy) >= 0.3)) continue
        const pull = (factor - symFactor) * hit.off
        shiftX -= hit.ux * pull
        shiftY -= hit.uy * pull
        applied.push(hit)
        if (applied.length === 2) break
    }
    return {dx: shiftX, dy: shiftY}
}

/** Bounding box of a wall's real length label (handles straight and curved walls; null for walls shorter than 2 mm). */
export const wallLengthBox = (wall, scale, offset = 3, fontSize = LENGTH_FONT_SIZE) => {
    const labelPoint = (from, to) => {
        const flipped = to.x < from.x || (to.x === from.x && to.y < from.y),
            [start, end] = flipped ? [to, from] : [from, to],
            dx = end.x - start.x,
            dy = end.y - start.y,
            length = Math.hypot(dx, dy)
        if (length < 2) return null
        return {
            x: (start.x + end.x) / 2 + (dy / length) * offset,
            y: (start.y + end.y) / 2 - (dx / length) * offset,
            angle: (Math.atan2(dy, dx) * 180) / Math.PI,
            text: formatLength(length, scale),
        }
    }
    let label
    if (!isCurved(wall)) label = labelPoint({x: wall.x1, y: wall.y1}, {x: wall.x2, y: wall.y2})
    else {
        const middle = wallMiddle(wall),
            {angle} = nearestOnWall(wall, middle),
            radians = (angle * Math.PI) / 180,
            along = {x: Math.cos(radians), y: Math.sin(radians)}
        label = labelPoint({x: middle.x - along.x, y: middle.y - along.y}, {x: middle.x + along.x, y: middle.y + along.y})
        if (label) label = {...label, text: formatLength(wallLength(wall), scale)}
    }
    return label && centredTextBox(label.x, label.y, label.angle, label.text.length * fontSize * 0.55, fontSize)
}

const visualBoundsOf = (project, page, scale, factor, symFactor, nodes) => {
    let x1 = Infinity,
        y1 = Infinity,
        x2 = -Infinity,
        y2 = -Infinity
    const include = (box) => {
        if (!box) return
        x1 = Math.min(x1, box.x1)
        y1 = Math.min(y1, box.y1)
        x2 = Math.max(x2, box.x2)
        y2 = Math.max(y2, box.y2)
    }
    const standardHalf = (PLAN_WALL_WIDTH * factor) / 2,
        showLengths = page.dims !== false,
        lengthFontSize = LENGTH_FONT_SIZE * symFactor
    for (const wall of page.walls || []) {
        const wallHalf = halfThickness(wall, standardHalf)
        for (const point of wallPoints(wall)) include({x1: point.x - wallHalf, y1: point.y - wallHalf, x2: point.x + wallHalf, y2: point.y + wallHalf})
        if (showLengths) include(wallLengthBox(wall, scale, 2.2 + wallHalf, lengthFontSize))
    }
    for (const item of page.items || []) {
        if (item.kind === 'sym') {
            const symbolType = itemTypeOf(project, item, nodes),
                shapes = symbolShapesOf(project, item, nodes),
                drawnSize = symbolDrawnSize(page, item, symbolType),
                extent = symbolExtent(unionBounds(shapes || []), drawnSize, item.r || 0, symbolStrokeWidth(symbolType)),
                box = itemBox(item, drawnSize, extent),
                pad = kindOfType(symbolType) === 'furnishing' ? 0 : MARK_ALLOWANCE
            include({x1: box.x1 - pad, y1: box.y1 - pad, x2: box.x2 + pad, y2: box.y2 + pad})
        } else {
            const size = item.s || item.w || PLAN_DEFAULT_SIZE[item.kind]
            include(itemBox(item, size))
        }
    }
    if (page.underlay?.src && page.underlay.print !== false) {
        const u = page.underlay
        include(centredTextBox(u.x + u.w / 2, u.y + u.h / 2, u.r || 0, u.w, u.h))
    }
    return x1 <= x2 ? {x1, y1, x2, y2} : null
}

const scalePlanForA3 = (project, page, factor, symFactor, nodes) => {
    const scaled = rescaledPage(page, factor),
        origWalls = page.walls || [],
        origItems = page.items || []
    return {
        ...scaled,
        items: (scaled.items || []).map((item, index) => {
            const orig = origItems[index]
            if (item.kind === 'sym') {
                const symbolType = itemTypeOf(project, orig, nodes),
                    furnishing = kindOfType(symbolType) === 'furnishing'
                if (furnishing) return {...item, s: round2((orig.s || PLAN_DEFAULT_SIZE.sym) * factor)}
                const shapes = symbolShapesOf(project, orig, nodes),
                    origExtent = symbolExtent(unionBounds(shapes || []), symbolDrawnSize(page, orig, symbolType), orig.r || 0, symbolStrokeWidth(symbolType)),
                    {dx, dy} = wallPullback(origWalls, orig, origExtent, factor, symFactor)
                return {
                    ...item,
                    x: round2(item.x + dx),
                    y: round2(item.y + dy),
                    s: round2((orig.s || PLAN_DEFAULT_SIZE.sym) * symFactor),
                }
            }
            if (item.kind === 'text') return {...item, s: round2((orig.s || PLAN_DEFAULT_SIZE.text) * symFactor)}
            return item
        }),
    }
}

/**
 * Prepares a situatieschema page for printing on `paper` ('a4' or 'a3'):
 * - On A4 (or wiring/empty pages): returns the page untouched with its own scale and A4 drawing area.
 * - On A3: chooses the largest scale in PAGE_SCALES (never smaller than on A4) at which the drawing fits the A3 drawing area, scales the
 *   building with that factor (keeping wall-mounted symbols touching their wall) while growing electrical symbols and texts only slightly
 *   (A3_SYMBOL_FACTOR), and centres the result on the A3 drawing area.
 */
export function planForPaper(project, page, paper = 'a4', nodes = placeableNodes(project)) {
    const size = sheetSizeOf(paper),
        baseScale = pageScaleOf(project, page),
        hasContent = pageHasDrawing(page) || (page?.underlay?.src && page.underlay.print !== false)
    if (paper !== 'a3' || page?.wires || !hasContent)
        return {page, scale: baseScale, factor: 1, symFactor: 1, area: size.area, footerTop: size.footerTop, paper: paper === 'a3' ? 'a3' : 'a4'}

    const usable = {
            x1: size.area.x1 + A3_MARGIN_SIDE,
            y1: size.area.y1 + A3_MARGIN_TOP,
            x2: size.area.x2 - A3_MARGIN_SIDE,
            y2: size.area.y2 - A3_MARGIN_BOTTOM,
        },
        usableW = usable.x2 - usable.x1,
        usableH = usable.y2 - usable.y1,
        candidates = [...PAGE_SCALES.filter((scale) => scale < baseScale), baseScale]

    let chosen = null
    for (const scale of candidates) {
        const factor = baseScale / scale,
            symFactor = factor > 1 ? A3_SYMBOL_FACTOR : 1,
            scaled = factor === 1 ? page : scalePlanForA3(project, page, factor, symFactor, nodes),
            bounds = visualBoundsOf(project, scaled, scale, factor, symFactor, nodes)
        if (!bounds || (bounds.x2 - bounds.x1 <= usableW && bounds.y2 - bounds.y1 <= usableH) || scale === baseScale) {
            chosen = {scaled, scale, factor, symFactor, bounds}
            break
        }
    }

    const {scaled, scale, factor, symFactor, bounds} = chosen
    if (!bounds) return {page: scaled, scale, factor, symFactor, area: size.area, footerTop: size.footerTop, paper: 'a3'}

    const targetY2 = bounds.y2 - bounds.y1 <= usableH ? usable.y2 : size.area.y2,
        targetCx = (size.area.x1 + size.area.x2) / 2,
        targetCy = (size.area.y1 + targetY2) / 2,
        dx = round2(targetCx - (bounds.x1 + bounds.x2) / 2),
        dy = round2(targetCy - (bounds.y1 + bounds.y2) / 2)

    return {
        page: translatedPage(scaled, dx, dy),
        scale,
        factor,
        symFactor,
        area: size.area,
        footerTop: size.footerTop,
        paper: 'a3',
    }
}
