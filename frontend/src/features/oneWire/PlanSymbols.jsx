// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// In the Eigenschappen of an element of the eendraadschema: its symbols on the situatieschema (where they are, show them, unlink them), and
// linking a loose symbol to it. The other side of it is PlanLinkBox on the situatieschema.
import {useState} from 'react'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {linkSymbol, looseSymbols, symbolsOf, unlinkSymbol} from '../../model/planLinks.js'
import {circuitMarks} from '../../model/project.js'
import {markKey} from '../../model/symbolLinks.js'
import {itemRooms} from '../../model/rooms.js'
import {symbolName, typeOf} from '../../symbols/symbolLibrary.js'

/** onProject(project, message): the changed project; onShow([{itemId, pageIndex}]). */
export default function PlanSymbols({project, node, onProject, onShow}) {
    const {t} = useTranslation()
    const [chosen, setChosen] = useState('')
    const linked = symbolsOf(project, node.id),
        mark = markKey(circuitMarks(project).get(node.id)),
        rooms = itemRooms(project),
        rank = (item) => (item.type === node.type ? 0 : 2) + (mark && markKey(item.mark) === mark ? 0 : 1),
        // only what can be a part of a circuit: no furniture
        loose = looseSymbols(project)
            .filter(({item}) => (typeOf(project, item.type).parents || []).length > 0)
            .sort((a, b) => rank(a.item) - rank(b.item)),
        proposed = loose.find(({item}) => rank(item) === 0 && mark),
        value = loose.some(({item}) => item.id === chosen) ? chosen : linked.length ? '' : proposed?.item.id || '',
        place = ({item, page}) => [page.name, rooms.get(item.id)].filter(Boolean).join(' · '),
        option = (entry) => (
            <option key={entry.item.id} value={entry.item.id}>
                {[entry.item.mark, symbolName(typeOf(project, entry.item.type)), place(entry)].filter(Boolean).join(' · ')}
            </option>
        ),
        same = loose.filter(({item}) => item.type === node.type),
        others = loose.filter(({item}) => item.type !== node.type)
    return (
        <div id="eds-plan" className={'linkbox' + (linked.length ? ' linked' : '')}>
            <b>{t('plan.link.title')}</b>
            {linked.length === 0 && <span id="eds-plan-none">{t(loose.length ? 'plan.link.notPlaced' : 'plan.link.noLoose')}</span>}
            {linked.map((entry) => (
                <div key={entry.item.id} className="linkrow">
                    <span>{place(entry)}</span>
                    {onShow && (
                        <button id={'eds-plan-show-' + entry.item.id} type="button" onClick={() => onShow([{itemId: entry.item.id, pageIndex: entry.pageIndex}])}>
                            {t('plan.link.showSymbol')}
                        </button>
                    )}
                    <button
                        id={'eds-plan-unlink-' + entry.item.id}
                        type="button"
                        title={t('plan.link.unlinkTitle')}
                        onClick={() => onProject(unlinkSymbol(project, entry.item.id), t('plan.link.unlinkedNow'))}
                    >
                        {t('plan.link.unlink')}
                    </button>
                </div>
            ))}
            {loose.length > 0 && (
                <div className="linkbuttons">
                    <select id="eds-plan-symbol" aria-label={t('plan.link.symbol')} value={value} onChange={(event) => setChosen(event.target.value)}>
                        <option value="">{t('plan.link.chooseSymbol')}</option>
                        {same.length > 0 && <optgroup label={t('plan.link.sameType')}>{same.map(option)}</optgroup>}
                        {others.length > 0 && <optgroup label={t('plan.link.otherType')}>{others.map(option)}</optgroup>}
                    </select>
                    <button id="eds-plan-link" type="button" disabled={!value} onClick={() => onProject(linkSymbol(project, value, node.id), t('plan.link.linkedNow'))}>
                        {t('plan.link.link')}
                    </button>
                </div>
            )}
        </div>
    )
}
