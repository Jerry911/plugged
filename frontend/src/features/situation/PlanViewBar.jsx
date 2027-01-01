// SPDX-License-Identifier: AGPL-3.0-only
// The row above a plan: how it is drawn and printed (the colours and the paper, model/planPaper.js: part of the project), and the Filter: one
// button with a panel under it, for the kinds of symbols and the circuits that are shown (only on the screen, model/planView.js).
import {useEffect, useMemo, useRef, useState} from 'react'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import Icon from '../../components/Icon.jsx'
import {colourOfKind, PLAN_KINDS, showsColours, withColours} from '../../model/planKinds.js'
import {PLAN_PAPERS, planPaperOf, withPlanPaper} from '../../model/planPaper.js'
import {circuitsOnPlans, isFiltered, isInCircuits, toggledCircuit, toggledKind, UNKNOWN, WHOLE_PLAN, WITHOUT_CIRCUIT} from '../../model/planView.js'
import {ToolIcon} from './ToolRail.jsx'

/** The circuits per page of the eendraadschema (one page per board): [{page, circuits}]. */
const perPage = (circuits) => {
    const pages = new Map()
    circuits.forEach((circuit) => pages.set(circuit.page, [...(pages.get(circuit.page) || []), circuit]))
    return [...pages].map(([page, list]) => ({page, circuits: list}))
}

// what is filtered, for on the button: "Licht, B · Keuken"
const summaryOf = (t, view, circuits) => {
    const names = new Map([...circuits.map((circuit) => [circuit.id, circuit.name]), [UNKNOWN, t('planView.unknown')], [WITHOUT_CIRCUIT, t('planView.without')]])
    return [...view.kinds.map((kind) => t('planView.' + kind)), ...view.circuits.map((circuit) => names.get(circuit)), view.building ? '' : t('planView.noBuilding')].filter(Boolean).join(', ')
}

const FilterPanel = ({project, pageIndex, points, circuits, view, onView, onPageIndex, placing}) => {
    const {t} = useTranslation(),
        here = points.filter((point) => point.page === pageIndex),
        colours = showsColours(project),
        boards = perPage(circuits),
        counted = (circuit) => points.filter((point) => isInCircuits(point, [circuit])).length,
        // the symbols without a circuit, and with something still to find out: when there are any
        special = [
            {id: UNKNOWN, key: 'unknown', name: t('planView.unknown'), count: counted(UNKNOWN)},
            {id: WITHOUT_CIRCUIT, key: 'without', name: t('planView.without'), count: counted(WITHOUT_CIRCUIT)},
        ].filter(({id, count}) => count || view.circuits.includes(id)),
        chosen = view.circuits.length ? points.filter((point) => isInCircuits(point, view.circuits)) : [],
        // where else the chosen circuits have symbols: a click goes there
        elsewhere = project.sit.map((sheet, index) => ({index, name: sheet.name, count: chosen.filter((point) => point.page === index).length})).filter((sheet) => sheet.count && sheet.index !== pageIndex)
    const circuitButton = ({id, key = 'circuit-' + id, name, count}) => {
        const on = view.circuits.includes(id)
        return (
            <button
                key={id}
                id={'sit-view-' + key}
                type="button"
                className={'filterchip' + (on ? ' on' : '')}
                aria-pressed={on}
                disabled={placing}
                title={t(on ? 'planView.circuitOff' : 'planView.circuitOn', {name})}
                onClick={() => onView(toggledCircuit(view, id))}
            >
                <span>{name}</span>
                <small>{count}</small>
            </button>
        )
    }
    return (
        <div id="sit-view-panel" className="filterpanel" role="dialog" aria-label={t('planView.label')}>
            {placing && <p className="filternote">{t('planView.whilePlacing')}</p>}
            <div className="filterkinds" role="group" aria-label={t('planView.kinds')}>
                {PLAN_KINDS.map((kind) => {
                    const on = view.kinds.includes(kind)
                    return (
                        <button
                            key={kind}
                            id={'sit-view-' + kind}
                            type="button"
                            className={'filterchip' + (on ? ' on' : view.kinds.length ? ' off' : '')}
                            aria-pressed={on}
                            disabled={placing}
                            title={t(on ? 'planView.kindOff' : 'planView.kindOn', {kind: t('planView.' + kind)})}
                            onClick={() => onView(toggledKind(view, kind))}
                        >
                            <span className="filterchip-dot" style={{background: colourOfKind(kind, colours)}} aria-hidden="true" />
                            <span>{t('planView.' + kind)}</span>
                            <small>{here.filter((point) => point.kind === kind).length}</small>
                        </button>
                    )
                })}
            </div>
            <b className="filterhead">{t('planView.circuits')}</b>
            {!boards.length && !special.length && <p className="filternote">{t('planView.noneYet')}</p>}
            <div id="sit-view-circuits" className="filtercircuits">
                {boards.map(({page, circuits: list}) => (
                    <div key={page ?? ''} role="group" aria-label={page ?? t('planView.onlyOnPlan')}>
                        {(boards.length > 1 || page === null) && <small className="filterboard">{page ?? t('planView.onlyOnPlan')}</small>}
                        {list.map(circuitButton)}
                    </div>
                ))}
                {special.length > 0 && <div role="group">{special.map(circuitButton)}</div>}
            </div>
            {elsewhere.length > 0 && (
                <div className="filterelsewhere">
                    <span>{t('planView.elsewhere')}</span>
                    {elsewhere.map((sheet) => (
                        <button key={sheet.index} id={'sit-view-page-' + sheet.index} type="button" title={t('planView.goTo', {page: sheet.name})} onClick={() => onPageIndex(sheet.index)}>
                            {sheet.name} <small>{sheet.count}</small>
                        </button>
                    ))}
                </div>
            )}
            <div className="filteroptions">
                <label>
                    <input id="sit-view-fade" type="checkbox" checked={view.fade} onChange={(event) => onView({...view, fade: event.target.checked})} />
                    {t('planView.fade')}
                </label>
                <label>
                    <input id="sit-view-building" type="checkbox" checked={view.building} onChange={(event) => onView({...view, building: event.target.checked})} />
                    {t('planView.building')}
                </label>
            </div>
        </div>
    )
}

