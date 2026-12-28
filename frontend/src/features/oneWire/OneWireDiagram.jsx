// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The eendraadschema tab: the palette, the Eigenschappen panel and the Opbouw list on the left, the drawn sheets of the page on the right.
import {useEffect, useLayoutEffect, useRef, useState} from 'react'
import {allTypes, EMPTY_TYPE, symbolName, typeOf} from '../../symbols/symbolLibrary.js'
import {BOX_TYPES, circuitInfo, isDiffCircuit, isDiffGroup, defaultProperties, nextCircuitLetter, sheetPlan} from '../../model/boardLayout.js'
import {
    ancestorIdsOf,
    findNode,
    flatten,
    indentNode,
    moveNode,
    newId,
    outdentNode,
    removeNode,
    replaceNode,
    rotateNode,
    updateNode,
    withNewIds,
} from '../../model/tree.js'
import {addSibling, emptyChoices, insertAt, insertTypes, parentOf, siblingTypes} from '../../model/insertion.js'
import ZoomPane from '../../components/ZoomPane.jsx'
import ZoomControls from '../../components/ZoomControls.jsx'
import BottomDrawer from '../../components/BottomDrawer.jsx'
import Icon from '../../components/Icon.jsx'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {BoardSheet} from './BoardSheet.jsx'
import {DISTRIBUTION_TYPES} from './elementFields.js'

// what a circuit is (a verdeelbord clicked while one is selected becomes the sub board it feeds) and what a board is (a differentieel clicked
// onto one becomes a circuit protected by a differentieel)
const CIRCUIT_TYPES = ['kring', 'diff'],
    BOARD_TYPES = ['bord', 'subbord']
// the circuit an element is drawn in: the nearest kring, or a differentieel that is drawn as a circuit of its own (one that feeds a sub board,
// as an EDS file gives it); null for the main line
const drawnCircuitOf = (tree, id) => {
    for (let node = findNode(tree, id); node; node = parentOf(tree, node.id)) if (node.type === 'kring' || isDiffCircuit(node)) return node
    return null
}
import SymbolPalette from './SymbolPalette.jsx'
import {inOneWire} from '../../model/wiring.js'
import PropertiesPanel from './PropertiesPanel.jsx'
import StructureTree from './StructureTree.jsx'
import {useFillHeight, useNarrowScreen} from '../../hooks/useFillHeight.js'
import {useSelectionReport} from '../../hooks/useSelectionReport.js'
import {openQuestions} from '../../model/project.js'
import {withoutFeeds} from '../../model/boardFeeds.js'
import {moveBehind, newGroup, placeOfCircuit} from '../../model/differentials.js'
import {differentialNote, differentialProperties, differentialText} from '../../model/differentialValues.js'
import {readSetting, writeSetting} from '../../hooks/settings.js'

// id of the element that is drawn (in blue) while a symbol from the palette is dragged over the drawing
const GHOST_ID = '~ghost~'
// from this width of the window the Eigenschappen stand in a column of their own at the right of the drawing (unless folded away: remembered here)
export const BESIDE_WIDTH = 1200
const RIGHT_KEY = 'plugged.oneWireRight'
// parts of the main line: dropped on the drawing they go in front of the board (the circuits stay visible)
const MAIN_LINE_TYPES = ['aansluiting', 'teller', 'hoofdschakelaar']

// Centers an element in the part of the screen that is really visible: scrolls its own scroll containers (zoomed drawing),
// then the page, leaving out the sticky check popup (.verify) that covers the top of the screen.
function centerInView(element) {
    if (!element) return
    for (let container = element.parentElement; container && container !== document.body; container = container.parentElement) {
        const style = getComputedStyle(container)
        const scrolls = /(auto|scroll)/.test(style.overflowY + style.overflowX)
        if (scrolls && (container.scrollHeight > container.clientHeight || container.scrollWidth > container.clientWidth)) {
            const elementBox = element.getBoundingClientRect(),
                containerBox = container.getBoundingClientRect()
            container.scrollTo({
                left: container.scrollLeft + (elementBox.left + elementBox.width / 2) - (containerBox.left + containerBox.width / 2),
                top: container.scrollTop + (elementBox.top + elementBox.height / 2) - (containerBox.top + containerBox.height / 2),
                behavior: 'instant',
            })
        }
    }
    const popup = document.querySelector('.verify'),
        visibleTop = popup ? Math.max(0, popup.getBoundingClientRect().bottom) : 0,
        elementBox = element.getBoundingClientRect(),
        visibleMiddle = visibleTop + (innerHeight - visibleTop) / 2
    pageScroller(element).scrollBy({top: elementBox.top + elementBox.height / 2 - visibleMiddle, behavior: 'smooth'})
}

