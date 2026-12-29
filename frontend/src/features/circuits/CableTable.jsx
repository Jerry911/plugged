// SPDX-License-Identifier: AGPL-3.0-only
// The cables of the whole house in one table: what is on every circuit is typed here, one by one or for many at once. The cable that usually goes
// with a breaker is a proposal: it only comes on the schema when the user says that it is what lies in the wall.
import {useEffect, useMemo, useRef, useState} from 'react'
import Icon from '../../components/Icon.jsx'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {CABLE_PLACEMENTS, hasPlacement, placementLabel} from '../../model/boardLayout.js'
import {cableProblem, differentialRows, largestBreaker, missingSpecs, proposedCable, withCircuitProperties, withDifferential} from '../../model/cables.js'
import {perBoard} from '../../model/circuitRows.js'
import {CABLES} from '../../model/generateOneWire.js'
import {BreakerField, LineField} from './CircuitDetail.jsx'
import {contentsOf, counted} from './parts.jsx'

const DIFF_TYPES = ['AC', 'A', 'F', 'B'],
    SENSITIVITIES = [10, 30, 100, 300, 500]

export default function CableTable({project, setProject, rows, section, narrow, onNavigate, onStatus}) {
    const {t} = useTranslation(),
        [onlyMissing, setOnlyMissing] = useState(false),
        [chosen, setChosen] = useState(() => new Set()),
        [bulk, setBulk] = useState({kabel: '', plaatsing: '', inbuis: ''}),
        differentials = useMemo(() => differentialRows(project), [project]),
        differentialsRef = useRef(null),
        // what was missing when the filter was put on stays in view while it is filled in
        [pinned, setPinned] = useState(null),
        shown = onlyMissing && pinned ? rows.filter((row) => pinned.has(row.id)) : rows,
        missing = rows.filter((row) => missingSpecs(row).length > 0),
        selected = shown.filter((row) => chosen.has(row.id)),
        change = (ids, patchOf) => setProject((current) => withCircuitProperties(current, ids, patchOf)),
        toggle = (ids, on) =>
            setChosen((before) => {
                const next = new Set(before)
                ids.forEach((id) => (on ? next.add(id) : next.delete(id)))
                return next
            })
    useEffect(() => {
        if (section === 'differentials') differentialsRef.current?.scrollIntoView?.({block: 'start'})
    }, [section])
    const patchOfBulk = () => ({
        ...(bulk.kabel.trim() ? {kabel: bulk.kabel.trim()} : {}),
        ...(bulk.plaatsing ? {plaatsing: bulk.plaatsing} : {}),
        ...(bulk.inbuis ? {inbuis: bulk.inbuis === 'yes'} : {}),
    })
    const proposals = selected.filter((row) => !row.cable && proposedCable(row)),
        done = (count) => {
            onStatus?.(counted(t, 'cables.changed', count))
            setChosen(new Set())
            setBulk({kabel: '', plaatsing: '', inbuis: ''})
        }
    const picked = (list) => list.length > 0 && list.every((row) => chosen.has(row.id))
    return (
        <div className="stack wide cables">
            <div className="card stack">
                <p className="lead">{t('cables.intro')}</p>
                <div className="cluster">
                    <span className={'chip ' + (missing.length ? 'assumed' : 'tested')}>{missing.length ? counted(t, 'cables.missing', missing.length) : t('cables.complete')}</span>
                    <label className="checkfield">
                        <input
                            id="cables-only-missing"
                            type="checkbox"
                            checked={onlyMissing}
                            onChange={(event) => {
                                setOnlyMissing(event.target.checked)
                                setPinned(new Set(missing.map((row) => row.id)))
                            }}
                        />
                        {t('cables.onlyMissing')}
                    </label>
                </div>
            </div>
            <datalist id="cable-choices">
                {CABLES.map((cable) => (
                    <option key={cable} value={cable} />
                ))}
            </datalist>
            {perBoard(shown).map(({page, board, rows: list}) => (
                <section key={page} className="card board">
                    <header className="spread">
                        <label className="checkfield head">
                            <input id={'cables-board-' + page} type="checkbox" checked={picked(list)} onChange={(event) => toggle(list.map((row) => row.id), event.target.checked)} />
                            <h2>{board}</h2>
                        </label>
                    </header>
                    <div className="cablerows" role="table" aria-label={board}>
                        {!narrow && (
                            <div className="cablerow head" role="row">
                                <span />
                                <span role="columnheader">{t('cables.columns.circuit')}</span>
                                <span role="columnheader">{t('cables.columns.breaker')}</span>
                                <span role="columnheader">{t('cables.cable')}</span>
                                <span role="columnheader">{t('cables.placement')}</span>
                                <span role="columnheader">{t('cables.conduit')}</span>
                            </div>
                        )}
                        {list.map((row) => {
                            const problem = cableProblem(row),
                                proposal = proposedCable(row)
                            return (
                                <div key={row.id} className={'cablerow' + (chosen.has(row.id) ? ' on' : '')} role="row" data-circuit={row.id}>
                                    <input type="checkbox" id={'cables-pick-' + row.id} aria-label={t('cables.pick', {name: row.title})} checked={chosen.has(row.id)} onChange={(event) => toggle([row.id], event.target.checked)} />
                                    <button type="button" className="linklike" onClick={() => onNavigate({to: 'circuits', circuit: row.id})}>
                                        <b>{row.title || t('circuits.noName')}</b>
                                        <small className="soft">{contentsOf(t, row)}</small>
                                    </button>
                                    <span className="breaker">
                                        <BreakerField id={'cables-breaker-' + row.id} row={row} onChange={(breaker) => change([row.id], breaker)} aria-label={t('cables.breaker') + ' ' + row.title} />
                                        {row.poles > 2 && <small className="soft num">{row.poles}P</small>}
                                    </span>
                                    <span className="cablecell">
                                        <LineField
                                            id={'cables-cable-' + row.id}
                                            list="cable-choices"
                                            aria-label={t('cables.cable') + ' ' + row.title}
                                            className={problem ? 'wrong' : ''}
                                            title={problem ? t('cables.problem.' + problem, {amp: row.amp, largest: largestBreaker(row.cable) ?? ''}) : undefined}
                                            value={row.cable}
                                            placeholder={proposal ? t('cables.usually', {cable: proposal}) : t('cables.notYet')}
                                            onDone={(kabel) => change([row.id], {kabel})}
                                        />
                                        {!row.cable && proposal && (
                                            <button id={'cables-take-' + row.id} type="button" className="iconbtn" title={t('cables.useProposal', {cable: proposal})} aria-label={t('cables.useProposal', {cable: proposal})} onClick={() => change([row.id], {kabel: proposal})}>
                                                <Icon name="check" size={16} />
                                            </button>
                                        )}
                                    </span>
                                    <select id={'cables-placement-' + row.id} aria-label={t('cables.placement') + ' ' + row.title} className={row.placement ? '' : 'empty'} value={row.placement} onChange={(event) => change([row.id], {plaatsing: event.target.value})}>
                                        {CABLE_PLACEMENTS.map((placement) => (
                                            <option key={placement} value={placement}>
                                                {placement ? placementLabel(placement) : t('cables.choose')}
                                            </option>
                                        ))}
                                    </select>
                                    <label className="checkfield conduit">
                                        <input type="checkbox" id={'cables-conduit-' + row.id} aria-label={t('cables.conduit') + ' ' + row.title} checked={row.conduit} disabled={!hasPlacement({plaatsing: row.placement})} onChange={(event) => change([row.id], {inbuis: event.target.checked})} />
                                        {narrow && t('cables.conduit')}
                                    </label>
                                    {problem && <p className="problem">{t('cables.problem.' + problem, {amp: row.amp, largest: largestBreaker(row.cable) ?? ''})}</p>}
                                </div>
                            )
                        })}
                    </div>
                </section>
            ))}
            {differentials.length > 0 && (
                <section className="card stack" ref={differentialsRef} id="cables-differentials">
                    <h2>{t('cables.differentials.title')}</h2>
                    <p className="soft">{t('cables.differentials.intro')}</p>
                    {differentials.map((row) => (
                        <div key={row.id} className="diffrow" data-differential={row.id}>
                            <span>
                                <b>{row.kind === 'main' ? t('cables.differentials.main') : row.name || t('cables.differentials.unnamed')}</b>
                                <small className="soft">
                                    {row.board}
                                    {row.kind === 'diff' && ' · ' + counted(t, 'cables.differentials.circuits', row.circuits)}
                                </small>
                            </span>
                            <label className="field">
                                {t('cables.differentials.sensitivity')}
                                <select id={'diff-delta-' + row.id} value={row.delta} onChange={(event) => setProject((current) => withDifferential(current, row.id, {delta: event.target.value ? Number(event.target.value) : ''}))}>
                                    <option value="">{t('cables.choose')}</option>
                                    {[...new Set([...SENSITIVITIES, ...(row.delta ? [row.delta] : [])])].map((value) => (
                                        <option key={value} value={value}>
                                            {value} mA
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="field">
                                {t('cables.differentials.type')}
                                <select id={'diff-type-' + row.id} value={row.diffType} onChange={(event) => setProject((current) => withDifferential(current, row.id, {diffType: event.target.value}))}>
                                    <option value="">{t('cables.choose')}</option>
                                    {[...new Set([...DIFF_TYPES, ...(row.diffType ? [row.diffType] : [])])].map((value) => (
                                        <option key={value} value={value}>
                                            {value}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        </div>
                    ))}
                    <p className="soft">{t('cables.differentials.where')}</p>
                </section>
            )}
            {selected.length > 0 && (
                <div className="bulkbar card" id="cables-bulk" role="region" aria-label={t('cables.bulk.label')}>
                    <div className="spread">
                        <b>{counted(t, 'cables.bulk.chosen', selected.length)}</b>
                        <button id="cables-bulk-clear" type="button" className="btn quiet" onClick={() => setChosen(new Set())}>
                            {t('cables.bulk.clear')}
                        </button>
                    </div>
                    <div className="bulkfields">
                        <input id="cables-bulk-cable" list="cable-choices" value={bulk.kabel} placeholder={t('cables.bulk.cable')} aria-label={t('cables.cable')} onChange={(event) => setBulk({...bulk, kabel: event.target.value})} />
                        <select id="cables-bulk-placement" value={bulk.plaatsing} aria-label={t('cables.placement')} onChange={(event) => setBulk({...bulk, plaatsing: event.target.value})}>
                            <option value="">{t('cables.bulk.placement')}</option>
                            {CABLE_PLACEMENTS.filter(Boolean).map((placement) => (
                                <option key={placement} value={placement}>
                                    {placementLabel(placement)}
                                </option>
                            ))}
                        </select>
                        <select id="cables-bulk-conduit" value={bulk.inbuis} aria-label={t('cables.conduit')} onChange={(event) => setBulk({...bulk, inbuis: event.target.value})}>
                            <option value="">{t('cables.bulk.conduit')}</option>
                            <option value="yes">{t('cables.bulk.inConduit')}</option>
                            <option value="no">{t('cables.bulk.noConduit')}</option>
                        </select>
                        <button
                            id="cables-bulk-apply"
                            type="button"
                            className="btn go"
                            disabled={!Object.keys(patchOfBulk()).length}
                            onClick={() => {
                                change(
                                    selected.map((row) => row.id),
                                    patchOfBulk(),
                                )
                                done(selected.length)
                            }}
                        >
                            {counted(t, 'cables.bulk.apply', selected.length)}
                        </button>
                        {proposals.length > 0 && (
                            <button
                                id="cables-bulk-proposals"
                                type="button"
                                className="btn proposal"
                                title={t('cables.proposalTitle')}
                                onClick={() => {
                                    const cableOf = new Map(proposals.map((row) => [row.id, proposedCable(row)]))
                                    change([...cableOf.keys()], (id) => ({...patchOfBulk(), kabel: cableOf.get(id)}))
                                    done(proposals.length)
                                }}
                            >
                                {counted(t, 'cables.bulk.proposals', proposals.length)}
                            </button>
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}
