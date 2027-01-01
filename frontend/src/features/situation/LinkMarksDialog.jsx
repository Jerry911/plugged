// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Koppelen op nummer: every loose symbol on the plans that has the marking and the type of an element of the eendraadschema, to link them in
// one go. Shows what will be linked first; each one can be left out.
import {useEffect, useMemo, useRef, useState} from 'react'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import Icon from '../../components/Icon.jsx'
import {matchByMark} from '../../model/planLinks.js'
import {symbolName, typeOf} from '../../symbols/symbolLibrary.js'

/** onLink(matches), onClose(). */
export default function LinkMarksDialog({project, onLink, onClose}) {
    const {t} = useTranslation()
    const {matches, left} = useMemo(() => matchByMark(project), [project]),
        [skipped, setSkipped] = useState(() => new Set()),
        dialog = useRef(null),
        chosen = matches.filter((match) => !skipped.has(match.item.id))
    useEffect(() => dialog.current?.querySelector('#linkmarks-ok:not(:disabled), #linkmarks-cancel')?.focus({preventScroll: true}), [])
    const toggle = (id) =>
        setSkipped((current) => {
            const next = new Set(current)
            if (!next.delete(id)) next.add(id)
            return next
        })
    const place = (entry) => [entry.page.name, entry.room].filter(Boolean).join(' · ')
    return (
        <>
            <div className="genback ui" aria-hidden="true" onClick={onClose} />
            <div id="linkmarks-dialog" ref={dialog} className="dlg ui generatedlg" role="dialog" aria-modal="true" aria-labelledby="linkmarks-title" onKeyDown={(event) => event.key === 'Escape' && onClose()}>
                <header className="genhead">
                    <div className="genheadrow">
                        <h2 id="linkmarks-title">{t('plan.linkMarks.title')}</h2>
                        <button id="linkmarks-close" className="sheetInfoBtn" title={t('common.close')} aria-label={t('common.close')} onClick={onClose}>
                            <Icon name="close" />
                        </button>
                    </div>
                    <p className="genintro">{t('plan.linkMarks.intro')}</p>
                </header>
                <div className="genbody">
                    <ul id="linkmarks-list" className="linklist">
                        {matches.map((match) => (
                            <li key={match.item.id}>
                                <label>
                                    <input id={'linkmarks-' + match.item.id} type="checkbox" checked={!skipped.has(match.item.id)} onChange={() => toggle(match.item.id)} />
                                    <b>{match.mark}</b>
                                    <span>{symbolName(typeOf(project, match.item.type))}</span>
                                    <small>{place(match)}</small>
                                </label>
                            </li>
                        ))}
                    </ul>
                    {left.length > 0 && (
                        <details id="linkmarks-left" className="linkleft">
                            <summary>{t('plan.linkMarks.left', {count: left.length})}</summary>
                            <ul className="linklist">
                                {left.map((entry) => (
                                    <li key={entry.item.id}>
                                        <b>{entry.mark}</b> <span>{symbolName(typeOf(project, entry.item.type))}</span> <small>{place(entry)}</small>
                                        <em>{t('plan.linkMarks.reasons.' + entry.reason)}</em>
                                    </li>
                                ))}
                            </ul>
                        </details>
                    )}
                </div>
                <footer className="genfoot">
                    <button id="linkmarks-cancel" onClick={onClose}>
                        {t('common.cancel')}
                    </button>
                    <button id="linkmarks-ok" className="accent" disabled={!chosen.length} onClick={() => onLink(chosen)}>
                        {t('plan.linkMarks.ok', {count: chosen.length})}
                    </button>
                </footer>
            </div>
        </>
    )
}
