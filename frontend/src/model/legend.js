// SPDX-License-Identifier: AGPL-3.0-only
// Legend of the symbols on printed situatieschema sheets and the fallback "Legende" sheet at the end of a project.
// AREI Book 1 (2026), Afdeling 3.1.2.1 a: graphical symbols listed in Table 2.23 may be used as they are; any other symbol used on an
// eendraadsschema or situatieplan must be clearly identifiable and defined in the legend.
import {getLocale, t} from '../i18n/translate.js'
import {planShapesOf} from '../symbols/planShapes.js'
import {unionBounds} from '../symbols/shapeHit.js'
import {symbolName, typeOf} from '../symbols/symbolLibrary.js'
import {MIN_LABEL_FONT_SIZE, boxOverlap, itemBox, placeLabels, symbolExtent, wallInBox} from './labelPlacement.js'
import {pageTitle} from './pageTitle.js'
import {PLAN_KINDS, colourOfKind, kindOfType, showsColours} from './planKinds.js'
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
import {planForPaper, wallLengthBox} from './planPaper.js'
import {circuitMarks, placeableNodes} from './project.js'
import {linksOf} from './symbolLinks.js'
import {flatten} from './tree.js'
import {halfThickness, straightPieces} from './wallArc.js'

/**
 * Standard symbol keys whose graphical symbol appears in AREI Book 1 (2026), Hoofdstuk 2.13, Tabel 2.23 "Grafische symbolen" (pp. 55–62).
 * Symbols outside this set (e.g. led, rolluik, airco, rookmelder, batterij, relais, dimmermodule, tv, overspanning, lichtcircuit, vrij,
 * beweging/zonnepanelen whose drawings differ from Table 2.23, and all user-defined `custom:*` symbols) must be defined in a legend.
 */
export const AREI_TABLE_223 = new Set([
    // B. Elektrische toestellen (p. 55)
    'bord',
    'subbord',
    'aftakdoos',
    // D. Beschermingstoestellen (pp. 56–57)
    'zekering',
    'hoofdschakelaar',
    'diff',
    'kring',
    'aarding',
    // E. Schakelaars (pp. 57–58)
    'schakelaar',
    'verklikker',
    'schakelaar2',
    'schakelaar3',
    'omschakelaar',
    'wissel',
    'wissel2',
    'kruis',
    'dimmer',
    'drukknop',
    'minuterie',
    'klok',
    'teleruptor',
    'thermostaat',
    'modulaire',
    // F. Contactdozen (pp. 58–59)
    'stopcontact_alg',
    'stopcontact',
    'stopcontact_kid',
    'stopcontact_pekid',
    'stopcontact2',
    'stopcontact3',
    'stopcontact4',
    'data',
    // G. Gebruikstoestellen – Verbruikstoestellen (pp. 59–61)
    'lichtpunt',
    'wandlamp',
    'tl',
    'spot',
    'noodlicht',
    'bel',
    'zoemer',
    'sirene',
    'ventilatie',
    'verwarming',
    'boiler',
    'kookplaat',
    'microgolf',
    'oven',
    'wasmachine',
    'droogkast',
    'vaatwas',
    'koelkast',
    'diepvries',
    'motor',
    'laadpaal',
    'teller',
    // H. Bronnen (pp. 61–62)
    'trafo',
    'omvormer',
    // J. Domotica (p. 62)
    'domotica',
])

/** Sentinel key for the "?" entry ("nog na te kijken") when a marking contains "?". */
export const QUESTION_MARK_KEY = '?'

// Legend typography & box geometry (mm): text is never smaller than 2.2 mm so printed sheets stay readable.
export const LEGEND_FONT_SIZE = 2.3
export const LEGEND_TITLE_FONT_SIZE = 2.5
export const LEGEND_ROW_HEIGHT = 4.6
export const LEGEND_HEADER_HEIGHT = 4.2
export const LEGEND_ICON_SIZE = 4.0
export const LEGEND_ICON_SLOT = 5.4
export const LEGEND_ICON_GAP = 1.2
export const LEGEND_COL_GAP = 3.2
export const LEGEND_PAD_X = 2.0
export const LEGEND_PAD_Y = 1.4
// the meaning of the colours, beside the title
export const LEGEND_KEY_FONT_SIZE = 2.2
const LEGEND_KEY_DOT = 2.6,
    LEGEND_KEY_GAP = 3.5

