// SPDX-License-Identifier: AGPL-3.0-only
// "Naar keuring": a calm, numbered checklist from draft to inspection-ready dossier.
// Circuit letters are NEVER filled in automatically: the user always reviews the proposal and confirms with a button.
import {useEffect, useMemo, useState} from 'react'
import '../../styles/inspection.css'
import Icon from '../../components/Icon.jsx'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {applyLetters, boardLabels, labelsCsv, proposeLetters} from '../../model/letters.js'
import {sheetPlan} from '../../model/boardLayout.js'
import {feedOf} from '../../model/boardFeeds.js'
import {EARTH_LIMIT, EARTH_LIMIT_WITH_MEASURES, measuredValue, measurementValue} from '../../model/measurements.js'
import {REQUIRED_FOOTER_FIELDS, sensitiveDifferentialsAtOrigin} from '../../model/rules.js'

const MEASUREMENT_KEYS = ['aardingsweerstand', 'isolatieweerstand', 'meetdatum']
const MEASUREMENT_UNITS = {aardingsweerstand: 'Ω', isolatieweerstand: 'MΩ', meetdatum: ''}

const SECTION_ALIASES = {
    open: 'open',
    readiness: 'open',
    letters: 'letters',
    footer: 'footer',
    kaderinfo: 'footer',
    measurements: 'measurements',
    metingen: 'measurements',
    labels: 'labels',
    kastlabels: 'labels',
    print: 'print',
    pdf: 'print',
    export: 'print',
}

