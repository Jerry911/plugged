// SPDX-License-Identifier: AGPL-3.0-only
// Kringen: every circuit of the house in one list, per board, with how certain it is and what is still missing. Four ways to work on them: the
// list (look something up, change one), finding them with the breaker when the plan has no numbers yet (FindRound), testing (walk through the house with a phone, TestRound) and the cables of many at once (CableTable).
import {useEffect, useMemo, useState} from 'react'
import Icon from '../../components/Icon.jsx'
import Overlay from '../../components/Overlay.jsx'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {circuitRows, matchesRow, perBoard, ROW_FILTERS, testProgress} from '../../model/circuitRows.js'
import CableTable from './CableTable.jsx'
import CircuitDetail from './CircuitDetail.jsx'
import FindRound from './FindRound.jsx'
import {Bar, breakerOf, contentsOf, counted, StatusChip} from './parts.jsx'
import TestRound from './TestRound.jsx'

const VIEWS = [
        ['list', 'list'],
        ['find', 'phone'],
        ['test', 'bolt'],
        ['cables', 'cable'],
    ],
    FILTERS = ['all', 'toTest', 'tested', 'noCable', 'toAsk', 'toFix']

function CircuitRow({row, chosen, onChoose}) {
    const {t} = useTranslation()
    return (
        <button id={'circuit-' + row.id} type="button" className={'circuitrow' + (chosen ? ' on' : '')} aria-current={chosen || undefined} onClick={onChoose}>
            <span className="circuit-breaker num">{breakerOf(row)}</span>
            <span className="circuit-what">
                <b>{row.title || t('circuits.noName')}</b>
                <small>{[contentsOf(t, row), row.cable, row.rooms.slice(0, 3).join(', ') + (row.rooms.length > 3 ? '…' : '')].filter(Boolean).join(' · ')}</small>
            </span>
            <span className="circuit-marks">
                {row.check?.fix && <Icon name="tools" size={16} label={t('circuits.toFix')} />}
                {(row.check?.ask || row.stayedOn > 0) && <Icon name="question" size={16} label={t('circuits.toAsk')} />}
            </span>
            <StatusChip row={row} />
            <Icon name="chevronRight" size={16} className="faint" />
        </button>
    )
}

// The test round is remembered on this device: whoever walks through the house also looks at the plan, answers a call or locks the screen
const ROUND_KEY = 'plugged.testRound'
const unfinishedRound = (rows) => {
    try {
        const round = JSON.parse(localStorage.getItem(ROUND_KEY))
        return rows.some((row) => row.id === round?.circuit) ? {board: round.board, circuit: round.circuit} : null
    } catch {
        return null
    }
}
const rememberRound = (round) => {
    try {
        if (round) localStorage.setItem(ROUND_KEY, JSON.stringify(round))
        else localStorage.removeItem(ROUND_KEY)
    } catch {
        // storage blocked: the round starts over next time
    }
}

