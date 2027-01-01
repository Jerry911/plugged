// SPDX-License-Identifier: AGPL-3.0-only
// The bar above a plan: which kinds of symbols it shows (each button is the key to a colour as well), the circuit that stands out, and how the
// plan is drawn and printed. What is shown is for the screen only (model/planView.js); the colours and the paper
// (model/planPaper.js) are part of the project.
import {useMemo} from 'react'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import Icon from '../../components/Icon.jsx'
import {colourOfKind, PLAN_KINDS, showsColours, withColours} from '../../model/planKinds.js'
import {PLAN_PAPERS, planPaperOf, withPlanPaper} from '../../model/planPaper.js'
import {circuitsOnPlans, isInFocus, toggledKind, UNKNOWN, WHOLE_PLAN, WITHOUT_CIRCUIT} from '../../model/planView.js'

/** The circuits per page of the eendraadschema (one page per board): [{page, circuits}]. */
const perPage = (circuits) => {
    const pages = new Map()
    circuits.forEach((circuit) => pages.set(circuit.page, [...(pages.get(circuit.page) || []), circuit]))
    return [...pages].map(([page, list]) => ({page, circuits: list}))
}

/** allKinds: every kind shows for now, whatever is chosen (while components are placed). */
export default function PlanViewBar({project, setProject, pageIndex, points, view, onView, onPageIndex, allKinds = false}) {
    const {t} = useTranslation(),
        here = points.filter((point) => point.page === pageIndex),
        circuits = useMemo(() => circuitsOnPlans(project, points), [project, points]),
        colours = showsColours(project),
        paper = planPaperOf(project),
        chosen = view.circuit && points.filter((point) => isInFocus(point, view.circuit)),
        // where else the chosen circuit has symbols: a click goes there
        elsewhere = chosen ? project.sit.map((sheet, index) => ({index, name: sheet.name, count: chosen.filter((point) => point.page === index).length})).filter((sheet) => sheet.count && sheet.index !== pageIndex) : [],
        counted = (test) => points.filter(test).length,
        // the keys go back to the drawing after a choice
        choose = (event, change) => {
            change(event.target.value)
            event.target.blur()
        }
    return (
        <div id="sit-view" className="viewbar ui" role="group" aria-label={t('planView.label')}>
            <div className="viewbar-kinds" role="group" aria-label={t('planView.kinds')}>
                {PLAN_KINDS.map((kind) => {
                    const on = view.kinds.includes(kind)
                    return (
                        <button
                            key={kind}
                            id={'sit-view-' + kind}
                            type="button"
                            className={'kindchip' + (on ? ' on' : view.kinds.length ? ' off' : '')}
                            aria-pressed={on}
                            disabled={allKinds}
                            title={allKinds ? t('planView.whilePlacing') : t(on ? 'planView.kindOff' : 'planView.kindOn', {kind: t('planView.' + kind)})}
                            onClick={() => onView(toggledKind(view, kind))}
                        >
                            <span className="kindchip-dot" style={{background: colourOfKind(kind, colours)}} aria-hidden="true" />
                            {t('planView.' + kind)}
                            <small>{here.filter((point) => point.kind === kind).length}</small>
                        </button>
                    )
                })}
            </div>
            <label className="viewbar-circuit">
                {t('planView.circuit')}
                <select id="sit-view-circuit" data-sheet-control value={view.circuit} title={t('planView.circuitTitle')} onChange={(event) => choose(event, (circuit) => onView({...view, circuit}))}>
                    <option value="">{t('planView.allCircuits')}</option>
                    <option value={UNKNOWN}>{t('planView.unknown', {count: counted((point) => point.unknown)})}</option>
                    <option value={WITHOUT_CIRCUIT}>{t('planView.without', {count: counted((point) => isInFocus(point, WITHOUT_CIRCUIT))})}</option>
                    {perPage(circuits).map(({page, circuits: list}) => (
                        <optgroup key={page} label={page}>
                            {list.map((circuit) => (
                                <option key={circuit.id} value={circuit.id}>
                                    {circuit.name} ({circuit.count})
                                </option>
                            ))}
                        </optgroup>
                    ))}
                </select>
            </label>
            {chosen && (
                <span id="sit-view-count" className="viewbar-count" role="status">
                    {t('planView.here', {count: chosen.filter((point) => point.page === pageIndex).length})}
                    {elsewhere.map((sheet) => (
                        <button key={sheet.index} id={'sit-view-page-' + sheet.index} type="button" title={t('planView.goTo', {page: sheet.name})} onClick={() => onPageIndex(sheet.index)}>
                            {sheet.name} {sheet.count}
                        </button>
                    ))}
                </span>
            )}
            {(view.circuit || view.kinds.length > 0) && (
                <button id="sit-view-all" type="button" onClick={() => onView(WHOLE_PLAN)}>
                    <Icon name="close" /> {t('planView.showAll')}
                </button>
            )}
            <span className="bar-spacer" />
            <label title={t('planView.coloursTitle')}>
                <input
                    id="sit-view-colours"
                    type="checkbox"
                    checked={colours}
                    onChange={(event) => {
                        setProject(withColours(project, event.target.checked))
                        event.target.blur()
                    }}
                />
                {t('planView.colours')}
            </label>
            <label title={t(`planPrint.paper.${paper}Help`)}>
                {t('planPrint.paper.label')}
                <select id="sit-view-paper" data-sheet-control value={paper} onChange={(event) => choose(event, (chosen) => setProject(withPlanPaper(project, chosen)))}>
                    {PLAN_PAPERS.map((option) => (
                        <option key={option} value={option} title={t(`planPrint.paper.${option}Help`)}>
                            {t('planPrint.paper.' + option)}
                        </option>
                    ))}
                </select>
            </label>
        </div>
    )
}