const downloadCsv = (content, fileName) => {
    const url = URL.createObjectURL(new Blob([content], {type: 'text/csv;charset=utf-8'})),
        link = document.createElement('a')
    link.href = url
    link.download = fileName
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const labelsFileName = (project, prefix) =>
    (prefix + '-' + (project?.name || project?.footer?.titel || 'project'))
        .replace(/[^\p{L}\p{N}._-]+/gu, '-')
        .replace(/-+/g, '-')
        .replace(/-$/, '') + '.csv'

/**
 * Props: {project, setProject, issues, narrow, restricted, target, onNavigate, onStatus, onSave, userName, onFooter, onPdf, onPrint, onQr, readiness}.
 * `readiness = {tested, total, errors, warnings}` is optional; the "Nog openstaand" step is shown only when provided.
 */
export default function InspectionPage({
    project,
    setProject,
    issues = [],
    narrow = false,
    restricted = false,
    target = null,
    onNavigate,
    onStatus,
    onSave,
    userName,
    onFooter,
    onPdf,
    onPrint,
    onQr,
    readiness,
}) {
    void issues
    void narrow
    void userName
    const {t} = useTranslation()
    const [proposalOpen, setProposalOpen] = useState(false),
        [focusedSection, setFocusedSection] = useState(null)

    const proposal = useMemo(() => proposeLetters(project), [project]),
        boards = useMemo(() => boardLabels(project), [project]),
        sheets = useMemo(() => {
            try {
                const plan = sheetPlan(project, true)
                return {
                    een: plan.filter((sheet) => sheet.kind === 'een').length,
                    sit: plan.filter((sheet) => sheet.kind === 'sit').length,
                }
            } catch {
                return {een: (project?.een || []).length, sit: (project?.sit || []).length}
            }
        }, [project])

    // Scroll to the requested section whenever target.section changes
    useEffect(() => {
        const key = SECTION_ALIASES[target?.section]
        if (!key) return
        setFocusedSection(key)
        const element = document.getElementById('inspect-' + key)
        element?.scrollIntoView?.({behavior: 'smooth', block: 'start'})
    }, [target?.section, target?.at])

    const footer = project?.footer || {},
        filledFooter = REQUIRED_FOOTER_FIELDS.filter((field) => String(footer[field] ?? '').trim()),
        missingFooter = REQUIRED_FOOTER_FIELDS.filter((field) => !String(footer[field] ?? '').trim())

    const earthVal = measuredValue(footer.aardingsweerstand),
        earthTooHigh = earthVal != null && earthVal >= EARTH_LIMIT_WITH_MEASURES,
        earthHigh = earthVal != null && earthVal > EARTH_LIMIT && earthVal < EARTH_LIMIT_WITH_MEASURES,
        sensitiveAtOrigin = useMemo(
            () =>
                (project?.een || [])
                    .flatMap((page) => page.tree || [])
                    .reduce((count, top) => count + (feedOf(project, top) ? 0 : sensitiveDifferentialsAtOrigin([top])), 0),
            [project],
        ),
        earthHighNeedsDiffs = earthHigh && sensitiveAtOrigin < 2,
        filledMeasurements = MEASUREMENT_KEYS.filter((field) => measurementValue(footer, field)),
        missingMeasurements = MEASUREMENT_KEYS.filter((field) => !measurementValue(footer, field))

    const totalCircuits = boards.reduce((sum, board) => sum + board.labels.length, 0),
        unlabeledCircuits = proposal.assignedCount,
        hasInvalidLabels = proposal.entries.some((entry) => entry.invalid)

    // Step statuses: 'done' | 'todo' | 'attention'
    const openDone = readiness ? (readiness.total === 0 || readiness.tested >= readiness.total) && (restricted || readiness.errors === 0) : true,
        openAttention = readiness ? !restricted && readiness.errors > 0 : false,
        lettersDone = proposal.total > 0 && proposal.assignedCount === 0 && proposal.duplicates.length === 0 && !hasInvalidLabels,
        lettersAttention = proposal.duplicates.length > 0 || hasInvalidLabels,
        footerDone = missingFooter.length === 0,
        measurementsDone = missingMeasurements.length === 0 && !earthTooHigh && !earthHighNeedsDiffs,
        measurementsAttention = earthTooHigh || earthHighNeedsDiffs,
        labelsDone = totalCircuits > 0 && unlabeledCircuits === 0

    const steps = [
        ...(readiness
            ? [
                  {
                      id: 'open',
                      status: openDone ? 'done' : openAttention ? 'attention' : 'todo',
                  },
              ]
            : []),
        {id: 'letters', status: lettersDone ? 'done' : lettersAttention ? 'attention' : 'todo'},
        {id: 'footer', status: footerDone ? 'done' : 'todo'},
        {id: 'measurements', status: measurementsDone ? 'done' : measurementsAttention ? 'attention' : 'todo'},
        {id: 'labels', status: labelsDone ? 'done' : 'todo'},
        {id: 'print', status: openDone && lettersDone && footerDone && !measurementsAttention ? 'done' : 'todo'},
    ]

    const doneCount = steps.filter((step) => step.status === 'done').length,
        firstPendingId = steps.find((step) => step.status !== 'done')?.id || 'print',
        stepNumberOf = (id) => steps.findIndex((step) => step.id === id) + 1

    const applyProposal = () => {
        if (!proposal.assignedCount) return
        setProject(applyLetters(project, proposal))
        setProposalOpen(false)
        onStatus?.(t('letters.applied', {count: proposal.assignedCount}))
    }

    const handleDownloadLabels = () => {
        const headers = ['board', 'letter', 'name', 'amps', 'room'].map((key) => t('inspection.labels.columns.' + key)),
            fileName = labelsFileName(project, t('inspection.labels.fileName'))
        downloadCsv(labelsCsv(boards, headers), fileName)
        onStatus?.(t('inspection.labels.downloaded', {file: fileName}))
    }

    const statusChip = (status) => {
        const cls = status === 'done' ? 'tested' : status === 'attention' ? 'bad' : 'assumed'
        return (
            <span className={'chip ' + cls}>
                {status === 'done' && <Icon name="check" size={13} />}
                {status === 'attention' && <Icon name="warning" size={13} />}
                {t('inspection.status.' + status)}
            </span>
        )
    }

    const stepCard = (id, title, lead, status, body, actions) => {
        const number = stepNumberOf(id)
        return (
            <li key={id} id={'inspect-' + id} className={'card inspect-step' + (focusedSection === id ? ' focused' : '')}>
                <div className="inspect-step-head">
                    <span className={'inspect-num' + (status === 'done' ? ' done' : status === 'attention' ? ' attention' : '')} aria-hidden="true">
                        {status === 'done' ? <Icon name="check" size={15} /> : number}
                    </span>
                    <div className="inspect-step-titles">
                        <div className="inspect-step-top">
                            <h2>{title}</h2>
                            {statusChip(status)}
                        </div>
                        {lead && <p className="soft">{lead}</p>}
                    </div>
                </div>
                {body}
                {actions && <div className="cluster">{actions}</div>}
            </li>
        )
    }

    return (
        <main className="page stack wide inspect-page" id="page-inspection">
            <header className="inspect-head">
                <h1>{t('inspection.title')}</h1>
                <p className="lead">{t('inspection.lead')}</p>
            </header>

            <section className="card inspect-summary" aria-label={t('inspection.title')}>
                <div className="spread">
                    <b id="inspect-progress-text" className="num">
                        {doneCount === steps.length ? t('inspection.ready') : t('inspection.progress', {done: doneCount, total: steps.length})}
                    </b>
                    <span className="soft num">{Math.round((doneCount / steps.length) * 100)}%</span>
                </div>
                <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={doneCount}>
                    <span style={{width: `${(doneCount / steps.length) * 100}%`}} />
                </div>
            </section>

            <ol className="inspect-steps">
                {readiness &&
                    stepCard(
                        'open',
                        t('inspection.open.title'),
                        openDone ? t('inspection.open.allClear') : t('inspection.open.tested', {tested: readiness.tested, total: readiness.total}),
                        openDone ? 'done' : openAttention ? 'attention' : 'todo',
                        <div className="stack">
                            {readiness.total > 0 && (
                                <div className="progress" aria-hidden="true">
                                    <span style={{width: `${Math.min(100, (readiness.tested / readiness.total) * 100)}%`}} />
                                </div>
                            )}
                            <div className="cluster">
                                <span className={'chip num ' + (readiness.total > 0 && readiness.tested >= readiness.total ? 'tested' : 'assumed')}>
                                    {t('inspection.open.tested', {tested: readiness.tested, total: readiness.total})}
                                </span>
                                {!restricted && readiness.errors > 0 && (
                                    <span id="inspect-open-errors" className="chip bad num">
                                        <Icon name="error" size={13} /> {t('inspection.open.errors', {count: readiness.errors})}
                                    </span>
                                )}
                                {!restricted && readiness.warnings > 0 && (
                                    <span id="inspect-open-warnings" className="chip assumed num">
                                        <Icon name="warning" size={13} /> {t('inspection.open.warnings', {count: readiness.warnings})}
                                    </span>
                                )}
                            </div>
                        </div>,
                        <>
                            <button
                                id="inspect-goto-circuits"
                                type="button"
                                className={'btn' + (firstPendingId === 'open' ? ' main' : '')}
                                onClick={() => onNavigate?.({to: 'circuits'})}
                            >
                                <Icon name="list" size={16} /> {t('inspection.open.goCircuits')}
                            </button>
                            {!restricted && (
                                <button id="inspect-goto-verify" type="button" className="btn" onClick={() => onNavigate?.({to: 'verify'})}>
                                    <Icon name="verify" size={16} /> {t('inspection.open.goVerify')}
                                </button>
                            )}
                        </>,
                    )}

                {stepCard(
                    'letters',
                    t('letters.title'),
                    proposal.total === 0
                        ? t('letters.none')
                        : proposal.assignedCount === 0
                          ? t('letters.allAssigned', {total: proposal.total})
                          : t('letters.summary', {assigned: proposal.keptCount, total: proposal.total, missing: proposal.assignedCount}),
                    lettersDone ? 'done' : lettersAttention ? 'attention' : 'todo',
                    <div className="stack">
                        <p id="inspect-letters-note" className="inspect-note">
                            {t('letters.lateNote')}
                        </p>
                        {proposal.duplicates.length > 0 && (
                            <p id="inspect-letters-duplicates" className="inspect-note bad" role="alert">
                                {t('letters.duplicatesWarn', {letters: proposal.duplicates.map((item) => item.letter).join(', ')})}
                            </p>
                        )}
                        {hasInvalidLabels && (
                            <p id="inspect-letters-invalid" className="inspect-note warn">
                                {t('letters.invalidWarn')}
                            </p>
                        )}
                        {proposalOpen && proposal.total > 0 && (
                            <div id="inspect-letters-proposal" className="inspect-proposal">
                                <p>
                                    {proposal.assignedCount > 0
                                        ? t('letters.proposalIntro', {count: proposal.assignedCount, kept: proposal.keptCount})
                                        : t('letters.nothingToAssign')}
                                </p>
                                {proposal.skippedLetters.length > 0 && (
                                    <p id="inspect-letters-skipped" className="soft">
                                        {t('letters.skippedNote', {letters: proposal.skippedLetters.map((item) => item.letter).join(', ')})}
                                    </p>
                                )}
                                <div className="inspect-board-list">
                                    {proposal.boards.map((board, index) => (
                                        <details key={board.pageId || board.pageIndex} className="inspect-board-group" open={index === 0 || proposal.boards.length <= 2}>
                                            <summary>
                                                <span>{board.pageName}</span>
                                                <span className="soft num">
                                                    {board.assignedCount > 0 ? `+${board.assignedCount}` : t('inspection.status.done')} · {board.entries.length}
                                                </span>
                                            </summary>
                                            <div className="inspect-table-wrap">
                                                <table className="inspect-table">
                                                    <thead>
                                                        <tr>
                                                            <th>{t('letters.columns.current')}</th>
                                                            <th>{t('letters.columns.proposed')}</th>
                                                            <th>{t('letters.columns.name')}</th>
                                                            <th>{t('letters.columns.protection')}</th>
                                                            <th>{t('letters.columns.state')}</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {board.entries.map((entry) => (
                                                            <tr key={entry.nodeId} data-circuit={entry.nodeId}>
                                                                <td className="num">{entry.current || '—'}</td>
                                                                <td>
                                                                    <span
                                                                        className={
                                                                            'inspect-letter-badge' +
                                                                            (entry.duplicate ? ' dup' : entry.action === 'keep' ? ' kept' : '')
                                                                        }
                                                                    >
                                                                        {entry.proposed}
                                                                    </span>
                                                                </td>
                                                                <td>{entry.name || <span className="soft">{t('letters.unnamed')}</span>}</td>
                                                                <td className="num">{entry.amp || '—'}</td>
                                                                <td>
                                                                    <span className={'chip ' + (entry.duplicate ? 'bad' : entry.action === 'assign' ? 'assumed' : 'tested')}>
                                                                        {entry.duplicate
                                                                            ? t('letters.stateDuplicate')
                                                                            : entry.action === 'assign'
                                                                              ? t('letters.stateAssign')
                                                                              : t('letters.stateKeep')}
                                                                    </span>
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </details>
                                    ))}
                                </div>
                                <div className="cluster">
                                    {proposal.assignedCount > 0 && (
                                        <button id="inspect-letters-apply" type="button" className="btn main" onClick={applyProposal}>
                                            <Icon name="check" size={16} /> {t('letters.applyButton', {count: proposal.assignedCount})}
                                        </button>
                                    )}
                                    <button id="inspect-letters-cancel" type="button" className="btn" onClick={() => setProposalOpen(false)}>
                                        {t('common.close')}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>,
                    proposal.total > 0 && (
                        <button
                            id="inspect-letters-preview"
                            type="button"
                            className={'btn' + (firstPendingId === 'letters' && !proposalOpen ? ' main' : '')}
                            aria-expanded={proposalOpen}
                            onClick={() => setProposalOpen((open) => !open)}
                        >
                            <Icon name="edit" size={16} /> {proposalOpen ? t('letters.hidePreview') : t('letters.previewButton')}
                        </button>
                    ),
                )}

                {stepCard(
                    'footer',
                    t('inspection.footer.title'),
                    footerDone
                        ? t('inspection.footer.allFilled')
                        : t('inspection.footer.filled', {filled: filledFooter.length, total: REQUIRED_FOOTER_FIELDS.length}),
                    footerDone ? 'done' : 'todo',
                    <div className="stack">
                        <p className="soft">{t('inspection.footer.lead')}</p>
                        <div className="inspect-fields">
                            {REQUIRED_FOOTER_FIELDS.map((field) => {
                                const value = String(footer[field] ?? '').trim()
                                return (
                                    <button
                                        key={field}
                                        id={'inspect-footer-' + field}
                                        type="button"
                                        className={'inspect-field-tile' + (value ? '' : ' missing')}
                                        onClick={() => onFooter?.(field)}
                                    >
                                        <span className="inspect-field-label">
                                            <span>{t('footer.fields.' + field)}</span>
                                            <Icon name={value ? 'check' : 'edit'} size={14} />
                                        </span>
                                        <span className="inspect-field-value">{value || t('inspection.measurements.notFilled')}</span>
                                    </button>
                                )
                            })}
                        </div>
                    </div>,
                    <button
                        id="inspect-footer-open"
                        type="button"
                        className={'btn' + (firstPendingId === 'footer' ? ' main' : '')}
                        onClick={() => onFooter?.(missingFooter[0] || REQUIRED_FOOTER_FIELDS[0])}
                    >
                        <Icon name="footer" size={16} /> {footerDone ? t('inspection.footer.editButton') : t('inspection.footer.button')}
                    </button>,
                )}

                {stepCard(
                    'measurements',
                    t('inspection.measurements.title'),
                    t('inspection.measurements.lead'),
                    measurementsDone ? 'done' : measurementsAttention ? 'attention' : 'todo',
                    <div className="inspect-fields">
                        {MEASUREMENT_KEYS.map((field) => {
                            const value = measurementValue(footer, field),
                                unit = MEASUREMENT_UNITS[field],
                                isEarth = field === 'aardingsweerstand',
                                earthStatus = !isEarth || earthVal == null
                                    ? null
                                    : earthTooHigh
                                      ? {cls: 'bad', text: t('inspection.measurements.earthTooHigh', {max: EARTH_LIMIT_WITH_MEASURES})}
                                      : earthHighNeedsDiffs
                                        ? {cls: 'missing', text: t('inspection.measurements.earthHigh', {limit: EARTH_LIMIT, max: EARTH_LIMIT_WITH_MEASURES})}
                                        : earthHigh
                                          ? {cls: '', text: t('inspection.measurements.earthHighOk', {limit: EARTH_LIMIT, max: EARTH_LIMIT_WITH_MEASURES})}
                                          : {cls: '', text: t('inspection.measurements.earthOk', {limit: EARTH_LIMIT})}
                            return (
                                <button
                                    key={field}
                                    id={'inspect-measure-' + field}
                                    type="button"
                                    className={'inspect-field-tile' + (earthStatus?.cls ? ' ' + earthStatus.cls : value ? '' : ' missing')}
                                    onClick={() => onFooter?.(field)}
                                >
                                    <span className="inspect-field-label">
                                        <span>{t('footer.fields.' + field)}</span>
                                        <Icon name={earthStatus?.cls === 'bad' ? 'error' : value ? 'check' : 'edit'} size={14} />
                                    </span>
                                    <span className="inspect-field-value num">
                                        {value ? (unit ? `${value} ${unit}` : value) : t('inspection.measurements.notFilled')}
                                    </span>
                                    {earthStatus && <span className="inspect-field-hint">{earthStatus.text}</span>}
                                </button>
                            )
                        })}
                    </div>,
                    <button
                        id="inspect-measurements-open"
                        type="button"
                        className={'btn' + (firstPendingId === 'measurements' ? ' main' : '')}
                        onClick={() => onFooter?.(missingMeasurements[0] || 'aardingsweerstand')}
                    >
                        <Icon name="ruler" size={16} />{' '}
                        {filledMeasurements.length === MEASUREMENT_KEYS.length ? t('inspection.measurements.editButton') : t('inspection.measurements.button')}
                    </button>,
                )}

                {stepCard(
                    'labels',
                    t('inspection.labels.title'),
                    boards.length ? t('inspection.labels.count', {boards: boards.length, circuits: totalCircuits}) : t('inspection.labels.empty'),
                    labelsDone ? 'done' : 'todo',
                    <div className="stack">
                        <p className="soft">{t('inspection.labels.lead')}</p>
                        {unlabeledCircuits > 0 && (
                            <p className="inspect-note warn">{t('inspection.labels.missingLetters', {count: unlabeledCircuits})}</p>
                        )}
                        {boards.length > 0 && (
                            <div className="inspect-board-list">
                                {boards.map((board, index) => (
                                    <details key={board.pageId || board.pageIndex} className="inspect-board-group" open={index === 0}>
                                        <summary>
                                            <span>{board.kast}</span>
                                            <span className="soft num">{board.labels.length}</span>
                                        </summary>
                                        <div className="inspect-stickers">
                                            {board.labels.map((row) => (
                                                <div key={row.nodeId} className="inspect-sticker">
                                                    <span className={'inspect-sticker-letter num' + (row.letter ? '' : ' empty')}>
                                                        {row.letter || '?'}
                                                    </span>
                                                    <span className="inspect-sticker-name">{row.naam || t('letters.unnamed')}</span>
                                                    <span className="inspect-sticker-meta">
                                                        {[row.ampère, row.plaats].filter(Boolean).join(' · ') || '—'}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    </details>
                                ))}
                            </div>
                        )}
                    </div>,
                    <button
                        id="inspect-labels-csv"
                        type="button"
                        className={'btn' + (firstPendingId === 'labels' ? ' main' : '')}
                        disabled={!totalCircuits}
                        onClick={handleDownloadLabels}
                    >
                        <Icon name="download" size={16} /> {t('inspection.labels.downloadCsv')}
                    </button>,
                )}

                {stepCard(
                    'print',
                    t('inspection.print.title'),
                    t('inspection.print.sheets', {een: sheets.een, sit: sheets.sit}),
                    steps.at(-1).status,
                    <div className="stack">
                        <p className="soft">{t('inspection.print.lead')}</p>
                        {!onQr && (
                            <p id="inspect-qr-hint" className="inspect-note">
                                {t('inspection.print.qrSaveFirst')}
                            </p>
                        )}
                    </div>,
                    <>
                        <button id="inspect-pdf" type="button" className="btn main" onClick={() => onPdf?.()}>
                            <Icon name="pdf" size={16} /> {t('inspection.print.pdf')}
                        </button>
                        <button id="inspect-print-btn" type="button" className="btn" onClick={() => onPrint?.()}>
                            <Icon name="print" size={16} /> {t('inspection.print.print')}
                        </button>
                        {onQr ? (
                            <button id="inspect-qr" type="button" className="btn" onClick={() => onQr()}>
                                <Icon name="qr" size={16} /> {t('inspection.print.qr')}
                            </button>
                        ) : (
                            onSave && (
                                <button id="inspect-save" type="button" className="btn" onClick={() => onSave()}>
                                    <Icon name="save" size={16} /> {t('inspection.print.saveNow')}
                                </button>
                            )
                        )}
                    </>,
                )}
            </ol>
        </main>
    )
}
