// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The panels of the floor plan around the drawing: the type of a door or window, the thickness of a wall, the bend of a wall, the fixtures in
// the palette, the link of a symbol with the eendraadschema, and the filter that shows one circuit.
import {useState} from 'react'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {formatLength, parseLength, round2, toSheet} from '../../model/geometry.js'
import {OPENING_TYPES} from '../../model/openings.js'
import {FIXTURE_GROUPS, FIXTURE_PREFIX} from '../../model/fixtures.js'
import {linkTargets, markDifferences, withMarkOnElement} from '../../model/planLinks.js'
import {nodeName} from '../../model/project.js'
import {symbolName, typeOf} from '../../symbols/symbolLibrary.js'
import {OpeningIcon} from './OpeningGraphic.jsx'
import {FixtureIcon} from './FixtureGraphic.jsx'

/** A length (mm on the sheet) typed as a real one; applied with Enter or when the field is left. onChange(mm). */
export function LengthField({id, label, title, value, scale, onChange}) {
    const apply = (text) => {
        const metres = parseLength(text),
            millimetres = metres != null ? toSheet(metres, scale) : null
        if (millimetres && Math.abs(millimetres - value) > 0.005) onChange(round2(millimetres))
    }
    return (
        <label title={title}>
            {label}
            <input
                id={id}
                className="props-wide"
                key={value}
                defaultValue={formatLength(value, scale)}
                onKeyDown={(event) => event.key === 'Enter' && apply(event.target.value)}
                onBlur={(event) => apply(event.target.value)}
            />
        </label>
    )
}

/** The types of a door or window as buttons with a picture. */
export function OpeningTypes({idPrefix, kind, value, onChange}) {
    const {t} = useTranslation()
    return (
        <div className="opentypes" role="radiogroup" aria-label={t('plan.type')}>
            {OPENING_TYPES[kind].map(({id}) => (
                <button
                    key={id}
                    id={idPrefix + '-type-' + id}
                    type="button"
                    role="radio"
                    aria-checked={value === id}
                    className={value === id ? 'on' : ''}
                    onClick={() => onChange(id)}
                >
                    <OpeningIcon kind={kind} type={id} />
                    <span>{t('plan.' + kind + 'Types.' + id)}</span>
                </button>
            ))}
        </div>
    )
}

/** Thicknesses to choose from (real metres). */
export const WALL_THICKNESSES = [0.1, 0.14, 0.2, 0.3, 0.4]
/** The thickness of a wall: the standard line (undefined), one of the usual ones, or typed. value and onChange in mm on the sheet. */
export function ThicknessField({id, value, scale, onChange}) {
    const {t} = useTranslation()
    const same = (metres) => value && Math.abs(value - (metres * 1000) / scale) < 0.02
    return (
        <div className="thickness" title={t('plan.thicknessTitle')}>
            <span>{t('plan.thickness')}</span>
            <div className="chips">
                <button id={id + '-standard'} type="button" className={value ? '' : 'on'} aria-pressed={!value} onClick={() => onChange(undefined)}>
                    {t('plan.thicknessStandard')}
                </button>
                {WALL_THICKNESSES.map((metres) => (
                    <button
                        key={metres}
                        id={id + '-' + Math.round(metres * 100)}
                        type="button"
                        className={same(metres) ? 'on' : ''}
                        aria-pressed={!!same(metres)}
                        onClick={() => onChange(round2((metres * 1000) / scale))}
                    >
                        {Math.round(metres * 100)} cm
                    </button>
                ))}
            </div>
            <input
                id={id}
                aria-label={t('plan.thickness')}
                className="props-wide"
                key={value || 0}
                placeholder={t('plan.thicknessPlaceholder')}
                defaultValue={value ? formatLength(value, scale) : ''}
                onKeyDown={(event) => event.key === 'Enter' && event.target.blur()}
                onBlur={(event) => {
                    const metres = parseLength(event.target.value)
                    // no thicker than a metre: that is a typing error (30 for 30 cm)
                    if (metres && metres <= 1 && Math.abs((metres * 1000) / scale - (value || 0)) > 0.005) onChange(round2((metres * 1000) / scale))
                    else event.target.value = value ? formatLength(value, scale) : ''
                }}
            />
        </div>
    )
}

