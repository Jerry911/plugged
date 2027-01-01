// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Kringen zoeken: everything is on the plan, and nobody knows yet what is on which breaker. Switch one breaker off and tap on the plan what has
// no power any more: it becomes B1, B2, B3 (model/findCircuits.js). A lamp asks for its switch and a switch for its lamp. Every tap is in the
// project at once; Eendraadschema maken makes the circuits of them at the end.
import {useEffect, useMemo, useRef, useState} from 'react'
import Icon from '../../components/Icon.jsx'
import ZoomControls from '../../components/ZoomControls.jsx'
import ZoomPane from '../../components/ZoomPane.jsx'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {freeCircuitLetter} from '../../model/circuitPoints.js'
import {dropPoint, findablePoints, findProgress, foundCircuits, groupAt, isComplete, tapSymbol} from '../../model/findCircuits.js'
import {markOf} from '../../model/generateOneWire.js'
import {SHEET_SIZES} from '../../model/planPaper.js'
import {SituationSheet} from '../situation/SituationSheet.jsx'
import {Bar, counted} from './parts.jsx'

const {width: WIDTH, height: HEIGHT} = SHEET_SIZES.a4
const ROUND_KEY = 'plugged.findRound'
const remembered = () => {
    try {
        return localStorage.getItem(ROUND_KEY) || ''
    } catch {
        return ''
    }
}
const remember = (letter) => {
    try {
        if (letter) localStorage.setItem(ROUND_KEY, letter)
        else localStorage.removeItem(ROUND_KEY)
    } catch {
        // storage blocked: after a reload the circuit is chosen again
    }
}
const validLetter = (text) => /^[A-Z]{1,3}$/.test(text)

