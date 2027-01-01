// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect, useImperativeHandle, useLayoutEffect, useRef} from 'react'
import {ZOOM_RANGE} from './ZoomControls.jsx'

const FORM_ELEMENTS = /INPUT|TEXTAREA|SELECT|BUTTON/
// a pointer that moves less than this (px) is a click, not a drag
const DRAG_THRESHOLD = 4
// a zoomed drawing is at most this part of the window high and scrolls inside
const PANE_HEIGHT = 0.82
// after the last turn of the wheel (or move of two fingers on a trackpad) the zoom is kept
const WHEEL_REST_MS = 160
const clampZoom = (zoom) => Math.max(ZOOM_RANGE.min, Math.min(ZOOM_RANGE.max, zoom))
const roundZoom = (zoom) => Math.round(zoom * 100) / 100

/**
 * Scroll container that can also be panned by dragging.
 * alwaysPan: plain left-drag pans (use where the content has no drag interactions).
 * otherwise: pan with the middle mouse button or Space + left-drag, so drawing tools keep working.
 * rightPan: also pan while holding the right mouse button (a plain right click still reaches the content).
 * On a touch screen (a tablet) one finger is for the drawing tools; two fingers pan, and pinch zooms smoothly when `onZoom` (the setter of
 * the zoom) is given, keeping the point between the fingers in its place; on a computer Ctrl + wheel (a pinch on a trackpad) does. While
 * the fingers move only the width of the content changes; the zoom is set when they are lifted, so a full drawing keeps up.
 * api = a ref that gets {zoomTo(zoom): zoom around the middle of what is in view, showBox({x0, y0, x1, y1}): zoom so that this part (fractions
 * of the content) fills the pane; `covered` = the pixels at its left that lie under something, the tools}.
 */
