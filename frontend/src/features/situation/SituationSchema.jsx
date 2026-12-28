// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The situatieschema tab: tools and the selected item on the left, the plan in the middle, the elements that are not placed yet on the right.
// The bedradingsschema tab (listKey 'wire') is the same editor with wires and rectangles on top: wires attach to the connection points of the
// symbols, have a line style and a colour; it has no list of elements to place and no starter templates, but can copy a plan of the situatieschema.
import {useEffect, useMemo, useRef, useState} from 'react'
import {allTypes, symbolName, typeOf} from '../../symbols/symbolLibrary.js'
import {hasIndicator} from '../../symbols/symbolShapes.js'
import ZoomPane from '../../components/ZoomPane.jsx'
import ZoomControls from '../../components/ZoomControls.jsx'
import {circuitMarks, hiddenNodes, nodeName, placeableNodes, setNodeProperties, unplacedNodes} from '../../model/project.js'
import {newId} from '../../model/tree.js'
import {connect, linksOf, linksWithout, markGroup, sameMarkLinks} from '../../model/symbolLinks.js'
import {pageNumbering} from '../../model/boardLayout.js'
import {
    directionTo,
    formatLength,
    hitsInBox,
    itemBox,
    parseDimensions,
    parseLength,
    rectangleWalls,
    round2,
    pageScaleOf,
    suggestScale,
    toSheet,
    unionBox,
    wallBox,
} from '../../model/geometry.js'
import {rescaledPage} from '../../model/pageScale.js'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {DEFAULT_ITEM_SIZE, SituationSheet} from './SituationSheet.jsx'
import TemplateDialog from './TemplateDialog.jsx'
import {hasDrawing, roomLabel, templatePages} from '../../model/planTemplates.js'
import {STRAIGHT, bendTowards, isCurved, nearestOnWall, wallLength} from '../../model/wallArc.js'
import {MAX_PROJECT_IMAGE_BYTES, calibratedUnderlay, fittedUnderlay, imageBytes, movedUnderlay, projectImageBytes} from '../../model/underlay.js'
import {UnderlayError, underlayFromFile} from './underlayImage.js'
import {IconButton, PropertiesBox} from '../../components/PropertiesBox.jsx'
import BottomDrawer from '../../components/BottomDrawer.jsx'
import {TOOLBAR_ICONS} from '../oneWire/icons.jsx'
import {useFillHeight, useNarrowScreen} from '../../hooks/useFillHeight.js'
import {useSelectionReport} from '../../hooks/useSelectionReport.js'
import {usePhoneView} from './usePhoneView.js'
import {ComponentPalette, matchesSearch, UnplacedPanel} from './SituationPanels.jsx'
import {pagePins, shownItems, showsLengths, showsLinks, symbolScaleOf} from './SituationSheet.jsx'
import PlanViewBar from './PlanViewBar.jsx'
import {itemsOfKinds, itemTypeOf} from '../../model/planItems.js'
import {currentView, isInFocus, planPoints, WHOLE_PLAN} from '../../model/planView.js'
import ToolRail, {ToolIcon, toolKey, toolOfKey} from './ToolRail.jsx'
import {
    boxBox,
    boxHitsBox,
    DEFAULT_PEN,
    detachFrom,
    endResolver,
    inWiring,
    lengthOf,
    moveWire,
    nearestOnSegment,
    PIN_SNAP_DISTANCE,
    pointsBox,
    WIRE_SNAP_DISTANCE,
    wireHitsBox,
    wirePoints,
} from '../../model/wiring.js'
import {CopyPlanDialog, copyPlan, LineStyleFields} from '../wiring/WiringPanels.jsx'
import Icon from '../../components/Icon.jsx'
import GenerateOneWireDialog, {counted, planSummary} from './GenerateOneWireDialog.jsx'
import {CONTROL_TYPES, LIGHT_TYPES, generateOneWire, isCircuitElement, planOneWire} from '../../model/generateOneWire.js'
import {addPoint, canRepeat, countedOnPlans, currentCircuit, isPointOfItsOwn, markOf, matchesUnplaced, nextPointNumber, nodePlaces} from '../../model/circuitPoints.js'
import {CircuitField, PlacingBar} from './PlaceByCircuit.jsx'
import {hasDrawing as hasTurnableDrawing, rotatedDrawing} from '../../model/rotateDrawing.js'
import {
    boardsById,
    contentsOf,
    deviceAt,
    DIN_TYPES,
    boardEndPoint,
    crossesRow,
    feedAt,
    railBarAt,
    railWireStyle,
    terminalWireStyle,
    isBoardKind,
    isFree,
    nearestFree,
    newBoard,
    newRail,
    resizedBoard,
    shiftBoardItems,
    slotAt,
    spanOf,
    widthOf,
} from '../../model/dinBoard.js'
import {
    BoardDialog,
    BoardProperties,
    dinEntries,
    DinPaletteGroup,
    DinProperties,
    dinKeyType,
    dinName,
    isDinKey,
    RailFields,
    RailProperties,
} from '../wiring/BoardPanels.jsx'

// the tools in the order of the rail on the drawing; null = a separator between groups
const TOOLS = ['select', 'erase', null, 'wall', 'room', 'door', 'window', null, 'sym', 'link', 'text']
// tools that are chosen from a menu of the rail (Meten) but have a key of their own too
const MENU_TOOLS = ['measure']
// the tools that draw on the grid: it shows while the pointer is on the sheet with one of them
const GRID_TOOLS = ['wall', 'room', 'door', 'window', 'sym', 'text', 'wire', 'box', 'measure']
// how long (ms) the grid stays after a step with the arrows or after another grid was chosen, and how far (mm) a drag goes before it shows
const GRID_LINGER = 1200,
    DRAG_START = 0.8
// a finger does not hover: on a touch screen the grid is there from the moment such a tool is chosen
const NO_HOVER = !!globalThis.matchMedia?.('(hover: none)').matches
const WIRING_TOOLS = ['select', 'erase', null, 'wire', 'box', null, 'wall', 'room', 'door', 'window', null, 'sym', 'text']
// the default size of a symbol placed on the bedradingsschema (mm) and the range of its size slider: furniture and cars are large
const WIRING_SYMBOL_SIZE = 10
const WIRING_SYMBOL_SIZES = [4, 150]
// the palette of the bedradingsschema, per category: first what a control circuit or a board needs (the IEC 60617 symbols), then the
// AREI symbols and the own ones, the furniture last
const WIRING_CATEGORIES = [
    'Contacten & schakelaars',
    'Bediening & mechanisch',
    'Relais, spoelen & starters',
    'Beveiliging',
    'Signalisatie & verlichting',
    'Geleiders & verbindingen',
    'Aarding & kentekens',
    'Installatie (IEC)',
    'Machines',
    'Transformatoren',
    'Meetinstrumenten',
    'Omvormers & bronnen',
    'Weerstanden, condensatoren & spoelen',
    'Halfgeleiders',
    'Algemene kentekens',
    'Centrales & netten',
    'Telecom & antennes',
    'Kiezers (telefonie)',
    'Schakelschema',
]
const paletteRank = (category) => (category === 'Inrichting' ? 1000 : WIRING_CATEGORIES.includes(category) ? WIRING_CATEGORIES.indexOf(category) : 500)
// the strip of recently used symbols above the palette, per tab, in localStorage (browser storage can be unavailable: then nothing is kept)
const RECENT_MAX = 8
const recentKey = (wiring) => 'plugged.recentSymbols.' + (wiring ? 'wire' : 'sit')
const readRecent = (wiring) => {
    try {
        const list = JSON.parse(window.localStorage.getItem(recentKey(wiring)) || '[]')
        return Array.isArray(list) ? list.filter((key) => typeof key === 'string').slice(0, RECENT_MAX) : []
    } catch {
        return []
    }
}
const rememberRecent = (wiring, key) => {
    const list = [key, ...readRecent(wiring).filter((other) => other !== key)].slice(0, RECENT_MAX)
    try {
        window.localStorage.setItem(recentKey(wiring), JSON.stringify(list))
    } catch {
        // no storage: the strip only lasts this session
    }
    return list
}
const wiringOrder = (symbolTypes, wiring) => (wiring ? [...symbolTypes].sort((a, b) => paletteRank(a.cat) - paletteRank(b.cat)) : symbolTypes)
const GRID_SIZES = [1, 2.5, 5, 10]
// a door or window closer than this to a wall (mm) snaps onto it
const WALL_SNAP_DISTANCE = 8
// the drawing area of the sheet (above the footer)
const DRAWING_BOTTOM = 185
const isOnSheet = (point) => point.x >= 0 && point.x <= 297 && point.y >= 0 && point.y <= DRAWING_BOTTOM
const ARROW_DIRECTIONS = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}
// where a key is typed and not meant for the drawing: text fields, lists, sliders (a checkbox or button just ticked or clicked is not)
const typesHere = (target) =>
    /TEXTAREA|SELECT/.test(target.tagName) || target.isContentEditable || (target.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'color'].includes(target.type))
const isOpening = (item) => item.kind === 'door' || item.kind === 'window'
// a wall with this bend (model/wallArc.js); 0 makes it straight again (the key is left out)
const withBend = (wall, bend) => {
    const {b: _old, ...straight} = wall
    return Math.abs(bend) >= STRAIGHT ? {...straight, b: bend} : straight
}
// a length that may start with a minus (the side of a bend)
const parseSignedLength = (text) => {
    const trimmed = String(text).trim(),
        negative = trimmed.startsWith('-'),
        metres = parseLength(negative ? trimmed.slice(1) : trimmed)
    return metres == null ? null : negative ? -metres : metres
}
const movedWall = (wall, dx, dy) => ({...wall, x1: wall.x1 + dx, y1: wall.y1 + dy, x2: wall.x2 + dx, y2: wall.y2 + dy})
const samePoint = (a, b) => Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01
// where a wire is when it is moved as a whole: its first free point (an end on a symbol moves with the symbol)
const wireReference = (wire, resolve) => (wire.a?.item == null ? wire.a : wire.points?.[0] || (wire.b?.item == null ? wire.b : resolve(wire.a)))
// items whose connection points take wires: symbols, and the devices and rails of a distribution board (model/dinBoard.js)
const hasPins = (item) => item.kind === 'sym' || item.kind === 'din' || item.kind === 'rail'
// a device or rail: it has no position of its own, it follows its board
const onBoard = (item) => item.kind === 'din' || item.kind === 'rail'

function MoreFields({id, label, defaultOpen = false, children}) {
    const [open, setOpen] = useState(defaultOpen)
    useEffect(() => {
        if (defaultOpen) setOpen(true)
    }, [defaultOpen])
    return (
        <details id={id} className="props-more" open={open}>
            <summary
                onClick={(event) => {
                    event.preventDefault()
                    setOpen((was) => !was)
                }}
            >
                {label}
            </summary>
            <div className="props-more-body">{children}</div>
        </details>
    )
}

/**
 * `onPageIndex(index)` shows another sheet (after a template added sheets); `onStatus(text)` a message for the user (a toast).
 * listKey: 'sit' (the situatieschema) or 'wire' (the bedradingsschema).
 */
// A selection for a plan that is about to be shown (Eendraadschema maken → Toon op het plan on another page): {pageId, ids}. The schema of
// a page starts afresh when it is shown, so the page takes it over when it mounts.
let handedSelection = null
// What Ctrl+C copied, for Ctrl+V on this or another page of the same schema (a plan or a page of the bedradingsschema): {wiring, pageId,
// elements: {walls, items, wires, boxes}, pastes: {pageId: how often it was pasted there}}. Kept while the app is open, like a clipboard.
let clipboard = null
/** Forgets what was copied (for the tests). */
export const clearClipboard = () => {
    clipboard = null
}

