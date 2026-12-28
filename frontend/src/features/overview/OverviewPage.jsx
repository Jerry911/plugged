// SPDX-License-Identifier: AGPL-3.0-only
// Overzicht: where the project stands and what comes next. At the top the next step, one for in the house and one for behind the computer; then how
// far it is, and everything that is left, grouped by where it is done. Every line leads to the place where it can be done.
import {useMemo, useState} from 'react'
import Icon from '../../components/Icon.jsx'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {circuitRows, perBoard, ROW_FILTERS, testProgress} from '../../model/circuitRows.js'
import {placeableNodes, unplacedNodes} from '../../model/project.js'
import {jobsOf, nextJobs, TOLD_RULES, WORK_GROUPS, workList} from '../../model/workList.js'
import {Bar, counted} from '../circuits/parts.jsx'

const GROUP_ICONS = {look: 'phone', fix: 'tools', fill: 'edit', last: 'clipboard', tips: 'info'}
const LEVEL_ICONS = {error: 'error', warn: 'warning', info: 'info'}
// as many names as fit on a line or two
const NAMES = 4

/** What a job is called, and in a few words what to do about it: {title, text}. */
export const jobText = (t, job, rowOf) => {
    const names = (job.circuits || []).map((id) => rowOf.get(id)?.title).filter(Boolean),
        listed = names.slice(0, NAMES).join(', ') + (names.length > NAMES ? ' …' : ''),
        params = {board: job.board || '', name: names[0] || ''}
    if (job.kind === 'rule') {
        if (!TOLD_RULES.has(job.rule)) return {title: job.issues[0].msg, text: job.count > 1 ? counted(t, 'work.andMore', job.count - 1) : ''}
        const key = 'work.rules.' + job.rule.replace('.', '_') + (job.rule === 'kring.dedicated' && job.level !== 'error' ? '_warn' : '')
        return {title: counted(t, key + '.title', job.count, params), text: [t(key + '.text', params), listed].filter(Boolean).join(' ')}
    }
    const fields = job.fields?.map((field) => t('footer.fields.' + field)).join(', '),
        notes = job.notes?.slice(0, 2).map(({id, text}) => (rowOf.get(id)?.title || '') + ': ' + text)
    return {title: counted(t, 'work.' + job.kind + '.title', job.count, params), text: notes ? notes.join(' · ') + (job.notes.length > 2 ? ' …' : '') : t('work.' + job.kind + '.text', {...params, fields: fields || ''})}
}

