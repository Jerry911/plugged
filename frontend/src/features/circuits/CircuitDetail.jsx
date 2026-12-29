// SPDX-License-Identifier: AGPL-3.0-only
// One circuit: how certain it is, its breaker and cable, what hangs on it and in which room, what Controleer says about it, and the notes of the
// user. Everything can be changed here, without looking for it in the drawing.
import {useState} from 'react'
import Icon from '../../components/Icon.jsx'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {CABLE_PLACEMENTS, hasPlacement, placementLabel} from '../../model/boardLayout.js'
import {cableProblem, largestBreaker, proposedCable, readBreaker, withCircuitProperties} from '../../model/cables.js'
import {ASSUMED, TESTED, withCheck} from '../../model/checks.js'
import {CABLES} from '../../model/generateOneWire.js'
import {withoutPoint} from '../../model/testRound.js'
import {breakerOf, KIND_ICONS, plainType, StatusChip, today} from './parts.jsx'

/** A text that is written to the project when the field is left, so typing a sentence is one step to undo. */
export function TextField({id, label, value, hint, rows = 2, onDone}) {
    const [text, setText] = useState(null)
    return (
        <label className="field">
            {label}
            <textarea
                id={id}
                rows={rows}
                value={text ?? value}
                placeholder={hint}
                onChange={(event) => setText(event.target.value)}
                onBlur={() => {
                    if (text != null && text.trim() !== value) onDone(text.trim())
                    setText(null)
                }}
            />
        </label>
    )
}
/** The same for one line; Enter writes it too. */
export function LineField({id, value, onDone, ...props}) {
    const [text, setText] = useState(null),
        done = () => {
            if (text != null && text.trim() !== value) onDone(text.trim())
            setText(null)
        }
    return <input id={id} value={text ?? value} onChange={(event) => setText(event.target.value)} onBlur={done} onKeyDown={(event) => event.key === 'Enter' && done()} {...props} />
}

/** What is printed on the breaker, 'C20': its curve and rating in one field. Anything else is not taken over, and the field says how to write it. */
export function BreakerField({id, row, onChange, ...props}) {
    const {t} = useTranslation(),
        [wrong, setWrong] = useState(false)
    if (row.unprotected) return <span className="soft">{t('cables.noBreaker')}</span>
    return (
        <LineField
            id={id}
            value={row.curve + (row.amp || '')}
            placeholder={t('cables.breakerHint')}
            className={'breakerfield num' + (wrong ? ' wrong' : '')}
            title={t(wrong ? 'cables.breakerWrong' : 'cables.breakerTitle')}
            onDone={(text) => {
                const breaker = readBreaker(text)
                setWrong(!breaker)
                if (breaker) onChange(breaker)
            }}
            {...props}
        />
    )
}

/** The cable of a circuit with what usually goes with its breaker as a button, and what is wrong with it. */
export function CableFields({row, onChange, prefix = 'circuit'}) {
    const {t} = useTranslation(),
        proposal = proposedCable(row),
        problem = cableProblem(row)
    return (
        <div className="stack">
            <label className="field">
                {t('cables.cable')}
                <LineField id={prefix + '-cable'} list="cable-choices" value={row.cable} placeholder={t('cables.notYet')} onDone={(kabel) => onChange({kabel})} />
            </label>
            <datalist id="cable-choices">
                {CABLES.map((cable) => (
                    <option key={cable} value={cable} />
                ))}
            </datalist>
            {!row.cable && proposal && (
                <button id={prefix + '-cable-proposal'} type="button" className="btn proposal" title={t('cables.proposalTitle')} onClick={() => onChange({kabel: proposal})}>
                    <Icon name="add" /> {t('cables.useProposal', {cable: proposal})}
                </button>
            )}
            {problem && <p className="problem">{t('cables.problem.' + problem, {amp: row.amp, largest: largestBreaker(row.cable) ?? ''})}</p>}
            <div className="pair">
                <label className="field">
                    {t('cables.placement')}
                    <select id={prefix + '-placement'} value={row.placement} onChange={(event) => onChange({plaatsing: event.target.value})}>
                        {CABLE_PLACEMENTS.map((placement) => (
                            <option key={placement} value={placement}>
                                {placement ? placementLabel(placement) : t('cables.notYet')}
                            </option>
                        ))}
                    </select>
                </label>
                <label className={'checkfield' + (hasPlacement({plaatsing: row.placement}) ? '' : ' off')}>
                    <input id={prefix + '-conduit'} type="checkbox" checked={row.conduit} disabled={!hasPlacement({plaatsing: row.placement})} onChange={(event) => onChange({inbuis: event.target.checked})} />
                    {t('cables.conduit')}
                </label>
            </div>
        </div>
    )
}