const SHEET_MARGIN = 1.5,
    OBSTACLE_CLEARANCE = 1.5,
    GRID_STEP = 2,
    LENGTH_FONT_SIZE = 2.4,
    // structural tree nodes that do not have a graphical symbol of their own
    STRUCTURAL_TYPES = new Set(['aansluiting', 'leeg'])

/** Whether a symbol key is defined in AREI Book 1 Table 2.23; user symbols (`custom:*`) never are. */
export const isInAreiTable = (key) => typeof key === 'string' && !key.startsWith('custom:') && AREI_TABLE_223.has(key)

/** Conservative width estimate (mm) of proportional sans-serif text (Arimo / Arial) at `fontSize`. */
export const legendTextWidth = (text, fontSize = LEGEND_FONT_SIZE) => {
    let units = 0
    for (const ch of String(text || '')) {
        if (/[ilI1.,;:!|'`() ]/.test(ch)) units += 0.36
        else if (/[mwMW@%&]/.test(ch)) units += 0.86
        else if (/[A-Z]/.test(ch)) units += 0.7
        else units += 0.58
    }
    return Math.max(fontSize, units * fontSize * 1.04)
}

const makeSymbolEntry = (symbolType, colours) => {
    const kind = kindOfType(symbolType)
    return {
        key: symbolType.k,
        kind,
        colour: colourOfKind(kind, colours),
        name: symbolName(symbolType),
        shapes: symbolType.shapes,
        planFactor: PLAN_FACTOR[symbolType.k] || 1,
        strokeWeight: PLAN_WEIGHT[symbolType.k] || PLAN_STROKE_WIDTH,
    }
}

const sortEntries = (entries) => {
    const locale = getLocale()
    return [...entries].sort((a, b) => {
        if (a.questionMark !== b.questionMark) return a.questionMark ? 1 : -1
        const kindDiff = PLAN_KINDS.indexOf(a.kind) - PLAN_KINDS.indexOf(b.kind)
        if (kindDiff) return kindDiff
        return a.name.localeCompare(b.name, locale)
    })
}

const markOfItem = (item, nodes, marks) => item.mark ?? (item.node && nodes.some((node) => node.id === item.node) ? marks.get(item.node) || '' : '')

/**
 * The legend entries for a single plan sheet (from the drawn items after `kinds` filtering):
 * once per symbol type in PLAN_KINDS order (furnishing omitted; sockets of the same type with different counts share one entry),
 * plus "?" ("nog na te kijken") at the end when any marking on the sheet contains "?".
 */
export function legendEntriesForSheet(project, items, nodes = placeableNodes(project), marks = circuitMarks(project)) {
    const colours = showsColours(project),
        byKey = new Map()
    let hasQuestion = false
    for (const item of items || []) {
        if (item.kind !== 'sym') continue
        if (String(markOfItem(item, nodes, marks)).includes('?')) hasQuestion = true
        const symbolType = itemTypeOf(project, item, nodes)
        if (!symbolType || !symbolType.shapes?.length) continue
        if (kindOfType(symbolType) === 'furnishing') continue
        if (!byKey.has(symbolType.k)) byKey.set(symbolType.k, makeSymbolEntry(symbolType, colours))
    }
    const entries = sortEntries(byKey.values())
    if (hasQuestion) entries.push({key: QUESTION_MARK_KEY, questionMark: true, kind: null, colour: '#000', name: t('planPrint.legend.toCheck')})
    return entries
}

/** The entries from `entries` that are NOT in AREI Table 2.23 (including "?" when present). */
export const nonStandardEntries = (entries) => entries.filter((entry) => entry.questionMark || !isInAreiTable(entry.key))

/**
 * Every symbol outside AREI Table 2.23 used anywhere in the project (on any eendraadschema page or any situatieschema page),
 * once per type, in PLAN_KINDS order (furnishing and structural nodes excluded).
 */
export function projectNonStandardEntries(project, nodes = placeableNodes(project)) {
    const colours = showsColours(project),
        byKey = new Map()
    const addKey = (key, fallbackType = null) => {
        if (!key || STRUCTURAL_TYPES.has(key) || isInAreiTable(key) || byKey.has(key)) return
        const symbolType = fallbackType || typeOf(project, key)
        if (!symbolType || symbolType.k === '?' || !symbolType.shapes?.length) return
        if (kindOfType(symbolType) === 'furnishing') return
        byKey.set(symbolType.k, makeSymbolEntry(symbolType, colours))
    }
    for (const page of project?.een || []) {
        for (const node of flatten(page.tree || [])) {
            // surge protection is stored as a property of the grid connection (boardLayout.js headItems)
            if (node.type === 'aansluiting' && node.p?.overspanning) addKey('overspanning')
            else addKey(node.type)
        }
    }
    for (const page of project?.sit || []) {
        for (const item of page.items || []) {
            if (item.kind !== 'sym') continue
            const symbolType = itemTypeOf(project, item, nodes)
            if (symbolType) addKey(symbolType.k, symbolType)
        }
    }
    return sortEntries(byKey.values())
}

/** What the colours mean: the kinds among `entries` in the order of PLAN_KINDS ([] when the plan is drawn without colours). */
export const colourKey = (entries) =>
    PLAN_KINDS.map((kind) => entries.find((entry) => entry.kind === kind && entry.colour !== '#000'))
        .filter(Boolean)
        .map(({kind, colour}) => ({kind, colour, text: t('planView.' + kind)}))

/**
 * Measures the legend box for `entries` laid out row-by-row across `cols` columns (each column sized to its own widest text). The meaning of the
 * colours (`key`, colourKey) goes beside the title when the box is wide enough for it; it never makes the box wider.
 */
export function measureLegend(entries, cols, titleText = t('planPrint.legend.title'), key = []) {
    const columns = Math.max(1, Math.min(cols, entries.length)),
        rows = Math.ceil(entries.length / columns),
        colWidths = Array(columns).fill(0)
    entries.forEach((entry, index) => {
        const col = index % columns,
            itemWidth = LEGEND_ICON_SLOT + LEGEND_ICON_GAP + legendTextWidth(entry.name, LEGEND_FONT_SIZE)
        colWidths[col] = Math.max(colWidths[col], itemWidth)
    })
    const contentWidth = colWidths.reduce((sum, width) => sum + width, 0) + LEGEND_COL_GAP * (columns - 1),
        titleWidth = legendTextWidth(titleText, LEGEND_TITLE_FONT_SIZE) + 1,
        width = Math.max(contentWidth, titleWidth) + 2 * LEGEND_PAD_X,
        keyWidths = key.map((entry) => LEGEND_KEY_DOT + legendTextWidth(entry.text, LEGEND_KEY_FONT_SIZE) + LEGEND_KEY_GAP),
        keyFits = key.length > 0 && titleWidth + LEGEND_KEY_GAP + keyWidths.reduce((sum, item) => sum + item, 0) <= contentWidth,
        height = LEGEND_PAD_Y + LEGEND_HEADER_HEIGHT + rows * LEGEND_ROW_HEIGHT + LEGEND_PAD_Y
    return {
        cols: columns,
        rows,
        colWidths,
        width,
        height,
        titleText,
        // [{colour, text, x (from the left of the box)}]
        key: keyFits ? key.map((entry, index) => ({...entry, x: LEGEND_PAD_X + titleWidth + LEGEND_KEY_GAP + keyWidths.slice(0, index).reduce((sum, item) => sum + item, 0)})) : [],
        rowHeight: LEGEND_ROW_HEIGHT,
        headerHeight: LEGEND_HEADER_HEIGHT,
        padX: LEGEND_PAD_X,
        padY: LEGEND_PAD_Y,
        iconSize: LEGEND_ICON_SIZE,
        iconSlot: LEGEND_ICON_SLOT,
        iconGap: LEGEND_ICON_GAP,
        colGap: LEGEND_COL_GAP,
        fontSize: LEGEND_FONT_SIZE,
        titleFontSize: LEGEND_TITLE_FONT_SIZE,
    }
}

/** Bounding box of the printed page title on Sheet (null when empty). */
export const sheetTitleBox = (title, titleY) =>
    title ? {x1: 7.5, y1: titleY - 4.0, x2: 8 + legendTextWidth(title, 3.8) + 1.5, y2: titleY + 1.4} : null

const isBoxFree = (box, inner, wallPieces, wallHalf, obstacleBoxes) => {
    if (box.x1 < inner.x1 - 1e-6 || box.y1 < inner.y1 - 1e-6 || box.x2 > inner.x2 + 1e-6 || box.y2 > inner.y2 + 1e-6) return false
    const padded = {
        x1: box.x1 - OBSTACLE_CLEARANCE,
        y1: box.y1 - OBSTACLE_CLEARANCE,
        x2: box.x2 + OBSTACLE_CLEARANCE,
        y2: box.y2 + OBSTACLE_CLEARANCE,
    }
    for (const obstacle of obstacleBoxes) if (boxOverlap(padded, obstacle) > 0) return false
    for (const piece of wallPieces) if (wallInBox(piece, padded, wallHalf) > 0) return false
    return true
}

// 2D prefix sum over a 2 mm grid so scanning the whole sheet for free rectangles of any (w, h) takes < 1 ms.
const buildOccupancyGrid = (inner, wallPieces, wallHalf, obstacleBoxes) => {
    const cols = Math.max(1, Math.floor((inner.x2 - inner.x1) / GRID_STEP)),
        rows = Math.max(1, Math.floor((inner.y2 - inner.y1) / GRID_STEP)),
        stride = cols + 1,
        prefix = new Int32Array((rows + 1) * stride)
    for (let r = 0; r < rows; r++) {
        const y1 = inner.y1 + r * GRID_STEP,
            y2 = y1 + GRID_STEP
        for (let c = 0; c < cols; c++) {
            const x1 = inner.x1 + c * GRID_STEP,
                cell = {x1, y1, x2: x1 + GRID_STEP, y2},
                blocked = !isBoxFree(cell, inner, wallPieces, wallHalf, obstacleBoxes) ? 1 : 0
            prefix[(r + 1) * stride + (c + 1)] = blocked + prefix[r * stride + (c + 1)] + prefix[(r + 1) * stride + c] - prefix[r * stride + c]
        }
    }
    return {
        cols,
        rows,
        isGridFree: (c0, r0, cw, rh) => {
            if (c0 < 0 || r0 < 0 || c0 + cw > cols || r0 + rh > rows) return false
            const c1 = c0 + cw,
                r1 = r0 + rh
            return prefix[r1 * stride + c1] - prefix[r0 * stride + c1] - prefix[r1 * stride + c0] + prefix[r0 * stride + c0] === 0
        },
    }
}

const findSpotForEntries = (entries, {inner, wallPieces, wallHalf, obstacleBoxes, titleBox, titleText, key, grid}) => {
    if (!entries.length) return null
    const innerW = inner.x2 - inner.x1,
        innerH = inner.y2 - inner.y1,
        seenCols = new Set()
    let best = null

    const consider = (x, y, layout) => {
        const box = {x1: x, y1: y, x2: x + layout.width, y2: y + layout.height}
        if (!isBoxFree(box, inner, wallPieces, wallHalf, obstacleBoxes)) return
        const onBottom = inner.y2 - box.y2 <= 2.5,
            onTop = box.y1 - inner.y1 <= 2.5,
            onRight = inner.x2 - box.x2 <= 2.5,
            onLeft = box.x1 - inner.x1 <= 2.5,
            atCorner = (onBottom || onTop) && (onRight || onLeft),
            // Tier 0: along the bottom edge (preferred: next to the page name)
            // Tier 1: tucked into another corner of the drawing area
            // Tier 2: against an edge, Tier 3: interior free room
            tier = onBottom ? 0 : atCorner ? 1 : onTop || onLeft || onRight ? 2 : 3,
            // Along the bottom: fewer rows keeps the strip low and clear of the floor plan; elsewhere: compact shapes (closer to bottom/right)
            shapePenalty = onBottom ? layout.rows * 10 + layout.cols * 0.1 : Math.abs(layout.cols - 2) * 3 + (inner.y2 - box.y2) * 0.2,
            edgePenalty = (inner.y2 - box.y2) * 0.5 + (onRight ? 0 : (inner.x2 - box.x2) * 0.05),
            score = tier * 10000 + shapePenalty * 10 + edgePenalty
        if (!best || score < best.score) best = {x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, box, layout, entries, score}
    }

    // Try every distinct balanced (rows, cols) layout, flattest first
    for (let rows = 1; rows <= entries.length; rows++) {
        const cols = Math.ceil(entries.length / rows)
        if (seenCols.has(cols)) continue
        seenCols.add(cols)
        const layout = measureLegend(entries, cols, titleText, key)
        if (layout.width > innerW + 1e-6 || layout.height > innerH + 1e-6) continue

        // 1. Exact edge-snapped anchors (bottom-right, right after title, bottom-left, top-right, top-left, above title)
        const bottomY = inner.y2 - layout.height,
            rightX = inner.x2 - layout.width,
            afterTitleX = titleBox ? titleBox.x2 + OBSTACLE_CLEARANCE + 1 : inner.x1,
            aboveTitleY = titleBox ? titleBox.y1 - OBSTACLE_CLEARANCE - layout.height : bottomY
        consider(rightX, bottomY, layout)
        consider(afterTitleX, bottomY, layout)
        consider(inner.x1, bottomY, layout)
        consider(rightX, inner.y1, layout)
        consider(inner.x1, inner.y1, layout)
        consider(inner.x1, aboveTitleY, layout)

        // 2. Scan along the bottom edge for any gap (e.g. when a wall sticks down near bottom-right)
        for (let x = rightX; x >= inner.x1; x -= GRID_STEP) consider(x, bottomY, layout)

        // 3. If no bottom placement found yet for this layout, scan the 2 mm grid from bottom to top, right to left
        const cw = Math.ceil(layout.width / GRID_STEP),
            rh = Math.ceil(layout.height / GRID_STEP)
        for (let r = grid.rows - rh; r >= 0; r--) {
            for (let c = grid.cols - cw; c >= 0; c--) {
                if (!grid.isGridFree(c, r, cw, rh)) continue
                const x = Math.min(rightX, inner.x1 + c * GRID_STEP),
                    y = Math.min(bottomY, inner.y1 + r * GRID_STEP)
                consider(x, y, layout)
                break
            }
        }
    }
    return best
}

/**
 * Places a legend on a printed plan sheet without overlapping walls, symbols, marks, doors, windows, texts, wall lengths, links or the page
 * name. Prefers the bottom next to the page name; tries several column counts. Falls back to symbols outside AREI Table 2.23 (plus "?")
 * when the full list does not fit anywhere.
 * Returns {placed, covered (Set of keys shown), unplaced (entries outside Table 2.23 that could not fit)}.
 */
export function placeLegend({entries, walls, wallHalf = PLAN_WALL_WIDTH / 2, obstacleBoxes, titleBox = null, area, titleText = t('planPrint.legend.title')}) {
    if (!entries?.length) return {placed: null, covered: new Set(), unplaced: []}
    const inner = {
            x1: area.x1 + SHEET_MARGIN,
            y1: area.y1 + SHEET_MARGIN,
            x2: area.x2 - SHEET_MARGIN,
            y2: area.y2 - SHEET_MARGIN,
        },
        wallPieces = (walls || []).flatMap(straightPieces),
        allObstacles = titleBox ? [...obstacleBoxes, titleBox] : obstacleBoxes,
        grid = buildOccupancyGrid(inner, wallPieces, wallHalf, allObstacles),
        context = {inner, wallPieces, wallHalf, obstacleBoxes: allObstacles, titleBox, titleText, key: colourKey(entries), grid}

    const full = findSpotForEntries(entries, context)
    if (full) return {placed: {...full, reduced: false}, covered: new Set(entries.map((entry) => entry.key)), unplaced: []}

    const reduced = nonStandardEntries(entries)
    if (!reduced.length) return {placed: null, covered: new Set(), unplaced: []}

    const fallback = findSpotForEntries(reduced, context)
    if (fallback) return {placed: {...fallback, reduced: true}, covered: new Set(reduced.map((entry) => entry.key)), unplaced: []}

    return {placed: null, covered: new Set(), unplaced: reduced}
}

// Obstacle boxes for items (symbols, doors, windows, texts + room areas) and symbol links that a legend stays clear of.
export const itemObstacleBoxes = (items, sizeOf, extentOf) =>
    items.flatMap((item) => {
        const size = sizeOf(item),
            box = itemBox(item, size, extentOf(item))
        if (item.kind === 'text' && item.area) return [box, {x1: box.x1, y1: box.y2, x2: box.x2, y2: box.y2 + size * 1.2}]
        return [box]
    })

export const linkObstacleBoxes = (items, links) => {
    if (!links.length) return []
    const byId = new Map(items.map((item) => [item.id, item])),
        boxes = []
    for (const link of links) {
        const a = byId.get(link.a),
            b = byId.get(link.b)
        if (!a || !b) continue
        const steps = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 6))
        for (let i = 1; i < steps; i++) {
            const ratio = i / steps,
                x = a.x + (b.x - a.x) * ratio,
                y = a.y + (b.y - a.y) * ratio
            boxes.push({x1: x - 1, y1: y - 1, x2: x + 1, y2: y + 1})
        }
    }
    return boxes
}

