// SPDX-License-Identifier: AGPL-3.0-only
// A window over the page: in the middle of a wide screen (or a column at its right side, `side`), a sheet that comes from the bottom on a phone.
// A click beside it, the cross and Escape close it (onClose; without it there is no way out but its own buttons).
import {useEffect, useId, useRef} from 'react'
import {useTranslation} from '../i18n/I18nProvider.jsx'
import Icon from './Icon.jsx'

export default function Overlay({id, title, onClose, side = false, footer, children}) {
    const {t} = useTranslation(),
        heading = useId(),
        panel = useRef(null),
        pressed = useRef(false),
        close = useRef(onClose)
    close.current = onClose
    useEffect(() => {
        const before = document.activeElement
        panel.current?.focus({preventScroll: true})
        const onKey = (event) => {
            if (event.key === 'Escape' && close.current) {
                event.stopPropagation()
                close.current()
            }
            // the keyboard stays in the window
            if (event.key !== 'Tab') return
            const stops = [...(panel.current?.querySelectorAll('a[href], button:not(:disabled), input:not(:disabled), select, textarea, summary, [tabindex="0"]') || [])].filter((element) => element.offsetParent !== null)
            if (!stops.length) return
            const edge = event.shiftKey ? stops[0] : stops.at(-1)
            if (document.activeElement === edge || document.activeElement === panel.current && event.shiftKey) {
                event.preventDefault()
                ;(event.shiftKey ? stops.at(-1) : stops[0]).focus()
            }
        }
        const node = panel.current
        node?.addEventListener('keydown', onKey)
        return () => {
            node?.removeEventListener('keydown', onKey)
            before?.focus?.({preventScroll: true})
        }
    }, [])
    return (
        // pressed and let go beside the window: selecting a text that ends outside it does not close it
        <div
            className={'ui overlay' + (side ? ' side-overlay' : '')}
            onPointerDown={(event) => (pressed.current = event.target === event.currentTarget)}
            onClick={(event) => event.target === event.currentTarget && pressed.current && onClose?.()}
        >
            <section id={id} ref={panel} className="overlay-panel" role="dialog" aria-modal="true" aria-labelledby={heading} tabIndex={-1}>
                <header className="overlay-head">
                    <h2 id={heading}>{title}</h2>
                    {onClose && (
                        <button id={id + '-close'} type="button" className="iconbtn" title={t('common.close')} aria-label={t('common.close')} onClick={onClose}>
                            <Icon name="close" size={18} />
                        </button>
                    )}
                </header>
                <div className="overlay-body">{children}</div>
                {footer && <footer className="overlay-foot">{footer}</footer>}
            </section>
        </div>
    )
}
