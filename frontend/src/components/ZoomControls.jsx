// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
import {useTranslation} from '../i18n/I18nProvider.jsx'

export const ZOOM_LEVELS = [0.5, 0.75, 1, 1.5, 2, 3, 4]
/** How far a pinch, or zooming in on a room, can go: further than the buttons. */
export const ZOOM_RANGE = {min: ZOOM_LEVELS[0], max: 8}

/** − 100% + buttons; `idPrefix` makes their ids unique on the page (e.g. 'eds-zoom-1' -> eds-zoom-1-out, -reset, -in). */
export default function ZoomControls({zoom, setZoom, idPrefix, className = 'ui zoomctl', children}) {
    const {t} = useTranslation()
    // after a pinch the zoom lies between two levels: the buttons go to the next one
    const lower = ZOOM_LEVELS.findLast((level) => level < zoom - 0.005) ?? ZOOM_LEVELS[0],
        higher = ZOOM_LEVELS.find((level) => level > zoom + 0.005) ?? ZOOM_LEVELS.at(-1)
    return (
        <div className={className}>
            {children}
            <button
                id={idPrefix + '-out'}
                title={t('zoom.out')}
                disabled={zoom <= ZOOM_LEVELS[0]}
                onClick={() => setZoom(lower)}
            >
                −
            </button>
            <button id={idPrefix + '-reset'} title={t('zoom.reset')} onClick={() => setZoom(1)}>
                {Math.round(zoom * 100)}%
            </button>
            <button
                id={idPrefix + '-in'}
                title={t('zoom.in')}
                disabled={zoom >= ZOOM_LEVELS.at(-1)}
                onClick={() => setZoom(higher)}
            >
                +
            </button>
        </div>
    )
}
