// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// One situatieschema page drawn on a sheet: walls, doors, windows, texts and symbols. In the editor (`editor` given) it also draws the
// grid, the selection, the wall being drawn and the selection box. A page of the bedradingsschema is drawn the same way, with its rectangles and
// wires on top (see WiringLayers.jsx).
import SymbolGraphic from '../../symbols/SymbolGraphic.jsx'
import {placedShapesOf} from '../../symbols/symbolShapes.js'
import {planShapesOf} from '../../symbols/planShapes.js'
import Sheet from '../../components/Sheet.jsx'
import {circuitMarks, placeableNodes} from '../../model/project.js'
import {pageTitle} from '../../model/pageTitle.js'
import {formatLength, pageScaleOf} from '../../model/geometry.js'
import {formatArea, roomArea, roomAt, roomFaces} from '../../model/rooms.js'
import {halfThickness, isCurved, nearestOnWall, thicknessOf, wallLength, wallMiddle, wallPath} from '../../model/wallArc.js'
import {isOpening, openingExtent} from '../../model/openings.js'
import {isFixture} from '../../model/fixtures.js'
import {centredTextBox, MIN_LABEL_FONT_SIZE, placeLabels, symbolExtent} from '../../model/labelPlacement.js'
import {unionBounds} from '../../symbols/shapeHit.js'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {endResolver, pinPosition, symbolPins} from '../../model/wiring.js'
import {BoxesLayer, WiresLayer} from '../wiring/WiringLayers.jsx'
import {BoardsLayer} from '../wiring/BoardLayer.jsx'
import {behindBands, boardEndPoint, boardItemPins, boardsById, isBoardKind, withBoardBoxes} from '../../model/dinBoard.js'
import {linkPath, linksOf} from '../../model/symbolLinks.js'
import {colourOfKind, kindOfType, showsColours} from '../../model/planKinds.js'
import {
    FURNISHING_STROKE_WIDTH,
    itemsOfKinds,
    itemTypeOf,
    PLAN_DEFAULT_SIZE,
    PLAN_FACTOR,
    PLAN_STROKE_WIDTH,
    PLAN_SYMBOL_SCALE_DEFAULT,
    PLAN_WALL_WIDTH as WALL_WIDTH,
    PLAN_WEIGHT,
} from '../../model/planItems.js'
import {planForPaper} from '../../model/planPaper.js'
import {sheetLegendFor} from '../../model/legend.js'
import {PlanLegend} from '../project/LegendSheet.jsx'
import OpeningGraphic from './OpeningGraphic.jsx'
import FixtureGraphic from './FixtureGraphic.jsx'

/** The default size (mm on the sheet) of each kind of item. */
export const DEFAULT_ITEM_SIZE = PLAN_DEFAULT_SIZE
export const SELECTION_COLOUR = '#0a6cff'
// the connections between symbols (Verbinden, model/symbolLinks.js): a dotted, slightly curved line, a bit see-through
export const LINK_STYLE = {stroke: '#c0661f', strokeWidth: 0.4, strokeDasharray: '1.4 1', opacity: 0.7}
// line weight of the symbols on the drawing (in the 24 grid of a symbol: it scales with the size of the symbol, the default of SymbolGraphic is 1.5)
const SYMBOL_STROKE_WIDTH = 1
// On a plan the installation is what matters: its symbols are drawn with heavier lines than on a schema, in the colour of their kind
// (model/planKinds.js), and the building stays in the background: walls as a light band with a thin outline, doors, windows and names in grey.
const BUILDING = {outline: '#7d858e', fill: '#dfe3e7', text: '#6b737c'}
const WALL_FILL_WIDTH = 1.2
// the symbols a chosen circuit stands out against, and the circuit itself (only on the screen)
const FADED_COLOUR = '#c3c8ce'
export const FOCUS_COLOUR = '#c2185b'
// the paper behind a marking, so a wall, a door or the name of a room does not run through it (mm around its box)
const MARK_PAPER = 0.2

const LENGTH_FONT_SIZE = 2.4

/** Are the lengths of walls (and wires) written? On a plan unless switched off, on a page of the bedradingsschema only when switched on. */
export const showsLengths = (page) => (page.wires ? page.dims === true : page.dims !== false)
// the connections between symbols (Verbinden) are shown unless the sheet hides them (the button Verbindingen); printing and the PDF follow it
export const showsLinks = (page) => !page.wires && page.hideLinks !== true

/**
 * The symbols of a plan are drawn bigger than their own size by the symbol size of the page (the slider "Symbolen" under the plan): they do not
 * follow the scale of the drawing, they have to be easy to see and to pick. A page without its own size has the default. A page of the
 * bedradingsschema (with wires) draws its symbols at their own size: there they connect to wires.
 */
export const SYMBOL_SCALE = {min: 0.5, max: 4, step: 0.1, default: PLAN_SYMBOL_SCALE_DEFAULT}
export const symbolScaleOf = (page) => (page.wires ? 1 : Number(page.symScale) || SYMBOL_SCALE.default)
/** The items of a page as they are drawn: the symbols at their size times the symbol size of the page. */
export const shownItems = (page) => {
    const factor = symbolScaleOf(page)
    // the distribution boards of the bedradingsschema: their devices and rails get their box on the sheet (model/dinBoard.js)
    if (page.wires) return withBoardBoxes(page.items)
    return factor === 1
        ? page.items
        : page.items.map((item) => (item.kind === 'sym' ? {...item, s: Math.round((item.s || DEFAULT_ITEM_SIZE.sym) * factor * 100) / 100} : item))
}

