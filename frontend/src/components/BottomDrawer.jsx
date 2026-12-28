// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// A bottom sheet drawer for narrow screens: slides up above the bottom navigation bar, closes via swipe on its handle, the close button,
// Escape, or tapping the backdrop (when modal).
import {useEffect, useRef} from 'react'
import {useTranslation} from '../i18n/I18nProvider.jsx'
import Icon from './Icon.jsx'

const SWIPE_CLOSE_PX = 48

/**
 * id: DOM id of the drawer element; title: optional header title (when omitted, only the drag handle is shown above the content, e.g. for
 * PropertiesBox which has its own header and close button); backdrop: dim the page behind and close on outside click; onClose: dismisses.
 */
export default function BottomDrawer({id, title, closeId, closeLabel, backdrop = true, onClose, className = '', children}) {
    const {t} = useTranslation(),
        dragStart = useRef(null),
        dismissLabel = closeLabel || t('editorUi.closeDrawer')
    useEffect(() => {
        const onKeyDown = (event) => {
            if (event.key !== 'Escape') return
            event.stopPropagation()
            onClose?.()
        }
        addEventListener('keydown', onKeyDown)
        return () => removeEventListener('keydown', onKeyDown)
    }, [onClose])
    const onHandleDown = (event) => {
        dragStart.current = {y: event.clientY, moved: false}
        event.currentTarget.setPointerCapture?.(event.pointerId)
    }
    const onHandleMove = (event) => {
        if (!dragStart.current) return
        if (Math.abs(event.clientY - dragStart.current.y) > 8) dragStart.current.moved = true
    }
    const onHandleUp = (event) => {
        const start = dragStart.current
        dragStart.current = null
        if (!start) return
        if (event.clientY - start.y >= SWIPE_CLOSE_PX || !start.moved) onClose?.()
    }
    return (
        <>
            {backdrop && <div className="drawer-backdrop" aria-hidden="true" onClick={onClose} />}
            <div
                id={id}
                role="region"
                aria-label={title || dismissLabel}
                className={'ui bottom-drawer' + (backdrop ? ' modal' : '') + (className ? ' ' + className : '')}
            >
                <div
                    className="drawer-handle"
                    role="button"
                    tabIndex={0}
                    aria-label={dismissLabel}
                    title={dismissLabel}
                    onPointerDown={onHandleDown}
                    onPointerMove={onHandleMove}
                    onPointerUp={onHandleUp}
                    onPointerCancel={() => (dragStart.current = null)}
                    onKeyDown={(event) => (event.key === 'Enter' || event.key === ' ') && (event.preventDefault(), onClose?.())}
                >
                    <span className="drawer-pill" aria-hidden="true" />
                </div>
                {title && (
                    <div className="drawer-head">
                        <b>{title}</b>
                        <button
                            id={closeId}
                            type="button"
                            className="drawer-close"
                            title={dismissLabel}
                            aria-label={dismissLabel}
                            onClick={onClose}
                        >
                            <Icon name="close" />
                        </button>
                    </div>
                )}
                <div className="drawer-body">{children}</div>
            </div>
        </>
    )
}