/** At the board: which breaker goes off. before = the circuit that was just done (its breaker goes on again first). */
function Breaker({points, suggestion, before, onStart, onMake}) {
    const {t} = useTranslation(),
        [letter, setLetter] = useState(suggestion),
        found = foundCircuits(points),
        {done, total} = findProgress(points),
        loose = points.some((point) => !point.linked && point.number != null),
        ready = total > 0 && done === total
    return (
        <div className="stack" id="find-breaker">
            <section className="card stack findcard">
                <div className="spread">
                    <h2>{ready ? t('find.allFound') : t('find.title')}</h2>
                    <span className="soft num">{t('find.progress', {done, total})}</span>
                </div>
                <Bar value={done} total={total} label={t('find.progress', {done, total})} />
                <p className="safety" role="note">
                    <Icon name="warning" size={18} />
                    <span>{t('testing.safety')}</span>
                </p>
                {before && (
                    <p id="find-before" className="findbefore">
                        <Icon name="check" size={18} /> <span>{t('find.before', {letter: before})}</span>
                    </p>
                )}
                <label className="findletter">
                    <span>{t('find.switchOff')}</span>
                    <input id="find-letter" value={letter} maxLength={3} autoCapitalize="characters" autoComplete="off" aria-label={t('find.letter')} onChange={(event) => setLetter(event.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} />
                </label>
                <p className="soft">{t('find.letterHint')}</p>
                <button id="find-start" type="button" className={'btn big wide' + (ready ? '' : ' go')} disabled={!validLetter(letter)} onClick={() => onStart(letter)}>
                    {t('find.isOff', {letter: letter || '…'})} <Icon name="chevronRight" />
                </button>
            </section>
            {found.length > 0 && (
                <section className="card stack" id="find-found">
                    <h3>{t('find.found')}</h3>
                    <div className="findcircuits">
                        {found.map((circuit) => (
                            <button key={circuit.letter} id={'find-again-' + circuit.letter} type="button" className="testboard" title={t('find.again', {letter: circuit.letter})} onClick={() => onStart(circuit.letter)}>
                                <b>{circuit.letter}</b>
                                <span className="num">{counted(t, 'find.points', circuit.points)}</span>
                            </button>
                        ))}
                    </div>
                    {loose && (
                        <>
                            <p className="soft">{t('find.makeText')}</p>
                            <button id="find-make" type="button" className={'btn big wide' + (ready ? ' go' : '')} onClick={onMake}>
                                <Icon name="schema" /> {t('find.make')}
                            </button>
                        </>
                    )}
                </section>
            )}
        </div>
    )
}

/** In the house: the plan with a button on every symbol, and what to do next under it. */
function Tapping({project, setProject, points, letter, narrow, onDone}) {
    const {t} = useTranslation(),
        [page, setPage] = useState(() => points.find((point) => point.letter === letter)?.page ?? points[0]?.page ?? 0),
        [open, setOpen] = useState(null),
        // what the last tap did or what stands in the way: {said, point}
        [note, setNote] = useState(null),
        here = points.filter((point) => point.page === page),
        // on a phone the plan is as high as the room there is: swipe for the rest
        [zoom, setZoom] = useState(() => (narrow ? Math.min(3, Math.max(1, (innerHeight * 0.5) / ((innerWidth - 24) * (HEIGHT / WIDTH)))) : 1)),
        pane = useRef(null),
        group = open == null ? null : groupAt(points, letter, open),
        // gone with Ongedaan maken: nothing is open any more
        active = group?.points.length ? group : null,
        complete = !!active && isComplete(active),
        sheets = project.sit.map((sheet, index) => ({index, name: sheet.name, count: points.filter((point) => point.page === index).length})).filter((sheet) => sheet.count),
        own = foundCircuits(points).find((circuit) => circuit.letter === letter),
        mark = active ? markOf(letter, open) : ''
    // the drawing in view, not the empty sheet around it
    useEffect(() => {
        if (!here.length) return
        const xs = here.map((point) => point.x),
            ys = here.map((point) => point.y),
            margin = 18,
            clamp = (value) => Math.min(1, Math.max(0, value))
        pane.current?.showBox?.({x0: clamp((Math.min(...xs) - margin) / WIDTH), x1: clamp((Math.max(...xs) + margin) / WIDTH), y0: clamp((Math.min(...ys) - margin) / HEIGHT), y1: clamp((Math.max(...ys) + margin) / HEIGHT)})
    }, [page])
    const tap = (id, options) => {
        const result = tapSymbol(project, letter, active ? open : null, id, options)
        if (result.project !== project) setProject(result.project)
        setOpen(result.open)
        setNote(result.said ? {said: result.said, point: result.point} : null)
    }
    const close = () => {
        setOpen(null)
        setNote(null)
    }
    const stateOf = (point) =>
        active && point.letter === letter && point.number === open && !point.linked ? 'open' : point.letter === letter && point.number != null ? 'mine' : point.linked || (point.letter && point.number != null) ? 'other' : 'free'
    const blocked = note && ['linked', 'taken', 'needSwitch', 'needLamp', 'known'].includes(note.said)
    return (
        <div className="finding" id="find-tapping">
            <nav className="spread testnav">
                <button id="find-back" type="button" className="btn quiet" onClick={() => onDone(false)}>
                    <Icon name="back" /> {t('find.toBreaker')}
                </button>
                <b className="findtag">{t('find.off', {letter})}</b>
            </nav>
            {sheets.length > 1 && (
                <div className="filters" role="group" aria-label={t('find.sheets')}>
                    {sheets.map((sheet) => (
                        <button key={sheet.index} id={'find-sheet-' + sheet.index} type="button" className={sheet.index === page ? 'on' : ''} aria-pressed={sheet.index === page} onClick={() => setPage(sheet.index)}>
                            {sheet.name}
                        </button>
                    ))}
                </div>
            )}
            <div className="findplan">
                <ZoomPane zoom={zoom} onZoom={setZoom} api={pane}>
                    <div className="findsheet" style={{width: zoom * 100 + '%'}}>
                        <div aria-hidden="true">
                            <SituationSheet project={project} page={project.sit[page]} number={1} total={1} title="" />
                        </div>
                        {here.map((point) => {
                            const state = stateOf(point),
                                text = point.number != null || point.linked ? point.mark || point.letter || '' : ''
                            return (
                                <button
                                    key={point.id}
                                    type="button"
                                    data-symbol={point.id}
                                    className={'findpoint ' + state}
                                    style={{left: (point.x / WIDTH) * 100 + '%', top: (point.y / HEIGHT) * 100 + '%'}}
                                    aria-label={t('find.kinds.' + point.kind) + (text ? ' ' + text : '')}
                                    aria-pressed={state === 'mine' || state === 'open'}
                                    onClick={() => tap(point.id)}
                                >
                                    {state !== 'free' && text}
                                </button>
                            )
                        })}
                    </div>
                </ZoomPane>
                <ZoomControls zoom={zoom} setZoom={(level) => pane.current?.zoomTo(level)} idPrefix="find-zoom" />
            </div>
            <section className={'findbar' + (active ? ' open' : '')} id="find-bar" role="status">
                {active ? (
                    <div className="findtext">
                        <b>
                            {mark}: {[active.lights && counted(t, 'find.lamps', active.lights), active.controls && counted(t, 'find.switches', active.controls), active.others && counted(t, 'find.others', active.others)].filter(Boolean).join(', ')}
                        </b>
                        <span id="find-hint">{t(complete ? 'find.more' : active.controls ? 'find.tapLamps' : 'find.tapSwitch')}</span>
                    </div>
                ) : (
                    <div className="findtext">
                        <b>{t('find.tap')}</b>
                        <span>{own ? t('find.soFar', {letter, points: counted(t, 'find.points', own.points)}) : t('find.tapHint')}</span>
                    </div>
                )}
                {blocked && (
                    <p id="find-note" className="problem">
                        {t('find.notes.' + note.said, {letter: note.point.letter || '', mark: note.point.mark})}
                        {note.said === 'taken' && (
                            <button id="find-take" type="button" className="btn small" onClick={() => tap(note.point.id, {take: true})}>
                                {t('find.take', {letter})}
                            </button>
                        )}
                    </p>
                )}
                <div className="findactions">
                    {active ? (
                        <>
                            <button id="find-point-done" type="button" className="btn go big" disabled={!complete} onClick={close}>
                                <Icon name="check" /> {t('find.pointDone', {mark})}
                            </button>
                            {!complete && (
                                <button id="find-point-anyway" type="button" className="btn big" onClick={close}>
                                    {t(active.controls ? 'find.noLamp' : 'find.noSwitch')}
                                </button>
                            )}
                            <button
                                id="find-point-drop"
                                type="button"
                                className="btn quiet big"
                                onClick={() => {
                                    setProject(dropPoint(project, letter, open))
                                    close()
                                }}
                            >
                                {t('common.cancel')}
                            </button>
                        </>
                    ) : (
                        <button id="find-circuit-done" type="button" className={'btn big' + (own ? ' go' : '')} onClick={() => onDone(!!own)}>
                            <Icon name={own ? 'check' : 'chevronRight'} /> {t(own ? 'find.circuitDone' : 'find.nothing', {letter})}
                        </button>
                    )}
                </div>
            </section>
        </div>
    )
}

/** onNavigate({to: 'plan', make: true}) opens Eendraadschema maken. */
export default function FindRound({project, setProject, narrow, onNavigate, onBusy}) {
    const {t} = useTranslation(),
        points = useMemo(() => findablePoints(project), [project]),
        [letter, setLetter] = useState(() => (validLetter(remembered()) && points.length ? remembered() : null)),
        [before, setBefore] = useState(null)
    useEffect(() => remember(letter), [letter])
    useEffect(() => {
        onBusy?.(!!letter)
        return () => onBusy?.(false)
    }, [letter, onBusy])
    if (!points.length)
        return (
            <section className="card stack" id="find-empty">
                <p className="lead">{t('find.empty')}</p>
                <button type="button" className="btn go big start" onClick={() => onNavigate({to: 'plan'})}>
                    {t('find.toPlan')} <Icon name="chevronRight" />
                </button>
            </section>
        )
    if (letter)
        return (
            <Tapping
                key={letter}
                {...{project, setProject, points, letter, narrow}}
                onDone={(done) => {
                    setBefore(done ? letter : null)
                    setLetter(null)
                    scrollTo?.(0, 0)
                }}
            />
        )
    return (
        <Breaker
            key={before || ''}
            points={points}
            before={before}
            suggestion={freeCircuitLetter(project, before || '')}
            onStart={(next) => {
                setLetter(next)
                scrollTo?.(0, 0)
            }}
            onMake={() => onNavigate({to: 'plan', make: true})}
        />
    )
}
