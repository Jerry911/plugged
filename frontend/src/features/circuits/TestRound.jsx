// SPDX-License-Identifier: AGPL-3.0-only
// The test round, made for a phone in the hand: choose a board, switch one breaker off, walk along the points of that circuit and tap what lost
// its power. Every tap is in the project right away, so a call, a locked screen or an empty battery costs nothing. A circuit only counts as
// tested when the user says so and every point on it was seen without power.
import {useEffect, useMemo, useState} from 'react'
import Icon from '../../components/Icon.jsx'
import Overlay from '../../components/Overlay.jsx'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {ASSUMED, TESTED, withCheck, withTest} from '../../model/checks.js'
import {nextToTest, perBoard, ROW_FILTERS, testProgress} from '../../model/circuitRows.js'
import {controlsOf, otherCandidates, typeOfNew, withLoosePoint, withMovedPoint, withNewPoint} from '../../model/testRound.js'
import {allTypes, symbolName} from '../../symbols/symbolLibrary.js'
import {TextField} from './CircuitDetail.jsx'
import {Bar, breakerOf, contentsOf, counted, KIND_ICONS, MiniPlan, plainType, StatusChip, today} from './parts.jsx'

const APPLIANCES = ['Toestellen', 'Energie'],
    SHOWN_AT_ONCE = 40

/** Which board: the one that was begun first, each with how far it is. */
function Boards({rows, onRound}) {
    const {t} = useTranslation(),
        boards = perBoard(rows.filter((row) => !row.feeder))
    return (
        <div className="stack">
            <p className="lead">{t('testing.intro')}</p>
            <Safety />
            <div className="boardcards">
                {boards.map(({page, board, rows: list}) => {
                    const {tested, total} = testProgress(list),
                        done = tested === total
                    return (
                        <button key={page} id={'test-board-' + page} type="button" className="card boardcard" onClick={() => onRound({board: page, circuit: null})}>
                            <span className="spread">
                                <b>{board}</b>
                                {done ? <Icon name="check" size={18} className="ok" /> : <Icon name="chevronRight" size={18} className="faint" />}
                            </span>
                            <Bar value={tested} total={total} label={board} />
                            <small className="soft num">{done ? t('testing.boardDone') : t('circuits.testedOf', {tested, total})}</small>
                        </button>
                    )
                })}
            </div>
        </div>
    )
}

function Safety() {
    const {t} = useTranslation()
    return (
        <p className="safety" role="note">
            <Icon name="warning" size={18} />
            <span>{t('testing.safety')}</span>
        </p>
    )
}

