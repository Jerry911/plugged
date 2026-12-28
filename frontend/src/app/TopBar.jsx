// SPDX-License-Identifier: AGPL-3.0-only
// The bar at the top of the application, on one line whatever the width: the project and whether it is saved, the places to work (on a phone they
// are the bar at the bottom of the screen, within reach of a thumb), and at the right what is used now and then, in a menu.
import {useEffect, useRef, useState} from 'react'
import Icon, {CountBadge} from '../components/Icon.jsx'
import {useTranslation} from '../i18n/I18nProvider.jsx'

/** A place of the navigation: {id, tab, icon, label, short, on, badge: {id, kind, count, title}}. */
function Places({places, onTab, className, children}) {
    const {t} = useTranslation()
    return (
        <nav className={className} data-tour="nav" aria-label={t('nav.label')}>
            {places.map(({id, tab, icon, label, short, on, badge}) => (
                <button key={id} id={'tab-' + id} type="button" className={'tab' + (on ? ' on' : '')} aria-current={on ? 'page' : undefined} onClick={() => onTab(tab)}>
                    <Icon name={icon} size={className.startsWith('bottomnav') ? 22 : 17} />
                    <span>{className.startsWith('bottomnav') ? short || label : label}</span>
                    {badge?.count > 0 && <CountBadge {...badge} />}
                </button>
            ))}
            {children}
        </nav>
    )
}

/**
 * projectMenu, status, language: elements; places: see Places; duo: {on, onToggle} the two schemas side by side (null: no room for it); saved:
 * {dirty, onSave}; more: [{id, icon, label, on, onClick, badge} or null for a line]. narrow: a phone or a tablet upright.
 */
export default function TopBar({projectMenu, places, onTab, duo, undo, redo, saved, onPdf, status, language, more, narrow}) {
    const {t} = useTranslation(),
        [open, setOpen] = useState(false),
        menu = useRef(null)
    useEffect(() => {
        if (!open) return
        const outside = (event) => menu.current && !menu.current.contains(event.target) && setOpen(false),
            onKey = (event) => event.key === 'Escape' && setOpen(false)
        addEventListener('pointerdown', outside)
        addEventListener('keydown', onKey)
        return () => {
            removeEventListener('pointerdown', outside)
            removeEventListener('keydown', onKey)
        }
    }, [open])
    const button = (id, icon, action, props = {}) => (
        <button id={id} type="button" className="iconbtn" title={t(props.title || 'app.' + action + 'Title')} aria-label={t('app.' + action)} disabled={props.disabled} onClick={props.onClick}>
            <Icon name={icon} size={18} />
        </button>
    )
    return (
        <>
            <header className={'topbar ui' + (narrow ? ' narrow' : '')} id="top-bar">
                {projectMenu}
                <button
                    id="bar-save"
                    type="button"
                    className={'savestate' + (saved.dirty ? ' dirty' : '')}
                    title={t(saved.dirty ? 'nav.unsavedTitle' : 'nav.savedTitle')}
                    aria-label={t(saved.dirty ? 'nav.unsaved' : 'nav.saved')}
                    onClick={saved.onSave}
                >
                    <Icon name={saved.dirty ? 'save' : 'check'} size={15} />
                    <span>{t(saved.dirty ? 'nav.unsaved' : 'nav.saved')}</span>
                </button>
                {!narrow && (
                    <Places places={places} onTab={onTab} className="topnav">
                        {duo && (
                            <button id="btn-duo" type="button" className={'duo-switch' + (duo.on ? ' on' : '')} aria-pressed={duo.on} title={t('app.duoTitle')} onClick={duo.onToggle}>
                                <Icon name="split" size={17} />
                                <span>{t('nav.sideBySide')}</span>
                            </button>
                        )}
                    </Places>
                )}
                <span className="bar-spacer" />
                {status}
                {button('btn-undo', 'undo', 'undo', undo)}
                {button('btn-redo', 'redo', 'redo', redo)}
                {!narrow && (
                    <button id="bar-pdf" type="button" className="iconbtn wide" title={t('app.pdfTitle')} onClick={onPdf}>
                        <Icon name="pdf" size={18} /> <span>PDF</span>
                    </button>
                )}
                <div className="moremenu" ref={menu}>
                    <button id="btn-more" type="button" className={'iconbtn' + (open ? ' on' : '')} aria-haspopup="menu" aria-expanded={open} title={t('nav.more')} aria-label={t('nav.more')} onClick={() => setOpen(!open)}>
                        <Icon name="more" size={20} />
                        {more.some((entry) => entry?.badge) && <span className="dot" aria-hidden="true" />}
                    </button>
                    {/* always there, so its entries can be found by their id; shown when it is open */}
                    <div id="more-menu" className="moremenu-panel" role="menu" hidden={!open}>
                        {more.map((entry, index) =>
                            entry ? (
                                <button
                                    key={entry.id}
                                    id={entry.id}
                                    type="button"
                                    role="menuitem"
                                    className={entry.on ? 'on' : ''}
                                    title={entry.title}
                                    onClick={() => {
                                        setOpen(false)
                                        entry.onClick()
                                    }}
                                >
                                    <Icon name={entry.icon} size={18} />
                                    <span>{entry.label}</span>
                                    {entry.badge}
                                </button>
                            ) : (
                                <span key={'line-' + index} className="moremenu-line" />
                            ),
                        )}
                        <div className="moremenu-language" onChange={() => setOpen(false)}>
                            {language}
                        </div>
                    </div>
                </div>
            </header>
            {narrow && <Places places={places} onTab={onTab} className="bottomnav ui" />}
        </>
    )
}