export default function CircuitDetail({project, setProject, row, issues, onNavigate, onTest, userName}) {
    const {t} = useTranslation(),
        ids = new Set([row.id, ...row.points.map((point) => point.id)]),
        remarks = issues.filter((issue) => ids.has(issue.nodeId)),
        change = (patch) => setProject((current) => withCircuitProperties(current, [row.id], patch)),
        note = (patch) => setProject((current) => withCheck(current, row.id, patch)),
        kept = new Set(row.check?.on || []),
        sheet = row.points.flatMap((point) => point.places)[0]?.page,
        rooms = new Map()
    row.points.forEach((point) => {
        const room = point.places[0]?.room || ''
        rooms.set(room, [...(rooms.get(room) || []), point])
    })
    return (
        <div className="stack wide detail">
            <div className="stack">
                <div className="cluster">
                    <StatusChip row={row} withDate />
                    <span className="soft">
                        {row.board} · <span className="num">{breakerOf(row)}</span>
                    </span>
                </div>
                {row.added > 0 && <p className="problem">{t(row.added === 1 ? 'circuits.addedSince.one' : 'circuits.addedSince.many', {count: row.added})}</p>}
                <div className="cluster">
                    {!row.feeder && (
                        <button id="circuit-test" type="button" className={'btn' + (row.status === TESTED ? '' : ' go')} onClick={onTest}>
                            <Icon name="bolt" /> {t(row.status === TESTED ? 'circuits.testAgain' : 'circuits.test')}
                        </button>
                    )}
                    <button id="circuit-to-schema" type="button" className="btn" onClick={() => onNavigate({to: 'schema', page: row.page, node: row.id})}>
                        <Icon name="schema" /> {t('circuits.showInSchema')}
                    </button>
                    {sheet != null && (
                        <button id="circuit-to-plan" type="button" className="btn" onClick={() => onNavigate({to: 'plan', page: sheet, circuit: row.id})}>
                            <Icon name="plan" /> {t('circuits.showOnPlan')}
                        </button>
                    )}
                </div>
            </div>

            <section className="stack">
                <label className="field">
                    {t('circuits.name')}
                    <LineField id="circuit-name" value={row.name} placeholder={t('circuits.namePlaceholder')} onDone={(tekst) => change({tekst})} />
                </label>
            </section>

            {!row.feeder && (
                <section className="stack">
                    <h3>{t('circuits.whatHangs')}</h3>
                    {!row.points.length && <p className="soft">{t('circuits.nothingDrawn')}</p>}
                    {[...rooms].map(([room, points]) => (
                        <div key={room} className="roompoints">
                            <small className="soft">{room || t(points.some((point) => point.places.length) ? 'circuits.roomUnknown' : 'circuits.notPlaced')}</small>
                            <ul>
                                {points.map((point) => (
                                    <li key={point.id} data-point={point.id}>
                                        <Icon name={KIND_ICONS[point.kind]} size={16} />
                                        <span>
                                            {point.name || plainType(t, point)}
                                            {point.count > 1 && <span className="num"> × {point.count}</span>}
                                            {(point.plugged.length > 0 || point.controlledBy) && <small className="soft"> · {[...point.plugged, point.controlledBy].filter(Boolean).join(', ')}</small>}
                                        </span>
                                        {kept.has(point.id) && (
                                            <button type="button" className="btn quiet small" title={t('circuits.takeOffTitle')} onClick={() => setProject((current) => withoutPoint(current, point.id))}>
                                                {t('circuits.takeOff')}
                                            </button>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                    {row.stayedOn > 0 && <p className="problem">{t(row.stayedOn === 1 ? 'circuits.stayedOn.one' : 'circuits.stayedOn.many', {count: row.stayedOn})}</p>}
                </section>
            )}

            <section className="stack">
                <h3>{t('cables.titleBoth')}</h3>
                <label className="field">
                    {t('cables.breaker')}
                    <BreakerField id="circuit-breaker" row={row} onChange={change} />
                </label>
                <CableFields row={row} onChange={change} />
            </section>

            {remarks.length > 0 && (
                <section className="stack" id="circuit-remarks">
                    <h3>{t('circuits.remarks')}</h3>
                    <ul className="remarks">
                        {remarks.map((issue) => (
                            <li key={issue.id} className={'is-' + issue.level}>
                                <Icon name={issue.level === 'error' ? 'error' : issue.level === 'warn' ? 'warning' : 'info'} size={16} />
                                <span>{issue.msg}</span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            <section className="stack">
                <h3>{t('circuits.notes')}</h3>
                <TextField id="circuit-sure" label={t('circuits.sure')} hint={t('circuits.sureHint')} value={row.check?.sure || ''} onDone={(sure) => note({sure})} />
                <TextField id="circuit-ask" label={t('circuits.ask')} hint={t('circuits.askHint')} value={row.check?.ask || ''} onDone={(ask) => note({ask})} />
                <TextField id="circuit-fix" label={t('circuits.fix')} hint={t('circuits.fixHint')} value={row.check?.fix || ''} onDone={(fix) => note({fix})} />
            </section>

            {!row.feeder && (
                <section className="stack byhand">
                    {row.status === TESTED ? (
                        <button id="circuit-not-sure" type="button" className="btn quiet" onClick={() => note({status: ASSUMED, date: '', by: ''})}>
                            {t('circuits.notSure')}
                        </button>
                    ) : (
                        <button id="circuit-sure-already" type="button" className="btn quiet" title={t('circuits.sureAlreadyTitle')} onClick={() => note({status: TESTED, date: today(), by: userName, off: [], on: []})}>
                            <Icon name="check" /> {t('circuits.sureAlready')}
                        </button>
                    )}
                </section>
            )}
        </div>
    )
}