/** The size of an item on the sheet (mm). */
export const sizeOfItem = (item) => item.s || (isFixture(item) ? Math.max(item.w, item.h) : item.w) || DEFAULT_ITEM_SIZE[item.kind]

/**
 * The connection points of the symbols of a page on the sheet: pinsOf(item) = [{x, y}] (see model/wiring.js). `items` = the items of the page:
 * the devices and rails of a distribution board find their board there (model/dinBoard.js).
 */
export const pagePins = (project, nodes = placeableNodes(project), items = []) => {
    const cache = new Map(),
        boards = boardsById(items)
    return (item) => {
        if (isBoardKind(item)) return boardItemPins(item, boards)
        const key = `${item.id}:${item.x},${item.y},${item.r},${item.s},${item.type}`
        if (!cache.has(key))
            cache.set(
                key,
                symbolPins(itemTypeOf(project, item, nodes)).map((pin) => pinPosition(item, pin, sizeOfItem(item))),
            )
        return cache.get(key)
    }
}

/** Where the length of a segment is written: {x, y, angle, text}, or null for a segment too short to label. */
const lengthLabelOf = (from, to, scale, offset = 3) => {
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

// where the length of a wall is written: beside the middle of a curved wall, along its direction there, with its length along the arc
const wallLabelOf = (wall, scale, offset = 3) => {
    if (!isCurved(wall)) return lengthLabelOf({x: wall.x1, y: wall.y1}, {x: wall.x2, y: wall.y2}, scale, offset)
    const middle = wallMiddle(wall),
        {angle} = nearestOnWall(wall, middle),
        radians = (angle * Math.PI) / 180,
        along = {x: Math.cos(radians), y: Math.sin(radians)},
        label = lengthLabelOf({x: middle.x - along.x, y: middle.y - along.y}, {x: middle.x + along.x, y: middle.y + along.y}, scale, offset)
    return label && {...label, text: formatLength(wallLength(wall), scale)}
}

const round2 = (value) => Math.round(value * 100) / 100

/**
 * A door or window on a curved wall (item.k, the curvature there; mirrored with the opening when it is flipped): {y(x): where the wall is at
 * x in the frame of the opening, line(half, offset): an SVG path along the wall from -half to half, `offset` mm beside it}. null when straight.
 */
export const openingBend = (item) => {
    const k = (Number(item.k) || 0) * (item.f ? -1 : 1)
    if (Math.abs(k) < 1e-4) return null
    const radius = 1 / k,
        y = (x) => radius - Math.sign(k) * Math.sqrt(Math.max(0, radius * radius - x * x))
    return {
        y,
        line: (half, offset) => {
            const points = Array.from({length: 9}, (_, index) => -half + (index * 2 * half) / 8)
            return 'M' + points.map((x) => `${round2(x)},${round2(y(x) + offset)}`).join('L')
        },
    }
}

/** The real length of a wall (along the arc of a curved one) as a label beside it. */
const WallLength = ({wall, scale, offset = 3, fontSize = LENGTH_FONT_SIZE}) => {
    const label = wallLabelOf(wall, scale, offset)
    if (!label) return null
    return (
        <text
            className="length-label"
            x={label.x}
            y={label.y}
            fontSize={fontSize}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="#555"
            transform={`rotate(${label.angle} ${label.x} ${label.y})`}
        >
            {label.text}
        </text>
    )
}

/** The box the length of a wall takes on the sheet (null for a wall too short to label). */
export const lengthLabelBox = (wall, scale, offset = 3, fontSize = LENGTH_FONT_SIZE) => {
    const label = wallLabelOf(wall, scale, offset)
    return label && centredTextBox(label.x, label.y, label.angle, label.text.length * fontSize * 0.55, fontSize)
}

/** The real length of a segment as a label next to it (always upright, left of the direction of travel). */
export const LengthLabel = ({from, to, scale, colour = '#555', offset = 3}) => {
    const label = lengthLabelOf(from, to, scale, offset)
    if (!label) return null
    return (
        <text
            className="length-label"
            x={label.x}
            y={label.y}
            fontSize={LENGTH_FONT_SIZE}
            textAnchor="middle"
            dominantBaseline="middle"
            fill={colour}
            transform={`rotate(${label.angle} ${label.x} ${label.y})`}
            pointerEvents="none"
        >
            {label.text}
        </text>
    )
}

// a straight wall is a line, a curved one an arc (model/wallArc.js)
const WallShape = ({wall, ...props}) =>
    isCurved(wall) ? <path d={wallPath(wall)} fill="none" {...props} /> : <line x1={wall.x1} y1={wall.y1} x2={wall.x2} y2={wall.y2} {...props} />

const SelectionRing = ({size}) => (
    <circle r={Math.max(size, 8) / 1.5} fill="none" stroke={SELECTION_COLOUR} strokeWidth=".4" strokeDasharray="1 1" pointerEvents="none" />
)

// the connections of a page, under the symbols; in the editor a wide invisible line along each one takes the clicks (Wis removes it)
const LinksLayer = ({items, links, sizeOf, editor, prefix, interaction}) => {
    const byId = new Map(items.map((item) => [item.id, item])),
        gap = (item) => sizeOf(item) / 2 + 0.4
    return (
        <g className="symbol-links">
            {links.map((link) => {
                const a = byId.get(link.a),
                    b = byId.get(link.b),
                    path = a && b && linkPath(a, b, gap(a), gap(b))
                if (!path) return null
                return (
                    <g key={link.id}>
                        <path d={path} fill="none" {...LINK_STYLE} pointerEvents="none" />
                        {editor && <path id={`${prefix}-link-${link.id}`} d={path} fill="none" stroke="transparent" strokeWidth="2.5" {...interaction('link', link.id)} />}
                    </g>
                )
            })}
            {editor?.linkPreview &&
                (() => {
                    const {from, to} = editor.linkPreview,
                        path = linkPath(from, to, gap(from), 0)
                    return path && <path id={prefix + '-link-draft'} d={path} fill="none" {...LINK_STYLE} pointerEvents="none" />
                })()}
        </g>
    )
}

const MEASURE_COLOUR = '#d9480f'
/** An element shown because it is selected in the eendraadschema next to it. */
export const COUNTERPART_COLOUR = '#e8890c'

// a finger needs more to hold than a mouse: the handles of a selected wall take it further around them
const COARSE_POINTER = globalThis.matchMedia?.('(any-pointer: coarse)')?.matches ?? false

// Walls with a thickness of their own: first all of them black, then all of them grey, a bit narrower. So they run into each other at the
// corners and only the outline of the whole stays black.
const ThickWalls = ({walls}) => (
    <g className="thick-walls" pointerEvents="none">
        {walls.map((wall) => (
            <WallShape key={wall.id} wall={wall} stroke="#000" strokeWidth={thicknessOf(wall)} strokeLinecap="square" />
        ))}
        {walls.map((wall) =>
            thicknessOf(wall) > 0.8 ? <WallShape key={wall.id} wall={wall} stroke="#b8b8b8" strokeWidth={round2(thicknessOf(wall) - 0.6)} strokeLinecap="square" /> : null,
        )}
    </g>
)

/** The real length along `points` (sheet mm): the sum of its segments. */
export const pathLength = (points) => points.slice(1).reduce((sum, point, index) => sum + Math.hypot(point.x - points[index].x, point.y - points[index].y), 0)

// The measuring tool: the clicked points as a line with the real length of every segment and, from two segments on, the total next to the
// last point (to the mouse while measuring). Only on the screen: it is not part of the drawing.
const Measurement = ({measure, scale, t}) => {
    const points = measure.cursor ? [...measure.points, measure.cursor] : measure.points,
        last = points.at(-1),
        total = pathLength(points)
    return (
        <g id="measurement" pointerEvents="none">
            <polyline
                points={points.map((point) => `${point.x},${point.y}`).join(' ')}
                fill="none"
                stroke={MEASURE_COLOUR}
                strokeWidth=".6"
                strokeDasharray={measure.cursor ? '2 1' : undefined}
            />
            {measure.points.map((point, index) => (
                <circle key={index} cx={point.x} cy={point.y} r=".9" fill={MEASURE_COLOUR} />
            ))}
            {points.slice(1).map((point, index) => (
                <LengthLabel key={index} from={points[index]} to={point} scale={scale} colour={MEASURE_COLOUR} />
            ))}
            {points.length > 2 && (
                <text id="measurement-total" x={last.x + 2} y={last.y - 2} fontSize="3.2" fontWeight="bold" fill={MEASURE_COLOUR} stroke="#fff" strokeWidth=".6" paintOrder="stroke">
                    {t('situation.measureTotal', {length: formatLength(total, scale)})}
                </text>
            )}
        </g>
    )
}

// The dashed preview of the wall or room being drawn (`end` = the mouse or the typed length) and its real length(s).
const DrawingPreview = ({editor, scale}) => {
    const {pending, typedEnd, cursor, tool} = editor
    if (!pending) return null
    const dashed = {stroke: SELECTION_COLOUR, strokeWidth: '.6', strokeDasharray: '1.5 1', pointerEvents: 'none'},
        typed = {stroke: SELECTION_COLOUR, strokeWidth: '1.2', opacity: '.6', pointerEvents: 'none'},
        rectangle = (end) => ({
            x: Math.min(pending.x, end.x),
            y: Math.min(pending.y, end.y),
            width: Math.abs(end.x - pending.x),
            height: Math.abs(end.y - pending.y),
            fill: 'none',
        })
    return (
        <>
            <circle cx={pending.x} cy={pending.y} r="1" fill="red" />
            {typedEnd &&
                (tool === 'wall' ? (
                    <>
                        <line x1={pending.x} y1={pending.y} x2={typedEnd.x} y2={typedEnd.y} {...typed} />
                        <LengthLabel from={pending} to={typedEnd} scale={scale} colour={SELECTION_COLOUR} />
                    </>
                ) : (
                    <rect {...rectangle(typedEnd)} {...typed} />
                ))}
            {cursor && tool === 'wall' && (
                <>
                    <line x1={pending.x} y1={pending.y} x2={cursor.x} y2={cursor.y} {...dashed} />
                    <LengthLabel from={pending} to={cursor} scale={scale} colour={SELECTION_COLOUR} />
                </>
            )}
            {cursor && tool === 'room' && (
                <>
                    <rect {...rectangle(cursor)} {...dashed} />
                    <LengthLabel from={pending} to={{x: cursor.x, y: pending.y}} scale={scale} colour={SELECTION_COLOUR} />
                    <LengthLabel from={pending} to={{x: pending.x, y: cursor.y}} scale={scale} colour={SELECTION_COLOUR} />
                </>
            )}
        </>
    )
}

/**
 * page = the situatieschema (or bedradingsschema) page; number / total = its sheet number. `editor` (only in the editing view):
 * {svgRef, prefix, hidden (ids that are not shown now) and buildingHidden (the plan behind the page neither): the Filter above the plan, counterpart (the element whose symbols are marked), selection, interactionProps(kind, id, part), pending, typedEnd, cursor, tool, gridSize, selectionBox, deleteButton, copyButton, measure, underlayMode, sheetEvents,
 * pins, wirePreview, boxPreview}; prefix ('sit' or 'wire') starts the ids of the elements.
 * kinds: the kinds of symbols to draw (model/planKinds.js; null = all: a side of a recto-verso print); focus: the ids of the items that stand out,
 * the others fade (null = none).
 */
export function SituationSheet({project, page, number, total, editor, onFooter, kinds = null, focus = null, paper = 'a4', title = undefined}) {
    const {t, language} = useTranslation()
    const nodes = placeableNodes(project),
        marks = circuitMarks(project),
        plan = !page.wires,
        prepared = !editor && plan ? planForPaper(project, page, paper, nodes) : {page, scale: pageScaleOf(project, page), factor: 1, symFactor: 1, area: undefined, footerTop: 185, paper: 'a4'},
        drawnPage = prepared.page,
        hidden = editor?.hidden,
        isShown = (element) => !hidden?.has(element.id),
        walls = hidden ? drawnPage.walls.filter(isShown) : drawnPage.walls,
        thickWalls = walls.filter((wall) => Number(wall.t) > 0),
        {scale, factor, symFactor, area, footerTop, paper: sheetPaper} = prepared,
        // a wall without a thickness of its own is a line of this width, the others are drawn to scale
        wallWidth = WALL_WIDTH * factor,
        wallHalf = wallWidth / 2,
        halfOf = (wall) => halfThickness(wall, wallHalf),
        // the thin grey outline on both sides of the light band
        wallOutline = (WALL_WIDTH - WALL_FILL_WIDTH) * factor,
        // the length is written beside the wall, not on it
        lengthOffsetOf = (wall) => 2.2 + halfOf(wall),
        lengthFontSize = LENGTH_FONT_SIZE * symFactor,
        items = itemsOfKinds(project, hidden ? shownItems(drawnPage).filter(isShown) : shownItems(drawnPage), plan ? kinds : null, nodes),
        colours = plan && showsColours(project),
        wires = drawnPage.wires || [],
        boxes = drawnPage.boxes || [],
        prefix = editor?.prefix || 'sit',
        showLengths = showsLengths(drawnPage),
        printedTitle = editor ? '' : title === undefined ? pageTitle(page) : title,
        titleY = footerTop - 2,
        // the rooms the walls enclose, only worked out when a text asks for the area of its room
        faces = items.some((item) => item.kind === 'text' && item.area) ? roomFaces(drawnPage.walls) : [],
        areaOf = (item) => {
            const face = roomAt(faces, {x: item.x + (String(item.txt || '').length * (item.s || DEFAULT_ITEM_SIZE.text) * 0.55) / 2, y: item.y})
            return face ? formatArea(roomArea(face, scale, drawnPage.walls), language) : null
        },
        isSelected = (id) => !!editor && editor.selection.some((entry) => entry.id === id),
        sizeOf = sizeOfItem,
        // what each symbol is, looked up once per drawing
        types = new Map(items.map((item) => [item.id, itemTypeOf(project, item, nodes)])),
        kindOf = (item) => kindOfType(types.get(item.id)),
        // how large a symbol is drawn, and how heavy its lines
        drawnSizeOf = (item) => sizeOf(item) * ((plan && PLAN_FACTOR[types.get(item.id)?.k]) || 1),
        strokeWidthOf = (item) => {
            if (!plan) return SYMBOL_STROKE_WIDTH
            return kindOf(item) === 'furnishing' ? FURNISHING_STROKE_WIDTH : PLAN_WEIGHT[types.get(item.id)?.k] || PLAN_STROKE_WIDTH
        },
        colourOf = (item) => {
            if (!plan) return '#000'
            if (focus) return focus.has(item.id) ? FOCUS_COLOUR : FADED_COLOUR
            return colourOfKind(kindOf(item), colours)
        },
        // text next to a symbol: the marking of the eendraadschema element (A5), unless the user typed their own
        labelOf = (item) => item.mark ?? (item.node && nodes.some((node) => node.id === item.node) ? marks.get(item.node) || '' : ''),
        // the lines of a symbol: of its element of the eendraadschema (name + marking), or of a general library component (`type`, no marking);
        // a socket is drawn with the 'h' when it is waterproof, a switch with a cross when it has an indicator: the property of the element of
        // the eendraadschema (so it follows there), else of the loose symbol
        shapesOf = (item) => {
            const node = item.node ? nodes.find((candidate) => candidate.id === item.node) : null,
                symbolType = types.get(item.id)
            if (!symbolType) return symbolType
            const properties = node ? node.p : {h: item.h, v: item.v}
            // on a floor plan the arches of a multiple socket are larger; the bedradingsschema keeps the symbol its wires are connected to
            return drawnPage.wires ? placedShapesOf(symbolType, properties) : planShapesOf(symbolType, properties)
        },
        // what a symbol really covers (its lines, turned): its marking comes right next to that, not next to the square it is drawn in
        extentOf = (item) =>
            item.kind === 'sym' ? symbolExtent(unionBounds(shapesOf(item) || []), drawnSizeOf(item), item.r || 0, strokeWidthOf(item)) : undefined,
        lengthBoxes = showLengths ? walls.map((wall) => lengthLabelBox(wall, scale, lengthOffsetOf(wall), lengthFontSize)).filter(Boolean) : [],
        // every marking goes to a free spot around its symbol: not behind a wall, another symbol or another marking
        labelSpots = placeLabels(
            walls,
            items.filter((item) => !isBoardKind(item) && !isFixture(item)).map((item) => ({item, size: sizeOf(item), extent: extentOf(item)})),
            items.filter((item) => item.kind === 'sym' && labelOf(item)).map((item) => ({item, size: sizeOf(item), text: labelOf(item), extent: extentOf(item)})),
            lengthBoxes,
            area,
            {wallHalf, minFontSize: MIN_LABEL_FONT_SIZE * symFactor},
        ),
        // the legend of a printed plan, in free room (model/legend.js); not in the editor, where it would move about while drawing
        legend = !editor && plan ? sheetLegendFor(project, page, {paper, kinds, title: printedTitle, nodes, marks}).placed : null,
        // how thick the wall under a door or window is
        thicknessAt = (item) =>
            thickWalls.reduce(
                (best, wall) => {
                    const {distance} = nearestOnWall(wall, item)
                    return distance <= best.distance ? {distance, thickness: thicknessOf(wall)} : best
                },
                {distance: 0.6, thickness: wallWidth},
            ).thickness,
        interaction = (kind, id, part) => (editor ? editor.interactionProps(kind, id, part) : {}),
        resolve = endResolver(items, pagePins(project, nodes, items), boardEndPoint(items))
    // the installation is drawn over the building, whatever was drawn first
    const isInstallation = (item) => item.kind === 'sym' && kindOf(item) !== 'furnishing'
    const drawItem = (item) => {
        // (the fixtures lie under everything else)
        if (isBoardKind(item) || isFixture(item)) return null
        const size = sizeOf(item),
            selected = isSelected(item.id),
            itemProps = editor ? {id: `${prefix}-item-${item.id}`, ...interaction('item', item.id)} : {}
        if (item.kind === 'sym') {
            const shapes = shapesOf(item),
                label = labelOf(item),
                spot = labelSpots.get(item.id),
                colour = colourOf(item),
                focused = plan && focus?.has(item.id)
            return (
                <g key={item.id} data-kind={plan ? kindOf(item) : undefined} data-focus={focused || undefined} {...itemProps}>
                    {editor?.titleOf && <title>{editor.titleOf(item)}</title>}
                    <g transform={`translate(${item.x},${item.y})`}>
                        {editor && <circle r={Math.max(size / 2 + 1.5, 4.5)} fill="transparent" />}
                        {focused && <circle className="focus-spot" r={Math.max(size * 0.75, 3.5)} fill={FOCUS_COLOUR} opacity=".14" pointerEvents="none" />}
                        {selected && <SelectionRing size={size} />}
                        {!selected && editor?.counterpart && item.node === editor.counterpart && (
                            <circle className="counterpart" r={Math.max(size, 8) / 1.5} fill={COUNTERPART_COLOUR} fillOpacity=".15" stroke={COUNTERPART_COLOUR} strokeWidth=".7" pointerEvents="none" />
                        )}
                        <g transform={`rotate(${item.r || 0})`}>
                            {shapes ? (
                                <SymbolGraphic
                                    shapes={shapes}
                                    size={drawnSizeOf(item)}
                                    stroke={colour}
                                    strokeWidth={strokeWidthOf(item) * (focused ? 1.3 : 1)}
                                    rotation={item.r || 0}
                                />
                            ) : (
                                <circle r="3" fill="none" stroke="red" />
                            )}
                        </g>
                    </g>
                    {!shapes && (
                        <text className="deleted-symbol" x={item.x} y={item.y + size / 2 + 2.5} fontSize="2.2" textAnchor="middle">
                            {t('situation.deletedSymbol')}
                        </text>
                    )}
                    {label && (
                        <text
                            className="symbol-mark"
                            data-side={spot.side}
                            x={spot.x}
                            y={spot.y}
                            fontSize={spot.fontSize}
                            fontWeight="bold"
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fill={plan ? colour : undefined}
                        >
                            {label}
                        </text>
                    )}
                </g>
            )
        }
        if (item.kind === 'text')
            return (
                <g key={item.id} {...itemProps}>
                    <g transform={`rotate(${item.r || 0} ${item.x} ${item.y})`}>
                        {editor && (
                            <rect
                                x={item.x - 1}
                                y={item.y - size - 1}
                                width={Math.max(size, String(item.txt || '').length * size * 0.55) + 2}
                                height={size * 1.3 + 2}
                                fill="transparent"
                            />
                        )}
                        <text x={item.x} y={item.y} fontSize={size} fill={plan ? BUILDING.text : undefined}>
                            {item.txt}
                        </text>
                        {item.area && areaOf(item) && (
                            <text id={prefix + '-area-' + item.id} className="roomarea" x={item.x} y={item.y + size * 1.15} fontSize={size * 0.8} fill="#555">
                                {areaOf(item)}
                            </text>
                        )}
                    </g>
                    {selected && <circle cx={item.x} cy={item.y} r="2" fill="none" stroke={SELECTION_COLOUR} />}
                </g>
            )
        if (!isOpening(item)) return null
        // a door or a window (OpeningGraphic); on a curved wall (k: its curvature where the opening is, see wallArc.nearestOnWall) the gap and
        // the lines of a window follow the arc
        const width = item.w || 10,
            halfWidth = width / 2,
            // the side it opens to takes the pointer too
            top = Math.min(-3, openingExtent(item).y1 - (item.kind === 'door' ? 1 : 0))
        return (
            <g
                key={item.id}
                {...itemProps}
                transform={`translate(${item.x},${item.y}) rotate(${item.r || 0}) scale(${item.m ? -1 : 1},${item.f ? -1 : 1})`}
                stroke={plan ? BUILDING.outline : '#000'}
                strokeWidth={plan ? '.3' : '.4'}
            >
                {editor && <rect x={-halfWidth - 1} y={top} width={width + 2} height={3 - top} fill="transparent" stroke="none" />}
                {selected && <SelectionRing size={size} />}
                <OpeningGraphic item={item} bend={openingBend(item)} thickness={thicknessAt(item)} factor={factor} leaf={plan ? 0.45 : 0.6} />
            </g>
        )
    }
    return (
        <Sheet
            project={project}
            number={number}
            total={total}
            paper={sheetPaper}
            onFooter={onFooter}
            scaleText={'1:' + scale}
            // printed only, under the drawing area: in the editor the tools lie there, and the tab shows the name
            title={printedTitle}
            titleY={titleY}
            svgRef={editor?.svgRef}
            sheetId={editor ? prefix + '-sheet' : undefined}
            {...(editor?.sheetEvents || {})}
            {...(editor?.underlayMode?.kind === 'move' ? {style: {...editor.sheetEvents?.style, cursor: 'move'}} : {})}
        >
            {/* the plan behind the page (model/underlay.js): under everything; printed unless switched off; not on the bedradingsschema */}
            {drawnPage.underlay?.src && !drawnPage.wires && !editor?.buildingHidden && (editor || drawnPage.underlay.print !== false) && (
                <image
                    id={editor ? prefix + '-underlay' : undefined}
                    href={drawnPage.underlay.src}
                    x={drawnPage.underlay.x}
                    y={drawnPage.underlay.y}
                    width={drawnPage.underlay.w}
                    height={drawnPage.underlay.h}
                    opacity={drawnPage.underlay.opacity ?? 0.5}
                    // turned with the drawing (model/rotateDrawing.js): around its middle
                    transform={
                        drawnPage.underlay.r
                            ? `rotate(${drawnPage.underlay.r} ${drawnPage.underlay.x + drawnPage.underlay.w / 2} ${drawnPage.underlay.y + drawnPage.underlay.h / 2})`
                            : undefined
                    }
                    preserveAspectRatio="none"
                    pointerEvents="none"
                />
            )}
            {editor && (
                <>
                    <defs>
                        {[
                            ['gMinor', editor.gridSize, Math.min(0.2, editor.gridSize * 0.1), '#9aa2ab'],
                            ['gMajor', Math.max(10, editor.gridSize), 0.28, '#7d858e'],
                        ].map(([id, spacing, dotRadius, colour]) => (
                            <pattern key={id} id={id} x={-spacing / 2} y={-spacing / 2} width={spacing} height={spacing} patternUnits="userSpaceOnUse">
                                <circle cx={spacing / 2} cy={spacing / 2} r={dotRadius} fill={colour} />
                            </pattern>
                        ))}
                    </defs>
                    {/* the grid is a help while drawing: it fades in and out (styles/sheet.css) and does not lie on the plan that is read */}
                    <g id={prefix + '-gridlines'} className={'sheet-grid' + (editor.gridShown ? ' shown' : '')} pointerEvents="none">
                        <rect x="5" y="5" width="287" height="180" fill="url(#gMinor)" />
                        <rect x="5" y="5" width="287" height="180" fill="url(#gMajor)" />
                    </g>
                </>
            )}
            {/* the walls of a plan: first all outlines, then all fills, so walls that meet are one band, also of different thicknesses */}
            {plan && (
                <g className="plan-walls" pointerEvents="none">
                    {[
                        [BUILDING.outline, 0],
                        [BUILDING.fill, wallOutline],
                    ].map(([stroke, less]) =>
                        walls.map((wall) => (
                            <WallShape key={wall.id + stroke} wall={wall} stroke={stroke} strokeWidth={round2(2 * halfOf(wall) - less)} strokeLinecap={isCurved(wall) ? 'butt' : 'square'} />
                        )),
                    )}
                </g>
            )}
            {/* on the bedradingsschema: next to thick walls the ordinary ones go under them, so their ends do not show in the grey */}
            {!plan && thickWalls.length > 0 && (
                <>
                    {walls
                        .filter((wall) => !(Number(wall.t) > 0))
                        .map((wall) => (
                            <WallShape key={'l' + wall.id} wall={wall} stroke="#000" strokeWidth={WALL_WIDTH} strokeLinecap={isCurved(wall) ? 'butt' : 'square'} />
                        ))}
                    <ThickWalls walls={thickWalls} />
                </>
            )}
            {walls.map((wall) => {
                const curved = isCurved(wall),
                    shape = (props) => <WallShape wall={wall} {...props} />,
                    middle = wallMiddle(wall),
                    // the handles do not cover a short wall
                    reach = COARSE_POINTER ? Math.max(2, Math.min(5, wallLength(wall) / 7)) : 0
                // a click that starts on the wall and ends on a handle that just appeared under it (its middle) lands on this group: it is a
                // click on the wall, not on the empty sheet (which would clear the selection)
                return (
                    <g key={wall.id} onClick={editor ? interaction('wall', wall.id, 'm').onClick : undefined}>
                        {!plan && !thickWalls.length && shape({stroke: '#000', strokeWidth: WALL_WIDTH, strokeLinecap: curved ? 'butt' : 'square'})}
                        {isSelected(wall.id) && shape({stroke: SELECTION_COLOUR, strokeWidth: thicknessOf(wall) + 1, opacity: '.4', pointerEvents: 'none'})}
                        {editor && shape({id: `${prefix}-wall-${wall.id}`, ...interaction('wall', wall.id, 'm'), stroke: 'transparent', strokeWidth: Math.max(7, thicknessOf(wall) + 2)})}
                        {isSelected(wall.id) &&
                            editor.selection.length === 1 &&
                            [
                                ['a', wall.x1, wall.y1],
                                ['b', wall.x2, wall.y2],
                            ].map(([end, x, y]) => (
                                <circle
                                    key={end}
                                    id={`${prefix}-wall-${wall.id}-${end}`}
                                    {...interaction('wall', wall.id, end)}
                                    cx={x}
                                    cy={y}
                                    r={COARSE_POINTER ? 2.4 : 1.8}
                                    fill={SELECTION_COLOUR}
                                    {...(reach ? {stroke: 'transparent', strokeWidth: round2(2 * Math.max(0, reach - 2.4))} : {})}
                                />
                            ))}
                        {/* the middle: drag it to bend the wall (or back to straight) */}
                        {isSelected(wall.id) && editor.selection.length === 1 && (
                            <g className="bendhandle">
                                {reach > 0 && <circle {...interaction('wall', wall.id, 'bend')} cx={middle.x} cy={middle.y} r={reach} fill="transparent" />}
                                <circle
                                    id={`${prefix}-wall-${wall.id}-bend`}
                                    {...interaction('wall', wall.id, 'bend')}
                                    cx={middle.x}
                                    cy={middle.y}
                                    r={COARSE_POINTER ? 2.6 : 2}
                                    fill="#fff"
                                    stroke={SELECTION_COLOUR}
                                    strokeWidth=".6"
                                >
                                    <title>{t('situation.bendHandle')}</title>
                                </circle>
                                {/* arrows across the wall: it can be pulled to either side */}
                                <path
                                    d={`M-.6,-.5L0,-1.2L.6,-.5M-.6,.5L0,1.2L.6,.5`}
                                    transform={`translate(${middle.x},${middle.y}) rotate(${nearestOnWall(wall, middle).angle})`}
                                    fill="none"
                                    stroke={SELECTION_COLOUR}
                                    strokeWidth=".4"
                                    pointerEvents="none"
                                />
                            </g>
                        )}
                    </g>
                )
            })}
            {showLengths && walls.map((wall) => <WallLength key={'d' + wall.id} wall={wall} scale={scale} offset={lengthOffsetOf(wall)} fontSize={lengthFontSize} />)}
            <BoxesLayer boxes={boxes} editor={editor} prefix={prefix} isSelected={isSelected} interaction={interaction} />
            <BoardsLayer
                items={items}
                wires={wires}
                resolve={resolve}
                editor={editor}
                prefix={prefix}
                isSelected={isSelected}
                interaction={interaction}
                preview={editor?.boardPreview}
            />
            {/* stairs, kitchen and sanitary ware lie under the symbols and texts */}
            {items.filter(isFixture).map((item) => (
                <g
                    key={item.id}
                    {...(editor ? {id: `${prefix}-item-${item.id}`, ...interaction('item', item.id)} : {})}
                    transform={`translate(${item.x},${item.y}) rotate(${item.r || 0}) scale(${item.m ? -1 : 1},1)`}
                    stroke={plan ? BUILDING.outline : '#000'}
                    strokeWidth={plan ? '.3' : '.4'}
                    fill="none"
                >
                    <FixtureGraphic item={item} />
                    {/* the whole of it takes the pointer */}
                    {editor && <rect x={-item.w / 2} y={-item.h / 2} width={item.w} height={item.h} fill="transparent" stroke="none" />}
                    {isSelected(item.id) && (
                        <rect
                            x={-item.w / 2 - 0.8}
                            y={-item.h / 2 - 0.8}
                            width={item.w + 1.6}
                            height={item.h + 1.6}
                            stroke={SELECTION_COLOUR}
                            strokeDasharray="1 1"
                            pointerEvents="none"
                        />
                    )}
                </g>
            ))}
            {showsLinks(drawnPage) && <LinksLayer items={items} links={linksOf(drawnPage)} sizeOf={sizeOf} editor={editor} prefix={prefix} interaction={interaction} />}
            {plan ? (
                <>
                    {items.filter((item) => !isInstallation(item)).map(drawItem)}
                    {/* under every symbol and marking: it hides the building behind a marking, never another marking */}
                    <g className="mark-paper" fill="#fff" pointerEvents="none">
                        {[...labelSpots].map(([id, {box}]) => (
                            <rect key={id} x={box.x1 - MARK_PAPER} y={box.y1 - MARK_PAPER} width={box.x2 - box.x1 + 2 * MARK_PAPER} height={box.y2 - box.y1 + 2 * MARK_PAPER} rx=".5" />
                        ))}
                    </g>
                    {items.filter(isInstallation).map(drawItem)}
                </>
            ) : (
                items.map(drawItem)
            )}
            {legend && <PlanLegend placed={legend} />}
            <WiresLayer
                wires={wires}
                resolve={resolve}
                editor={editor}
                prefix={prefix}
                isSelected={isSelected}
                interaction={interaction}
                showLengths={showLengths}
                scale={scale}
                // dotted where a wire runs behind the devices of a distribution board
                behind={behindBands(items)}
            />
            {editor && <DrawingPreview editor={editor} scale={scale} />}
            {editor?.measure && <Measurement measure={editor.measure} scale={scale} t={t} />}
            {editor?.underlayMode?.kind === 'scale' &&
                (editor.underlayMode.points || []).map((point, index) => (
                    <g key={index} id={prefix + '-scale-point-' + (index + 1)} pointerEvents="none" stroke={MEASURE_COLOUR} strokeWidth=".5">
                        <path d={`M${point.x - 3},${point.y}h6M${point.x},${point.y - 3}v6`} />
                        <circle cx={point.x} cy={point.y} r="1.5" fill="none" />
                    </g>
                ))}
            {editor?.cursor && (
                <g pointerEvents="none" stroke={SELECTION_COLOUR} strokeWidth=".35" fill="none">
                    <circle cx={editor.cursor.x} cy={editor.cursor.y} r="1.4" />
                    <line x1={editor.cursor.x - 2.6} y1={editor.cursor.y} x2={editor.cursor.x + 2.6} y2={editor.cursor.y} />
                    <line x1={editor.cursor.x} y1={editor.cursor.y - 2.6} x2={editor.cursor.x} y2={editor.cursor.y + 2.6} />
                </g>
            )}
            {editor?.selectionBox && (
                <rect
                    id={prefix + '-selection-box'}
                    x={Math.min(editor.selectionBox.from.x, editor.selectionBox.to.x)}
                    y={Math.min(editor.selectionBox.from.y, editor.selectionBox.to.y)}
                    width={Math.abs(editor.selectionBox.to.x - editor.selectionBox.from.x)}
                    height={Math.abs(editor.selectionBox.to.y - editor.selectionBox.from.y)}
                    fill={SELECTION_COLOUR}
                    fillOpacity=".08"
                    stroke={SELECTION_COLOUR}
                    strokeWidth=".4"
                    strokeDasharray="1.5 1"
                    pointerEvents="none"
                />
            )}
            {editor?.deleteButton && (
                <g
                    id={prefix + '-delete-selection'}
                    role="button"
                    aria-label={t('situation.deleteSelection')}
                    transform={`translate(${editor.deleteButton.x},${editor.deleteButton.y})`}
                    style={{cursor: 'pointer'}}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                        event.stopPropagation()
                        editor.deleteButton.onClick()
                    }}
                >
                    <title>{t('situation.deleteSelectionTitle')}</title>
                    <circle r="3.2" fill="#fff" stroke="#c62828" strokeWidth=".5" />
                    <path
                        d="M-1.5,-1.3 H1.5 M-.7,-1.3 V-2 H.7 V-1.3 M-1.2,-.7 L-.95,2.1 H.95 L1.2,-.7"
                        fill="none"
                        stroke="#c62828"
                        strokeWidth=".35"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                </g>
            )}
            {editor?.copyButton && (
                <g
                    id={prefix + '-copy-selection'}
                    role="button"
                    aria-label={t('situation.copySelection')}
                    transform={`translate(${editor.copyButton.x},${editor.copyButton.y})`}
                    style={{cursor: 'pointer'}}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                        event.stopPropagation()
                        editor.copyButton.onClick()
                    }}
                >
                    <title>{t('situation.duplicateTitle')}</title>
                    <circle r="3.2" fill="#fff" stroke={SELECTION_COLOUR} strokeWidth=".5" />
                    <path
                        d="M-.6,-.6 H1.6 V1.6 H-.6 Z M-1.4,.6 H-1.6 V-1.6 H.6 V-1.4"
                        fill="none"
                        stroke={SELECTION_COLOUR}
                        strokeWidth=".35"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                </g>
            )}
        </Sheet>
    )
}
