// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The Kaderinfo: the fields of the title block at the bottom of every sheet (project.footer), and the measurements for the inspection
// (keuring): earth resistance, insulation resistance and the day they were measured, printed in the title block and at the earth symbol.
// The start of the work on site (a date, a month or a year) decides which rules of Controleer apply (model/installationDate.js).
// Opened from a page of the situatieschema or bedradingsschema, it also has the scale of that page (PageScaleFields).
import {useState} from 'react'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {pageScaleOf, scaleOf} from '../../model/geometry.js'
import {PAGE_SCALES, pageHasDrawing, rescaledPage} from '../../model/pageScale.js'
import {formatDate, parseInstallationDate} from '../../model/installationDate.js'
import {REQUIRED_FOOTER_FIELDS, rulesNotApplicable} from '../../model/rules.js'
import Icon from '../../components/Icon.jsx'

/** The footer fields in the order of the form; the labels are in the translations (footer.fields.<key>). */
export const FOOTER_FIELDS = [
    'ean',
    'straat',
    'nr',
    'postcode',
    'gemeente',
    'eigenaar',
    'tekenaar',
    'datum',
    'schaal',
    'rev',
    'dossier',
    'stelsel',
]
/** The measurements for the inspection, also in project.footer: earth resistance (Ω), insulation resistance (MΩ), measured on. */
export const MEASUREMENT_FIELDS = ['aardingsweerstand', 'isolatieweerstand', 'meetdatum', 'netimpedantie']
const NUMBER_FIELDS = new Set(['aardingsweerstand', 'isolatieweerstand', 'netimpedantie'])
/** When the work on site started; not printed. */
export const INSTALLATION_FIELD = 'installatiedatum'

/** What the installation date is read as, and how many rules of Controleer it leaves out. */
const InstallationNote = ({project}) => {
    const {t} = useTranslation()
    const text = (project.footer[INSTALLATION_FIELD] || '').trim()
    if (!text) return <small id="footer-installation-note">{t('footer.installationEmpty')}</small>
    const period = parseInstallationDate(text)
    if (!period) return <small id="footer-installation-note" className="error">{t('footer.installationInvalid')}</small>
    const skipped = rulesNotApplicable(project).length,
        read = period.precision === 'day' ? formatDate(period.from) : t('footer.installationPeriod', {from: formatDate(period.from), to: formatDate(period.to)})
    return (
        <small id="footer-installation-note">
            {t('footer.installationRead', {date: read})} {skipped ? t('footer.installationSkips', {count: skipped}) : t('footer.installationAll')}
        </small>
    )
}

export const FooterForm = ({project, setProject, focus, page}) => {
    const {t} = useTranslation()
    // opened on the scale of a page while the schema has several pages (or this page has a scale of its own): the scale of that page is
    // meant, not the one of the project that all other pages follow
    const pages = page ? project[page.listKey] || [] : [],
        pageScaleMeant = focus === 'schaal' && !!page && (pages.length > 1 || !!pages[page.pageIndex]?.schaal)
    const input = (field) => (
        <div key={field}>
            <label htmlFor={'footer-' + field}>
                {t('footer.fields.' + field)}
                {REQUIRED_FOOTER_FIELDS.includes(field) && (
                    <span className="required" title={t('footer.required')}>
                        {' '}*
                    </span>
                )}
                {field === 'schaal' && pages.length > 1 && <small id="footer-schaal-all"> {t('situation.pageScale.allPages')}</small>}
            </label>
            <input
                id={'footer-' + field}
                autoFocus={focus === field && !(field === 'schaal' && pageScaleMeant)}
                data-tour={'footer-' + field}
                inputMode={NUMBER_FIELDS.has(field) ? 'decimal' : undefined}
                value={project.footer[field] || ''}
                onChange={(event) => setProject({...project, footer: {...project.footer, [field]: event.target.value}})}
            />
        </div>
    )
    return (
        <>
            <p id="footer-required" className="props-note">
                <span className="required">*</span> {t('footer.required')}
            </p>
            <div className="form">{FOOTER_FIELDS.map(input)}</div>
            {page && <PageScaleFields project={project} setProject={setProject} listKey={page.listKey} pageIndex={page.pageIndex} focused={pageScaleMeant} />}
            <p className="footer-group" style={{margin: '10px 0 4px'}}>
                <b>{t('footer.measurements')}</b> <small>{t('footer.measurementsHint')}</small>
            </p>
            <div id="footer-measurements" className="form">
                {MEASUREMENT_FIELDS.map(input)}
            </div>
            <p className="footer-group" style={{margin: '10px 0 4px'}}>
                <b>{t('footer.installation')}</b> <small>{t('footer.installationHint')}</small>
            </p>
            <div id="footer-installation" className="form">
                {input(INSTALLATION_FIELD)}
                <InstallationNote project={project} />
            </div>
        </>
    )
}