// keyboard: false while the eendraadschema next to it (App: side by side) has the keyboard; its keys then do nothing here
// compact: no room for the panels on both sides (side by side on a normal screen): the drawing takes the width, one panel at a time is opened
// with a button above it. view, onView: what the plan shows on the screen (model/planView.js), kept by App for all plans; startWith: how an empty project begins with the plan (App: StartCard): 'template' or 'underlay' open that choice
export default function SituationSchema({
    project,
    setProject,
    pageIndex,
    onFooter,
    neutral,
    onPageIndex = () => {},
    onStatus = () => {},
    listKey = 'sit',
    keyboard = true,
    compact = false,
    mobileEdit = false,
    startWith = null,
    onStarted = () => {},
    view: givenView,
    onView,
    onSelect,
}) {
    const {t} = useTranslation()
    const narrow = useNarrowScreen(),
        [mobileSheet, setMobileSheet] = useState(null)
    const wiring = listKey === 'wire',
        P = wiring ? 'wire' : 'sit',
        railTools = wiring ? WIRING_TOOLS : TOOLS,
        page = project[listKey][pageIndex],
        {walls, items} = page,
        wires = page.wires || [],
        boxes = page.boxes || [],
        links = wiring ? [] : linksOf(page),
        [tool, setTool] = useState('select'),
        // the line style of the next wire or rectangle
        [pen, setPen] = useState({...DEFAULT_PEN, ortho: true}),
        // the wire being drawn: {a: its start (an end, see model/wiring.js), points: its bends so far}
        [wireDraft, setWireDraft] = useState(null),
        // Verbinden (situatieschema): the connection being drawn from a symbol: {from: its id, to: the pointer, held: let go on the symbol
        // itself, so the next click on another symbol finishes it}
        [linkDraft, setLinkDraft] = useState(null),
        [copyPlanOpen, setCopyPlanOpen] = useState(false),
        // distribution boards: the point a new board goes (its dialog is open), the first module of a rail being placed, the mouse over a
        // board while a DIN component is chosen, the conductors and side of the next rail
        [boardDialogAt, setBoardDialogAt] = useState(null),
        [railStart, setRailStart] = useState(null),
        [hoverPoint, setHoverPoint] = useState(null),
        [railPen, setRailPen] = useState({cond: 'LN', side: 'bottom'}),
        [generateOpen, setGenerateOpen] = useState(false),
        [componentType, setComponentType] = useState(null),
        // the circuit the symbols of the palette get their next number from (PlaceByCircuit.jsx), with the number given last; null = none
        [chosenCircuit, setCircuit] = useState(null),
        // an element of the list 'nergens geplaatst' that the next click puts on the plan: {id, again: one more symbol of the same point}
        [armed, setPlacing] = useState(null),
        // the element placed last from the list: the bar offers what usually comes after it
        [placedLast, setPlacedLast] = useState(null),
        [unplacedSearch, setUnplacedSearch] = useState(''),
        // the symbols chosen last on this tab, newest first, kept in this browser
        [recentSymbols, setRecentSymbols] = useState(() => readRecent(wiring)),
        // the first point of the wall or room being drawn
        [pending, setPending] = useState(null),
        // the measuring tool: {points (sheet mm), done}; only on the screen, never in the drawing
        [measure, setMeasure] = useState(null),
        // working on the plan behind the page: {kind: 'scale', points} (two clicks, then the real distance) or {kind: 'move', from, original}
        [underlayMode, setUnderlayMode] = useState(null),
        [underlayBusy, setUnderlayBusy] = useState(false),
        [gridSize, setGridSize] = useState(5),
        [freeDrawing, setFreeDrawing] = useState(false),
        [zoom, setZoom] = useState(1),
        [cursor, setCursor] = useState(null),
        [selection, setSelection] = useState(() => {
            const handed = handedSelection?.pageId === project[listKey][pageIndex]?.id ? handedSelection.ids : []
            handedSelection = null
            return handed.map((id) => ({k: 'item', id}))
        }), // [{k: 'wall' | 'item', id}]
        [drag, setDrag] = useState(null),
        // the grid shows for a moment after a step with the arrows, or when another grid was chosen
        [gridLingers, setGridLingers] = useState(false),
        gridTimer = useRef(0),
        [ownView, setOwnView] = useState(WHOLE_PLAN),
        [selectionBox, setSelectionBox] = useState(null),
        [typedDimension, setTypedDimension] = useState(''),
        [templateOpen, setTemplateOpen] = useState(false),
        [, forceRender] = useState(0),
        [panelOpen, setPanelOpen] = useState(true),
        // compact: the panel that is open, 'left' (components and Eigenschappen), 'right' (nergens geplaatst) or null
        [compactPanel, setCompactPanel] = useState(null),
        [search, setSearch] = useState(''),
        [showHidden, setShowHidden] = useState(false),
        svgRef = useRef(),
        // the project as it is now, for what takes a while (reading a plan)
        latestProject = useRef(project),
        dimensionInput = useRef(),
        justBoxSelected = useRef(false),
        // last cursor position while drawing: survives the mouse leaving the sheet, gives the direction of a typed length
        aim = useRef(null),
        leftPanel = useRef(null),
        rightPanel = useRef(null)
    latestProject.current = project
    // the scale of this page: its own, or that of the project (Kaderinfo)
    const scale = pageScaleOf(project, page),
        // the lengths show on a plan unless switched off; on the bedradingsschema (mostly schemas of boards) only when switched on
        showLengths = showsLengths(page)
    const updatePage = (patch) =>
        setProject({...project, [listKey]: project[listKey].map((existing, index) => (index === pageIndex ? {...existing, ...patch} : existing))})
    const nodes = placeableNodes(project),
        pinsOf = pagePins(project, nodes, items),
        resolve = endResolver(items, pinsOf, boardEndPoint(items)),
        unplaced = unplacedNodes(project),
        hidden = hiddenNodes(project),
        marks = circuitMarks(project),
        places = nodePlaces(project),
        // the chosen circuit as it is now (renamed, removed, made from the plan), and the armed element while it can still be placed
        circuit = wiring ? null : currentCircuit(project, chosenCircuit),
        placing = armed && (armed.again ? nodes : unplaced).some((node) => node.id === armed.id) ? armed : null,
        // the unplaced elements that match what was typed above the list (name, type, number, circuit or page)
        shownUnplaced = unplacedSearch.trim()
            ? unplaced.filter((node) => {
                  const place = places.get(node.id)
                  return matchesUnplaced([nodeName(project, node), symbolName(typeOf(project, node.type)), marks.get(node.id), place?.circuit?.letter, place?.circuit?.name, place?.page], unplacedSearch)
              })
            : unplaced,
        paletteTypes = wiringOrder(
            allTypes(project).filter((symbolType) => (wiring ? inWiring(symbolType) : symbolType.place) && matchesSearch(symbolType, search)),
            wiring,
        ),
        looseSymbolsOnPage = page.items.filter((item) => item.kind === 'sym' && !item.node).length,
        // the marking a symbol shows: typed in, else that of its element of the eendraadschema ('' = none)
        labelOf = (item) => item.mark ?? (item.node ? marks.get(item.node) || '' : '')
    const points = useMemo(() => (wiring ? [] : planPoints(project)), [wiring, project]),
        view = currentView(givenView || ownView, points),
        setView = onView || setOwnView,
        // while something is placed everything shows: a new symbol of a hidden kind would seem to be lost
        placesSymbols = !!placing || tool === 'sym',
        kinds = wiring || placesSymbols ? null : view.kinds,
        focused = useMemo(
            () => (view.circuit && !wiring ? new Set(points.filter((point) => point.page === pageIndex && isInFocus(point, view.circuit)).map((point) => point.id)) : null),
            [points, view.circuit, pageIndex, wiring],
        ),
        // the items that can be seen, as large as they are drawn
        visibleItems = () => itemsOfKinds(project, shownItems(page), kinds, nodes, selection.map((entry) => entry.id))
    usePhoneView({on: narrow && !mobileEdit && !wiring, svgRef, places: focused ? items.filter((item) => focused.has(item.id)) : [], circuit: view.circuit, zoom, setZoom})
    // one symbol of the eendraadschema chosen: side by side that schema shows it too
    useSelectionReport((selection.length === 1 && items.find((item) => item.id === selection[0].id)?.node) || null, onSelect)
    const lingerGrid = () => {
        clearTimeout(gridTimer.current)
        setGridLingers(true)
        gridTimer.current = setTimeout(() => setGridLingers(false), GRID_LINGER)
    }
    useEffect(() => () => clearTimeout(gridTimer.current), [])
    // the mouse position in sheet millimetres
    const sheetPointOf = (event) => {
        const svg = svgRef.current,
            point = svg.createSVGPoint()
        point.x = event.clientX
        point.y = event.clientY
        return point.matrixTransform(svg.getScreenCTM().inverse())
    }
    const snap = (value) => (freeDrawing ? Math.round(value * 10) / 10 : Math.round(value / gridSize) * gridSize)
    const snappedPointOf = (event) => {
        const point = sheetPointOf(event)
        return {x: snap(point.x), y: snap(point.y)}
    }
    // the symbol under a point (the nearest when they overlap): the same reach as a click on it
    const symbolAt = (point) =>
        visibleItems()
            .filter((item) => item.kind === 'sym')
            .map((item) => ({item, distance: Math.hypot(item.x - point.x, item.y - point.y)}))
            .filter(({item, distance}) => distance <= Math.max((item.s || DEFAULT_ITEM_SIZE.sym) / 2 + 1.5, 4.5))
            .sort((first, second) => first.distance - second.distance)[0]?.item
    // Verbinden: a connection from symbol a to symbol b; a marking goes over to the side without one (model/symbolLinks.js)
    const addLink = (a, b) => {
        const changed = connect({items, links}, a, b, labelOf, newId())
        // a new connection is shown: the sheet shows its connections again if they were hidden
        if (changed) updatePage({...changed, hideLinks: false})
    }
    // the nearest point on a wall (on its arc when it is curved), with the direction and the curvature of the wall there
    const nearestWallPoint = (point) =>
        walls.reduce(
            (best, wall) => {
                const near = nearestOnWall(wall, point)
                return near.distance < best.distance ? near : best
            },
            {distance: 1e9, angle: 0, curvature: 0},
        )
    // a wall bent (0: straight); the doors and windows on it stay on it, bent along with it (a door turned the other way stays so)
    const bendWall = (id, bend) => {
        const before = walls.find((wall) => wall.id === id),
            after = withBend(before, bend)
        const follow = (item) => {
            const was = nearestOnWall(before, item)
            if (!isOpening(item) || was.distance > 0.5) return item
            const now = nearestOnWall(after, item),
                turned = Math.round(((item.r || 0) - was.angle) / 180) % 2 !== 0,
                {k: _bend, ...rest} = item
            return {
                ...rest,
                x: round2(now.x),
                y: round2(now.y),
                r: round2(now.angle + (turned ? 180 : 0)),
                ...(now.curvature ? {k: Math.round((turned ? -1 : 1) * now.curvature * 1e5) / 1e5} : {}),
            }
        }
        updatePage({walls: walls.map((wall) => (wall.id === id ? after : wall)), items: items.map(follow)})
    }
    // a door or window at `position`: on the nearest wall (turned along it, and bent with it when the wall is curved) when there is one close
    // by; elsewhere straight
    const snapOpeningToWall = (item, position) => {
        const nearest = nearestWallPoint(position),
            {k: _bend, ...straight} = item
        if (nearest.distance >= WALL_SNAP_DISTANCE) return {...straight, ...position}
        // a door turned the other way on its wall stays turned (it opens to the other side)
        const turned = item.r != null && Math.abs(Math.round(((item.r || 0) - nearest.angle) / 180)) % 2 === 1
        return {
            ...straight,
            x: round2(nearest.x),
            y: round2(nearest.y),
            r: round2(nearest.angle + (turned ? 180 : 0)),
            ...(nearest.curvature ? {k: Math.round(nearest.curvature * 1e5) / 1e5} : {}),
        }
    }
    const selectedIds = new Set(selection.map((entry) => entry.id))
    const listOf = (kind) => ({wall: walls, item: items, wire: wires, box: boxes, link: links})[kind]
    // the page without the elements with these ids: wires on deleted symbols keep their end where it was
    const withoutIds = (given) => {
        // a board goes with its devices and rails
        const ids = new Set([...given, ...contentsOf(items, given)])
        const deletedItems = new Set(items.filter((item) => ids.has(item.id)).map((item) => item.id))
        return {
            walls: walls.filter((wall) => !ids.has(wall.id)),
            items: items.filter((item) => !ids.has(item.id)),
            ...(wiring
                ? {
                      wires: detachFrom(
                          wires.filter((wire) => !ids.has(wire.id)),
                          deletedItems,
                          resolve,
                      ),
                      boxes: boxes.filter((box) => !ids.has(box.id)),
                  }
                : {links: linksWithout(links, ids)}),
        }
    }
    const deleteOne = (kind, id) => updatePage(withoutIds(new Set([id])))
    const deleteSelection = () => {
        if (!selection.length) return
        updatePage(withoutIds(selectedIds))
        setSelection([])
    }
    // the page with the elements of `moved` (ids) moved by (dx, dy); `originals` (by id) are where they started, default where they are
    const movedPage = (moved, dx, dy, originals = {}) => {
        const from = (element) => originals[element.id] || element
        return {
            walls: walls.map((wall) => (moved.has(wall.id) ? movedWall(from(wall), dx, dy) : wall)),
            items: items.map((item) => {
                // devices and rails go with their board
                if (!moved.has(item.id) || onBoard(item)) return item
                const start = from(item),
                    position = {x: round2(start.x + dx), y: round2(start.y + dy)}
                return moved.size === 1 && isOpening(item) ? snapOpeningToWall(item, position) : {...item, ...position}
            }),
            ...(wiring
                ? {
                      wires: wires.map((wire) => (moved.has(wire.id) ? moveWire(from(wire), dx, dy) : wire)),
                      boxes: boxes.map((box) => (moved.has(box.id) ? movedWall(from(box), dx, dy) : box)),
                  }
                : {}),
        }
    }
    // devices and rails alone in the selection: the arrows move them a module along or a row up or down (when there is room)
    const onlyOnBoard = selection.length > 0 && selection.every((entry) => entry.k === 'item' && onBoard(items.find((item) => item.id === entry.id) || {}))
    const moveSelection = (dx, dy) => {
        if (!onlyOnBoard) return updatePage(movedPage(selectedIds, dx, dy))
        const shifted = shiftBoardItems(items, selectedIds, Math.sign(dy), Math.sign(dx))
        if (shifted) updatePage({items: shifted})
        else onStatus(t('dinBoard.doesNotFit'))
    }
    const rotateSelection = (degrees) =>
        updatePage({
            items: items.map((item) => (selectedIds.has(item.id) && !isBoardKind(item) ? {...item, r: (item.r || 0) + degrees} : item)),
        })
    // Everything on the page, as selection entries (Ctrl+A); the devices and rails of a board go with their board.
    const allEntries = () => [
        ...walls.map((wall) => ({k: 'wall', id: wall.id})),
        ...items.filter((item) => !onBoard(item)).map((item) => ({k: 'item', id: item.id})),
        ...(wiring ? [...wires.map((wire) => ({k: 'wire', id: wire.id})), ...boxes.map((box) => ({k: 'box', id: box.id}))] : []),
    ]
    // The selection (or with nothing selected, or everything selected, the whole drawing with the plan behind it) turned a quarter as a whole
    // around its middle (model/rotateDrawing.js): to turn a plan from portrait to landscape. It stays selected.
    const rotateAsWhole = (turns) => {
        const everything = allEntries(),
            whole = !selection.length || everything.every((entry) => selectedIds.has(entry.id)),
            {page: turned, fits} = rotatedDrawing(page, whole ? null : selectedIds, turns, freeDrawing ? 0 : gridSize)
        const {walls: newWalls, items: newItems, wires: newWires, boxes: newBoxes, underlay} = turned
        updatePage({
            walls: newWalls,
            items: newItems,
            ...(wiring ? {wires: newWires, boxes: newBoxes} : {}),
            ...(underlay ? {underlay} : {}),
        })
        if (!fits) onStatus(t('situation.rotateTooLarge'))
    }
    // the selected elements as they can be copied: an end of a wire on a symbol that is not copied becomes a free end where it is
    const selectedElements = () => {
        // a board is copied with its devices and rails
        const withContents = new Set([...selectedIds, ...contentsOf(items, selectedIds)]),
            copiedItems = items.filter((item) => withContents.has(item.id)),
            itemIds = new Set(copiedItems.map((item) => item.id)),
            freeEnd = (end) => {
                if (end?.item == null || itemIds.has(end.item)) return end
                const {x, y} = resolve(end)
                return {x, y}
            }
        return {
            walls: walls.filter((wall) => selectedIds.has(wall.id)),
            items: copiedItems,
            wires: wires.filter((wire) => selectedIds.has(wire.id)).map((wire) => ({...wire, a: freeEnd(wire.a), b: freeEnd(wire.b)})),
            boxes: boxes.filter((box) => selectedIds.has(box.id)),
            // the connections between the copied symbols go along
            links: links.filter((link) => itemIds.has(link.a) && itemIds.has(link.b)),
        }
    }
    // copies of `elements` on this page, `offset` mm right and down, which become the selection; a copied wire stays on the copies of its
    // symbols, and copies of combined symbols are a combination of their own
    const addCopies = (elements, offset) => {
        const itemIds = new Map(elements.items.map((item) => [item.id, newId()])),
            shift = (point) => ({x: round2(point.x + offset), y: round2(point.y + offset)}),
            copyEnd = (end) => (end?.item == null ? shift(end) : {...end, item: itemIds.get(end.item)}),
            newWalls = elements.walls.map((wall) => ({...movedWall(wall, offset, offset), id: newId()})),
            combos = new Map(),
            // devices and rails: on the copy of their board; a device copied without its board goes to a free place on its board (on this
            // page), else it is left out, like a rail without its board
            pool = [...items],
            pageBoards = boardsById(items),
            newItems = elements.items.flatMap((item) => {
                if (onBoard(item)) {
                    if (elements.items.some((other) => other.id === item.board)) {
                        const copy = {
                            ...item,
                            id: itemIds.get(item.id),
                            board: itemIds.get(item.board),
                        }
                        pool.push(copy)
                        return [copy]
                    }
                    const board = pageBoards.get(item.board),
                        w = item.kind === 'din' && widthOf(item),
                        mod = board && w && nearestFree(pool, board, item.row, item.mod + w, w)
                    if (mod == null || mod === false) {
                        itemIds.delete(item.id)
                        return []
                    }
                    const copy = {...item, id: itemIds.get(item.id), mod}
                    pool.push(copy)
                    return [copy]
                }
                const copy = {...item, id: itemIds.get(item.id), ...shift(item)}
                if (item.combo) {
                    if (!combos.has(item.combo)) combos.set(item.combo, newId())
                    copy.combo = combos.get(item.combo)
                }
                return [copy]
            }),
            newWires = wiring
                ? elements.wires
                      // a wire on a device that could not be copied is left out
                      .filter((wire) => [wire.a, wire.b].every((end) => end?.item == null || itemIds.has(end.item)))
                      .map((wire) => ({
                          ...wire,
                          id: newId(),
                          a: copyEnd(wire.a),
                          b: copyEnd(wire.b),
                          points: (wire.points || []).map(shift),
                      }))
                : [],
            newBoxes = wiring ? elements.boxes.map((box) => ({...movedWall(box, offset, offset), id: newId()})) : [],
            newLinks = (elements.links || [])
                .filter((link) => itemIds.has(link.a) && itemIds.has(link.b))
                .map((link) => ({id: newId(), a: itemIds.get(link.a), b: itemIds.get(link.b)}))
        updatePage({
            walls: [...walls, ...newWalls],
            items: [...items, ...newItems],
            ...(wiring ? {wires: [...wires, ...newWires], boxes: [...boxes, ...newBoxes]} : newLinks.length ? {links: [...links, ...newLinks]} : {}),
        })
        setSelection([
            ...newWalls.map((wall) => ({k: 'wall', id: wall.id})),
            ...newItems.map((item) => ({k: 'item', id: item.id})),
            ...newWires.map((wire) => ({k: 'wire', id: wire.id})),
            ...newBoxes.map((box) => ({k: 'box', id: box.id})),
        ])
    }
    // ---- the plan behind the page (model/underlay.js) ----
    // a PDF page or a picture chosen in the file dialog: made small, checked against the limits of the project, laid over the drawing area
    const chooseUnderlay = async (event) => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (!file) return
        setUnderlayBusy(true)
        try {
            const image = await underlayFromFile(file, {
                t,
                choosePage: async (count) => {
                    const answer = prompt(t('underlay.pagePrompt', {count}), '1')
                    const number = Math.round(Number(answer))
                    return number >= 1 && number <= count ? number : null
                },
            })
            if (!image) return
            const others = projectImageBytes(latestProject.current, page.id)
            if (others + imageBytes(image.src) > MAX_PROJECT_IMAGE_BYTES)
                return onStatus(t('underlay.projectTooLarge', {max: MAX_PROJECT_IMAGE_BYTES / 1024 / 1024}))
            // on the project as it is now: the user may have gone on drawing while the plan was read
            const underlay = {...fittedUnderlay(image.src, image.width, image.height, file.name), ...(page.underlay ? {opacity: page.underlay.opacity} : {})}
            setProject((current) => ({...current, [listKey]: current[listKey].map((existing) => (existing.id === page.id ? {...existing, underlay} : existing))}))
            onStatus(t('underlay.added'))
        } catch (error) {
            onStatus(error instanceof UnderlayError ? error.message : t('underlay.unreadable'))
        } finally {
            setUnderlayBusy(false)
        }
    }
    // the scale: two points clicked on the plan, then their real distance; the plan grows or shrinks to the scale of the project
    const addScalePoint = (point) => {
        const points = [...(underlayMode.points || []), point]
        if (points.length < 2) return setUnderlayMode({kind: 'scale', points})
        setUnderlayMode(null)
        const metres = parseLength(prompt(t('underlay.distancePrompt')))
        if (metres == null) return
        updatePage({underlay: calibratedUnderlay(page.underlay, points[0], points[1], metres, scale)})
        onStatus(t('underlay.scaled'))
    }
    const removeUnderlay = () => {
        if (!confirm(t('underlay.removeConfirm'))) return
        setUnderlayMode(null)
        // undefined: the key is left out when the project is saved
        updatePage({underlay: undefined})
    }
    // the menus under the tools of the rail (plan only): Meten (a distance, the scale of the plan behind the sheet) and the plan behind it
    const chooseUnderlayFile = () => document.getElementById(P + '-underlay-file').click()
    // Verbinden for plans drawn before it existed: symbols with the same marking get connected, on this sheet or on all of them
    const sameMarkLinksOf = (sheet) => (wiring ? [] : sameMarkLinks(sheet.items, linksOf(sheet), labelOf, newId)),
        sameHere = tool === 'link' ? sameMarkLinksOf(page).length : 0,
        sameAll = tool === 'link' ? project.sit.reduce((total, sheet) => total + sameMarkLinksOf(sheet).length, 0) : 0
    const connectSameMarks = (everywhere) => {
        const sheets = project.sit.map((sheet, index) => {
            if (!everywhere && index !== pageIndex) return sheet
            const added = sameMarkLinksOf(sheet)
            return added.length ? {...sheet, links: [...linksOf(sheet), ...added], hideLinks: false} : sheet
        })
        setProject({...project, sit: sheets})
        onStatus(t('situation.linkSame.done', {count: everywhere ? sameAll : sameHere}))
    }
    // a switch in a panel of the rail (Maten, Verbindingen): stays open after a click, so the new state shows; printing follows it
    const switchItem = (id, icon, label, on, onClick) => (
        <button id={id} role="menuitemcheckbox" aria-checked={on} aria-pressed={on} className={'railmenu-item railswitch' + (on ? ' on' : '')} onClick={onClick}>
            <ToolIcon name={icon} size={18} />
            <span>
                {label}
                <small>{on ? t('situation.shownPrinted') : t('situation.hiddenPrinted')}</small>
            </span>
            <span className="railswitch-knob" aria-hidden="true" />
        </button>
    )
    const lengthsSwitch = () => switchItem(P + '-toggle-lengths', 'measure', t('situation.lengths'), showLengths, () => updatePage({dims: !showLengths}))
    const linksSwitch = () =>
        switchItem(P + '-toggle-links', 'link', t('situation.links'), showsLinks(page), () => updatePage({hideLinks: showsLinks(page)}))
    const railPanels =
        !wiring && (links.length > 0 || sameAll > 0)
            ? {
                  link: {
                      label: t('situation.tools.link'),
                      content: (close) => (
                          <>
                              {links.length > 0 && linksSwitch()}
                              {sameAll > 0 && (
                                  <>
                                      {links.length > 0 && <span className="railmenu-sep" />}
                                      <div className="railmenu-subtitle">{t('situation.linkSame.title')}</div>
                                      <p className="railpanel-text">{t('situation.linkSame.text')}</p>
                                      <button
                                          id={P + '-link-same-here'}
                                          className="railmenu-item"
                                          disabled={!sameHere}
                                          onClick={() => {
                                              connectSameMarks(false)
                                              close()
                                          }}
                                      >
                                          <ToolIcon name="link" size={18} />
                                          <span>
                                              {t('situation.linkSame.here')}
                                              <small>{t('situation.linkSame.count', {count: sameHere})}</small>
                                          </span>
                                      </button>
                                      {project.sit.length > 1 && (
                                          <button
                                              id={P + '-link-same-all'}
                                              className="railmenu-item"
                                              onClick={() => {
                                                  connectSameMarks(true)
                                                  close()
                                              }}
                                          >
                                              <ToolIcon name="link" size={18} />
                                              <span>
                                                  {t('situation.linkSame.all')}
                                                  <small>{t('situation.linkSame.count', {count: sameAll})}</small>
                                              </span>
                                          </button>
                                      )}
                                  </>
                              )}
                          </>
                      ),
                  },
              }
            : {}
    const railMenus = [
        {
            id: P + '-rail-measure',
            icon: 'measure',
            label: t('situation.rail.measure'),
            help: t('situation.rail.measureHelp'),
            on: tool === 'measure' || underlayMode?.kind === 'scale',
            content: (close) => (
                <>
                    <button
                        id={P + '-tool-measure'}
                        role="menuitem"
                        title={t('situation.toolHelp.measure')}
                        className={'railmenu-item' + (tool === 'measure' ? ' on' : '')}
                        onClick={() => {
                            chooseTool('measure')
                            close()
                        }}
                    >
                        <ToolIcon name="measure" size={18} />
                        <span>
                            {t('situation.tools.measure')}
                            <small>{t('situation.rail.measureShort')}</small>
                        </span>
                        <kbd>{toolKey(t, 'measure')}</kbd>
                    </button>
                    <button
                        id={P + '-underlay-scale'}
                        role="menuitem"
                        title={page.underlay ? t('underlay.scaleTitle') : undefined}
                        className={'railmenu-item' + (underlayMode?.kind === 'scale' ? ' on' : '')}
                        disabled={!page.underlay}
                        onClick={() => {
                            setUnderlayMode({kind: 'scale', points: []})
                            close()
                        }}
                    >
                        <ToolIcon name="scale" size={18} />
                        <span>
                            {t('underlay.scale')}
                            <small>{page.underlay ? t('underlay.scaleShort') : t('underlay.scaleNeedsPlan')}</small>
                        </span>
                    </button>
                    <span className="railmenu-sep" />
                    {lengthsSwitch()}
                </>
            ),
        },
        {
            id: P + '-rail-underlay',
            icon: 'background',
            label: t('underlay.label'),
            help: t('underlay.title'),
            on: underlayMode?.kind === 'move',
            content: (close) =>
                !page.underlay ? (
                    <>
                        <button
                            id={P + '-underlay-add'}
                            role="menuitem"
                            className="railmenu-item"
                            disabled={underlayBusy}
                            onClick={() => {
                                chooseUnderlayFile()
                                close()
                            }}
                        >
                            <ToolIcon name="background" size={18} />
                            <span>
                                {underlayBusy ? t('underlay.reading') : t('underlay.add')}
                                <small>{t('underlay.limits')}</small>
                            </span>
                        </button>
                    </>
                ) : (
                    <>
                        {page.underlay.name && <div className="railmenu-note">{page.underlay.name}</div>}
                        <label className="railmenu-row" title={t('underlay.opacity')}>
                            {t('underlay.opacity')}
                            <input
                                id={P + '-underlay-opacity'}
                                type="range"
                                min="0.1"
                                max="1"
                                step="0.05"
                                value={page.underlay.opacity ?? 0.5}
                                onChange={(event) => updatePage({underlay: {...page.underlay, opacity: +event.target.value}})}
                            />
                        </label>
                        <label className="railmenu-row" title={t('underlay.printTitle')}>
                            <input
                                id={P + '-underlay-print'}
                                type="checkbox"
                                checked={page.underlay.print !== false}
                                onChange={(event) => updatePage({underlay: {...page.underlay, print: event.target.checked ? undefined : false}})}
                            />
                            {t('underlay.print')}
                        </label>
                        <button
                            id={P + '-underlay-move'}
                            role="menuitem"
                            title={t('underlay.moveTitle')}
                            className={'railmenu-item' + (underlayMode?.kind === 'move' ? ' on' : '')}
                            onClick={() => {
                                setUnderlayMode(underlayMode?.kind === 'move' ? null : {kind: 'move'})
                                close()
                            }}
                        >
                            <ToolIcon name="select" size={18} />
                            <span>
                                {t('underlay.move')}
                                <small>{t('underlay.moveShort')}</small>
                            </span>
                        </button>
                        <button
                            id={P + '-underlay-replace'}
                            role="menuitem"
                            className="railmenu-item"
                            disabled={underlayBusy}
                            onClick={() => {
                                chooseUnderlayFile()
                                close()
                            }}
                        >
                            <ToolIcon name="background" size={18} />
                            <span>
                                {underlayBusy ? t('underlay.reading') : t('underlay.replace')}
                            </span>
                        </button>
                        <button
                            id={P + '-underlay-remove'}
                            role="menuitem"
                            className="railmenu-item danger"
                            onClick={() => {
                                close()
                                removeUnderlay()
                            }}
                        >
                            <ToolIcon name="erase" size={18} />
                            <span>
                                {t('underlay.remove')}
                            </span>
                        </button>
                    </>
                ),
        },
    ]
    const duplicateSelection = () => selection.length && addCopies(selectedElements(), 5)
    // Ctrl+C: remembers the selection; Ctrl+V puts a copy on the page that is shown, a bit further each time on the page it came from (on
    // another page first at the same place: a plan of another floor)
    const copySelection = () => {
        if (!selection.length) return false
        clipboard = {wiring, pageId: page.id, elements: structuredClone(selectedElements()), pastes: {}}
        onStatus(t('situation.copied', {count: selection.length}))
        return true
    }
    const paste = () => {
        if (!clipboard || clipboard.wiring !== wiring) return false
        const count = (clipboard.pastes[page.id] = (clipboard.pastes[page.id] || 0) + 1)
        addCopies(clipboard.elements, 5 * (clipboard.pageId === page.id ? count : count - 1))
        return true
    }
    // the pointer handlers of a wall or rectangle (part 'm' = itself, 'a' / 'b' = its corners), a wire (part 'm', its ends 'a' / 'b', its
    // bends 'p0', 'p1', ...) or an item
    const interactionProps = (kind, id, part = 'm') => ({
        onPointerDown: (event) => {
            if (tool !== 'select') return
            event.stopPropagation()
            if (narrow && !mobileEdit) return setSelection([{k: kind, id}])
            const inSelection = selection.some((entry) => entry.id === id)
            if (event.shiftKey && part === 'm')
                return setSelection(inSelection ? selection.filter((entry) => entry.id !== id) : [...selection, {k: kind, id}])
            const dragged = inSelection && part === 'm' ? selection : [{k: kind, id}],
                originals = {}
            if (dragged !== selection) setSelection(dragged)
            dragged.forEach((entry) => (originals[entry.id] = listOf(entry.k).find((candidate) => candidate.id === entry.id)))
            setDrag({kind, id, part, start: sheetPointOf(event), original: originals[id], originals, single: dragged.length === 1})
        },
        onClick: (event) => {
            if (tool === 'select') event.stopPropagation()
            else if (tool === 'erase') {
                event.stopPropagation()
                deleteOne(kind, id)
            }
        },
        style: {cursor: tool === 'select' ? 'move' : tool === 'erase' ? 'not-allowed' : tool === 'link' && kind === 'item' ? 'crosshair' : undefined},
    })
    // Bedradingsschema: where a click (or a dragged wire end) lands: on a connection point of a symbol close by (the wire attaches to it), on a
    // wire close by (a branch), else on the grid. {end, point, onWire}
    const wireTargetAt = (raw, ignoreWire) => {
        let best = null
        items.forEach((item) => {
            if (!hasPins(item)) return
            pinsOf(item).forEach((pin, index) => {
                const distance = Math.hypot(pin.x - raw.x, pin.y - raw.y)
                if (distance <= PIN_SNAP_DISTANCE && (!best || distance < best.distance))
                    best = {distance, end: {item: item.id, pin: index, x: pin.x, y: pin.y}, point: pin}
            })
        })
        if (best) return best
        // anywhere along a bar of a rail: straight under the previous point of the wire, or a terminal, when one is close by
        const previous = wireDraft && (wireDraft.points.length ? wireDraft.points[wireDraft.points.length - 1] : resolve(wireDraft.a)),
            onBar = railBarAt(items, raw, [previous])
        if (onBar) return onBar
        // on the grid; but in line with the previous point of the wire when that is closer than a grid step (a terminal is not on the
        // grid: a wire drawn straight up from it stays straight)
        const step = freeDrawing ? 0 : gridSize,
            inLine = (value, along) => (previous && step && Math.abs(raw[along] - previous[along]) < step / 2 ? previous[along] : value),
            grid = {x: inLine(snap(raw.x), 'x'), y: inLine(snap(raw.y), 'y')}
        for (const wire of wires) {
            if (wire.id === ignoreWire) continue
            const points = wirePoints(wire, resolve)
            for (let index = 1; index < points.length; index++) {
                const hit = nearestOnSegment(raw, points[index - 1], points[index])
                if (hit.distance > WIRE_SNAP_DISTANCE) continue
                // on a straight leg the end keeps the grid along it
                const from = points[index - 1],
                    to = points[index],
                    point =
                        from.y === to.y && grid.x >= Math.min(from.x, to.x) && grid.x <= Math.max(from.x, to.x)
                            ? {x: grid.x, y: from.y}
                            : from.x === to.x && grid.y >= Math.min(from.y, to.y) && grid.y <= Math.max(from.y, to.y)
                              ? {x: from.x, y: grid.y}
                              : {x: round2(hit.point.x), y: round2(hit.point.y)}
                return {end: point, point, onWire: true}
            }
        }
        return {end: grid, point: grid}
    }
    const finishWire = (b, points) => {
        if (!wireDraft) return
        const a = wireDraft.a,
            start = resolve(a),
            end = resolve(b)
        setWireDraft(null)
        if (!start || !end || (samePoint(start, end) && !points.length)) return
        // a wire from (or to) a rail takes the colour and thickness of its bar: it continues it
        // the colour (and on a rail the thickness) of the conductor it is on: from a rail first, else from a terminal L, N, ...
        const fromRail = railWireStyle(items, a) || railWireStyle(items, b) || terminalWireStyle(items, a) || terminalWireStyle(items, b) || {},
            // from the top of a device to the bottom of one in the same row: straight, behind the DIN rail
            ortho = pen.ortho && !(!points.length && crossesRow(items, a, b))
        updatePage({wires: [...wires, {id: newId(), a, b, points, style: pen.style, color: pen.color, w: pen.w, ortho, ...fromRail}]})
    }
    // ends the wire being drawn at its last bend (right click, Enter); a wire without bends is dropped
    const endWireAtLastPoint = () => {
        if (!wireDraft) return false
        if (wireDraft.points.length) finishWire(wireDraft.points[wireDraft.points.length - 1], wireDraft.points.slice(0, -1))
        else setWireDraft(null)
        return true
    }
    const onWireClick = (raw) => {
        const target = wireTargetAt(raw)
        if (!wireDraft) return setWireDraft({a: target.end, points: []})
        const last = wireDraft.points.length ? wireDraft.points[wireDraft.points.length - 1] : resolve(wireDraft.a)
        if (target.end.item != null || target.onWire) {
            // a connection point or another wire ends the wire (not the point it started on)
            if (samePoint(target.point, resolve(wireDraft.a)) && !wireDraft.points.length) return
            return finishWire(target.end, wireDraft.points)
        }
        // a second click on the same spot (a double click) ends the wire there
        if (last && samePoint(last, target.point)) return endWireAtLastPoint()
        setWireDraft({...wireDraft, points: [...wireDraft.points, target.point]})
    }
    // a room: its four walls, and on a plan its name in the middle showing the floor area under it (asked at once; Cancel or nothing typed
    // gives the walls only)
    const addRoom = (corner, oppositeCorner) => {
        const newWalls = rectangleWalls(corner, oppositeCorner).map((wall) => ({id: newId(), ...wall})),
            name = wiring ? '' : (prompt(t('situation.roomNamePrompt')) || '').trim()
        updatePage({walls: [...walls, ...newWalls], ...(name ? {items: [...items, roomLabel(name, corner, oppositeCorner, newId())]} : {})})
    }
    // Distribution boards (model/dinBoard.js). A click with a part chosen in the palette: a board asks its rows and modules first (it goes
    // with its top left on the grid point clicked); a rail takes two clicks on one row (its first and last module); a device goes on the
    // module clicked, or the nearest free one of that row.
    const placeOnBoard = (type, raw, gridPoint) => {
        if (type === 'board') return setBoardDialogAt(gridPoint)
        const slot = slotAt(items, raw)
        if (!slot || slot.row == null) return onStatus(t(items.some((item) => item.kind === 'board') ? 'dinBoard.notOnBoard' : 'dinBoard.noBoard'))
        if (type === 'rail') {
            const mod = Math.min(slot.board.mods - 1, Math.max(0, Math.floor(slot.mod)))
            if (!railStart || railStart.board !== slot.board.id || railStart.row !== slot.row) return setRailStart({board: slot.board.id, row: slot.row, mod})
            const rail = newRail(newId(), slot.board, slot.row, Math.min(railStart.mod, mod), Math.max(railStart.mod, mod) + 1, railPen.cond, railPen.side)
            setRailStart(null)
            return updatePage({items: [...items, rail]})
        }
        const device = deviceAt(items, raw, type, newId())
        if (!device) return onStatus(t('dinBoard.noRoom'))
        updatePage({items: [...items, device]})
    }
    const placeBoard = ({rows, mods, name}) => {
        const board = newBoard(newId(), boardDialogAt, rows, mods, name)
        setBoardDialogAt(null)
        updatePage({items: [...items, board]})
        setTool('select')
        setComponentType(null)
        setSelection([{k: 'item', id: board.id}])
    }
    // the dragged device(s) or rail(s) go to the module and row under the mouse: along their board, or (one device) onto another board;
    // nothing moves where they do not fit
    const dragOnBoard = (currentDrag, point) => {
        const from = slotAt(items, currentDrag.start),
            to = slotAt(items, point),
            original = currentDrag.original
        if (!from || !to || from.row == null || to.row == null) return
        const base = items.map((item) => currentDrag.originals[item.id] || item),
            ids = new Set(
                Object.values(currentDrag.originals)
                    .filter((item) => onBoard(item) && item.board === original.board)
                    .map((item) => item.id),
            ),
            modules = Math.round(to.mod - from.mod),
            rows = to.row - from.row
        if (to.board.id === original.board) {
            if (!rows && !modules) return updatePage({items: base})
            const shifted = shiftBoardItems(base, ids, rows, modules)
            if (shifted) updatePage({items: shifted})
            return
        }
        if (original.kind !== 'din') return
        const mod = Math.round(to.mod - (from.mod - original.mod)),
            others = base.filter((item) => item.id !== original.id)
        if (isFree(others, to.board, to.row, mod, widthOf(original)))
            updatePage({
                items: base.map((item) => (item.id === original.id ? {...item, board: to.board.id, row: to.row, mod} : item)),
            })
    }
    const onSheetClick = (event) => {
        if (justBoxSelected.current) {
            justBoxSelected.current = false
            return
        }
        if (underlayMode?.kind === 'scale') return addScalePoint(sheetPointOf(event))
        if (underlayMode?.kind === 'move') return
        const point = snappedPointOf(event)
        if (point.y > 180) return
        if (placing) return placeArmed(point)
        if (tool === 'select') setSelection([])
        else if (tool === 'wire') onWireClick(sheetPointOf(event))
        else if (tool === 'measure')
            // a click adds a point; a double click ends the measurement (its second click adds nothing); a click after that starts a new one
            setMeasure((current) =>
                !current || current.done ? {points: [point], done: false} : event.detail >= 2 ? {...current, done: true} : {...current, points: [...current.points, point]},
            )
        else if (tool === 'box') {
            if (!pending) setPending(point)
            else {
                if (pending.x !== point.x && pending.y !== point.y)
                    updatePage({
                        boxes: [...boxes, {id: newId(), x1: pending.x, y1: pending.y, x2: point.x, y2: point.y, style: pen.style, color: pen.color, w: pen.w}],
                    })
                setPending(null)
            }
        } else if (tool === 'wall') {
            if (!pending) setPending(point)
            else if (pending.x === point.x && pending.y === point.y) setPending(null)
            else {
                updatePage({walls: [...walls, {id: newId(), x1: pending.x, y1: pending.y, x2: point.x, y2: point.y}]})
                setPending(point)
            }
        } else if (tool === 'room') {
            if (!pending) setPending(point)
            else {
                if (pending.x !== point.x && pending.y !== point.y) addRoom(pending, point)
                setPending(null)
            }
        } else if (tool === 'door' || tool === 'window') {
            updatePage({items: [...items, snapOpeningToWall({id: newId(), kind: tool, r: 0, w: 10}, point)]})
        } else if (tool === 'sym' && isDinKey(componentType)) placeOnBoard(dinKeyType(componentType), sheetPointOf(event), point)
        else if (tool === 'sym' && componentType && nextMark) placeNumbered(point)
        else if (tool === 'sym' && componentType)
            updatePage({
                items: [
                    ...items,
                    {id: newId(), kind: 'sym', type: componentType, x: point.x, y: point.y, r: 0, s: wiring ? WIRING_SYMBOL_SIZE : DEFAULT_ITEM_SIZE.sym},
                ],
            })
        else if (tool === 'text') {
            const text = prompt(t('situation.textPrompt'))
            if (text) updatePage({items: [...items, {id: newId(), kind: 'text', x: point.x, y: point.y, txt: text, s: DEFAULT_ITEM_SIZE.text, r: 0}]})
        }
    }
    const dragTo = (currentDrag, point) => {
        const dx = point.x - currentDrag.start.x,
            dy = point.y - currentDrag.start.y,
            original = currentDrag.original,
            {kind, part, id} = currentDrag
        if (kind === 'wire' && part !== 'm') {
            // an end of a wire attaches to a connection point or another wire it is dropped on; a bend follows the grid
            if (part.startsWith('p')) {
                const index = +part.slice(1)
                return updatePage({
                    wires: wires.map((wire) =>
                        wire.id !== id
                            ? wire
                            : {...wire, points: wire.points.map((bend, bendIndex) => (bendIndex === index ? {x: snap(point.x), y: snap(point.y)} : bend))},
                    ),
                })
            }
            const end = wireTargetAt(point, id).end
            return updatePage({wires: wires.map((wire) => (wire.id !== id ? wire : {...wire, [part]: end}))})
        }
        // the connection points of a rail slide along it (in half modules), or past its ends
        if (kind === 'item' && part === 'feed' && original?.kind === 'rail') {
            const board = items.find((item) => item.id === original.board)
            if (!board) return
            const feed = feedAt(board, original, point)
            return updatePage({items: items.map((item) => (item.id === id ? {...item, feed} : item))})
        }
        if (kind === 'item' && onBoard(original)) return dragOnBoard(currentDrag, point)
        // the middle of a wall: bends it through the point (close to the straight line it is straight again)
        if (part === 'bend') return bendWall(id, bendTowards(original, point))
        if (part === 'a' || part === 'b') {
            const [xKey, yKey] = part === 'a' ? ['x1', 'y1'] : ['x2', 'y2'],
                key = kind === 'box' ? 'boxes' : 'walls'
            return updatePage({
                [key]: listOf(kind).map((element) => (element.id !== id ? element : {...element, [xKey]: snap(point.x), [yKey]: snap(point.y)})),
            })
        }
        // the dragged element snaps to the grid; the others of the selection move along by the same distance
        const reference = kind === 'wall' || kind === 'box' ? {x: original.x1, y: original.y1} : kind === 'wire' ? wireReference(original, resolve) : original,
            moveX = round2(snap(reference.x + dx) - reference.x),
            moveY = round2(snap(reference.y + dy) - reference.y)
        updatePage(movedPage(new Set(Object.keys(currentDrag.originals)), moveX, moveY, currentDrag.originals))
    }
    const onPointerMove = (event) => {
        if (underlayMode?.kind === 'move' && underlayMode.from) {
            const point = sheetPointOf(event)
            return updatePage({underlay: movedUnderlay(underlayMode.original, point.x - underlayMode.from.x, point.y - underlayMode.from.y)})
        }
        if (selectionBox) return setSelectionBox({...selectionBox, to: sheetPointOf(event)})
        if (drag) {
            const point = sheetPointOf(event)
            if (!drag.moved && Math.hypot(point.x - drag.start.x, point.y - drag.start.y) > DRAG_START) setDrag({...drag, moved: true})
            return dragTo(drag, point)
        }
        if (linkDraft) return setLinkDraft({...linkDraft, to: sheetPointOf(event)})
        if (tool === 'sym' && isDinKey(componentType)) setHoverPoint(sheetPointOf(event))
        if (tool !== 'select' && tool !== 'erase') {
            const point = tool === 'wire' ? wireTargetAt(sheetPointOf(event)).point : snappedPointOf(event)
            aim.current = point
            if (!cursor || cursor.x !== point.x || cursor.y !== point.y) setCursor(point)
        }
    }
    // Verbinden: press on a symbol and drag to another one; or click one symbol, then the other
    const startLink = (point) => {
        const symbol = symbolAt(point)
        if (linkDraft?.held) {
            if (symbol && symbol.id !== linkDraft.from) addLink(linkDraft.from, symbol.id)
            return setLinkDraft(symbol && symbol.id === linkDraft.from ? {...linkDraft, held: false, to: point} : null)
        }
        setLinkDraft(symbol ? {from: symbol.id, to: point, held: false} : null)
    }
    const finishLink = () => {
        if (!linkDraft || linkDraft.held) return
        const symbol = symbolAt(linkDraft.to)
        if (symbol && symbol.id === linkDraft.from) return setLinkDraft({...linkDraft, held: true})
        if (symbol) addLink(linkDraft.from, symbol.id)
        setLinkDraft(null)
    }
    const startSelectionBox = (event) => {
        justBoxSelected.current = false
        if (underlayMode?.kind === 'move') return setUnderlayMode({kind: 'move', from: sheetPointOf(event), original: page.underlay})
        if (tool === 'link' && event.button !== 2) {
            // no text selection (the markings) while dragging a connection: it would turn the next drag into dragging that text
            event.preventDefault()
            return startLink(sheetPointOf(event))
        }
        if (tool !== 'select' || event.button === 2 || (narrow && !mobileEdit)) return
        const point = sheetPointOf(event)
        if (point.y <= DRAWING_BOTTOM) setSelectionBox({from: point, to: point, add: event.shiftKey})
    }
    const finishSelectionBox = () => {
        if (!selectionBox) return
        const box = {
            x0: Math.min(selectionBox.from.x, selectionBox.to.x),
            y0: Math.min(selectionBox.from.y, selectionBox.to.y),
            x1: Math.max(selectionBox.from.x, selectionBox.to.x),
            y1: Math.max(selectionBox.from.y, selectionBox.to.y),
        }
        setSelectionBox(null)
        if (box.x1 - box.x0 < 1.5 && box.y1 - box.y0 < 1.5) return
        justBoxSelected.current = true
        const hits = [
            ...hitsInBox(box, walls, visibleItems()),
            ...wires.filter((wire) => wireHitsBox(wirePoints(wire, resolve), box)).map((wire) => ({k: 'wire', id: wire.id})),
            ...boxes.filter((candidate) => boxHitsBox(candidate, box)).map((candidate) => ({k: 'box', id: candidate.id})),
        ]
        setSelection(selectionBox.add ? [...selection, ...hits.filter((hit) => !selectedIds.has(hit.id))] : hits)
    }
    const cancelDrawing = () => {
        setPlacing(null)
        setPlacedLast(null)
        setRailStart(null)
        setHoverPoint(null)
        setPending(null)
        setWireDraft(null)
        setLinkDraft(null)
        setCursor(null)
        setSelectionBox(null)
        setTypedDimension('')
        aim.current = null
    }
    // Typed dimensions while drawing: a wall length, or "width x height" for a room (metres unless a unit is typed).
    // The direction comes from the last known cursor position (kept while the mouse is over the input).
    const typed = (() => {
        if (!pending) return null
        if (tool === 'wall') {
            const metres = parseLength(typedDimension),
                length = metres != null ? toSheet(metres, scale) : null
            if (!length) return null
            const direction = directionTo(pending, aim.current || {x: pending.x + 1, y: pending.y})
            return {end: {x: round2(pending.x + direction.x * length), y: round2(pending.y + direction.y * length)}}
        }
        if (tool === 'room') {
            const dimensions = parseDimensions(typedDimension),
                width = dimensions && toSheet(dimensions.w, scale),
                height = dimensions && toSheet(dimensions.h, scale)
            if (!width || !height) return null
            const towardsLeft = aim.current && aim.current.x < pending.x,
                towardsTop = aim.current && aim.current.y < pending.y
            return {end: {x: round2(pending.x + (towardsLeft ? -width : width)), y: round2(pending.y + (towardsTop ? -height : height))}}
        }
        return null
    })()
    const dimensionReadable = tool === 'room' ? !!parseDimensions(typedDimension) : parseLength(typedDimension) != null
    const neededMetres =
            tool === 'room'
                ? Math.max(parseDimensions(typedDimension)?.w ?? 0, parseDimensions(typedDimension)?.h ?? 0)
                : (parseLength(typedDimension) ?? 0),
        suggestedScale = dimensionReadable ? suggestScale(neededMetres, scale) : null
    const dimensionValid = dimensionReadable && !!typed && isOnSheet(typed.end)
    const dimensionError = !typedDimension
        ? ''
        : !dimensionReadable
          ? t('situation.dimension.invalid')
          : !typed || suggestedScale
            ? t('situation.dimension.doesNotFit', {scale})
            : !isOnSheet(typed.end)
              ? t('situation.dimension.offSheet')
              : ''
    const commitDimension = () => {
        if (!pending || !dimensionValid) return
        if (tool === 'wall') {
            updatePage({walls: [...walls, {id: newId(), x1: pending.x, y1: pending.y, x2: typed.end.x, y2: typed.end.y}]})
            setPending(typed.end)
            setTypedDimension('')
        } else if (tool === 'room') {
            addRoom(pending, typed.end)
            cancelDrawing()
        }
    }
    // the situatieschema and the bedradingsschema each have their own strip
    useEffect(() => setRecentSymbols(readRecent(wiring)), [wiring])
    // a measurement goes when another tool is chosen or another sheet is shown; so does work on the plan behind the page
    useEffect(() => {
        setMeasure(null)
        setUnderlayMode(null)
    }, [tool, pageIndex])
    useEffect(() => {
        if (pending && dimensionInput.current) dimensionInput.current.focus()
    }, [pending])
    const singleSelection = selection.length === 1 ? selection[0] : null,
        selectedItem = singleSelection?.k === 'item' && items.find((item) => item.id === singleSelection.id),
        selectedWall = singleSelection?.k === 'wall' && walls.find((wall) => wall.id === singleSelection.id),
        selectedWire = singleSelection?.k === 'wire' && wires.find((wire) => wire.id === singleSelection.id),
        selectedBox = singleSelection?.k === 'box' && boxes.find((box) => box.id === singleSelection.id)
    const updateSelected = (key, patch) =>
        updatePage({[key]: page[key].map((element) => (element.id === singleSelection.id ? {...element, ...patch} : element))})
    const updateSelectedItem = (patch) => updatePage({items: items.map((item) => (item.id === selectedItem.id ? {...item, ...patch} : item))})
    // For the offerte (model/quote.js), not drawn: how a symbol is mounted (dir: horizontal, the default, or v) and which symbols share one
    // cover frame (the same combo id; a combination has one direction). A combination of one symbol is no combination.
    const selectedSymbols = items.filter((item) => item.kind === 'sym' && selectedIds.has(item.id)),
        comboOf = (item) => (item?.combo ? items.filter((other) => other.combo === item.combo) : [])
    // the selected devices of a board: a rail under (or over) them all, when they are on one row
    const selectedDevices = items.filter((item) => item.kind === 'din' && selectedIds.has(item.id))
    const railUnderSelection = () => {
        const span = spanOf(selectedDevices),
            board = span && items.find((item) => item.id === span.board)
        if (!board) return onStatus(t('dinBoard.notOneRow'))
        const rail = newRail(newId(), board, span.row, span.from, span.to, railPen.cond, railPen.side)
        updatePage({items: [...items, rail]})
        setSelection([{k: 'item', id: rail.id}])
    }
    const withCombos = (list) => {
        const sizes = new Map()
        for (const item of list) if (item.combo) sizes.set(item.combo, (sizes.get(item.combo) || 0) + 1)
        return list.map((item) => (item.combo && sizes.get(item.combo) < 2 ? {...item, combo: undefined} : item))
    }
    const setMounting = (targets, direction) => {
        const combos = new Set(targets.map((item) => item.combo).filter(Boolean)),
            ids = new Set(targets.map((item) => item.id))
        updatePage({items: items.map((item) => (ids.has(item.id) || (item.combo && combos.has(item.combo)) ? {...item, dir: direction === 'v' ? 'v' : undefined} : item))})
    }
    const combineSelection = () => {
        if (selectedSymbols.length < 2) return
        const combo = newId(),
            direction = selectedSymbols.find((item) => item.dir === 'v') ? 'v' : undefined,
            ids = new Set(selectedSymbols.map((item) => item.id))
        updatePage({items: withCombos(items.map((item) => (ids.has(item.id) ? {...item, combo, dir: direction} : item)))})
    }
    const uncombine = (targets) => {
        const combos = new Set(targets.map((item) => item.combo).filter(Boolean))
        updatePage({items: items.map((item) => (item.combo && combos.has(item.combo) ? {...item, combo: undefined} : item))})
    }
    // the selected symbol: linked to an element of the eendraadschema (its properties are those of that element, also the waterproof one) or a loose one
    const selectedNode = selectedItem?.kind === 'sym' && selectedItem.node ? nodes.find((node) => node.id === selectedItem.node) : null,
        selectedSymbolType = selectedItem ? itemTypeOf(project, selectedItem, nodes) : null,
        // the circuit of the selected symbol, also of a loose one with the letter of a circuit
        selectedCircuitId = selectedItem && points.find((point) => point.id === selectedItem.id)?.circuit,
        selectedCircuit = selectedCircuitId && [...places.values()].find((place) => place.circuit?.id === selectedCircuitId)?.circuit
    const setWallLength = (text) => {
        const metres = parseLength(text),
            length = metres != null ? toSheet(metres, scale) : null
        if (!length) return
        const direction = directionTo({x: selectedWall.x1, y: selectedWall.y1}, {x: selectedWall.x2, y: selectedWall.y2}),
            x2 = round2(selectedWall.x1 + direction.x * length),
            y2 = round2(selectedWall.y1 + direction.y * length)
        if (x2 !== selectedWall.x2 || y2 !== selectedWall.y2) updatePage({walls: walls.map((wall) => (wall.id === selectedWall.id ? {...wall, x2, y2} : wall))})
    }
    // the bend of the selected wall, typed in metres at the scale (0 or empty: straight)
    const setWallBend = (text) => {
        const metres = String(text).trim() === '' ? 0 : parseSignedLength(text)
        if (metres == null) return
        const bend = round2(toSheet(Math.abs(metres), scale) * Math.sign(metres))
        if (bend !== round2(Number(selectedWall.b) || 0)) bendWall(selectedWall.id, bend)
    }
    const setOpeningWidth = (text) => {
        const metres = parseLength(text),
            width = metres != null ? toSheet(metres, scale) : null
        if (width && Math.abs(width - (selectedItem.w || 10)) > 0.005) updateSelectedItem({w: round2(width)})
    }
    useEffect(() => {
        const onKeyDown = (event) => {
            if (!keyboard) return
            // a control of the sheet (the grid) that still has the focus does not take the arrows while something is selected: they
            // move the selection (and the grid stays as it is)
            const sheetControl = !!event.target.closest?.('[data-sheet-control]') && !!ARROW_DIRECTIONS[event.key] && selection.length > 0
            if (typesHere(event.target) && !sheetControl) return
            if (event.key === 'Enter' && endWireAtLastPoint()) return event.preventDefault()
            if (event.key === 'Enter' && measure && !measure.done) return setMeasure({...measure, done: true})
            // copy, cut, paste and duplicate; text selected somewhere on the page is copied as text, as usual
            if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
                const key = event.key.toLowerCase(),
                    textSelected = !!String(globalThis.getSelection?.() || '')
                let done = false
                if (key === 'c' && !textSelected) done = copySelection()
                else if (key === 'x' && !textSelected && copySelection()) {
                    deleteSelection()
                    done = true
                } else if (key === 'v') done = paste()
                else if (key === 'd' && selection.length) {
                    duplicateSelection()
                    done = true
                } else if (key === 'a') {
                    // everything on the page that can be seen
                    const visible = new Set(visibleItems().map((item) => item.id))
                    setSelection(allEntries().filter((entry) => entry.k !== 'item' || visible.has(entry.id)))
                    done = true
                }
                if (done) event.preventDefault()
                if (['c', 'x', 'v', 'd', 'a'].includes(key)) return
            }
            // a letter chooses a tool (shown when the mouse is on its button in the rail), with or without a selection
            const keyTool = toolOfKey(event, [...railTools.filter(Boolean), ...(wiring ? [] : MENU_TOOLS)], t)
            if (keyTool) {
                event.preventDefault()
                return chooseTool(keyTool)
            }
            if (!selection.length) return
            const direction = ARROW_DIRECTIONS[event.key]
            if (event.key === 'Delete' || event.key === 'Backspace') {
                deleteSelection()
                event.preventDefault()
            } else if (direction) {
                // a step of the raster (1 mm without raster); with Shift a fifth of it, to place precisely
                const step = (freeDrawing ? 1 : gridSize) / (event.shiftKey ? 5 : 1)
                moveSelection(direction[0] * step, direction[1] * step)
                lingerGrid()
                event.preventDefault()
            } else if (event.key === 'r') rotateSelection(15)
            // Shift+R: the selection turns a quarter as a whole
            else if (event.key === 'R' && !event.ctrlKey && !event.metaKey) rotateAsWhole(1)
        }
        addEventListener('keydown', onKeyDown)
        return () => removeEventListener('keydown', onKeyDown)
    })
    // the armed element is gone (deleted, hidden, placed another way): nothing waits for a click any more
    const armedIsGone = !!armed && !placing
    useEffect(() => {
        if (!armedIsGone) return
        setPlacing(null)
        if (!componentType) setTool('select')
    }, [armedIsGone])
    // Escape cancels the current tool/placement, same as a right click
    useEffect(() => {
        const onKeyDown = (event) => {
            if (!keyboard) return
            // working on the plan behind the page stops first, whatever tool is on
            if (event.key === 'Escape' && underlayMode) return setUnderlayMode(null)
            // what can follow the element placed last
            if (event.key === 'Escape' && tool === 'select' && placedLast) return setPlacedLast(null)
            if (event.key !== 'Escape' || tool === 'select') return
            // the wire being drawn goes first, the wire tool stays on
            if (wireDraft) return setWireDraft(null)
            // so does a connection being drawn
            if (linkDraft) return setLinkDraft(null)
            // so does the first click of a rail
            if (railStart) return setRailStart(null)
            // so does a measurement: Esc clears it, the next Esc leaves the tool
            if (measure) return setMeasure(null)
            cancelDrawing()
            setTool('select')
        }
        addEventListener('keydown', onKeyDown)
        return () => removeEventListener('keydown', onKeyDown)
    })
    // hide an element from the 'nergens geplaatst' list (it does not belong on the situatieschema) or bring it back
    const setHidden = (nodeId, hide) => {
        const others = (project.hidden || []).filter((id) => id !== nodeId)
        setProject({...project, hidden: hide ? [...others, nodeId] : others})
    }
    const hideShown = () => setProject({...project, hidden: [...(project.hidden || []), ...shownUnplaced.map((node) => node.id)]})
    // all unplaced elements (that match the search) in rows along the bottom of the sheet
    const placeAllUnplaced = () => {
        // all kinds are among them: none may seem to be lost
        setView({...view, kinds: []})
        updatePage({
            items: [
                ...items,
                ...shownUnplaced.map((node, index) => ({
                    id: newId(),
                    kind: 'sym',
                    node: node.id,
                    x: 15 + (index % 26) * 10,
                    y: 170 - Math.floor(index / 26) * 12,
                    r: 0,
                    s: DEFAULT_ITEM_SIZE.sym,
                })),
            ],
        })
    }
    // put one element on the drawing at the first free spot, starting in the middle of the sheet; it ends up selected so it can be dragged
    const placeNode = (nodeId) => {
        const symbols = items.filter((item) => item.kind === 'sym'),
            spiral = (step) => (step % 2 ? (step + 1) / 2 : -step / 2) // 0, 1, -1, 2, -2, ...
        let spot = {x: snap(148), y: snap(92)}
        for (let step = 0; step < 26 * 14; step++) {
            const x = Math.min(282, Math.max(15, snap(148 + spiral(step % 26) * 10))),
                y = Math.min(172, Math.max(15, snap(92 + spiral(Math.floor(step / 26)) * 12)))
            if (!symbols.some((item) => Math.abs(item.x - x) < 9 && Math.abs(item.y - y) < 9)) {
                spot = {x, y}
                break
            }
        }
        const id = newId()
        updatePage({items: [...items, {id, kind: 'sym', node: nodeId, x: spot.x, y: spot.y, r: 0, s: DEFAULT_ITEM_SIZE.sym}]})
        setSelection([{k: 'item', id}])
        setTool('select')
        cancelDrawing()
    }
    useEffect(() => {
        if (!narrow) return setMobileSheet(null)
        if (!mobileEdit) {
            cancelDrawing()
            setTool('select')
            setMobileSheet(null)
        }
    }, [narrow, mobileEdit])
    // a click in the list: the next click on the drawing puts that element there; a second click on the same element puts it in the middle
    const armNode = (nodeId) => {
        if (placing?.id === nodeId && !placing.again) {
            if (narrow) setMobileSheet(null)
            return placeNode(nodeId)
        }
        cancelDrawing()
        setSelection([])
        setComponentType(null)
        setPlacing({id: nodeId})
        setTool('sym')
        if (narrow) return setMobileSheet(null)
        // on a phone the list stands under the drawing: bring the drawing back on the screen to click on
        const sheet = svgRef.current?.getBoundingClientRect()
        if (sheet && Math.min(sheet.bottom, innerHeight) - Math.max(sheet.top, 0) < sheet.height / 2) svgRef.current.scrollIntoView?.({block: 'center'})
    }
    // the unplaced element after `nodeId` in the same circuit (the first one of the circuit after the last)
    const nextInCircuit = (nodeId) => {
        const circuitId = places.get(nodeId)?.circuit?.id
        if (!circuitId) return undefined
        const waiting = new Set(unplaced.map((node) => node.id)),
            same = nodes.filter((node) => places.get(node.id)?.circuit?.id === circuitId),
            index = same.findIndex((node) => node.id === nodeId)
        return [...same.slice(index + 1), ...same.slice(0, Math.max(0, index))].find((node) => waiting.has(node.id))
    }
    const withItem = (current, item) => ({...current, sit: current.sit.map((sitPage, index) => (index === pageIndex ? {...sitPage, items: [...sitPage.items, item]} : sitPage))})
    const placeArmed = (point) => {
        const item = {id: newId(), kind: 'sym', node: placing.id, x: point.x, y: point.y, r: 0, s: DEFAULT_ITEM_SIZE.sym},
            grown = withItem(project, item)
        if (placing.again) return setProject(countedOnPlans(grown, placing.id))
        setProject(grown)
        const next = nextInCircuit(placing.id)
        setPlacedLast(placing.id)
        if (next) return setPlacing({id: next.id})
        setPlacing(null)
        setTool('select')
        setSelection([{k: 'item', id: item.id}])
    }
    // a symbol of the palette with the next number of the circuit: a point of its own goes into the eendraadschema at once; a lamp, a switch or
    // a circuit that is not there yet waits on the plan with its text, for Eendraadschema maken
    const placeNumbered = (point) => {
        const item = {id: newId(), kind: 'sym', x: point.x, y: point.y, r: 0, s: DEFAULT_ITEM_SIZE.sym}
        if (nextMark.direct) {
            const {project: grown, id} = addPoint(project, circuit.id, componentType)
            setProject(withItem(grown, {...item, node: id}))
        } else updatePage({items: [...items, {...item, type: componentType, mark: nextMark.text}]})
        // (keeping the number is for a switch and its lamps: a socket in between ends it)
        setCircuit({...circuit, last: nextMark.number, ...(chosenIsLighting ? {} : {keep: false})})
    }
    // another point of the circuit of an element: the same symbol, with the next number of that circuit
    const continueCircuit = (node) => {
        cancelDrawing()
        setSelection([])
        const {id, letter} = places.get(node.id).circuit
        setCircuit({id, letter})
        setComponentType(node.type)
        setTool('sym')
    }
    const chooseTool = (name) => {
        setTool(name)
        cancelDrawing()
    }
    // the size slider: the font size of a text, the size of a symbol, the width of a door or window
    const sizeKey = selectedItem && (selectedItem.kind === 'sym' || selectedItem.kind === 'text' ? 's' : 'w'),
        [sizeMin, sizeMax] = selectedItem?.kind === 'text' ? [2, 12] : selectedItem?.kind === 'sym' ? (wiring ? WIRING_SYMBOL_SIZES : [4, 20]) : [6, 20]
    // the text the next symbol of the palette gets, when a circuit is chosen: {text, number, direct: also into the eendraadschema}
    const chosenType = !wiring && componentType && !isDinKey(componentType) ? typeOf(project, componentType) : null,
        chosenIsLighting = !!chosenType && (LIGHT_TYPES.has(componentType) || CONTROL_TYPES.has(componentType)),
        nextMark = (() => {
            if (!circuit || !chosenType || !isCircuitElement(chosenType)) return null
            const number = circuit.keep && chosenIsLighting && circuit.last ? circuit.last : nextPointNumber(project, circuit.letter, circuit.id)
            return {text: markOf(circuit.letter, number), number, direct: !!circuit.id && isPointOfItsOwn(chosenType)}
        })()
    const placingBar = (() => {
        if (wiring) return null
        const stop = () => chooseTool('select'),
            named = (node) => [marks.get(node.id), nodeName(project, node)].filter(Boolean).join(' '),
            last = placedLast && nodes.find((node) => node.id === placedLast),
            again = last && canRepeat(last.type) && {id: 'sit-placing-again', label: t('placing.again', {name: marks.get(last.id) || nodeName(project, last)}), onClick: () => (setPlacing({id: last.id, again: true}), setSelection([]), setTool('sym'))}
        if (placing) {
            const node = nodes.find((candidate) => candidate.id === placing.id)
            if (!node) return null
            const next = nextInCircuit(node.id)
            if (placing.again)
                return {
                    text: t('placing.clickAgain', {name: named(node)}),
                    note: t('placing.againNote', {count: Number(node.p?.aantal) || 1}),
                    // on with the rest of its circuit
                    actions: next ? [{id: 'sit-placing-next', label: t('placing.next2', {name: named(next)}), onClick: () => setPlacing({id: next.id})}] : [],
                    onStop: stop,
                }
            return {
                text: t('placing.click', {name: named(node)}),
                note: places.get(node.id)?.circuit?.name,
                actions: [again, next && {id: 'sit-placing-skip', label: t('placing.skip'), onClick: () => setPlacing({id: next.id})}].filter(Boolean),
                onStop: stop,
            }
        }
        if (tool === 'sym' && nextMark) return {text: t('placing.click', {name: nextMark.text + ' ' + symbolName(chosenType)}), note: t(nextMark.direct ? 'placing.direct' : 'placing.later'), onStop: stop}
        // the last one of its circuit was just placed
        if (!last || tool !== 'select' || selection.length !== 1 || !items.some((item) => item.id === selection[0].id && item.node === last.id)) return null
        const own = places.get(last.id)?.circuit,
            more = own?.letter && isPointOfItsOwn(typeOf(project, last.type)) && {id: 'sit-placing-more', label: t('placing.more', {mark: markOf(own.letter, nextPointNumber(project, own.letter, own.id))}), onClick: () => continueCircuit(last)}
        return again || more ? {text: t('placing.placed', {name: marks.get(last.id) || nodeName(project, last)}), actions: [again, more].filter(Boolean), onStop: stop} : null
    })()
    const selectionBounds = unionBox([
        ...walls.filter((wall) => selectedIds.has(wall.id)).map(wallBox),
        ...shownItems(page)
            .filter((item) => selectedIds.has(item.id))
            .map(itemBox),
        ...wires
            .filter((wire) => selectedIds.has(wire.id))
            .map((wire) => pointsBox(wirePoints(wire, resolve)))
            .filter(Boolean),
        ...boxes.filter((box) => selectedIds.has(box.id)).map(boxBox),
    ])
    // the connection points shown while drawing wires or when a wire is selected; the one the mouse is on is highlighted
    const showPins = wiring && (tool === 'wire' || selection.some((entry) => entry.k === 'wire')),
        hoverEnd = showPins && cursor && tool === 'wire' ? wireTargetAt(cursor).end : null,
        pins = showPins
            ? items.filter(hasPins).flatMap((item) =>
                  pinsOf(item).map((pin, index) => ({
                      item: item.id,
                      pin: index,
                      x: pin.x,
                      y: pin.y,
                      active: hoverEnd?.item === item.id && hoverEnd.pin === index,
                  })),
              )
            : null
    // where the chosen DIN component or rail will land on the board under the mouse (red where it does not fit)
    const dinType = tool === 'sym' ? dinKeyType(componentType) : null,
        boardPreview = (() => {
            if (!dinType || dinType === 'board' || !hoverPoint) return null
            const slot = slotAt(items, hoverPoint)
            if (!slot || slot.row == null) return null
            const {board, row} = slot
            if (dinType === 'rail') {
                const mod = Math.min(board.mods - 1, Math.max(0, Math.floor(slot.mod))),
                    start = railStart && railStart.board === board.id && railStart.row === row ? railStart.mod : mod
                return {
                    board: board.id,
                    row,
                    from: Math.min(start, mod),
                    to: Math.max(start, mod) + 1,
                    ok: true,
                    rail: true,
                }
            }
            const definition = DIN_TYPES[dinType] || DIN_TYPES.free,
                w = definition.variants[definition.def].w,
                mod = nearestFree(items, board, row, slot.mod - w / 2, w)
            if (mod != null) return {board: board.id, row, from: mod, to: mod + w, ok: true}
            const wanted = Math.max(0, Math.min(board.mods - w, Math.round(slot.mod - w / 2)))
            return {board: board.id, row, from: wanted, to: wanted + w, ok: false}
        })()
    // what a symbol is and which circuit it is on, for the mouse that rests on it
    const titleOf = (item) => {
        const circuitOf = item.node && places.get(item.node)?.circuit
        return [labelOf(item), item.node ? nodeName(project, nodes.find((node) => node.id === item.node) || {type: item.type}) : symbolName(itemTypeOf(project, item, nodes)), circuitOf?.name]
            .filter(Boolean)
            .join(' · ')
    }
    const editor = {
        svgRef,
        prefix: P,
        pins,
        wirePreview:
            wireDraft && cursor
                ? {
                      ...pen,
                      ...(railWireStyle(items, wireDraft.a) || railWireStyle(items, hoverEnd) || terminalWireStyle(items, wireDraft.a) || terminalWireStyle(items, hoverEnd) || {}),
                      points: wirePoints(
                          {
                              a: wireDraft.a,
                              b: hoverEnd || cursor,
                              points: wireDraft.points,
                              ortho: pen.ortho && !(!wireDraft.points.length && crossesRow(items, wireDraft.a, hoverEnd)),
                          },
                          resolve,
                      ),
                  }
                : wireDraft
                  ? {...pen, ...(railWireStyle(items, wireDraft.a) || terminalWireStyle(items, wireDraft.a) || {}), points: [resolve(wireDraft.a), ...wireDraft.points]}
                  : null,
        boxPreview: tool === 'box' && pending && cursor ? {from: pending, to: cursor} : null,
        boardPreview,
        selection,
        interactionProps,
        pending,
        typedEnd: dimensionValid ? typed.end : null,
        gridSize,
        // the grid is only there while something is drawn, moved or placed
        gridShown: !freeDrawing && (gridLingers || !!drag?.moved || !!pending || !!wireDraft || (GRID_TOOLS.includes(tool) && (!!cursor || NO_HOVER))),
        titleOf: wiring ? null : titleOf,
        tool,
        selectionBox,
        cursor: tool === 'select' || tool === 'erase' || tool === 'link' ? null : cursor,
        // the connection being drawn: from its symbol to the pointer
        linkPreview: (() => {
            const from = linkDraft && items.find((item) => item.id === linkDraft.from)
            return from ? {from, to: linkDraft.to} : null
        })(),
        measure: tool === 'measure' && measure ? {points: measure.points, cursor: measure.done ? null : cursor} : null,
        underlayMode,
        deleteButton:
            tool === 'select' && selectionBounds && !drag && !selectionBox && (!narrow || mobileEdit)
                ? {x: Math.min(289, selectionBounds.x1 + 3), y: Math.max(8, selectionBounds.y0 - 3), onClick: deleteSelection}
                : null,
        // the copy button left of it
        copyButton:
            tool === 'select' && selectionBounds && !drag && !selectionBox && (!narrow || mobileEdit)
                ? {x: Math.min(289, selectionBounds.x1 + 3) - 7.5, y: Math.max(8, selectionBounds.y0 - 3), onClick: duplicateSelection}
                : null,
        sheetEvents: {
            onClick: onSheetClick,
            onPointerDown: startSelectionBox,
            onPointerMove,
            onPointerUp: () => {
                if (underlayMode?.kind === 'move' && underlayMode.from) setUnderlayMode({kind: 'move'})
                setDrag(null)
                finishSelectionBox()
                finishLink()
            },
            onPointerLeave: () => {
                // a connection dragged off the sheet is dropped; one waiting for its second click stays
                if (linkDraft && !linkDraft.held) setLinkDraft(null)
                setDrag(null)
                setCursor(null)
                setHoverPoint(null)
                setSelectionBox(null)
            },
            onContextMenu: (event) => {
                event.preventDefault()
                // a right click ends the wire being drawn; the next one leaves the wire tool (the same for a measurement)
                if (endWireAtLastPoint()) return
                if (measure && !measure.done) return setMeasure({...measure, done: true})
                cancelDrawing()
                setTool('select')
            },
            style: {touchAction: 'none'},
        },
    }
    // the length input of a selected wall starts over when the wall changes
    // the panels reach to the bottom of the window (their lists scroll inside); the sheet takes all the width between them, so collapsing the
    // right panel makes it bigger
    const leftShown = !narrow && (!compact || compactPanel === 'left'),
        rightShown = !narrow && !wiring && (!compact || compactPanel === 'right')
    useFillHeight(leftPanel, 10, leftShown)
    useFillHeight(rightPanel, 10, rightShown)
    const wallInputKey = (wall) => `${wall.id}:${wall.x1},${wall.y1},${wall.x2},${wall.y2}:${wall.b || 0}`
    // a starter template (TemplateDialog): its first floor on this sheet when it is empty, the other floors (or all of them, when this
    // sheet has a drawing) on new sheets right after it; a template that needs a larger scale sets the scale of the project
    const insertTemplate = (template, templateScale) => {
        const floors = templatePages(template, templateScale, t, newId),
            onThisPage = !hasDrawing([page])
        setProject((current) => {
            const sit = [...current.sit],
                index = current.sit.findIndex((candidate) => candidate.id === page.id),
                [first, ...rest] = floors,
                added = (onThisPage ? rest : floors).map((floor) => ({id: newId(), ...floor}))
            // a page with a scale of its own: the template gets it on its pages, the project keeps its scale
            const ownScale = page.schaal ? {schaal: '1:' + templateScale} : {}
            if (onThisPage) sit[index] = {...sit[index], ...first, ...ownScale}
            sit.splice(index + 1, 0, ...added.map((floor) => ({...floor, ...ownScale})))
            return {...current, sit, ...(!page.schaal && templateScale !== scale ? {footer: {...current.footer, schaal: '1:' + templateScale}} : {})}
        })
        setTemplateOpen(false)
        cancelDrawing()
        setSelection([])
        setTool('select')
        onPageIndex(onThisPage ? pageIndex : pageIndex + 1)
        onStatus(t('templates.inserted', {name: t('templates.names.' + template.id)}))
    }
    const pageEmpty = !walls.length && !items.length && !wires.length && !boxes.length,
        plansToCopy = project.sit.some((sitPage) => sitPage.walls.length || sitPage.items.length)
    // Plattegrond overnemen: the walls, doors, windows, texts (and symbols) of a situatieschema page are added to this page
    const insertPlan = (sitPageIndex, withSymbols) => {
        const source = project.sit[sitPageIndex],
            sourceScale = pageScaleOf(project, source)
        let copied = copyPlan(project, source, withSymbols)
        // the plan of a page at another scale: an empty page takes over its scale, else the plan is redrawn at the scale of this page
        if (sourceScale !== scale && !pageEmpty) copied = rescaledPage(copied, sourceScale / scale)
        updatePage({
            walls: [...walls, ...copied.walls],
            items: [...items, ...copied.items],
            ...(sourceScale !== scale && pageEmpty ? {schaal: '1:' + sourceScale} : {}),
        })
        setCopyPlanOpen(false)
        setSelection([])
        setTool('select')
        onStatus(t('wiring.copyPlan.done', {name: project.sit[sitPageIndex].name}))
    }
    // Eendraadschema maken: the loose symbols of all plans become circuits by their text (B4 = point 4 of circuit B)
    const oneWirePlan = useMemo(() => (wiring ? null : planOneWire(project, typeOf)), [project, wiring]),
        looseCircuitSymbols = oneWirePlan ? oneWirePlan.linked + oneWirePlan.skipped.length : 0
    // chosen on the start card: the templates or the choice of a plan open at once
    useEffect(() => {
        if (wiring || !startWith) return
        if (startWith === 'template') setTemplateOpen(true)
        else if (startWith === 'underlay') document.getElementById(P + '-underlay-file')?.click()
        onStarted()
    }, [startWith])
    // drawn by an AI assistant (MCP tool draw_floor_plan): the dialog opens once, the request goes out of the project
    useEffect(() => {
        if (wiring || !project.pending?.generateOneWire) return
        setProject((current) => {
            const {pending: _pending, ...rest} = current
            return rest
        })
        if (looseCircuitSymbols > 0) setGenerateOpen(true)
    }, [])
    const generate = (choices, options) => {
        const {project: generated, plan} = generateOneWire(project, typeOf, choices, options)
        setProject(generated)
        setGenerateOpen(false)
        setSelection([])
        onStatus(t('generate.done', {summary: planSummary(t, plan)}))
    }
    // Toon op het plan: the symbols that were left out, selected (on their page: the first one of them that has any)
    const showSkipped = (entries) => {
        setGenerateOpen(false)
        cancelDrawing()
        const here = entries.filter((entry) => entry.pageIndex === pageIndex),
            target = here.length ? pageIndex : entries[0].pageIndex,
            ids = entries.filter((entry) => entry.pageIndex === target).map((entry) => entry.item.id)
        onStatus(counted(t, 'generate.shown', entries.length))
        if (target === pageIndex) {
            setTool('select')
            setSelection(ids.map((id) => ({k: 'item', id})))
        } else {
            handedSelection = {pageId: project.sit[target].id, ids}
            onPageIndex(target)
        }
    }
    const wireLength = selectedWire ? lengthOf(wirePoints(selectedWire, resolve)) : 0
    const panelButton = (side, label, id) => (
        <button id={P + id} type="button" className={compactPanel === side ? 'on' : ''} aria-expanded={compactPanel === side} onClick={() => setCompactPanel(compactPanel === side ? null : side)}>
            {label}
        </button>
    )
    const panelButtons = compact && !narrow && (
        <div id={P + '-panels'} className="tb ui panelbuttons">
            {panelButton('left', selection.length ? t('situation.properties') : t('tabs.components'), '-panel-left')}
            {!wiring && panelButton('right', neutral ? t('situation.elementsTitle') : t('situation.unplacedShort', {count: unplaced.length}), '-panel-right')}
        </div>
    )
    const hasProperties =
        (wiring && (tool === 'wire' || tool === 'box') && !selection.length) ||
        !!selectedWire ||
        !!selectedBox ||
        (wiring && dinType === 'rail' && !selection.length) ||
        !!selectedItem ||
        !!selectedWall ||
        selection.length > 1
    const propertiesContent = (
        <>
            {wiring && (tool === 'wire' || tool === 'box') && !selection.length && (
                <PropertiesBox
                    id="wire-pen"
                    title={t('wiring.pen')}
                    titleId="wire-pen-heading"
                    closeId="wire-pen-close"
                    closeLabel={t('wiring.closePen')}
                    onClose={() => chooseTool('select')}
                >
                    <LineStyleFields idPrefix="wire-pen" value={pen} withOrtho={tool === 'wire'} onChange={(patch) => setPen({...pen, ...patch})} />
                </PropertiesBox>
            )}
            {selectedWire && (
                <PropertiesBox
                    id="wire-wire-props"
                    title={t('situation.properties')}
                    titleId="wire-wire-heading"
                    subtitle={t('wiring.wireSelected', {length: formatLength(wireLength, scale)})}
                    subtitleId="wire-wire-title"
                    closeId="wire-wire-close"
                    closeLabel={t('situation.closeSelection')}
                    onClose={() => setSelection([])}
                >
                    <LineStyleFields
                        idPrefix="wire-sel"
                        value={selectedWire}
                        withOrtho
                        onChange={(patch) => {
                            updateSelected('wires', patch)
                            const {ortho: _ortho, ...style} = patch
                            setPen({...pen, ...style})
                        }}
                    />
                    <div className="tb icons">
                        <IconButton
                            id="wire-wire-duplicate"
                            icon={TOOLBAR_ICONS.duplicate}
                            title={t('situation.duplicateTitle')}
                            label={t('situation.duplicate')}
                            onClick={duplicateSelection}
                        />
                        <IconButton
                            id="wire-wire-delete"
                            className="props-delete"
                            icon={TOOLBAR_ICONS.trash}
                            title={t('situation.deleteSelectionTitle')}
                            label={t('common.delete')}
                            onClick={deleteSelection}
                        />
                    </div>
                </PropertiesBox>
            )}
            {selectedBox && (
                <PropertiesBox
                    id="wire-box-props"
                    title={t('situation.properties')}
                    titleId="wire-box-heading"
                    subtitle={t('wiring.boxSelected')}
                    closeId="wire-box-close"
                    closeLabel={t('situation.closeSelection')}
                    onClose={() => setSelection([])}
                >
                    <LineStyleFields idPrefix="wire-box" value={selectedBox} onChange={(patch) => updateSelected('boxes', patch)} />
                    <div className="tb icons">
                        <IconButton
                            id="wire-box-duplicate"
                            icon={TOOLBAR_ICONS.duplicate}
                            title={t('situation.duplicateTitle')}
                            label={t('situation.duplicate')}
                            onClick={duplicateSelection}
                        />
                        <IconButton
                            id="wire-box-delete"
                            className="props-delete"
                            icon={TOOLBAR_ICONS.trash}
                            title={t('situation.deleteSelectionTitle')}
                            label={t('common.delete')}
                            onClick={deleteSelection}
                        />
                    </div>
                </PropertiesBox>
            )}
            {wiring && dinType === 'rail' && !selection.length && (
                <PropertiesBox
                    id="wire-rail-pen"
                    title={t('dinBoard.rail')}
                    titleId="wire-rail-pen-heading"
                    closeId="wire-rail-pen-close"
                    closeLabel={t('wiring.closePen')}
                    onClose={() => chooseTool('select')}
                >
                    <RailFields idPrefix="rail-pen" value={railPen} onChange={(patch) => setRailPen({...railPen, ...patch})} />
                </PropertiesBox>
            )}
            {selectedItem?.kind === 'board' && (
                <BoardProperties
                    board={selectedItem}
                    items={items}
                    onChange={(patch) => {
                        const next = resizedBoard(items, selectedItem, patch)
                        if (next) updateSelectedItem(patch)
                        else onStatus(t('dinBoard.doesNotFit'))
                    }}
                    onDuplicate={duplicateSelection}
                    onDelete={deleteSelection}
                    onClose={() => setSelection([])}
                />
            )}
            {selectedItem?.kind === 'din' && (
                <DinProperties
                    item={selectedItem}
                    onChange={(patch) => {
                        const next = {...selectedItem, ...patch},
                            board = items.find((item) => item.id === selectedItem.board)
                        // a wider device must still fit where it is
                        if (board && !isFree(items, board, next.row, next.mod, widthOf(next), new Set([selectedItem.id])))
                            return onStatus(t('dinBoard.doesNotFit'))
                        updateSelectedItem(patch)
                    }}
                    onDuplicate={duplicateSelection}
                    onDelete={deleteSelection}
                    onClose={() => setSelection([])}
                />
            )}
            {selectedItem?.kind === 'rail' && (
                <RailProperties
                    rail={selectedItem}
                    board={items.find((item) => item.id === selectedItem.board)}
                    onChange={(patch) => {
                        updateSelectedItem(patch)
                        const {from: _from, to: _to, ...style} = patch
                        setRailPen({...railPen, ...style})
                    }}
                    onDuplicate={duplicateSelection}
                    onDelete={deleteSelection}
                    onClose={() => setSelection([])}
                />
            )}
            {selectedItem && !isBoardKind(selectedItem) && (
                <PropertiesBox
                    id={P + '-props'}
                    title={t('situation.properties')}
                    titleId={P + '-props-heading'}
                    subtitle={
                        t('situation.selected', {kind: t('situation.kinds.' + selectedItem.kind)}) +
                        (selectedItem.kind === 'sym' && selectedSymbolType ? ' · ' + symbolName(selectedSymbolType) : '')
                    }
                    subtitleId={P + '-props-title'}
                    closeId={P + '-close'}
                    closeLabel={t('situation.closeSelection')}
                    onClose={() => setSelection([])}
                >
                    {selectedItem.kind === 'sym' && (
                        <label>
                            {t('situation.text')}
                            <span className="props-field">
                                <input
                                    id="sym-text"
                                    value={selectedItem.mark ?? (selectedItem.node ? marks.get(selectedItem.node) || '' : '')}
                                    placeholder={t('situation.markPlaceholder')}
                                    // the symbols connected with it (Verbinden) get the same marking
                                    onChange={(event) => updatePage({items: markGroup({items, links}, selectedItem.id, event.target.value)})}
                                />
                                {selectedItem.node && selectedItem.mark !== undefined && (
                                    <button type="button" id="sym-text-reset" title={t('situation.resetMark')} aria-label={t('situation.resetMark')} onClick={() => updateSelectedItem({mark: undefined})}>
                                        <Icon name="rotate" />
                                    </button>
                                )}
                            </span>
                        </label>
                    )}
                    {selectedCircuit && (
                        <div className="props-circuit">
                            <span>
                                {t('planView.circuit')} <b>{[selectedCircuit.letter, selectedCircuit.name].filter(Boolean).join(' · ')}</b>
                            </span>
                            <button id="sym-show-circuit" type="button" onClick={() => setView({...WHOLE_PLAN, circuit: view.circuit === selectedCircuit.id ? '' : selectedCircuit.id})}>
                                {t(view.circuit === selectedCircuit.id ? 'planView.showAll' : 'planView.showCircuit')}
                            </button>
                        </div>
                    )}
                    {selectedItem.kind === 'text' && (
                        <label>
                            {t('situation.text')}
                            <input id="text-txt" className="props-wide" value={selectedItem.txt} onChange={(event) => updateSelectedItem({txt: event.target.value})} />
                        </label>
                    )}
                    {selectedItem.kind === 'text' && (
                        <label className="check" title={t('situation.roomAreaHint')}>
                            <input
                                id="text-area"
                                type="checkbox"
                                checked={!!selectedItem.area}
                                onChange={(event) => updateSelectedItem({area: event.target.checked || undefined})}
                            />{' '}
                            {t('situation.roomArea')}
                        </label>
                    )}
                    <label>
                        {t('situation.size')}
                        <input
                            id={P + '-size'}
                            className="props-wide"
                            type="range"
                            min={sizeMin}
                            max={sizeMax}
                            step=".5"
                            value={selectedItem[sizeKey] || DEFAULT_ITEM_SIZE[selectedItem.kind]}
                            onChange={(event) => updateSelectedItem({[sizeKey]: +event.target.value})}
                        />
                    </label>
                    {isOpening(selectedItem) && (
                        <label>
                            {t('situation.width')}
                            <input
                                id={P + '-width'}
                                className="props-wide"
                                key={`${selectedItem.id}:${selectedItem.w}`}
                                defaultValue={formatLength(selectedItem.w || 10, scale)}
                                onKeyDown={(event) => event.key === 'Enter' && setOpeningWidth(event.target.value)}
                                onBlur={(event) => setOpeningWidth(event.target.value)}
                            />
                        </label>
                    )}
                    {selectedItem.kind === 'sym' && selectedSymbolType?.sock && (
                        <label>
                            <input
                                id="sym-waterproof"
                                type="checkbox"
                                checked={!!(selectedNode ? selectedNode.p?.h : selectedItem.h)}
                                onChange={(event) =>
                                    selectedNode
                                        ? setProject(setNodeProperties(project, selectedNode.id, {h: event.target.checked}))
                                        : updateSelectedItem({h: event.target.checked})
                                }
                            />{' '}
                            {t('situation.waterproof')}
                        </label>
                    )}
                    {selectedItem.kind === 'sym' && hasIndicator(selectedSymbolType) && (
                        <label title={t('situation.indicatorHint')}>
                            <input
                                id="sym-indicator"
                                type="checkbox"
                                checked={!!(selectedNode ? selectedNode.p?.v : selectedItem.v)}
                                onChange={(event) =>
                                    selectedNode
                                        ? setProject(setNodeProperties(project, selectedNode.id, {v: event.target.checked}))
                                        : updateSelectedItem({v: event.target.checked})
                                }
                            />{' '}
                            {t('situation.indicator')}
                        </label>
                    )}
                    {selectedItem.kind === 'sym' && !wiring && (
                        <MoreFields
                            key={selectedItem.id}
                            id="sit-more"
                            label={t('editorUi.moreFields')}
                            defaultOpen={selectedItem.dir === 'v' || comboOf(selectedItem).length > 1}
                        >
                            <div id="sym-mounting" className="mounting" title={t('situation.mountingHint')}>
                                <label>
                                    {t('situation.mounting')}
                                    <select id="sym-mount" value={selectedItem.dir === 'v' ? 'v' : 'h'} onChange={(event) => setMounting([selectedItem], event.target.value)}>
                                        <option value="h">{t('situation.horizontal')}</option>
                                        <option value="v">{t('situation.vertical')}</option>
                                    </select>
                                </label>
                                {comboOf(selectedItem).length > 1 && (
                                    <span id="sym-combo" className="combo">
                                        {t('situation.comboOf', {count: comboOf(selectedItem).length})}{' '}
                                        <button id="sym-combo-select" type="button" onClick={() => setSelection(comboOf(selectedItem).map((item) => ({k: 'item', id: item.id})))}>
                                            {t('situation.comboSelect')}
                                        </button>{' '}
                                        <button id="sym-combo-break" type="button" onClick={() => uncombine([selectedItem])}>
                                            {t('situation.comboBreak')}
                                        </button>
                                    </span>
                                )}
                            </div>
                        </MoreFields>
                    )}
                    <div className="tb icons">
                        <IconButton
                            id={P + '-rotate-ccw'}
                            icon={TOOLBAR_ICONS.counterClockwise}
                            text="15°"
                            title={t('situation.rotateCounterClockwiseTitle', {degrees: 15})}
                            onClick={() => updateSelectedItem({r: (selectedItem.r || 0) - 15})}
                        />
                        <IconButton
                            id={P + '-rotate-cw'}
                            icon={TOOLBAR_ICONS.clockwise}
                            text="15°"
                            title={t('situation.rotateClockwiseTitle', {degrees: 15})}
                            onClick={() => updateSelectedItem({r: (selectedItem.r || 0) + 15})}
                        />
                        <IconButton
                            id={P + '-rotate-90'}
                            icon={TOOLBAR_ICONS.quarterTurn}
                            text="90°"
                            title={t('situation.rotateClockwiseTitle', {degrees: 90})}
                            onClick={() => updateSelectedItem({r: (selectedItem.r || 0) + 90})}
                        />
                        {isOpening(selectedItem) && (
                            <>
                                <IconButton
                                    id={P + '-flip'}
                                    icon={TOOLBAR_ICONS.flip}
                                    title={t('situation.flipTitle')}
                                    onClick={() => updateSelectedItem({f: !selectedItem.f})}
                                />
                                <IconButton
                                    id={P + '-mirror'}
                                    icon={TOOLBAR_ICONS.mirror}
                                    title={t('situation.mirrorTitle')}
                                    onClick={() => updateSelectedItem({m: !selectedItem.m})}
                                />
                            </>
                        )}
                        <IconButton
                            id={P + '-duplicate'}
                            icon={TOOLBAR_ICONS.duplicate}
                            title={t('situation.duplicateTitle')}
                            label={t('situation.duplicate')}
                            onClick={duplicateSelection}
                        />
                        <IconButton
                            id={P + '-delete'}
                            className="props-delete"
                            icon={TOOLBAR_ICONS.trash}
                            title={t('situation.deleteSelectionTitle')}
                            label={t('common.delete')}
                            onClick={deleteSelection}
                        />
                        {!!selectedItem.r && <small id={P + '-rotation'}> {((selectedItem.r % 360) + 360) % 360}°</small>}
                    </div>
                </PropertiesBox>
            )}
            {selectedWall && (
                <PropertiesBox
                    id={P + '-wall-props'}
                    title={t('situation.properties')}
                    titleId={P + '-wall-heading'}
                    subtitle={t('situation.wall')}
                    closeId={P + '-wall-close'}
                    closeLabel={t('situation.closeSelection')}
                    onClose={() => setSelection([])}
                >
                    <label>
                        {t('situation.length')}
                        <input
                            id={P + '-wall-length'}
                            className="props-wide"
                            key={wallInputKey(selectedWall)}
                            defaultValue={formatLength(Math.hypot(selectedWall.x2 - selectedWall.x1, selectedWall.y2 - selectedWall.y1), scale)}
                            onKeyDown={(event) => event.key === 'Enter' && setWallLength(event.target.value)}
                            onBlur={(event) => setWallLength(event.target.value)}
                        />
                    </label>
                    <MoreFields key={selectedWall.id + (isCurved(selectedWall) ? '-curved' : '')} id={P + '-wall-more'} label={t('editorUi.moreFields')} defaultOpen={isCurved(selectedWall)}>
                        <label title={t('situation.bendTitle')}>
                            {t('situation.bend')}
                            <input
                                id={P + '-wall-bend'}
                                className="props-wide"
                                key={wallInputKey(selectedWall) + ':' + (selectedWall.b || 0)}
                                defaultValue={isCurved(selectedWall) ? (selectedWall.b < 0 ? '-' : '') + formatLength(Math.abs(selectedWall.b), scale) : '0'}
                                onKeyDown={(event) => event.key === 'Enter' && setWallBend(event.target.value)}
                                onBlur={(event) => setWallBend(event.target.value)}
                            />
                        </label>
                        {isCurved(selectedWall) && (
                            <p id={P + '-wall-arc'} className="props-note">
                                {t('situation.arcLength', {length: formatLength(wallLength(selectedWall), scale)})}{' '}
                                <button id={P + '-wall-straighten'} onClick={() => bendWall(selectedWall.id, 0)}>
                                    {t('situation.straighten')}
                                </button>
                            </p>
                        )}
                    </MoreFields>
                    <div className="tb icons">
                        <IconButton
                            id={P + '-wall-duplicate'}
                            icon={TOOLBAR_ICONS.duplicate}
                            title={t('situation.duplicateTitle')}
                            label={t('situation.duplicate')}
                            onClick={duplicateSelection}
                        />
                        <IconButton
                            id={P + '-wall-delete'}
                            className="props-delete"
                            icon={TOOLBAR_ICONS.trash}
                            title={t('situation.deleteSelectionTitle')}
                            label={t('common.delete')}
                            onClick={deleteSelection}
                        />
                    </div>
                </PropertiesBox>
            )}
            {selection.length > 1 && (
                <PropertiesBox
                    id={P + '-multi'}
                    title={t('situation.properties')}
                    titleId={P + '-multi-heading'}
                    subtitle={t('situation.multipleSelected', {count: selection.length})}
                    subtitleId={P + '-multi-title'}
                    closeId={P + '-multi-close'}
                    closeLabel={t('situation.closeSelection')}
                    onClose={() => setSelection([])}
                >
                    {wiring && selectedDevices.length > 0 && (
                        <div id="multi-rail" className="mounting" title={t('dinBoard.addRailTitle')}>
                            <RailFields idPrefix="multi-rail" value={railPen} onChange={(patch) => setRailPen({...railPen, ...patch})} />
                            <button id="multi-add-rail" type="button" onClick={railUnderSelection}>
                                {t('dinBoard.addRail')}
                            </button>
                        </div>
                    )}
                    {!wiring && selectedSymbols.length > 1 && (
                        <div id="multi-mounting" className="mounting" title={t('situation.mountingHint')}>
                            <button id="multi-combine" type="button" onClick={combineSelection}>
                                {t('situation.combine', {count: selectedSymbols.length})}
                            </button>
                            {selectedSymbols.some((item) => item.combo) && (
                                <button id="multi-uncombine" type="button" onClick={() => uncombine(selectedSymbols)}>
                                    {t('situation.comboBreak')}
                                </button>
                            )}
                            <label>
                                {t('situation.mounting')}
                                <select
                                    id="multi-mount"
                                    value={selectedSymbols.every((item) => item.dir === 'v') ? 'v' : 'h'}
                                    onChange={(event) => setMounting(selectedSymbols, event.target.value)}
                                >
                                    <option value="h">{t('situation.horizontal')}</option>
                                    <option value="v">{t('situation.vertical')}</option>
                                </select>
                            </label>
                        </div>
                    )}
                    <div className="tb icons" title={t('situation.rotateWholeHint')}>
                        <IconButton
                            id={P + '-multi-turn-ccw'}
                            icon={TOOLBAR_ICONS.counterClockwise}
                            text="90°"
                            title={t('situation.rotateWholeCounterClockwiseTitle')}
                            onClick={() => rotateAsWhole(-1)}
                        />
                        <IconButton
                            id={P + '-multi-turn-cw'}
                            icon={TOOLBAR_ICONS.clockwise}
                            text="90°"
                            title={t('situation.rotateWholeClockwiseTitle')}
                            onClick={() => rotateAsWhole(1)}
                        />
                        <span className="props-note">{t('situation.rotateWhole')}</span>
                    </div>
                    <div className="tb icons">
                        <IconButton
                            id={P + '-multi-rotate-ccw'}
                            icon={TOOLBAR_ICONS.counterClockwise}
                            text="15°"
                            title={t('situation.rotateCounterClockwiseTitle', {degrees: 15})}
                            onClick={() => rotateSelection(-15)}
                        />
                        <IconButton
                            id={P + '-multi-rotate-cw'}
                            icon={TOOLBAR_ICONS.clockwise}
                            text="15°"
                            title={t('situation.rotateClockwiseTitle', {degrees: 15})}
                            onClick={() => rotateSelection(15)}
                        />
                        <IconButton
                            id={P + '-multi-duplicate'}
                            icon={TOOLBAR_ICONS.duplicate}
                            title={t('situation.duplicateTitle')}
                            label={t('situation.duplicate')}
                            onClick={duplicateSelection}
                        />
                        <IconButton
                            id={P + '-multi-delete'}
                            className="props-delete"
                            icon={TOOLBAR_ICONS.trash}
                            title={t('situation.deleteSelectionTitle')}
                            label={t('common.delete')}
                            onClick={deleteSelection}
                        />
                    </div>
                </PropertiesBox>
            )}
        </>
    )
    const paletteContent = (
        <ComponentPalette
            project={project}
            symbolTypes={paletteTypes}
            grouped={wiring}
            placedCount={looseSymbolsOnPage}
            search={search}
            onSearch={setSearch}
            activeType={componentType}
            recent={recentSymbols.filter((key) => allTypes(project).some((symbolType) => symbolType.k === key && (wiring ? inWiring(symbolType) : symbolType.place)))}
            onChoose={(key) => {
                cancelDrawing()
                setComponentType(key)
                setTool('sym')
                setRecentSymbols(rememberRecent(wiring, key))
                if (narrow) setMobileSheet(null)
            }}
            before={
                wiring && dinEntries(t, search).length ? (
                    <DinPaletteGroup
                        search={search}
                        activeKey={tool === 'sym' ? componentType : null}
                        onChoose={(key) => {
                            // the parts of a board are always at the top of the list: they do not go in the strip of the last symbols
                            cancelDrawing()
                            setComponentType(key)
                            setTool('sym')
                            if (narrow) setMobileSheet(null)
                        }}
                    />
                ) : null
            }
            circuitField={
                wiring ? null : <CircuitField project={project} value={circuit} onChange={setCircuit} next={nextMark?.text ?? (circuit ? markOf(circuit.letter, nextPointNumber(project, circuit.letter, circuit.id)) : '')} lighting={chosenIsLighting} />
            }
            symbolScale={wiring ? null : symbolScaleOf(page)}
            onSymbolScale={(value) => updatePage({symScale: value})}
        />
    )
    const unplacedContent = (
        <UnplacedPanel
            ref={narrow ? null : rightPanel}
            project={project}
            unplaced={unplaced}
            shown={shownUnplaced}
            places={places}
            search={unplacedSearch}
            onSearch={setUnplacedSearch}
            onHideShown={hideShown}
            placingId={placing?.again ? null : placing?.id}
            hidden={hidden}
            marks={marks}
            open={narrow || compact || panelOpen}
            onToggleOpen={() => setPanelOpen((open) => !open)}
            showHidden={showHidden}
            onToggleShowHidden={() => setShowHidden((shown) => !shown)}
            onPlace={armNode}
            onPlaceAll={() => {
                placeAllUnplaced()
                if (narrow) setMobileSheet(null)
            }}
            onSetHidden={setHidden}
            neutral={neutral}
            looseCircuitSymbols={looseCircuitSymbols}
            onGenerate={() => {
                setGenerateOpen(true)
                if (narrow) setMobileSheet(null)
            }}
        />
    )
    const toolsShown = !narrow || mobileEdit
    return (
        <div className={'row' + (compact && !narrow ? ' compact' : '') + (narrow ? ' mobile-schema' + (mobileEdit ? ' mobile-editing' : ' mobile-viewing') : '')}>
            {compact && !narrow && (
                points.length > 0 ? (
                    <PlanViewBar
                        project={project}
                        setProject={setProject}
                        pageIndex={pageIndex}
                        points={points}
                        view={view}
                        onView={setView}
                        onPageIndex={onPageIndex}
                        allKinds={placesSymbols}
                        compact
                        leading={panelButtons}
                    />
                ) : (
                    panelButtons
                )
            )}
            {!narrow && (
                <div className="side ui sticky-side fill" ref={leftPanel} hidden={!leftShown}>
                    {propertiesContent}
                    {paletteContent}
                </div>
            )}
            <div className="main">
                {pageEmpty && wiring && plansToCopy && (
                    <div id="wire-empty" className="sitempty">
                        <span>{t('wiring.emptyHint')}</span>
                        <button id="wire-empty-copy" className="accent" onClick={() => setCopyPlanOpen(true)}>
                            <Icon name="home" /> {t('wiring.copyPlan.button')}
                        </button>
                    </div>
                )}
                {boardDialogAt && <BoardDialog onPlace={placeBoard} onClose={() => setBoardDialogAt(null)} />}
                {copyPlanOpen && <CopyPlanDialog project={project} onCopy={insertPlan} onClose={() => setCopyPlanOpen(false)} />}
                {generateOpen && oneWirePlan && (
                    <GenerateOneWireDialog
                        project={project}
                        onGenerate={generate}
                        onShow={showSkipped}
                        onClose={() => setGenerateOpen(false)}
                    />
                )}
                {pageEmpty && !wiring && (
                    <div id={P + '-empty'} className="sitempty">
                        <span>{t('templates.emptyHint')}</span>
                        <button id={P + '-empty-template'} className="accent" onClick={() => setTemplateOpen(true)}>
                            <Icon name="home" /> {t('templates.emptyButton')}
                        </button>
                    </div>
                )}
                {templateOpen && <TemplateDialog project={project} pageIndex={pageIndex} onChoose={insertTemplate} onClose={() => setTemplateOpen(false)} />}
                {points.length > 0 && (!compact || narrow) && (
                    <PlanViewBar
                        project={project}
                        setProject={setProject}
                        pageIndex={pageIndex}
                        points={points}
                        view={view}
                        onView={setView}
                        onPageIndex={onPageIndex}
                        allKinds={placesSymbols}
                        narrow={narrow}
                    />
                )}
                {narrow && mobileEdit && (
                    <ToolRail
                        prefix={P}
                        tools={railTools}
                        tool={tool}
                        onTool={chooseTool}
                        menus={
                            wiring
                                ? [{id: P + '-rail-lengths', icon: 'measure', label: t('situation.lengths'), help: t('situation.toggleLengths'), on: showLengths, content: () => lengthsSwitch()}]
                                : railMenus
                        }
                        panels={railPanels}
                        extra={
                            wiring
                                ? {
                                      id: 'wire-copy-plan',
                                      label: t('wiring.copyPlan.button'),
                                      title: t('wiring.copyPlan.buttonTitle'),
                                      disabled: !plansToCopy,
                                      onClick: () => setCopyPlanOpen(true),
                                  }
                                : {id: P + '-template', label: t('templates.button'), title: t('templates.buttonTitle'), onClick: () => setTemplateOpen(true)}
                        }
                    />
                )}
                <div className="drawingbox">
                    <ZoomPane zoom={zoom} rightPan always={narrow && !mobileEdit && zoom > 1} onZoom={setZoom}>
                        <div style={{width: `${zoom * 100}%`}}>
                            <SituationSheet project={project} page={page} {...pageNumbering(project, page)} editor={editor} onFooter={onFooter} kinds={kinds} focus={focused} />
                        </div>
                    </ZoomPane>
                    {!wiring && (
                        <input id={P + '-underlay-file'} type="file" accept="application/pdf,.pdf,image/png,image/jpeg,image/webp" hidden onChange={chooseUnderlay} />
                    )}
                    {dinType && (
                        <div id="wire-board-hint" className="ui modehint" role="status">
                            {dinType === 'board'
                                ? t('dinBoard.hints.board')
                                : !items.some((item) => item.kind === 'board')
                                  ? t('dinBoard.noBoard')
                                  : dinType === 'rail'
                                    ? t(railStart ? 'dinBoard.hints.railEnd' : 'dinBoard.hints.railStart')
                                    : t('dinBoard.hints.din', {name: dinName(t, dinType)})}
                        </div>
                    )}
                    {placingBar && <PlacingBar {...placingBar} />}
                    {underlayMode && (
                        <div id={P + '-underlay-hint'} className="ui modehint" role="status">
                            {underlayMode.kind === 'scale' ? t('underlay.scaleHint', {point: (underlayMode.points || []).length + 1}) : t('underlay.moveHint')}
                        </div>
                    )}
                    {!narrow && (
                        <ToolRail
                            prefix={P}
                            tools={railTools}
                            tool={tool}
                            onTool={chooseTool}
                            menus={
                                wiring
                                    ? [{id: P + '-rail-lengths', icon: 'measure', label: t('situation.lengths'), help: t('situation.toggleLengths'), on: showLengths, content: () => lengthsSwitch()}]
                                    : railMenus
                            }
                            panels={railPanels}
                            extra={
                                wiring
                                    ? {
                                          id: 'wire-copy-plan',
                                          label: t('wiring.copyPlan.button'),
                                          title: t('wiring.copyPlan.buttonTitle'),
                                          disabled: !plansToCopy,
                                          onClick: () => setCopyPlanOpen(true),
                                      }
                                    : {id: P + '-template', label: t('templates.button'), title: t('templates.buttonTitle'), onClick: () => setTemplateOpen(true)}
                            }
                        />
                    )}
                    <ZoomControls zoom={zoom} setZoom={setZoom} idPrefix={P + '-zoom'}>
                        {toolsShown && (
                            <button
                                id={P + '-turn-drawing'}
                                title={t('situation.turnDrawingTitle')}
                                disabled={!hasTurnableDrawing(page) && !page.underlay}
                                onClick={() => {
                                    setSelection([])
                                    const {page: turned, fits} = rotatedDrawing(page, null, 1, freeDrawing ? 0 : gridSize)
                                    updatePage(turned)
                                    if (!fits) onStatus(t('situation.rotateTooLarge'))
                                }}
                            >
                                {/* the rotate icon turned round: clockwise */}
                                <span style={{display: 'inline-flex', transform: 'scaleX(-1)'}}>
                                    <Icon name="rotate" />
                                </span>{' '}
                                90°
                            </button>
                        )}
                    </ZoomControls>
                    {pending && (tool === 'wall' || tool === 'room') && (
                        <div className="ui dimbox" id={P + '-dimension'} data-tour="dimbox">
                            <label>
                                {tool === 'room' ? t('situation.dimension.roomLabel') : t('situation.dimension.wallLabel')}{' '}
                                <input
                                    id={P + '-dimension-input'}
                                    ref={dimensionInput}
                                    data-tour="dim-input"
                                    className={typedDimension && !dimensionValid ? 'bad' : ''}
                                    title={dimensionError}
                                    value={typedDimension}
                                    placeholder={tool === 'room' ? t('situation.dimension.roomPlaceholder') : t('situation.dimension.wallPlaceholder')}
                                    aria-description={t('situation.dimension.arrowsDescription')}
                                    onChange={(event) => setTypedDimension(event.target.value)}
                                    onKeyDown={(event) => {
                                        const direction = ARROW_DIRECTIONS[event.key]
                                        if (event.key === 'Enter') commitDimension()
                                        else if (event.key === 'Escape') cancelDrawing()
                                        else if (direction) {
                                            // arrow keys choose the direction of the typed length
                                            event.preventDefault()
                                            aim.current = {x: pending.x + direction[0], y: pending.y + direction[1]}
                                            forceRender((count) => count + 1)
                                        }
                                    }}
                                />
                            </label>{' '}
                            <button id={P + '-dimension-ok'} onClick={commitDimension}>
                                {t('common.ok')}
                            </button>
                            {suggestedScale && (
                                <button
                                    id={P + '-dimension-scale'}
                                    data-tour="dim-scale"
                                    onClick={() => {
                                        if (page.schaal) updatePage({schaal: '1:' + suggestedScale})
                                        else setProject({...project, footer: {...project.footer, schaal: '1:' + suggestedScale}})
                                        dimensionInput.current?.focus() // the button disappears: Enter has to keep working in the length box
                                    }}
                                >
                                    {t('situation.dimension.scaleButton', {scale: suggestedScale})}
                                </button>
                            )}
                            <div>
                                {dimensionError ? (
                                    <span id={P + '-dimension-error'} className="dimerr">
                                        {' '}
                                        {dimensionError}
                                    </span>
                                ) : (
                                    <span className="dimhint"> ←↑↓→ {t('situation.dimension.direction')}</span>
                                )}
                            </div>
                        </div>
                    )}
                    {toolsShown && (
                        <div className="ui gridsel" style={zoom === 1 ? undefined : {bottom: 12}}>
                            <label title={t('situation.gridTitle')}>
                                {t('situation.grid')}{' '}
                                {/* the size of the grid the drawing snaps to, or none: free drawing */}
                                <select
                                    id={P + '-grid'}
                                    data-sheet-control
                                    value={freeDrawing ? 'free' : gridSize}
                                    onChange={(event) => {
                                        const free = event.target.value === 'free'
                                        setFreeDrawing(free)
                                        if (!free) {
                                            setGridSize(+event.target.value)
                                            lingerGrid()
                                        }
                                        // chosen: the keys go back to the drawing (the arrows move the selection, they do not change the grid)
                                        event.target.blur()
                                    }}
                                >
                                    {GRID_SIZES.map((size) => (
                                        <option key={size} value={size}>
                                            {size} mm
                                        </option>
                                    ))}
                                    <option value="free">{t('situation.freeDrawing')}</option>
                                </select>
                            </label>
                        </div>
                    )}
                </div>
            </div>
            {rightShown && unplacedContent}
            {narrow && mobileEdit && (
                <div id={P + '-mobile-dock'} className="ui mobile-dock" role="toolbar" aria-label={t('editorUi.editMode')}>
                    <button
                        id={P + '-mobile-palette'}
                        type="button"
                        className={'mobile-dock-btn' + (mobileSheet === 'palette' ? ' on' : '')}
                        aria-expanded={mobileSheet === 'palette'}
                        onClick={() => setMobileSheet((open) => (open === 'palette' ? null : 'palette'))}
                    >
                        <Icon name="palette" size={18} />
                        <span>{t('editorUi.openComponents')}</span>
                    </button>
                    {!wiring && (
                        <button
                            id="sit-mobile-unplaced"
                            type="button"
                            className={'mobile-dock-btn' + (mobileSheet === 'unplaced' ? ' on' : '')}
                            aria-expanded={mobileSheet === 'unplaced'}
                            onClick={() => setMobileSheet((open) => (open === 'unplaced' ? null : 'unplaced'))}
                        >
                            <Icon name="list" size={18} />
                            <span>{neutral ? t('editorUi.openUnplacedPlain') : t('editorUi.openUnplaced', {count: unplaced.length})}</span>
                        </button>
                    )}
                </div>
            )}
            {narrow && mobileSheet === 'palette' && (
                <BottomDrawer id={P + '-palette-drawer'} title={t('editorUi.openComponents')} closeId={P + '-palette-close'} onClose={() => setMobileSheet(null)}>
                    {paletteContent}
                </BottomDrawer>
            )}
            {narrow && mobileSheet === 'unplaced' && !wiring && (
                <BottomDrawer
                    id="sit-unplaced-drawer"
                    title={neutral ? t('situation.elementsTitle') : t('situation.unplacedShort', {count: unplaced.length})}
                    closeId="sit-unplaced-drawer-close"
                    onClose={() => setMobileSheet(null)}
                >
                    {unplacedContent}
                </BottomDrawer>
            )}
            {narrow && hasProperties && !mobileSheet && (
                <BottomDrawer
                    id={P + '-props-drawer'}
                    backdrop={false}
                    onClose={() => {
                        setSelection([])
                        if (wiring && (tool === 'wire' || tool === 'box' || dinType === 'rail')) chooseTool('select')
                    }}
                >
                    {propertiesContent}
                </BottomDrawer>
            )}
        </div>
    )
}