/** What scrolls the page an element is on: the window, or its half of the screen when the schemas are side by side (App: .duo-pane). */
const pageScroller = (element) => element?.closest?.('.duo-pane') || window

// room (px) kept above a zoomed sheet that is scrolled to the top of the screen
const ZOOM_TOP_MARGIN = 10

/**
 * Where the zoom of a sheet is aimed at: the middle of the part of the sheet that is on the screen, as fractions of the drawing (fx, fy), and
 * where that point is on the screen (y). The drawing is the first child of the scroll pane of the sheet.
 */
export function zoomAnchorOf(sheetElement) {
    const content = sheetElement?.querySelector('.zoomscroll')?.firstElementChild
    if (!content) return null
    const pane = content.parentElement.getBoundingClientRect(),
        box = content.getBoundingClientRect(),
        top = Math.max(pane.top, 0),
        bottom = Math.min(pane.bottom, innerHeight),
        x = (pane.left + pane.right) / 2,
        y = bottom > top ? (top + bottom) / 2 : (pane.top + pane.bottom) / 2,
        fraction = (value, start, size) => (size > 0 ? Math.min(1, Math.max(0, (value - start) / size)) : 0.5)
    return {fx: fraction(x, box.left, box.width), fy: fraction(y, box.top, box.height), y}
}

/**
 * After a zoom: keeps the sheet that was zoomed on the screen. Zoomed in, the sheet is scrolled to the top of the screen (its pane is as high as
 * the screen, so exactly one sheet is visible) and its pane scrolls so that the point that was in the middle is in the middle again; at 100% or
 * less the same point stays where it was on the screen.
 */
export function keepZoomAnchor(sheetElement, anchor, zoom) {
    const pane = sheetElement?.querySelector('.zoomscroll'),
        content = pane?.firstElementChild
    if (!content || !anchor) return
    if (zoom > 1) {
        pageScroller(sheetElement).scrollBy({top: sheetElement.getBoundingClientRect().top - ZOOM_TOP_MARGIN, behavior: 'instant'})
        pane.scrollLeft = anchor.fx * content.scrollWidth - pane.clientWidth / 2
        pane.scrollTop = anchor.fy * content.scrollHeight - pane.clientHeight / 2
        return
    }
    const box = content.getBoundingClientRect()
    pageScroller(sheetElement).scrollBy({top: box.top + anchor.fy * box.height - anchor.y, behavior: 'instant'})
}

/**
 * onSelect(id or null): what is selected changed (side by side the plan shows it too).
 * pageIndex = the eendraadschema page that is shown. focus = {id} of an element to select and scroll to (e.g. from a check message),
 * onFocused() is called once it is handled. onFooter(field) opens the Kaderinfo.
 */