/** Something else went off: a symbol of the plan, a point of another circuit, or something that is not drawn yet. */
function SomethingElse({project, setProject, rows, row, onFound, onClose}) {
    const {t} = useTranslation(),
        [search, setSearch] = useState(''),
        [kind, setKind] = useState('socket'),
        [name, setName] = useState(''),
        [appliance, setAppliance] = useState('koelkast'),
        [control, setControl] = useState(''),
        controls = useMemo(() => controlsOf(project, row.node), [project, row.node]),
        candidates = useMemo(
            () =>
                otherCandidates(project, rows, row.id).map((entry) => ({...entry, name: entry.name || plainType(t, {kind: entry.socket ? 'socket' : '', typeName: entry.typeName})})),
            [project, rows, row.id, t],
        ),
        words = search.toLowerCase().split(/\s+/).filter(Boolean),
        found = candidates.filter((entry) => words.every((word) => [entry.name, entry.typeName, entry.room, entry.circuit, entry.sheet].join(' ').toLowerCase().includes(word))),
        appliances = allTypes(project).filter((symbol) => APPLIANCES.includes(symbol.cat) && symbol.place && (symbol.parents || []).includes('kring')),
        take = (entry) => {
            if (entry.kind === 'loose') {
                const {project: next, id} = withLoosePoint(project, row.id, entry.id)
                setProject(next)
                return onFound(id, t('testing.else.added', {name: entry.name}))
            }
            if (entry.movable) {
                setProject(withMovedPoint(project, row.id, entry.id))
                return onFound(entry.id, t('testing.else.moved', {name: entry.name, circuit: entry.circuit}))
            }
            onFound(null, t('testing.else.noted', {name: entry.name, circuit: entry.circuit}), t('testing.else.note', {name: entry.name, circuit: entry.circuit}))
        }
    return (
        <Overlay id="test-else" side title={t('testing.else.title')} onClose={onClose}>
            <div className="stack wide">
                <section className="stack">
                    <h3>{t('testing.else.known')}</h3>
                    <label className="searchfield">
                        <Icon name="search" size={17} />
                        <input id="test-else-search" type="search" value={search} placeholder={t('testing.else.search')} aria-label={t('testing.else.search')} onChange={(event) => setSearch(event.target.value)} />
                    </label>
                    <div className="candidates">
                        {found.slice(0, SHOWN_AT_ONCE).map((entry) => (
                            <button key={entry.kind + entry.id} type="button" className="candidate" data-candidate={entry.id} onClick={() => take(entry)}>
                                <span>
                                    <b>{entry.name}</b>
                                    <small className="soft">{[entry.room || entry.sheet, entry.circuit ? t('testing.else.nowOn', {circuit: entry.circuit}) : t('testing.else.noCircuit')].filter(Boolean).join(' · ')}</small>
                                </span>
                                <span className="chip">{t(entry.kind === 'loose' ? 'testing.else.connect' : entry.movable ? 'testing.else.move' : 'testing.else.write')}</span>
                            </button>
                        ))}
                        {found.length > SHOWN_AT_ONCE && <p className="soft">{t('testing.else.more', {count: found.length - SHOWN_AT_ONCE})}</p>}
                        {!found.length && <p className="soft">{t('testing.else.nothing')}</p>}
                    </div>
                </section>
                <section className="stack">
                    <h3>{t('testing.else.new')}</h3>
                    <div className="segments" role="group" aria-label={t('testing.else.new')}>
                        {['socket', 'light', 'appliance'].map((option) => (
                            <button key={option} id={'test-new-' + option} type="button" className={kind === option ? 'on' : ''} aria-pressed={kind === option} onClick={() => setKind(option)}>
                                <Icon name={KIND_ICONS[option]} /> {t('testing.else.kinds.' + option)}
                            </button>
                        ))}
                    </div>
                    {kind === 'appliance' && (
                        <label className="field">
                            {t('testing.else.which')}
                            <select id="test-new-type" value={appliance} onChange={(event) => setAppliance(event.target.value)}>
                                {appliances.map((symbol) => (
                                    <option key={symbol.k} value={symbol.k}>
                                        {symbolName(symbol)}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    <label className="field">
                        {t('testing.else.where')}
                        <input id="test-new-name" value={name} maxLength={60} placeholder={t('testing.else.whereHint')} onChange={(event) => setName(event.target.value)} />
                    </label>
                    {kind === 'light' && controls.length > 0 && (
                        <label className="field">
                            {t('testing.else.control')}
                            <select id="test-new-control" value={control} onChange={(event) => setControl(event.target.value)}>
                                <option value="">{t('testing.else.controlUnknown')}</option>
                                {controls.map(({id, name: label}) => (
                                    <option key={id} value={id}>
                                        {label}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    <button
                        id="test-new-add"
                        type="button"
                        className="btn go"
                        onClick={() => {
                            const {project: next, id} = withNewPoint(project, row.id, typeOfNew(project, kind === 'appliance' ? appliance : kind), name, kind === 'light' ? control || null : null)
                            setProject(next)
                            onFound(id, t('testing.else.drawn'))
                        }}
                    >
                        <Icon name="add" /> {t('testing.else.add')}
                    </button>
                    <small className="soft">{t('testing.else.placeLater')}</small>
                </section>
            </div>
        </Overlay>
    )
}

/** One circuit with its breaker off. */
function Circuit({project, setProject, rows, row, userName, onStatus, onRound, onNavigate}) {
    const {t, locale} = useTranslation(),
        [other, setOther] = useState(false),
        numbers = useMemo(() => new Map(row.points.map((point, index) => [point.id, index + 1])), [row]),
        // a circuit that was tested before is only started again when the user asks for it
        finished = row.status === TESTED,
        // (a point that went to another circuit since is no longer looked at here)
        here = (ids) => new Set((ids || []).filter((id) => numbers.has(id))),
        off = finished && !row.check?.off?.length ? new Set(numbers.keys()) : here(row.check?.off),
        on = here(row.check?.on),
        open = row.points.filter((point) => !off.has(point.id) && !on.has(point.id)),
        next = nextToTest(rows, row.id),
        later = nextToTest(
            rows.filter((candidate) => candidate.page === row.page),
            row.id,
        ),
        stateOf = (id) => (off.has(id) ? 'off' : on.has(id) ? 'on' : ''),
        mark = (id, state) => {
            const wanted = stateOf(id) === state ? '' : state,
                without = (list) => (list || []).filter((other) => other !== id)
            setProject((current) => {
                const check = current.checks?.[row.id] || {}
                return withCheck(current, row.id, {
                    status: ASSUMED,
                    empty: false,
                    off: [...without(check.off), ...(wanted === 'off' ? [id] : [])],
                    on: [...without(check.on), ...(wanted === 'on' ? [id] : [])],
                })
            })
        },
        everythingOff = () => setProject((current) => withCheck(current, row.id, {status: ASSUMED, empty: false, off: row.points.filter((point) => !on.has(point.id)).map((point) => point.id)})),
        finish = (empty = false) => {
            setProject((current) => withTest(current, row.id, {pointIds: row.points.map((point) => point.id), off: [...off], on: [...on], empty, date: today(), by: userName}))
            onStatus?.(t(empty || (!open.length && !on.size) ? 'testing.saved' : 'testing.kept', {name: row.title || t('circuits.noName')}))
            goOn()
        },
        goOn = () => {
            onRound({board: next && next.page === row.page ? row.page : null, circuit: next && next.page === row.page ? next.id : null})
            scrollTo?.(0, 0)
        },
        list = rows.filter((candidate) => candidate.page === row.page && !candidate.feeder),
        sheets = [...new Set(row.points.flatMap((point) => point.places.map((place) => place.page)))].sort((a, b) => a - b),
        complete = row.points.length > 0 && !open.length && !on.size
    return (
        <div className="testcircuit stack" data-circuit={row.id}>
            <nav className="spread testnav">
                <button id="test-back" type="button" className="btn quiet" onClick={() => onRound({board: row.page, circuit: null})}>
                    <Icon name="back" /> {row.board}
                </button>
                <span className="soft num">
                    {t('testing.position', {number: list.indexOf(row) + 1, total: list.length})}
                </span>
            </nav>
            <header className="stack testhead">
                <div className="spread">
                    <h1>{row.title || t('circuits.noName')}</h1>
                    <span className="breakertag num">{breakerOf(row)}</span>
                </div>
                {finished ? <StatusChip row={row} withDate /> : <Safety />}
            </header>
            {!finished && (
                <ol className="teststeps">
                    <li>{t('testing.step1', {name: row.title || t('circuits.noName'), breaker: breakerOf(row)})}</li>
                    <li>{t(row.points.length ? 'testing.step2' : 'testing.step2Empty')}</li>
                </ol>
            )}
            {(row.check?.ask || row.check?.sure) && (
                <div className="knownnote">
                    <Icon name="note" size={18} />
                    <span>
                        {row.check.ask && <b>{row.check.ask}</b>}
                        {row.check.sure && <small>{t('testing.known', {text: row.check.sure})}</small>}
                    </span>
                </div>
            )}
            {sheets.map((sheet) => (
                <MiniPlan key={sheet} id={'test-plan-' + sheet} project={project} page={sheet} row={row} numbers={numbers} stateOf={stateOf} onPoint={finished ? undefined : (id) => mark(id, 'off')} />
            ))}
            {row.points.length > 0 ? (
                <ul className="testpoints">
                    {row.points.map((point) => (
                        <li key={point.id} className={stateOf(point.id)} data-point={point.id}>
                            <span className="pointnumber num">{numbers.get(point.id)}</span>
                            <span className="pointname">
                                <b>
                                    {point.name || plainType(t, point)}
                                    {point.count > 1 && ' × ' + point.count}
                                </b>
                                <small className="soft">{[point.name ? plainType(t, point) : '', ...point.plugged, point.places[0]?.room || (point.places.length ? '' : t('circuits.notPlaced')), point.controlledBy].filter(Boolean).join(' · ')}</small>
                            </span>
                            {!finished && (
                                <span className="offon" role="group" aria-label={point.name || point.typeName}>
                                    <button type="button" className={'offbtn' + (off.has(point.id) ? ' on' : '')} aria-pressed={off.has(point.id)} data-mark="off" onClick={() => mark(point.id, 'off')}>
                                        <Icon name="check" size={18} /> {t('testing.off')}
                                    </button>
                                    <button type="button" className={'onbtn' + (on.has(point.id) ? ' on' : '')} aria-pressed={on.has(point.id)} title={t('testing.staysOnTitle')} data-mark="on" onClick={() => mark(point.id, 'on')}>
                                        <Icon name="bolt" size={18} /> {t('testing.staysOn')}
                                    </button>
                                </span>
                            )}
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="card soft">{t('testing.nothingDrawn')}</p>
            )}
            {!finished && (
                <button id="test-something-else" type="button" className="btn wide" onClick={() => setOther(true)}>
                    <Icon name="add" /> {t('testing.somethingElse')}
                </button>
            )}
            {on.size > 0 && !finished && <p className="problem">{t(on.size === 1 ? 'testing.staysOnNote.one' : 'testing.staysOnNote.many', {count: on.size})}</p>}
            <TextField id="test-ask" label={t('circuits.ask')} hint={t('circuits.askHint')} value={row.check?.ask || ''} onDone={(ask) => setProject((current) => withCheck(current, row.id, {ask}))} />
            <TextField id="test-fix" label={t('circuits.fix')} hint={t('circuits.fixHint')} value={row.check?.fix || ''} onDone={(fix) => setProject((current) => withCheck(current, row.id, {fix}))} />
            <div className="testactions">
                {finished ? (
                    <>
                        <button id="test-again" type="button" className="btn" onClick={() => setProject((current) => withCheck(current, row.id, {status: ASSUMED, off: [], on: [], empty: false, date: '', by: ''}))}>
                            <Icon name="refresh" /> {t('circuits.testAgain')}
                        </button>
                        <button id="test-next" type="button" className="btn go big" onClick={goOn}>
                            {t(later ? 'testing.next' : 'testing.toBoards')} <Icon name="chevronRight" />
                        </button>
                    </>
                ) : complete ? (
                    <button id="test-done" type="button" className="btn go big wide" onClick={() => finish()}>
                        <Icon name="check" /> {t('testing.done')}
                    </button>
                ) : (
                    <>
                        {row.points.length > 0 && open.length > 0 ? (
                            <button id="test-all-off" type="button" className="btn go big" onClick={everythingOff}>
                                <Icon name="check" /> {t(off.size || on.size ? 'testing.restOff' : 'testing.allOff')}
                            </button>
                        ) : null}
                        {!row.points.length && (
                            <button id="test-empty" type="button" className="btn go big" onClick={() => finish(true)}>
                                <Icon name="check" /> {t('testing.empty')}
                            </button>
                        )}
                        <button id="test-later" type="button" className="btn big" onClick={() => (off.size || on.size ? finish() : goOn())}>
                            {t(off.size || on.size ? 'testing.keepAndNext' : 'testing.skip')}
                        </button>
                    </>
                )}
            </div>
            {other && (
                <SomethingElse
                    project={project}
                    setProject={setProject}
                    rows={rows}
                    row={row}
                    onClose={() => setOther(false)}
                    onFound={(id, message, note) => {
                        setProject((current) => {
                            const check = current.checks?.[row.id] || {}
                            return withCheck(current, row.id, {
                                status: ASSUMED,
                                empty: false,
                                ...(id ? {off: [...(check.off || []).filter((known) => known !== id), id]} : {}),
                                ...(note ? {ask: [check.ask, note].filter(Boolean).join('\n')} : {}),
                            })
                        })
                        setOther(false)
                        onStatus?.(message)
                    }}
                />
            )}
            {finished && row.date && <small className="soft">{t('testing.when', {date: new Date(row.date + 'T12:00:00').toLocaleDateString(locale, {dateStyle: 'long'}), by: row.by || '–'})}</small>}
            <button type="button" className="btn quiet" onClick={() => onNavigate({to: 'circuits', circuit: row.id})}>
                {t('testing.details')}
            </button>
        </div>
    )
}

export default function TestRound(props) {
    const {rows, round, onRound} = props,
        {t} = useTranslation(),
        row = rows.find((candidate) => candidate.id === round.circuit),
        list = rows.filter((candidate) => candidate.page === round.board && !candidate.feeder)
    // the board or circuit is gone (undone, or changed by somebody else)
    useEffect(() => {
        if (round.circuit && !row) onRound({board: null, circuit: null})
    }, [round, row, onRound])
    if (row) return <Circuit key={row.id} {...props} row={row} />
    if (round.board == null || !list.length) return <Boards rows={rows} onRound={onRound} />
    const {tested, total} = testProgress(list),
        first = list.find(ROW_FILTERS.toTest)
    return (
        <div className="stack" id="test-board">
            <button id="test-boards" type="button" className="btn quiet start" onClick={() => onRound({board: null, circuit: null})}>
                <Icon name="back" /> {t('testing.boards')}
            </button>
            <section className="card stack">
                <div className="spread">
                    <h2>{list[0].board}</h2>
                    <span className="soft num">{t('circuits.testedOf', {tested, total})}</span>
                </div>
                <Bar value={tested} total={total} label={list[0].board} />
                {first ? (
                    <button id="test-start" type="button" className="btn go big wide" onClick={() => onRound({board: round.board, circuit: first.id})}>
                        <Icon name="play" /> {t(tested ? 'testing.goOn' : 'testing.start', {name: first.title || t('circuits.noName')})}
                    </button>
                ) : (
                    <p className="lead">{t('testing.boardDone')}</p>
                )}
                <div className="circuitrows">
                    {list.map((candidate) => {
                        const looked = new Set([...(candidate.check?.off || []), ...(candidate.check?.on || [])]),
                            seen = candidate.points.filter((point) => looked.has(point.id)).length
                        return (
                            <button key={candidate.id} id={'test-pick-' + candidate.id} type="button" className="circuitrow" onClick={() => onRound({board: round.board, circuit: candidate.id})}>
                                <span className="circuit-breaker num">{breakerOf(candidate)}</span>
                                <span className="circuit-what">
                                    <b>{candidate.title || t('circuits.noName')}</b>
                                    <small>{candidate.status !== TESTED && seen ? counted(t, 'testing.seen', seen, {total: candidate.points.length}) : contentsOf(t, candidate)}</small>
                                </span>
                                <StatusChip row={candidate} />
                            </button>
                        )
                    })}
                </div>
            </section>
        </div>
    )
}