function Job({job, rowOf, onNavigate}) {
    const {t} = useTranslation(),
        [open, setOpen] = useState(false),
        {title, text} = jobText(t, job, rowOf),
        several = job.kind === 'rule' && job.issues.length > 1,
        more = several || job.kind === 'rule' || !!job.article
    return (
        <li className={'job is-' + job.level} data-job={job.key}>
            <div className="job-line">
                <button type="button" className="job-main" onClick={() => onNavigate(job.action)}>
                    <Icon name={LEVEL_ICONS[job.level]} size={18} />
                    <span>
                        <b>{title}</b>
                        {text && <small>{text}</small>}
                    </span>
                    {!more && <Icon name="chevronRight" size={16} className="faint" />}
                </button>
                {more && (
                    <button type="button" className="btn quiet small" aria-expanded={open} onClick={() => setOpen(!open)}>
                        {t(several ? 'work.which' : 'work.why')}
                    </button>
                )}
            </div>
            {open && (
                <div className="job-more">
                    {job.issues?.length > 0 && (
                        <ul>
                            {job.issues.map((issue) => (
                                <li key={issue.id}>
                                    <button type="button" className="linklike" onClick={() => onNavigate(issue.nodeId ? {to: 'schema', page: issue.page, node: issue.nodeId} : job.action)}>
                                        {issue.msg}
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    {job.article && <p className="soft">{t('work.article', {article: job.article})}</p>}
                </div>
            )}
        </li>
    )
}

function NextStep({id, icon, label, job, rowOf, onNavigate, main}) {
    const {t} = useTranslation(),
        {title, text} = jobText(t, job, rowOf)
    return (
        <section id={id} className={'card nextstep' + (main ? ' first' : '')}>
            <small className="nextstep-where">
                <Icon name={icon} size={16} /> {label}
            </small>
            <h2>{title}</h2>
            <p className="soft">{text}</p>
            <button type="button" className={'btn big' + (main ? ' go' : '')} onClick={() => onNavigate(job.action)}>
                {t('work.actions.' + (['test', 'cables', 'differentials', 'unplaced', 'letters', 'footer'].includes(job.kind) ? job.kind : 'show'))} <Icon name="chevronRight" />
            </button>
        </section>
    )
}

export default function OverviewPage({project, issues, narrow, restricted, onNavigate}) {
    const {t} = useTranslation(),
        rows = useMemo(() => circuitRows(project), [project]),
        rowOf = useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows]),
        // a student gets no checks (educational mode): the list then holds what is still to be drawn and tested only
        jobs = useMemo(() => workList(project, rows, restricted ? [] : issues), [project, rows, issues, restricted]),
        next = nextJobs(jobs, rows),
        progress = testProgress(rows),
        cabled = rows.filter((row) => !ROW_FILTERS.noCable(row)).length,
        placeable = placeableNodes(project).length,
        placed = placeable - unplacedNodes(project).length,
        tests = jobs.filter((job) => job.kind === 'test'),
        left = jobs.filter((job) => job.group !== 'tips' && job.kind !== 'test').length + (tests.length ? 1 : 0),
        steps = [
            next.house && {id: 'next-house', icon: 'phone', label: t('work.inHouse'), job: next.house},
            next.desk && {id: 'next-desk', icon: 'edit', label: t('work.atDesk'), job: next.desk},
        ].filter(Boolean)
    // in the hand: the house first; behind the computer: what is done there
    if (!narrow) steps.reverse()
    const meters = [
        ['tested', progress.tested, progress.total, {to: 'circuits', view: 'test'}],
        ['cables', cabled, rows.length, {to: 'circuits', view: 'cables'}],
        ['placed', placed, placeable, {to: 'plan'}],
    ]
    return (
        <main className="page overview" id="page-overview">
            <header className="pagehead">
                <h1>{project.name || project.footer?.titel || t('work.untitled')}</h1>
                <p className="lead">{left ? counted(t, 'work.left', left) : t('work.nothingLeft')}</p>
            </header>
            {rows.length === 0 ? (
                <section className="card stack" id="overview-empty">
                    <p className="lead">{t('work.empty')}</p>
                    <button type="button" className="btn go big start" onClick={() => onNavigate({to: 'schema'})}>
                        {t('circuits.toSchema')} <Icon name="chevronRight" />
                    </button>
                </section>
            ) : (
                <>
                    {steps.length > 0 && (
                        <div className="nextsteps">
                            {steps.map((step, index) => (
                                <NextStep key={step.id} {...step} main={index === 0} rowOf={rowOf} onNavigate={onNavigate} />
                            ))}
                        </div>
                    )}
                    <section className="card meters" aria-label={t('work.progress')}>
                        {meters.map(([name, value, total, action]) => (
                            <button key={name} id={'meter-' + name} type="button" className="meter" onClick={() => onNavigate(action)}>
                                <span className="spread">
                                    <b>{t('work.meters.' + name)}</b>
                                    <span className="num soft">{t('work.of', {value, total})}</span>
                                </span>
                                <Bar value={value} total={total} label={t('work.meters.' + name)} />
                            </button>
                        ))}
                    </section>
                    {WORK_GROUPS.map((group) => {
                        const list = jobsOf(jobs, group).filter((job) => job.kind !== 'test')
                        if (!list.length && !(group === 'look' && tests.length)) return null
                        const count = list.length + (group === 'look' && tests.length ? 1 : 0)
                        return (
                            <details key={group} id={'work-' + group} className="card workgroup" open={group !== 'tips' && group !== 'last'}>
                                <summary>
                                    <Icon name={GROUP_ICONS[group]} size={18} />
                                    <span>
                                        <h2>{t('work.groups.' + group)}</h2>
                                        <small className="soft">{t('work.groupTexts.' + group)}</small>
                                    </span>
                                    <span className="chip num">{count}</span>
                                    <Icon name="chevronDown" size={18} className="fold" />
                                </summary>
                                {group === 'look' && tests.length > 0 && (
                                    <div className="testjobs">
                                        <b>{counted(t, 'work.testAll', progress.total - progress.tested)}</b>
                                        <div className="testboards">
                                            {perBoard(rows.filter((row) => !row.feeder)).map(({page, board, rows: list}) => {
                                                const {tested, total} = testProgress(list)
                                                return (
                                                    <button key={page} type="button" className={'testboard' + (tested === total ? ' done' : '')} onClick={() => onNavigate({to: 'circuits', view: 'test', page})}>
                                                        <span>{board}</span>
                                                        <span className="num">{tested === total ? <Icon name="check" size={15} /> : t('work.of', {value: tested, total})}</span>
                                                    </button>
                                                )
                                            })}
                                        </div>
                                    </div>
                                )}
                                <ul className="jobs">
                                    {list.map((job) => (
                                        <Job key={job.key} job={job} rowOf={rowOf} onNavigate={onNavigate} />
                                    ))}
                                </ul>
                            </details>
                        )
                    })}
                    {!restricted && (
                        <p className="soft">
                            <button id="overview-verify" type="button" className="btn quiet" onClick={() => onNavigate({to: 'verify'})}>
                                <Icon name="verify" /> {t('work.allChecks')}
                            </button>
                        </p>
                    )}
                </>
            )}
        </main>
    )
}