/** placing: everything shows for now, whatever is chosen (while components are placed). */
export default function PlanViewBar({project, setProject, pageIndex, points, view, onView, onPageIndex, placing = false}) {
    const {t} = useTranslation(),
        [open, setOpen] = useState(false),
        menu = useRef(null),
        circuits = useMemo(() => circuitsOnPlans(project, points), [project, points]),
        filtered = isFiltered(view),
        what = summaryOf(t, view, circuits),
        paper = planPaperOf(project)
    useEffect(() => {
        if (!open) return
        const outside = (event) => !menu.current?.contains(event.target) && setOpen(false),
            escape = (event) => event.key === 'Escape' && setOpen(false)
        document.addEventListener('pointerdown', outside)
        document.addEventListener('keydown', escape)
        return () => {
            document.removeEventListener('pointerdown', outside)
            document.removeEventListener('keydown', escape)
        }
    }, [open])
    return (
        <div id="sit-view" className="viewbar ui" role="group" aria-label={t('planView.label')}>
            <label title={t('planView.coloursTitle')}>
                <input
                    id="sit-view-colours"
                    type="checkbox"
                    checked={showsColours(project)}
                    onChange={(event) => {
                        setProject(withColours(project, event.target.checked))
                        event.target.blur()
                    }}
                />
                {t('planView.colours')}
            </label>
            <label title={t(`planPrint.paper.${paper}Help`)}>
                {t('planPrint.paper.label')}
                <select
                    id="sit-view-paper"
                    data-sheet-control
                    value={paper}
                    onChange={(event) => {
                        setProject(withPlanPaper(project, event.target.value))
                        // the keys go back to the drawing after a choice
                        event.target.blur()
                    }}
                >
                    {PLAN_PAPERS.map((option) => (
                        <option key={option} value={option} title={t(`planPrint.paper.${option}Help`)}>
                            {t('planPrint.paper.' + option)}
                        </option>
                    ))}
                </select>
            </label>
            <div className="filtermenu" ref={menu}>
                <button
                    id="sit-view-filter"
                    type="button"
                    className={'filterbutton' + (filtered ? ' on' : '')}
                    aria-expanded={open}
                    aria-haspopup="dialog"
                    title={filtered ? t('planView.filterWith', {what}) : t('planView.filterTitle')}
                    onClick={() => setOpen(!open)}
                >
                    <ToolIcon name="filter" size={16} />
                    <span className="filterbutton-text">{filtered ? t('planView.filterWith', {what}) : t('planView.filter')}</span>
                    <Icon name="chevronDown" size={14} />
                </button>
                {/* always in sight while something is left out, or a half empty plan looks like a mistake */}
                {filtered && (
                    <button id="sit-view-all" type="button" title={t('planView.showAll')} aria-label={t('planView.showAll')} onClick={() => onView(WHOLE_PLAN)}>
                        <Icon name="close" /> <span className="filterall-text">{t('planView.showAll')}</span>
                    </button>
                )}
                {open && <FilterPanel {...{project, pageIndex, points, circuits, view, onView, onPageIndex, placing}} />}
            </div>
        </div>
    )
}
