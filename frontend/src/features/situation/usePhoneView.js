// SPDX-License-Identifier: AGPL-3.0-only
// Looking at a plan on a phone: a whole plan as wide as the screen is too small to read. It opens as high as the room there is (swipe to see the
// rest), and where a circuit stands out, on that circuit.
import {useLayoutEffect, useRef} from 'react'
import {ZOOM_LEVELS} from '../../components/ZoomControls.jsx'
import {SHEET_SIZES} from '../../model/planPaper.js'
import {cropAround} from '../circuits/parts.jsx'

const {width: WIDTH, height: HEIGHT} = SHEET_SIZES.a4
// what is under the drawing on a phone: the bar with the places
const BELOW = 76,
    TABLET = 600

/** The zoom level and the middle ({x, y} in sheet mm) to show these places in a window of `width` x `height` px; all of the sheet without places. */
export const phoneView = (places, width, height) => {
    // a tablet is wide enough for a whole plan
    if (width >= TABLET && !places.length) return {zoom: 1, middle: {x: WIDTH / 2, y: HEIGHT / 2}}
    const ratio = width / Math.max(height, 1),
        crop = places.length ? cropAround(places, ratio) : {x: 0, y: 0, width: Math.min(WIDTH, HEIGHT * ratio), height: Math.min(HEIGHT, WIDTH / ratio)},
        wanted = WIDTH / crop.width
    return {
        zoom: ZOOM_LEVELS.filter((level) => level >= 1 && level <= wanted + 0.05).at(-1) || 1,
        middle: {x: crop.x + crop.width / 2, y: crop.y + crop.height / 2},
    }
}

/** on: a phone, not editing; svgRef: the drawing; places: [{x, y}] of the circuit that stands out; circuit: which one. */
export function usePhoneView({on, svgRef, places, circuit, zoom, setZoom}) {
    // what to show once the drawing has this zoom: {x, y, zoom}
    const wanted = useRef(null)
    useLayoutEffect(() => {
        const pane = svgRef.current?.closest('.zoomscroll')
        if (!on || !pane) return
        const box = pane.getBoundingClientRect(),
            view = phoneView(places, pane.clientWidth || innerWidth, innerHeight - Math.max(0, box.top) - BELOW)
        wanted.current = {...view.middle, zoom: view.zoom}
        if (view.zoom !== zoom) setZoom(view.zoom)
        // only when another circuit stands out, or the phone goes back to looking: not when the user zooms
    }, [on, circuit])
    useLayoutEffect(() => {
        const pane = svgRef.current?.closest('.zoomscroll')
        if (!on || !pane || wanted.current?.zoom !== zoom) return
        const {x, y} = wanted.current
        wanted.current = null
        pane.scrollLeft = (x / WIDTH) * pane.scrollWidth - pane.clientWidth / 2
        pane.scrollTop = (y / HEIGHT) * pane.scrollHeight - pane.clientHeight / 2
    }, [on, circuit, zoom])
}