// keyboard: false while the plan next to it (App: side by side) has the keyboard; Delete then does nothing here. compact: half a screen, no room
// for a column at the right. onGoTo(pageIndex, id): shows and selects an element, also of another page
export default function OneWireDiagram({project, setProject, pageIndex, focus, onFocused, onFooter, onGoTo, keyboard = true, compact = false, mobileEdit = false, onSelect}) {
    const {t} = useTranslation()
    const narrow = useNarrowScreen()
    const [mobileSheet, setMobileSheet] = useState(null)
    useEffect(() => {
        if (!narrow || !mobileEdit) setMobileSheet(null)
    }, [narrow, mobileEdit])
    const page = project.een[pageIndex],
        tree = page.tree,
        // symbols only meant for the bedradingsschema (contacts, furniture, ...) are not offered here
        symbolTypes = allTypes(project).filter(inOneWire),
        [selectedId, setSelectedId] = useState(null),
        [free, setFree] = useState(false),
        [search, setSearch] = useState(''),
        [zoom, setZoom] = useState(1),
        // the sheet a zoom was asked on and the point of it that was in view, so it stays in view after the zoom (see keepZoomAnchor)
        zoomAnchor = useRef(null),
        [folded, setFolded] = useState(() => new Set()),
        // drag & drop from the palette: the symbol type that is being dragged and where it would land ({id, mode, zone, sheetNumber})
        [draggedType, setDraggedType] = useState(null),
        [dropTarget, setDropTarget] = useState(null),
        drawing = useRef(null),
        sidePanel = useRef(null),
        rightPanel = useRef(null),
        roomBeside = !useNarrowScreen(BESIDE_WIDTH) && !compact,
        [rightOpen, setRightOpen] = useState(() => readSetting(RIGHT_KEY) !== '0'),
        besides = roomBeside && rightOpen,
        // an element added with a click in the palette: the drawing scrolls to it (it may land on another sheet, e.g. the end of a long bus)
        [revealId, setRevealId] = useState(null)
    // a focus (e.g. the message of a check): select the element and scroll the drawing to it (when it is drawn on this sheet), then report it as handled
    useEffect(() => {
        if (!focus) return
        setSelectedId(focus.id)
        const findDrawn = () => drawing.current?.querySelector(`[data-nid="${String(focus.id).replace(/["\\]/g, '\\$&')}"]`)
        if (findDrawn()) {
            // wait until the selection has changed the layout, otherwise the scroll target moves while scrolling
            // (no cleanup: onFocused() resets the focus at once, which would cancel this timer)
            setTimeout(() => centerInView(findDrawn()), 50)
        }
        onFocused?.()
    }, [focus])
    useEffect(() => {
        if (revealId == null) return
        const drawn = drawing.current?.querySelector(`[data-nid="${String(revealId).replace(/["\\]/g, '\\$&')}"]`)
        if (drawn) setTimeout(() => centerInView(drawn), 50)
        setRevealId(null)
    }, [revealId, project])
    const unfold = (ids) =>
        setFolded((current) => (ids.some((id) => current.has(id)) ? new Set([...current].filter((id) => !ids.includes(id))) : current))
    const toggleFold = (id) =>
        setFolded((current) => {
            const next = new Set(current)
            next.has(id) ? next.delete(id) : next.add(id)
            return next
        })
    // a selected element (e.g. clicked in the drawing) is never hidden inside a folded level
    useEffect(() => {
        if (selectedId) unfold(ancestorIdsOf(tree, selectedId) || [])
    }, [selectedId])
    useSelectionReport(selectedId, onSelect)
    const setTree = (newTree) => setProject({...project, een: project.een.map((existing, index) => (index === pageIndex ? {...existing, tree: newTree} : existing))}),
        selected = selectedId && findNode(tree, selectedId)
    // zoom asked on a sheet: remember which part of that sheet is in view, the layout effect below brings it back after the new size is drawn
    const zoomOn = (sheetNumber, level) => {
        zoomAnchor.current = {sheetNumber, ...zoomAnchorOf(document.getElementById(`eds-sheet-${sheetNumber}`))}
        setZoom(level)
    }
    useLayoutEffect(() => {
        const anchor = zoomAnchor.current
        zoomAnchor.current = null
        if (anchor) keepZoomAnchor(document.getElementById(`eds-sheet-${anchor.sheetNumber}`), anchor, zoom)
    }, [zoom])
    const removeSelected = () => {
        if (!selected) return
        setTree(removeNode(tree, selected.id))
        setSelectedId(null)
    }
    useEffect(() => {
        const onKeyDown = (event) => {
            if (!keyboard || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName) || !selected) return
            if (event.key === 'Delete' || event.key === 'Backspace') {
                event.preventDefault()
                removeSelected()
            }
            // the arrows move the selected element a place earlier or later among its neighbours, as its Eerder and Later buttons: the
            // circuits of a board run to the right, the elements of a circuit upwards (1 at the bottom), so ← and ↓ go earlier, → and ↑ later
            const offset = {ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1}[event.key]
            if (offset && !event.ctrlKey && !event.metaKey && !event.altKey) {
                event.preventDefault()
                setTree(moveNode(tree, selected.id, offset))
            }
        }
        addEventListener('keydown', onKeyDown)
        return () => removeEventListener('keydown', onKeyDown)
    })
    const allNodes = flatten(tree),
        // a new circuit gets a letter that no page uses
        allTrees = project.een.flatMap((existing) => existing.tree)
    const typeOfKey = (key) => typeOf(project, key)
    // where a symbol from the palette goes: under the selected element when it fits there, else under the last element it may hang under
    const parentFor = (symbolType) => {
        if (selected && (free || symbolType.parents.includes(selected.type)) && !(symbolType.k === 'kring' && selected.type === 'kring')) return selected
        for (const parentType of symbolType.parents) {
            const candidates = allNodes.filter((node) => node.type === parentType)
            if (candidates.length) return candidates.at(-1)
        }
        return null
    }
    // a new element of the given symbol type (a circuit gets the next free letter, a distribution part its default properties; the text of any
    // other element starts empty)
    const newNodeOf = (symbolType) => {
        const node = {id: newId(), type: symbolType.k, label: symbolType.k === 'kring' ? nextCircuitLetter(allTrees) : '', info: '', children: []},
            properties = defaultProperties(symbolType.k)
        if (properties) {
            node.p = {...properties}
            if (symbolType.k === 'kring') node.info = circuitInfo(node.p)
        }
        return node
    }
    // a click in the palette
    const addFromPalette = (clickedType) => {
        // a verdeelbord while a circuit is selected: the board that circuit feeds, a sub board under it (as when it is dropped on the circuit)
        const symbolType = clickedType.k === 'bord' && selected && CIRCUIT_TYPES.includes(selected.type) ? typeOfKey('subbord') : clickedType
        let node = newNodeOf(symbolType)
        if (!symbolType.parents.length) return setTree([...tree, node])
        // a circuit while an element of a circuit is selected: the next circuit, right after that one (on the same board)
        const selectedCircuit = selected && symbolType.k === 'kring' ? drawnCircuitOf(tree, selected.id) : null,
            circuitParent = selectedCircuit && parentOf(tree, selectedCircuit.id)
        if (circuitParent && symbolType.parents.includes(circuitParent.type)) {
            setTree(addSibling(tree, selectedCircuit.id, node))
            setSelectedId(node.id)
            return setRevealId(node.id)
        }
        const parent = parentFor(symbolType)
        // a differentieel on a board would group circuits and is not drawn while it has none: like a drop, it makes a circuit protected by a
        // differentieel instead (under a circuit it stays a differentieel, drawn on the line)
        if (symbolType.k === 'diff' && BOARD_TYPES.includes(parent?.type)) node = newDroppedNode(symbolType)
        if (!parent) {
            if (free && !selected) return setTree([...tree, node])
            return alert(
                selected
                    ? t('oneWire.onlyUnder', {name: symbolName(symbolType), parents: symbolType.parents.map((key) => symbolName(typeOfKey(key))).join(', ')})
                    : t('oneWire.selectParentFirst'),
            )
        }
        setTree(replaceNode(tree, parent.id, (target) => [{...target, children: [...target.children, node]}]))
        unfold([parent.id])
        if (DISTRIBUTION_TYPES.includes(symbolType.k) || node.type === 'kring') setSelectedId(node.id)
        setRevealId(node.id)
    }
    // dropped from the palette: a differentieel makes a new circuit (a kring) that is protected by a differentieel, just like an automaat makes a circuit
    const newDroppedNode = (symbolType) => {
        if (symbolType.k !== 'diff') return newNodeOf(symbolType)
        const circuit = newNodeOf(typeOfKey('kring')),
            properties = {...circuit.p, bescherming: 'differentieel', amp: 25, curve: '', delta: 30, diffType: 'A', kortsl: ''}
        return {...circuit, p: properties, info: circuitInfo(properties)}
    }
    // insert a symbol type relative to the element `id` and select it
    const insertSymbol = (id, mode, symbolType) => {
        const node = newDroppedNode(symbolType)
        setTree(insertAt(tree, id, mode, node))
        unfold([id])
        setSelectedId(node.id)
    }
    // the buttons in Eigenschappen: insert an empty element (type 'leeg') before / after the selected one; its Type dropdown lists what fits there.
    // mode 'branch' = the next branch: a new element next to the selected one under the same parent (B1 -> B2), drawn above it
    const insertEmpty = (mode) => {
        if (!selected) return
        const node = {id: newId(), type: EMPTY_TYPE.k, label: '', info: '', children: []}
        setTree(mode === 'branch' ? addSibling(tree, selected.id, node) : insertAt(tree, selected.id, mode, node))
        unfold([selected.id])
        setSelectedId(node.id)
    }
    const updateSelected = (change) => setTree(updateNode(tree, selected.id, change))
    const setProperty = (key, value) =>
        updateSelected((node) => {
            const properties = {...(node.type === 'diff' ? differentialProperties(node) : node.p), [key]: value}
            return {...node, p: properties, ...(node.type === 'kring' ? {info: circuitInfo(properties)} : node.type === 'diff' ? {info: differentialText(properties, differentialNote(node))} : {})}
        })
    // change the type of the selected element; the name follows when it was still the default one
    const changeType = (key) =>
        updateSelected((node) => {
            // an empty element becomes a real one: it gets the default properties of a new element of that type (and, like a new element, an empty text)
            if (node.type === EMPTY_TYPE.k) {
                const properties = defaultProperties(key)
                return {
                    ...node,
                    type: key,
                    label: key === 'kring' ? nextCircuitLetter(allTrees) : '',
                    ...(properties ? {p: {...properties}, info: key === 'kring' ? circuitInfo(properties) : node.info} : {}),
                }
            }
            const oldName = symbolName(typeOfKey(node.type)),
                newName = symbolName(typeOfKey(key)),
                keepsDefaultName = node.label === oldName || (!node.label && key === 'kring')
            return {...node, type: key, label: keepsDefaultName ? newName : node.label}
        })
    // the types the selected element can become: same kind (not a distribution part) that fits under its parent
    const isEmpty = selected?.type === EMPTY_TYPE.k
    const swapTypes = (() => {
        if (!selected) return []
        // an empty element: everything that may hang under its parent (the "kan geplaatst worden na" list) and accepts what hangs under it
        if (isEmpty) return emptyChoices(typeOfKey, tree, symbolTypes, selected, free)
        if (DISTRIBUTION_TYPES.includes(selected.type)) return []
        const parent = parentOf(tree, selected.id)
        return symbolTypes.filter(
            (symbolType) =>
                symbolType.place &&
                !DISTRIBUTION_TYPES.includes(symbolType.k) &&
                (symbolType.k === selected.type || free || !parent || symbolType.parents.includes(parent.type)),
        )
    })()
    // can anything be inserted before / after the selected element? (the buttons in Eigenschappen)
    const canInsertBefore = !!selected && insertTypes(typeOfKey, tree, symbolTypes, selected, 'before', free).length > 0,
        canInsertAfter = !!selected && insertTypes(typeOfKey, tree, symbolTypes, selected, 'after', free).length > 0,
        canAddBranch = !!selected && siblingTypes(tree, symbolTypes, selected, free).length > 0
    const sheets = sheetPlan(project, true).filter((sheet) => sheet.kind === 'een' && sheet.page === page)

    // Drag & drop: any symbol can be dropped anywhere. It does not check whether the symbol "fits" there, it just does it and the user corrects
    // a mistake. Where it lands depends on what the pointer is over:
    // - a symbol inside a circuit: before it (left half) or after it (right half)
    // - the free area or the stem of a circuit: a circuit (kring, differentieel) comes next to it (left / right half), a smeltveiligheid in front
    //   of it, a part of the main line (teller, verdeelbord, ...) goes where it goes on the bus, anything else becomes its last branch
    // - the bus, the head (kWh meter, earth) or the space below the bus: a circuit becomes the last circuit, a part of the main line comes in
    //   front of the board, anything else hangs under the board
    // - anywhere else on the sheet (above the bus): the nearest circuit counts
    const dropTargetAt = (event) => {
        if (!draggedType) return null
        const key = draggedType.k,
            makesCircuit = key === 'kring' || key === 'diff',
            sheetElement = event.currentTarget,
            busId = sheets[0]?.board.bus?.id,
            onBus = () =>
                busId
                    ? {id: busId, mode: MAIN_LINE_TYPES.includes(key) ? 'before' : 'after', zone: 'bus'}
                    : tree.length
                      ? {id: tree.at(-1).id, mode: 'after', zone: 'bus'}
                      : {id: null, mode: 'root', zone: 'bus'},
            onCircuit = (circuit, hitArea, onIt = false) => {
                if (!makesCircuit) {
                    if (key === 'zekering') return {id: circuit.id, mode: 'before', zone: 'circuit'}
                    // a verdeelbord right on a circuit (its stem, letter or area): the board that circuit feeds, a sub board (on the bus or in
                    // the empty space it stays part of the main line)
                    if (key === 'bord' && onIt) return {id: circuit.id, mode: 'after', zone: 'circuit', as: 'subbord'}
                    return MAIN_LINE_TYPES.includes(key) || key === 'bord' ? onBus() : {id: circuit.id, mode: 'after', zone: 'circuit'}
                }
                const box = (hitArea || sheetElement?.querySelector?.(`[data-hit="${circuit.id}"]`))?.getBoundingClientRect()
                return {id: circuit.id, mode: box && event.clientX < box.left + box.width / 2 ? 'left' : 'right', zone: 'circuit'}
            }
        const element = event.target?.closest?.('[data-nid],[data-hit],[data-stem],[data-bus]'),
            id =
                element &&
                (element.getAttribute('data-bus') || element.getAttribute('data-nid') || element.getAttribute('data-hit') || element.getAttribute('data-stem')),
            target = id && findNode(tree, id)
        if (element?.hasAttribute('data-bus')) return onBus()
        if (!target) {
            // empty space: below the bus the bus counts, above it the circuit that is nearest sideways
            const busElement = sheetElement?.querySelector?.('[data-bus]')
            if (busElement && event.clientY > busElement.getBoundingClientRect().bottom) return onBus()
            let nearest = null
            sheetElement?.querySelectorAll?.('[data-hit]').forEach((hitArea) => {
                const box = hitArea.getBoundingClientRect(),
                    distance = event.clientX < box.left ? box.left - event.clientX : event.clientX > box.right ? event.clientX - box.right : 0,
                    circuit = findNode(tree, hitArea.getAttribute('data-hit'))
                // (the circuits on the rail of a differentieel count, not the differentieel that groups them)
                if (circuit && !isDiffGroup(circuit) && (!nearest || distance < nearest.distance)) nearest = {distance, circuit, hitArea}
            })
            return nearest ? onCircuit(nearest.circuit, nearest.hitArea) : onBus()
        }
        // a circuit (kring, differentieel) dropped on a sub board (its box, or the board drawn with its circuits): its last circuit, not next
        // to the circuit or differentieel that feeds the sub board, nor on the main line; the same on a differentieel that groups circuits (its
        // rail, stem or specs)
        if (makesCircuit && (BOX_TYPES.has(target.type) || isDiffGroup(target))) return {id: target.id, mode: 'after', zone: 'element'}
        const circuit = drawnCircuitOf(tree, target.id)
        if (!circuit) return onBus() // the head: the main line
        if (target.id === circuit.id) return onCircuit(circuit, element.hasAttribute('data-hit') ? element : null, true) // the circuit itself: its area, stem or letter
        if (makesCircuit) return onCircuit(circuit)
        const splitsInHalves = element.tagName.toLowerCase() !== 'text',
            box = element.getBoundingClientRect()
        return {id: target.id, mode: splitsInHalves && event.clientX < box.left + box.width / 2 ? 'before' : 'after', zone: 'element'}
    }
    const stopDrag = () => {
        setDraggedType(null)
        setDropTarget(null)
    }
    const onDragOver = (sheetNumber) => (event) => {
        if (!draggedType) return
        const target = dropTargetAt(event)
        if (!target) return dropTarget && setDropTarget(null)
        event.preventDefault()
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
        if (!dropTarget || dropTarget.id !== target.id || dropTarget.mode !== target.mode || dropTarget.as !== target.as || dropTarget.sheetNumber !== sheetNumber)
            setDropTarget({...target, sheetNumber})
    }
    const onDragLeave = (event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setDropTarget(null)
    }
    const onDrop = (event) => {
        const target = dropTargetAt(event)
        if (!target) return stopDrag()
        event.preventDefault()
        insertSymbol(target.id, target.mode, target.as ? typeOfKey(target.as) : draggedType)
        stopDrag()
    }
    // what the sheet would look like after the drop: the whole sheet is laid out again with the new element in it (drawn in blue)
    const dropPreview = (() => {
        if (!dropTarget || !draggedType) return null
        const ghost = {...newDroppedNode(dropTarget.as ? typeOfKey(dropTarget.as) : draggedType), id: GHOST_ID},
            previewProject = {
                ...project,
                een: project.een.map((existing, index) => (index === pageIndex ? {...existing, tree: insertAt(tree, dropTarget.id, dropTarget.mode, ghost)} : existing)),
            },
            previewSheets = sheetPlan(previewProject, true).filter((sheet) => sheet.kind === 'een' && sheet.page === previewProject.een[pageIndex]),
            ghostSheet = previewSheets.findIndex((sheet) =>
                sheet.board.circuits.slice(sheet.slice.from, sheet.slice.to).some((circuit) => circuit.items.some((item) => item.id === GHOST_ID)),
            )
        // drawn: the new element is part of the sheet (and drawn in blue); not drawn (e.g. a differentieel): the place where it goes is marked in blue instead
        return {
            sheetNumber: dropTarget.sheetNumber,
            drawn: ghostSheet >= 0,
            sheet: previewSheets[ghostSheet >= 0 ? ghostSheet : Math.min(dropTarget.sheetNumber - 1, previewSheets.length - 1)],
        }
    })()
    // the palette and Opbouw reach to the bottom of the window; Opbouw takes the room that is left and scrolls inside
    useFillHeight(sidePanel, 10, !narrow)
    useFillHeight(rightPanel, 10, !narrow && besides)
    // the elements that still have a question mark in their text or values, on all pages: the button walks through them
    const questions = openQuestions(project)
    const nextQuestion = () => {
        const here = questions.findIndex((question) => question.id === selectedId),
            onPage = questions.findIndex((question) => question.page >= pageIndex),
            next = questions[here >= 0 ? (here + 1) % questions.length : Math.max(0, onPage)]
        onGoTo?.(next.page, next.id)
    }
    const moveSelected = (move) => () => setTree(move(tree, selected.id))
    // a differentieel of 30 mA on the selected board, with a first circuit behind it (without one it would not be drawn)
    const addGroup = () => {
        const circuit = newNodeOf(typeOfKey('kring'))
        setTree(updateNode(tree, selected.id, (board) => ({...board, children: [...board.children, newGroup([circuit])]})))
        unfold([selected.id])
        setSelectedId(circuit.id)
        setRevealId(circuit.id)
    }
    // the Eigenschappen: in a column of their own at the right, or (little room, or that column folded away) between the palette and Opbouw
    const properties = selected && (
            <PropertiesPanel
                project={project}
                node={selected}
                swapTypes={swapTypes}
                canInsertBefore={canInsertBefore}
                canInsertAfter={canInsertAfter}
                canAddBranch={canAddBranch}
                onClose={() => setSelectedId(null)}
                onLabelChange={(label) => updateSelected((node) => ({...node, label}))}
                onTypeChange={changeType}
                onPropertyChange={setProperty}
                onInfoChange={(info) => updateSelected((node) => ({...node, info}))}
                onInsertEmpty={insertEmpty}
                onMoveEarlier={moveSelected((nodes, id) => moveNode(nodes, id, -1))}
                onMoveLater={moveSelected((nodes, id) => moveNode(nodes, id, 1))}
                onOutdent={moveSelected(outdentNode)}
                onIndent={moveSelected(indentNode)}
                onDuplicate={() => setTree(replaceNode(tree, selected.id, (node) => [node, ...withoutFeeds(withNewIds([node]))]))}
                onDelete={removeSelected}
                onRotate={(degrees) => setTree(rotateNode(tree, selected.id, degrees))}
            place={selected.type === 'kring' ? placeOfCircuit(tree, selected.id) : null}
            onMoveBehind={(target) => {
                const moved = moveBehind(tree, selected.id, target)
                setTree(moved)
                unfold(ancestorIdsOf(moved, selected.id) || [])
            }}
            onAddGroup={BOARD_TYPES.includes(selected.type) ? addGroup : undefined}
            />
    )
    const drawingPane = (
        <div className={draggedType ? 'main eds-dragging' : 'main'} ref={drawing}>
            {sheets.map((sheet) => (
                <div
                    key={sheet.number}
                    id={`eds-sheet-${sheet.number}`}
                    style={{position: 'relative', width: zoom < 1 ? `${zoom * 100}%` : '100%', marginBottom: 10}}
                    onDragOver={onDragOver(sheet.number)}
                    onDragLeave={onDragLeave}
                    onDrop={onDrop}
                >
                    <ZoomPane
                        zoom={zoom}
                        always
                        onZoom={(level) => zoomOn(sheet.number, level)}
                        style={zoom > 1 ? {maxHeight: `calc(100vh - ${2 * ZOOM_TOP_MARGIN}px)`} : undefined}
                    >
                        <div style={{width: `${Math.max(zoom, 1) * 100}%`, position: 'relative'}}>
                            <BoardSheet
                                project={project}
                                page={sheet.page}
                                board={sheet.board}
                                slice={sheet.slice}
                                number={sheet.number}
                                total={sheet.total}
                                selected={selectedId}
                                onSelect={setSelectedId}
                                onFooter={onFooter}
                                onDelete={removeSelected}
                                sheetId={`eds-sheet-${sheet.number}-drawing`}
                            />
                            {/* drop preview: the sheet as it would look after the drop, laid over the real one (which keeps receiving the drag events) */}
                            {dropPreview && dropPreview.sheetNumber === sheet.number && dropPreview.sheet && (
                                <div id="eds-drop-preview" style={{position: 'absolute', inset: 0, background: '#fff', pointerEvents: 'none', zIndex: 2}}>
                                    <BoardSheet
                                        project={project}
                                        page={dropPreview.sheet.page}
                                        board={dropPreview.sheet.board}
                                        slice={dropPreview.sheet.slice}
                                        number={sheet.number}
                                        total={sheet.total}
                                        ghost={GHOST_ID}
                                        selected={!dropPreview.drawn && dropTarget.zone !== 'bus' ? dropTarget.id : null}
                                        busHighlighted={!dropPreview.drawn && dropTarget.zone === 'bus'}
                                        onFooter={onFooter}
                                    />
                                </div>
                            )}
                        </div>
                    </ZoomPane>
                    <ZoomControls
                        zoom={zoom}
                        setZoom={(level) => zoomOn(sheet.number, level)}
                        idPrefix={`eds-zoom-${sheet.number}`}
                        className="ui zoomctl inset"
                    />
                </div>
            ))}
        </div>
    )
    if (narrow) {
        return (
            <div className={'row mobile-schema' + (mobileEdit ? ' mobile-editing' : ' mobile-viewing')}>
                {drawingPane}
                {mobileEdit && (
                    <div id="eds-mobile-dock" className="ui mobile-dock" role="toolbar" aria-label={t('editorUi.editMode')}>
                        <button
                            id="eds-mobile-palette"
                            type="button"
                            className={'mobile-dock-btn' + (mobileSheet === 'palette' ? ' on' : '')}
                            aria-expanded={mobileSheet === 'palette'}
                            onClick={() => setMobileSheet((open) => (open === 'palette' ? null : 'palette'))}
                        >
                            <Icon name="add" size={18} />
                            <span>{t('editorUi.openPalette')}</span>
                        </button>
                        <button
                            id="eds-mobile-tree"
                            type="button"
                            className={'mobile-dock-btn' + (mobileSheet === 'tree' ? ' on' : '')}
                            aria-expanded={mobileSheet === 'tree'}
                            onClick={() => setMobileSheet((open) => (open === 'tree' ? null : 'tree'))}
                        >
                            <Icon name="list" size={18} />
                            <span>{t('editorUi.openStructure')}</span>
                        </button>
                    </div>
                )}
                {mobileSheet === 'palette' && (
                    <BottomDrawer id="eds-palette-drawer" title={t('editorUi.openPalette')} closeId="eds-palette-close" onClose={() => setMobileSheet(null)}>
                        <div className="pal drawer-pal" data-tour="eds-palette" id="eds-palette">
                            <SymbolPalette
                                symbolTypes={symbolTypes}
                                search={search}
                                onSearch={setSearch}
                                free={free}
                                onFreeChange={setFree}
                                onAdd={(symbolType) => {
                                    addFromPalette(symbolType)
                                    if (DISTRIBUTION_TYPES.includes(symbolType.k) || symbolType.k === 'kring') setMobileSheet(null)
                                }}
                                onDragStart={setDraggedType}
                                onDragEnd={stopDrag}
                            />
                        </div>
                    </BottomDrawer>
                )}
                {mobileSheet === 'tree' && (
                    <BottomDrawer id="eds-tree-drawer" title={t('editorUi.openStructure')} closeId="eds-tree-close" onClose={() => setMobileSheet(null)}>
                        <div className="pal drawer-pal">
                            {questions.length > 0 && onGoTo && (
                                <div className="treehead" style={{marginBottom: 6}}>
                                    <span />
                                    <button
                                        id="eds-next-question"
                                        type="button"
                                        title={t('oneWire.nextQuestionTitle')}
                                        onClick={() => {
                                            nextQuestion()
                                            setMobileSheet(null)
                                        }}
                                    >
                                        {t('oneWire.nextQuestion', {count: questions.length})}
                                    </button>
                                </div>
                            )}
                            <StructureTree
                                project={project}
                                tree={tree}
                                selectedId={selectedId}
                                onSelect={(id) => {
                                    setSelectedId(id)
                                    setMobileSheet(null)
                                }}
                                folded={folded}
                                onToggleFold={toggleFold}
                            />
                        </div>
                    </BottomDrawer>
                )}
                {selected && !mobileSheet && (
                    <BottomDrawer id="eds-props-drawer" backdrop={false} onClose={() => setSelectedId(null)}>
                        {properties}
                    </BottomDrawer>
                )}
            </div>
        )
    }
    return (
        <div className="row">
            <div className="side ui pal sticky-side fill" data-tour="eds-palette" id="eds-palette" ref={sidePanel}>
                <SymbolPalette
                    symbolTypes={symbolTypes}
                    search={search}
                    onSearch={setSearch}
                    free={free}
                    onFreeChange={setFree}
                    onAdd={addFromPalette}
                    onDragStart={setDraggedType}
                    onDragEnd={stopDrag}
                />
                {!besides && properties}
                <br />
                <div className="treehead">
                    <b id="eds-tree-title">{t('oneWire.structure')}</b>
                    {questions.length > 0 && onGoTo && (
                        <button id="eds-next-question" type="button" title={t('oneWire.nextQuestionTitle')} onClick={nextQuestion}>
                            {t('oneWire.nextQuestion', {count: questions.length})}
                        </button>
                    )}
                </div>
                <StructureTree
                    project={project}
                    tree={tree}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    folded={folded}
                    onToggleFold={toggleFold}
                />
            </div>
            {drawingPane}
            {roomBeside && (
                <div id="eds-right" className={'rightpanel ui' + (besides ? '' : ' closed')}>
                    <button
                        id="eds-right-toggle"
                        className="paneltoggle"
                        aria-label={t(besides ? 'oneWire.rightClose' : 'oneWire.rightOpen')}
                        title={t(besides ? 'oneWire.rightClose' : 'oneWire.rightOpen')}
                        aria-expanded={besides}
                        onClick={() => {
                            setRightOpen(!rightOpen)
                            writeSetting(RIGHT_KEY, rightOpen ? '0' : '1')
                        }}
                    >
                        {besides ? '>' : '<'}
                    </button>
                    {besides && (
                        <div className="side sticky-side fill" ref={rightPanel}>
                            {properties || (
                                <p id="eds-right-hint" className="righthint">
                                    {t('oneWire.rightHint')}
                                </p>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    )
}