/** The bend of a wall as a slider: from half a circle to one side to half a circle to the other; straight in the middle. */
export function BendSlider({id, wall, onChange}) {
    const {t} = useTranslation()
    const limit = Math.floor(Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1) / 2)
    if (limit < 1) return null
    const value = Math.max(-limit, Math.min(limit, Number(wall.b) || 0))
    return (
        <input
            id={id}
            className="props-wide bendslider"
            type="range"
            min={-limit}
            max={limit}
            step="0.5"
            value={value}
            aria-label={t('situation.bend')}
            title={t('plan.bendSlider')}
            // close to the middle it is straight, so that is easy to find back
            onChange={(event) => onChange(Math.abs(+event.target.value) <= Math.max(0.5, limit * 0.03) ? 0 : +event.target.value)}
        />
    )
}

const fixtureName = (t, type) => t('plan.fixtures.' + type)
/** The fixtures that match the search: every word in their name or in that of their group. */
export const matchingFixtures = (t, search) => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean)
    return FIXTURE_GROUPS.map((group) => ({
        ...group,
        types: group.types.filter(({id}) => {
            const text = (fixtureName(t, id) + ' ' + t('plan.fixtureGroups.' + group.id)).toLowerCase()
            return words.every((word) => text.includes(word))
        }),
    })).filter((group) => group.types.length)
}

/** The fixtures at the top of the palette, folded away until they are needed. */
export function FixturePalette({search, activeKey, onChoose}) {
    const {t} = useTranslation()
    const groups = matchingFixtures(t, search)
    if (!groups.length) return null
    const active = groups.some((group) => group.types.some(({id}) => FIXTURE_PREFIX + id === activeKey))
    return (
        <details id="comp-category-fixtures" className="palgroup" open={!!search || active || undefined}>
            <summary title={t('plan.fixturesHint')}>
                <b>{t('plan.fixturesTitle')}</b> <span className="palcount">{groups.reduce((sum, group) => sum + group.types.length, 0)}</span>
            </summary>
            {groups.flatMap((group) =>
                group.types.map(({id}) => (
                    <button
                        key={id}
                        id={'comp-fix-' + id}
                        type="button"
                        className={'compbtn' + (activeKey === FIXTURE_PREFIX + id ? ' on' : '')}
                        title={fixtureName(t, id)}
                        onClick={() => onChoose(FIXTURE_PREFIX + id)}
                    >
                        <FixtureIcon type={id} />
                        <span className="nm">{fixtureName(t, id)}</span>
                    </button>
                )),
            )}
        </details>
    )
}

const targetText = (t, project, {node, mark, placed}) =>
    [mark, nodeName(project, node), placed ? t('plan.link.placed') : ''].filter(Boolean).join(' · ')

/**
 * The link of the selected symbol with the eendraadschema: linked, where to see it and how to undo it; loose, what to link it to.
 * node = its element (or null); onLink(nodeId), onUnlink(), onShow(nodeId), onProject(project) for a marking taken over there.
 */