export default function CircuitsPage(props) {
    const {project, narrow, target} = props,
        {t} = useTranslation(),
        rows = useMemo(() => circuitRows(project), [project]),
        // back on this page, or after a reload: a test round goes on where it was
        [left] = useState(() => (target?.to === 'circuits' ? null : unfinishedRound(rows))),
        [view, setView] = useState(left ? 'test' : 'list'),
        [filter, setFilter] = useState('all'),
        [search, setSearch] = useState(''),
        [chosen, setChosen] = useState(null),
        // where the test round stands: {board: page or null, circuit: id or null}
        [round, setRound] = useState(left || {board: null, circuit: null}),
        [cableChoice, setCableChoice] = useState(null),
        // a breaker is off: the plan gets the whole page
        [finding, setFinding] = useState(false)
    // a job of the overview, or a circuit clicked in a drawing, leads here (App.jsx, navigate)
    useEffect(() => {
        if (target?.to !== 'circuits') return
        setView(target.view || 'list')
        setFilter(target.filter || 'all')
        setSearch('')
        setChosen(target.view ? null : target.circuit || null)
        if (target.view === 'test') setRound({board: target.page ?? null, circuit: target.circuit || null})
        setCableChoice(target.section || null)
    }, [target])
    useEffect(() => rememberRound(view === 'test' && round.circuit ? round : null), [view, round])
    const shown = rows.filter((row) => ROW_FILTERS[filter](row) && matchesRow(row, search)),
        selected = rows.find((row) => row.id === chosen),
        {tested, total} = testProgress(rows),
        showView = (next) => {
            setView(next)
            setCableChoice(null)
            setRound({board: null, circuit: null})
            scrollTo?.(0, 0)
        },
        startTest = (circuit) => {
            setChosen(null)
            setView('test')
            setRound({board: rows.find((row) => row.id === circuit)?.page ?? null, circuit})
            scrollTo?.(0, 0)
        },
        detail = selected && <CircuitDetail key={selected.id} {...props} row={selected} rows={rows} onTest={() => startTest(selected.id)} />
    const testing = (view === 'test' && round.circuit) || (view === 'find' && finding)
    return (
        <main className={'page circuits' + (view === 'cables' ? ' page-wide' : '') + (testing ? ' testing' : '')} id="page-circuits">
            {!testing && (
                <header className="spread pagehead">
                    <div>
                        <h1>{t('circuits.title')}</h1>
                        <p className="soft">{t('circuits.lead', {total: rows.length, tested, testable: total})}</p>
                    </div>
                    <div className="segments" role="group" aria-label={t('circuits.views.label')}>
                        {VIEWS.map(([id, icon]) => (
                            <button key={id} id={'circuits-view-' + id} type="button" className={view === id ? 'on' : ''} aria-pressed={view === id} onClick={() => showView(id)}>
                                <Icon name={icon} size={16} /> {t('circuits.views.' + id)}
                            </button>
                        ))}
                    </div>
                </header>
            )}
            {view === 'list' && (
                <div className={'circuits-list' + (selected && !narrow ? ' with-detail' : '')}>
                    <div className="stack">
                        <label className="searchfield">
                            <Icon name="search" size={17} />
                            <input id="circuits-search" type="search" value={search} placeholder={t('circuits.search')} aria-label={t('circuits.search')} onChange={(event) => setSearch(event.target.value)} />
                        </label>
                        <div className="filters" role="group" aria-label={t('circuits.filters.label')}>
                            {FILTERS.map((name) => (
                                <button key={name} id={'circuits-filter-' + name} type="button" className={filter === name ? 'on' : ''} aria-pressed={filter === name} onClick={() => setFilter(name)}>
                                    {t('circuits.filters.' + name)} <span className="num soft">{rows.filter(ROW_FILTERS[name]).length}</span>
                                </button>
                            ))}
                        </div>
                        {!rows.length && (
                            <div className="card stack" id="circuits-empty">
                                <p>{t('circuits.empty')}</p>
                                <button type="button" className="btn go" onClick={() => props.onNavigate({to: 'schema'})}>
                                    {t('circuits.toSchema')}
                                </button>
                            </div>
                        )}
                        {rows.length > 0 && !shown.length && (
                            <p className="card soft" id="circuits-none">
                                {t(filter === 'all' ? 'circuits.noneFound' : 'circuits.noneLeft')}
                            </p>
                        )}
                        {perBoard(shown).map(({page, board, rows: list}) => {
                            const progress = testProgress(rows.filter((row) => row.page === page))
                            return (
                                <section key={page} className="card board" data-board={page}>
                                    <header className="spread">
                                        <h2>{board}</h2>
                                        {progress.total > 0 && <span className="soft num">{t('circuits.testedOf', {tested: progress.tested, total: progress.total})}</span>}
                                    </header>
                                    <Bar value={progress.tested} total={progress.total} label={t('circuits.testedOf', {tested: progress.tested, total: progress.total})} />
                                    <div className="circuitrows">
                                        {list.map((row) => (
                                            <CircuitRow key={row.id} row={row} chosen={row.id === chosen} onChoose={() => setChosen(row.id === chosen && !narrow ? null : row.id)} />
                                        ))}
                                    </div>
                                </section>
                            )
                        })}
                    </div>
                    {selected && !narrow && (
                        <aside className="card detailpane" id="circuit-detail">
                            <header className="spread">
                                <h2>{selected.title || t('circuits.noName')}</h2>
                                <button id="circuit-detail-close" type="button" className="iconbtn" title={t('common.close')} aria-label={t('common.close')} onClick={() => setChosen(null)}>
                                    <Icon name="close" size={18} />
                                </button>
                            </header>
                            {detail}
                        </aside>
                    )}
                </div>
            )}
            {selected && narrow && view === 'list' && (
                <Overlay id="circuit-detail" side title={selected.title || t('circuits.noName')} onClose={() => setChosen(null)}>
                    {detail}
                </Overlay>
            )}
            {view === 'find' && <FindRound {...props} onBusy={setFinding} />}
            {view === 'test' && <TestRound {...props} rows={rows} round={round} onRound={setRound} />}
            {view === 'cables' && <CableTable {...props} rows={rows} section={cableChoice} />}
            {view === 'list' && filter === 'toTest' && shown.length > 0 && narrow && (
                <button type="button" id="circuits-start-test" className="btn go big wide stick" onClick={() => showView('test')}>
                    <Icon name="bolt" /> {counted(t, 'circuits.startTest', shown.length)}
                </button>
            )}
        </main>
    )
}
