// SPDX-License-Identifier: AGPL-3.0-only
// The bar above a plan: which kinds of symbols it shows (each button is the key to a colour as well), the circuit that stands out, and how the
// plan is drawn and printed. What is shown is for the screen only (model/planView.js); the colours and the paper
// (model/planPaper.js) are part of the project.
// In side-by-side (compact) or on a phone (narrow), kinds, colours and paper fold into a single "Weergave" popover so the controls stay on
// one calm line above the drawing.
import {useEffect, useMemo, useRef, useState} from 'react'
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

/**
 * allKinds: every kind shows for now, whatever is chosen (while components are placed).
 * compact / narrow: fold secondary view controls into a single popover so there is at most one line above the drawing.
 * leading: optional controls placed on the left of the same line (e.g. panel toggles in side-by-side mode).
 */
export default function PlanViewBar({
    project,
    setProject,
    pageIndex,
    points,
    view,
    onView,
    onPageIndex,
    allKinds = false,
    compact = false,
    narrow = false,
    leading = null,
}) {
    const {t} = useTranslation(),
        [menuOpen, setMenuOpen] = useState(false),
        moreRef = useRef(null),
        condensed = compact || narrow,
        here = points.filter((point) => point.page === pageIndex),
        circuits = useMemo(() => circuitsOnPlans(project, points), [project, points]),
        colours = showsColours(project),
        paper = planPaperOf(project),
        chosen = view.circuit && points.filter((point) => isInFocus(point, view.circuit)),
        // where else the chosen circuit has symbols: a click goes there
        elsewhere = chosen
            ? project.sit
                  .map((sheet, index) => ({index, name: sheet.name, count: chosen.filter((point) => point.page === index).length}))
                  .filter((sheet) => sheet.count && sheet.index !== pageIndex)
            : [],
        counted = (test) => points.filter(test).length,
        // the keys go back to the drawing after a choice
        choose = (event, change) => {
            change(event.target.value)
            event.target.blur()
        }
    useEffect(() => {
        if (!menuOpen) return
        const onPointerDown = (event) => !moreRef.current?.contains(event.target) && setMenuOpen(false)
        const onKeyDown = (event) => event.key === 'Escape' && setMenuOpen(false)
        document.addEventListener('pointerdown', onPointerDown)
        document.addEventListener('keydown', onKeyDown)
        return () => {
            document.removeEventListener('pointerdown', onPointerDown)
            document.removeEventListener('keydown', onKeyDown)
        }
    }, [menuOpen])
    const kindChips = (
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
    )
    const circuitSelect = (
        <select
            id="sit-view-circuit"
            className="viewbar-circuit-select"
            aria-label={t('planView.circuit')}
            data-sheet-control
            value={view.circuit}
            title={t('planView.circuitTitle')}
            onChange={(event) => choose(event, (circuit) => onView({...view, circuit}))}
        >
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
    )
    const coloursToggle = (
        <label className="viewbar-check" title={t('planView.coloursTitle')}>
            <input
                id="sit-view-colours"
                type="checkbox"
                checked={colours}
                onChange={(event) => {
                    setProject(withColours(project, event.target.checked))
                    event.target.blur()
                }}
            />
            <span>{t('planView.colours')}</span>
        </label>
    )
    const paperSelect = (
        <label className="viewbar-paper" title={t(`planPrint.paper.${paper}Help`)}>
            <span className="viewbar-paper-label">{t('planPrint.paper.label')}</span>
            <select
                id="sit-view-paper"
                aria-label={t('planPrint.paper.label')}
                data-sheet-control
                value={paper}
                onChange={(event) => choose(event, (chosenPaper) => setProject(withPlanPaper(project, chosenPaper)))}
            >
                {PLAN_PAPERS.map((option) => (
                    <option key={option} value={option} title={t(`planPrint.paper.${option}Help`)}>
                        {t('planPrint.paper.' + option)}
                    </option>
                ))}
            </select>
        </label>
    )
    const activeKinds = view.kinds.length
    return (
        <div
            id="sit-view"
            className={'viewbar ui' + (compact ? ' viewbar-compact' : '') + (narrow ? ' viewbar-narrow' : '')}
            role="group"
            aria-label={t('planView.label')}
        >
            {leading}
            {!condensed && kindChips}
            {circuitSelect}
            {chosen && (
                <span id="sit-view-count" className="viewbar-count" role="status">
                    <span>{t('planView.here', {count: chosen.filter((point) => point.page === pageIndex).length})}</span>
                    {elsewhere.map((sheet) => (
                        <button
                            key={sheet.index}
                            id={'sit-view-page-' + sheet.index}
                            type="button"
                            className="viewbar-jump"
                            title={t('planView.goTo', {page: sheet.name})}
                            onClick={() => onPageIndex(sheet.index)}
                        >
                            {sheet.name} {sheet.count}
                        </button>
                    ))}
                </span>
            )}
            {(view.circuit || view.kinds.length > 0) && (
                <button id="sit-view-all" type="button" className="viewbar-clear" onClick={() => onView(WHOLE_PLAN)}>
                    <Icon name="close" size={14} /> <span>{t('planView.showAll')}</span>
                </button>
            )}
            {condensed ? (
                <div className="viewbar-more-wrap" ref={moreRef}>
                    <button
                        id="sit-view-more"
                        type="button"
                        className={'viewbar-more' + (menuOpen || activeKinds > 0 ? ' on' : '')}
                        aria-expanded={menuOpen}
                        aria-haspopup="true"
                        aria-controls="sit-view-popover"
                        onClick={() => setMenuOpen((open) => !open)}
                    >
                        <Icon name="filter" size={16} />
                        <span>{activeKinds > 0 ? t('editorUi.viewFilterActive', {count: activeKinds}) : t('editorUi.viewOptions')}</span>
                    </button>
                    <div id="sit-view-popover" className="viewbar-popover" hidden={!menuOpen}>
                        <div className="viewbar-popover-section">
                            <span className="viewbar-popover-title">{t('planView.kinds')}</span>
                            {kindChips}
                        </div>
                        <div className="viewbar-popover-row">
                            {coloursToggle}
                            {paperSelect}
                        </div>
                    </div>
                </div>
            ) : (
                <>
                    <span className="bar-spacer" />
                    {coloursToggle}
                    {paperSelect}
                </>
            )}
        </div>
    )
}