export default function ZoomPane({zoom, always: alwaysPan = false, rightPan = false, onZoom, api, style, children}) {
    const container = useRef(null),
        // the fingers on the pane (pointerId -> position) and the two-finger gesture they make
        touches = useRef(new Map()),
        gesture = useRef(null),
        // where the zoom of a pinch has to keep its point: {x, y} as a fraction of the content, {left, top} in the pane (without them: the
        // point comes in the middle of the pane)
        anchor = useRef(null),
        // the zoom on the screen while two fingers or the wheel change it
        live = useRef(null),
        wheelTimer = useRef(null),
        latest = useRef({zoom, onZoom}),
        drag = useRef(null),
        spaceHeld = useRef(false),
        swallowClick = useRef(false),
        suppressContextMenu = useRef(false),
        canPan = zoom > 1
    latest.current = {zoom, onZoom}
    const placeAnchor = (element, point) => {
        element.scrollLeft = point.x * element.scrollWidth - (point.left ?? element.clientWidth / 2)
        element.scrollTop = point.y * element.scrollHeight - (point.top ?? element.clientHeight / 2)
    }
    // zoom without drawing anew: the content gets its width, the point (client x, y) stays where it is
    const zoomLive = (wanted, at) => {
        const element = container.current,
            content = element?.firstElementChild
        if (!content) return
        const next = clampZoom(wanted),
            box = element.getBoundingClientRect(),
            point = {
                x: (element.scrollLeft + at.x - box.left) / (element.scrollWidth || 1),
                y: (element.scrollTop + at.y - box.top) / (element.scrollHeight || 1),
                left: at.x - box.left,
                top: at.y - box.top,
            }
        live.current = next
        content.style.width = next * 100 + '%'
        element.style.maxHeight = next > 1 ? PANE_HEIGHT * 100 + 'vh' : 'none'
        placeAnchor(element, point)
        anchor.current = point
    }
    // the fingers are lifted, the wheel rests: the zoom on the screen becomes the zoom
    const keepLive = () => {
        if (live.current == null) return
        const next = roundZoom(live.current),
            {zoom: before, onZoom: setZoom} = latest.current,
            content = container.current?.firstElementChild
        live.current = null
        if (content) content.style.width = next * 100 + '%'
        if (next !== before) setZoom?.(next)
        else anchor.current = null
    }
    useImperativeHandle(api, () => ({
        zoomTo: (next) => {
            const element = container.current
            if (element) {
                // the middle of the part of the pane that is on the screen
                const box = element.getBoundingClientRect(),
                    top = Math.max(0, -box.top),
                    bottom = Math.min(box.height, innerHeight - box.top)
                anchor.current = {
                    x: (element.scrollLeft + element.clientWidth / 2) / (element.scrollWidth || 1),
                    y: (element.scrollTop + (top + Math.max(top, bottom)) / 2) / (element.scrollHeight || 1),
                }
            }
            latest.current.onZoom?.(next)
        },
        showBox: ({x0, y0, x1, y1}, covered = 0) => {
            const element = container.current,
                content = element?.firstElementChild,
                width = element?.clientWidth || 1,
                free = Math.max(0.5, 1 - covered / width),
                // the height of the content at 100%
                full = content?.offsetHeight ? content.offsetHeight / latest.current.zoom : width,
                next = roundZoom(clampZoom(Math.min(free / Math.max(x1 - x0, 0.01), (innerHeight * PANE_HEIGHT) / full / Math.max(y1 - y0, 0.01)) * 0.94)),
                // in the middle of what is left beside the tools
                point = {x: (x0 + x1) / 2 - (1 - free) / 2 / next, y: (y0 + y1) / 2}
            if (next === latest.current.zoom) return element && placeAnchor(element, point)
            anchor.current = point
            latest.current.onZoom?.(next)
        },
    }))
    // Ctrl + wheel; not passive, or the browser zooms the whole page
    useEffect(() => {
        const element = container.current
        const onWheel = (event) => {
            if (!event.ctrlKey || !latest.current.onZoom) return
            event.preventDefault()
            zoomLive((live.current ?? latest.current.zoom) * Math.exp(-Math.max(-50, Math.min(50, event.deltaY)) * 0.01), {x: event.clientX, y: event.clientY})
            clearTimeout(wheelTimer.current)
            wheelTimer.current = setTimeout(keepLive, WHEEL_REST_MS)
        }
        element.addEventListener('wheel', onWheel, {passive: false})
        return () => {
            element.removeEventListener('wheel', onWheel)
            clearTimeout(wheelTimer.current)
        }
    }, [])
    // two fingers: pan, and pinch to zoom. Listened to on the window before anything else (capture), so while two fingers are down the
    // drawing does not get their moves (no wall, no dragged symbol, no selection box), nor the click when they are lifted
    useEffect(() => {
        const middle = () => {
            const [a, b] = [...touches.current.values()]
            return {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y)}
        }
        const onDown = (event) => {
            const element = container.current
            if (event.pointerType !== 'touch' || !element?.contains(event.target)) return
            touches.current.set(event.pointerId, {x: event.clientX, y: event.clientY})
            if (touches.current.size !== 2) return
            event.stopPropagation()
            const at = middle()
            gesture.current = {start: at, scrollLeft: element.scrollLeft, scrollTop: element.scrollTop, zoom: latest.current.zoom}
            swallowClick.current = true
        }
        const onMove = (event) => {
            if (!touches.current.has(event.pointerId)) return
            touches.current.set(event.pointerId, {x: event.clientX, y: event.clientY})
            const current = gesture.current,
                element = container.current
            if (!current || touches.current.size < 2 || !element) return
            event.stopPropagation()
            const at = middle()
            element.scrollLeft = current.scrollLeft - (at.x - current.start.x)
            element.scrollTop = current.scrollTop - (at.y - current.start.y)
            if (!latest.current.onZoom || !current.start.distance) return
            // as far as the fingers spread since they came down; a small tremble while panning is not a pinch
            const spread = at.distance / current.start.distance
            if (live.current == null && Math.abs(spread - 1) < 0.06) return
            zoomLive(current.zoom * spread, at)
            // the pan goes on from here
            current.start = {...current.start, x: at.x, y: at.y}
            current.scrollLeft = element.scrollLeft
            current.scrollTop = element.scrollTop
        }
        const onUp = (event) => {
            if (!touches.current.delete(event.pointerId)) return
            if (gesture.current && touches.current.size < 2) {
                gesture.current = null
                keepLive()
                // the click of the finger that is lifted last must not reach the drawing either
                setTimeout(() => (swallowClick.current = false), 350)
            }
        }
        addEventListener('pointerdown', onDown, true)
        addEventListener('pointermove', onMove, true)
        addEventListener('pointerup', onUp, true)
        addEventListener('pointercancel', onUp, true)
        return () => {
            removeEventListener('pointerdown', onDown, true)
            removeEventListener('pointermove', onMove, true)
            removeEventListener('pointerup', onUp, true)
            removeEventListener('pointercancel', onUp, true)
        }
    }, [])
    // after a pinch changed the zoom: the point between the fingers stays where it was, and the pan goes on from there
    useLayoutEffect(() => {
        const element = container.current,
            point = anchor.current
        if (!element || !point) return
        anchor.current = null
        placeAnchor(element, point)
        // zoomed in on something: the whole pane on the screen
        if (point.left == null && zoom > 1) element.scrollIntoView?.({block: 'nearest', behavior: 'instant'})
    }, [zoom])
    useEffect(() => {
        const onKeyDown = (event) => {
            if (event.code === 'Space' && !FORM_ELEMENTS.test(event.target.tagName ?? '')) spaceHeld.current = true
        }
        const onKeyUp = (event) => {
            if (event.code === 'Space') spaceHeld.current = false
        }
        addEventListener('keydown', onKeyDown)
        addEventListener('keyup', onKeyUp)
        return () => {
            removeEventListener('keydown', onKeyDown)
            removeEventListener('keyup', onKeyUp)
        }
    }, [])
    const onPointerDown = (event) => {
        const element = container.current
        if (!canPan || !element || FORM_ELEMENTS.test(event.target.tagName ?? '')) return
        const middleButton = event.button === 1,
            rightButton = event.button === 2 && rightPan,
            leftButton = event.button === 0 && (alwaysPan || spaceHeld.current)
        if (!middleButton && !rightButton && !leftButton) return
        if (!alwaysPan || middleButton || rightButton) {
            event.preventDefault()
            event.stopPropagation() // keep drawing tools from starting
        }
        drag.current = {x: event.clientX, y: event.clientY, scrollLeft: element.scrollLeft, scrollTop: element.scrollTop, moved: false}
        const onMove = (moveEvent) => {
            const current = drag.current
            if (!current) return
            const dx = moveEvent.clientX - current.x,
                dy = moveEvent.clientY - current.y
            if (!current.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
            current.moved = true
            element.style.cursor = 'grabbing'
            element.style.userSelect = 'none'
            element.scrollLeft = current.scrollLeft - dx
            element.scrollTop = current.scrollTop - dy
        }
        const onUp = () => {
            removeEventListener('pointermove', onMove)
            removeEventListener('pointerup', onUp)
            removeEventListener('pointercancel', onUp)
            if (drag.current?.moved) {
                swallowClick.current = true // a drag must not count as a click underneath
                setTimeout(() => (swallowClick.current = false), 0)
                suppressContextMenu.current = true // ...nor open/handle a context menu when the right button is released
                setTimeout(() => (suppressContextMenu.current = false), 100)
            }
            drag.current = null
            element.style.cursor = alwaysPan ? 'grab' : ''
            element.style.userSelect = ''
        }
        addEventListener('pointermove', onMove)
        addEventListener('pointerup', onUp)
        addEventListener('pointercancel', onUp)
    }
    return (
        <div
            ref={container}
            className="zoomscroll"
            style={{overflow: 'auto', maxHeight: canPan ? PANE_HEIGHT * 100 + 'vh' : 'none', ...(alwaysPan && canPan ? {cursor: 'grab'} : null), ...style}}
            onPointerDownCapture={onPointerDown}
            onClickCapture={(event) => {
                if (swallowClick.current) event.stopPropagation()
            }}
            onContextMenuCapture={(event) => {
                if (rightPan && (suppressContextMenu.current || drag.current?.moved)) {
                    event.preventDefault()
                    event.stopPropagation()
                }
            }}
            onAuxClick={(event) => event.preventDefault()}
        >
            {children}
        </div>
    )
}