/**
 * The scale of one page (`listKey` 'sit' or 'wire', `pageIndex`): that of the project or its own (a site plan at 1:200 next to floor plans at
 * 1:50). A page with a drawing keeps its real sizes (redrawn larger or smaller on the sheet) unless unticked: then the drawing stays on the
 * sheet and its sizes change, as when the scale of the project changes.
 */
export const PageScaleFields = ({project, setProject, listKey, pageIndex, focused = false}) => {
    const {t} = useTranslation()
    const [keepSizes, setKeepSizes] = useState(true)
    const page = project[listKey]?.[pageIndex]
    if (!page) return null
    const scale = pageScaleOf(project, page),
        projectScale = scaleOf(project.footer),
        scales = [...new Set([...PAGE_SCALES, ...(page.schaal ? [scale] : [])])].sort((a, b) => a - b)
    const choose = (value) => {
        const next = value === '' ? projectScale : Number(value),
            {schaal: _old, ...rest} = page
        let changed = value === '' ? rest : {...rest, schaal: '1:' + next}
        if (keepSizes && next !== scale) changed = rescaledPage(changed, scale / next)
        setProject({...project, [listKey]: project[listKey].map((existing, index) => (index === pageIndex ? changed : existing))})
    }
    return (
        <div id="footer-page-scale">
            <p className="footer-group" style={{margin: '10px 0 4px'}}>
                <b>{t('situation.pageScale.title', {name: page.name})}</b> <small>{t('situation.pageScale.hint')}</small>
            </p>
            <div className="form">
                <div>
                    <label htmlFor="footer-page-scale-select">{t('situation.pageScale.scale')}</label>
                    <select id="footer-page-scale-select" autoFocus={focused} value={page.schaal ? String(scale) : ''} onChange={(event) => choose(event.target.value)}>
                        <option value="">{t('situation.pageScale.project', {scale: '1:' + projectScale})}</option>
                        {scales.map((candidate) => (
                            <option key={candidate} value={String(candidate)}>
                                1:{candidate}
                            </option>
                        ))}
                    </select>
                </div>
                {pageHasDrawing(page) && (
                    <div style={{alignSelf: 'end'}}>
                        <input id="footer-page-scale-keep" type="checkbox" checked={keepSizes} onChange={(event) => setKeepSizes(event.target.checked)} />{' '}
                        <label htmlFor="footer-page-scale-keep" style={{display: 'inline'}}>
                            {t('situation.pageScale.keep')}
                        </label>
                    </div>
                )}
            </div>
        </div>
    )
}

export const FooterDialog = ({project, setProject, focus, onClose, page}) => {
    const {t} = useTranslation()
    return (
        <div id="footer-dialog" className="dlg ui" role="dialog" aria-label={t('footer.title')} onKeyDown={(event) => event.key === 'Escape' && onClose()}>
            <div className="tb">
                <b>{t('footer.heading')}</b>{' '}
                <button id="footer-close" className="sheetInfoBtn" title={t('common.close')} onClick={onClose}>
                    <Icon name="close" />
                </button>
            </div>
            <FooterForm project={project} setProject={setProject} focus={focus} page={page} />
        </div>
    )
}