/**
 * Computes the legend placement for one printed situatieschema sheet (handling A3 scaling, duplex `kinds` filtering, marks, lengths, links
 * and the page title identically to SituationSheet). Used by both `sheetPlan` (to know whether a fallback "Legende" sheet is needed) and
 * `SituationSheet` (to draw the placed legend).
 */
export function sheetLegendFor(project, page, {paper = 'a4', kinds = null, title = undefined, nodes = placeableNodes(project), marks = circuitMarks(project)} = {}) {
    if (!page || page.wires) return {placed: null, covered: new Set(), unplaced: []}
    const prepared = planForPaper(project, page, paper, nodes),
        {page: drawnPage, scale, factor, symFactor, area, footerTop} = prepared,
        symScale = Number(drawnPage.symScale) || PLAN_SYMBOL_SCALE_DEFAULT,
        scaledItems =
            symScale === 1
                ? drawnPage.items || []
                : (drawnPage.items || []).map((item) => (item.kind === 'sym' ? {...item, s: Math.round((item.s || PLAN_DEFAULT_SIZE.sym) * symScale * 100) / 100} : item)),
        items = !kinds?.length ? scaledItems : scaledItems.filter((item) => [null, 'furnishing', ...kinds].includes(itemKindOf(project, item, nodes))),
        entries = legendEntriesForSheet(project, items, nodes, marks)
    if (!entries.length) return {placed: null, covered: new Set(), unplaced: []}

    const wallHalf = (PLAN_WALL_WIDTH * factor) / 2,
        lengthFontSize = LENGTH_FONT_SIZE * symFactor,
        sizeOf = (item) => item.s || item.w || PLAN_DEFAULT_SIZE[item.kind],
        extentOf = (item) => {
            if (item.kind !== 'sym') return undefined
            const node = item.node ? nodes.find((candidate) => candidate.id === item.node) : null,
                symbolType = itemTypeOf(project, item, nodes)
            if (!symbolType) return undefined
            const properties = node ? node.p : {h: item.h, v: item.v},
                shapes = planShapesOf(symbolType, properties),
                drawnSize = sizeOf(item) * (PLAN_FACTOR[symbolType.k] || 1),
                strokeWidth = kindOfType(symbolType) === 'furnishing' ? FURNISHING_STROKE_WIDTH : PLAN_WEIGHT[symbolType.k] || PLAN_STROKE_WIDTH
            return symbolExtent(unionBounds(shapes || []), drawnSize, item.r || 0, strokeWidth)
        },
        lengthBoxes = drawnPage.dims !== false ? (drawnPage.walls || []).map((wall) => wallLengthBox(wall, scale, 2.2 + halfThickness(wall, wallHalf), lengthFontSize)).filter(Boolean) : [],
        labelSpots = placeLabels(
            drawnPage.walls || [],
            items.filter((item) => item.kind !== 'fix').map((item) => ({item, size: sizeOf(item), extent: extentOf(item)})),
            items.filter((item) => item.kind === 'sym' && markOfItem(item, nodes, marks)).map((item) => ({item, size: sizeOf(item), text: markOfItem(item, nodes, marks), extent: extentOf(item)})),
            lengthBoxes,
            area,
            {wallHalf, minFontSize: MIN_LABEL_FONT_SIZE * symFactor},
        ),
        itemBoxes = itemObstacleBoxes(items, sizeOf, extentOf),
        linkBoxes = drawnPage.hideLinks !== true ? linkObstacleBoxes(items, linksOf(drawnPage)) : [],
        effectiveTitle = title === undefined ? pageTitle(page) : title,
        titleBox = sheetTitleBox(effectiveTitle, footerTop - 2)

    return placeLegend({
        entries,
        walls: drawnPage.walls || [],
        wallHalf,
        obstacleBoxes: [...itemBoxes, ...[...labelSpots.values()].map((spot) => spot.box), ...lengthBoxes, ...linkBoxes],
        titleBox,
        area,
    })
}

/**
 * Merges the project's non-Table-2.23 symbols with any entries that failed to fit on their sheet (e.g. "?"), keeping PLAN_KINDS order
 * and "?" last.
 */
export function mergeLegendSheetEntries(projectEntries, unplacedEntries) {
    const byKey = new Map()
    for (const entry of [...projectEntries, ...unplacedEntries]) if (!byKey.has(entry.key)) byKey.set(entry.key, entry)
    return sortEntries(byKey.values())
}