export function PlanLinkBox({project, item, node, marks, onLink, onUnlink, onShow, onResetMark, onProject}) {
    const {t} = useTranslation()
    const [chosen, setChosen] = useState('')
    if (node) {
        const difference = markDifferences(project).find((entry) => entry.item.id === item.id),
            renumbered = difference && withMarkOnElement(project, item.id)
        return (
            <div id="sym-link" className="linkbox linked">
                <span id="sym-link-state">
                    {t('plan.link.linked')} <b>{[marks.get(node.id), nodeName(project, node)].filter(Boolean).join(' · ')}</b>
                </span>
                {difference && (
                    <div id="sym-link-difference" className="linkwarn">
                        <span>{t('plan.link.difference', {plan: difference.mark, element: difference.expected})}</span>
                        <button id="sym-link-take" type="button" onClick={onResetMark}>
                            {t('plan.link.useElement', {mark: difference.expected})}
                        </button>
                        {renumbered ? (
                            <button id="sym-link-push" type="button" onClick={() => onProject(renumbered)}>
                                {t('plan.link.usePlan', {mark: difference.mark})}
                            </button>
                        ) : (
                            <small>{t('plan.link.cannotRenumber')}</small>
                        )}
                    </div>
                )}
                <div className="linkbuttons">
                    {onShow && (
                        <button id="sym-link-show" type="button" onClick={() => onShow(node.id)}>
                            {t('plan.link.showElement')}
                        </button>
                    )}
                    <button id="sym-unlink" type="button" title={t('plan.link.unlinkTitle')} onClick={onUnlink}>
                        {t('plan.link.unlink')}
                    </button>
                </div>
            </div>
        )
    }
    const targets = linkTargets(project, item.type, item.mark),
        same = targets.filter((target) => target.sameType),
        others = targets.filter((target) => !target.sameType),
        // the element with the same marking and type is ready to link
        proposed = same.find((target) => item.mark && target.mark && target.mark.toUpperCase() === String(item.mark).trim().toUpperCase()),
        value = targets.some((target) => target.node.id === chosen) ? chosen : proposed?.node.id || ''
    if (!targets.length) return null
    const option = (target) => (
        <option key={target.node.id} value={target.node.id}>
            {targetText(t, project, target)}
        </option>
    )
    return (
        <div id="sym-link" className="linkbox">
            <span id="sym-link-state">{t('plan.link.loose')}</span>
            <div className="linkbuttons">
                <select id="sym-link-target" aria-label={t('plan.link.target')} value={value} onChange={(event) => setChosen(event.target.value)}>
                    <option value="">{t('plan.link.choose')}</option>
                    {same.length > 0 && <optgroup label={t('plan.link.sameType')}>{same.map(option)}</optgroup>}
                    {others.length > 0 && <optgroup label={t('plan.link.otherType')}>{others.map(option)}</optgroup>}
                </select>
                <button id="sym-link-ok" type="button" disabled={!value} onClick={() => onLink(value)}>
                    {t('plan.link.link')}
                </button>
            </div>
        </div>
    )
}

/** The choice of the circuits to show. circuits = [{letter, count}] of the page; filter = {circuits, plan} or null (everything). */
export function CircuitFilterPanel({circuits, filter, onChange}) {
    const {t} = useTranslation()
    const chosen = filter?.circuits || []
    if (!circuits.length) return <p className="railpanel-text">{t('plan.filter.none')}</p>
    const toggle = (letter) => {
        const next = chosen.includes(letter) ? chosen.filter((other) => other !== letter) : [...chosen, letter]
        onChange(next.length ? {circuits: next, plan: filter?.plan !== false} : null)
    }
    return (
        <>
            <p className="railpanel-text">{t('plan.filter.help')}</p>
            <div className="chips" id="sit-filter-circuits">
                <button id="sit-filter-all" type="button" className={filter ? '' : 'on'} aria-pressed={!filter} onClick={() => onChange(null)}>
                    {t('plan.filter.all')}
                </button>
                {circuits.map(({letter, count}) => (
                    <button
                        key={letter}
                        id={'sit-filter-' + letter}
                        type="button"
                        className={chosen.includes(letter) ? 'on' : ''}
                        aria-pressed={chosen.includes(letter)}
                        title={t('plan.filter.count', {count})}
                        onClick={() => toggle(letter)}
                    >
                        {letter}
                    </button>
                ))}
            </div>
            <label className="railmenu-row">
                <input
                    id="sit-filter-plan"
                    type="checkbox"
                    disabled={!filter}
                    checked={filter?.plan !== false}
                    onChange={(event) => onChange({...filter, plan: event.target.checked})}
                />
                {t('plan.filter.plan')}
            </label>
        </>
    )
}

/** On the drawing while a filter is on: what is shown, and the way back. */
export const CircuitFilterBar = ({circuits, onClear}) => {
    const {t} = useTranslation()
    return (
        <div id="sit-filter-bar" className="ui filterbar" role="status">
            <span>{t('plan.filter.only', {circuits: circuits.join(', ')})}</span>
            <button id="sit-filter-clear" type="button" onClick={onClear}>
                {t('plan.filter.clear')}
            </button>
        </div>
    )
}

export const typeName = (project, key) => symbolName(typeOf(project, key))
