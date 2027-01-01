// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The application: signing in first (AuthGate), then the top bar (project menu, tabs, undo/redo, Kaderinfo, PDF, print, language, Info,
// Account (own account; users, groups and symbols for an administrator), Afmelden) and the tab that is open.
import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react'
import OneWireDiagram from '../features/oneWire/OneWireDiagram.jsx'
import SituationSchema from '../features/situation/SituationSchema.jsx'
import {WHOLE_PLAN} from '../model/planView.js'
import AuthGate from '../features/auth/AuthGate.jsx'
import {fetchRuleSettings, fetchUsers, fetchTheme} from '../api/authApi.js'
import {ExportDialog, IMPORT_ACCEPT, importKind} from '../features/project/ExportDialog.jsx'
import ProjectMenu from '../features/project/ProjectMenu.jsx'
import {FooterDialog} from '../features/footer/FooterDialog.jsx'
import Icon, {CountBadge} from '../components/Icon.jsx'
import {applyTheme} from './theme.js'
import VerifyPanel from '../features/verify/VerifyPanel.jsx'
import {AllSheets, makePdf} from '../features/project/pdfExport.jsx'
import Tour, {markTourSeen, tourSeen} from '../features/tour/Tour.jsx'
import {tourSteps} from '../features/tour/tourSteps.jsx'
import {useSymbolLibrary} from '../api/useSymbolLibrary.js'
import {
    acceptVersion,
    copyProject,
    createProject,
    deleteProject,
    fetchProject,
    fetchProjectSummaries,
    fetchStored,
    inTurn,
    KEEPALIVE_LIMIT,
    knownVersion,
    restoreVersion,
    saveProject,
} from '../api/projectApi.js'
import {useOffline} from '../hooks/useOffline.js'
import {useDraft} from '../hooks/useDraft.js'
import {dropDraftKey, leftDrafts} from '../offline/drafts.js'
import {newProjectTurn} from '../offline/sync.js'
import {clearOfflineCopies, isOffline, newLocalId, pendingSaves} from '../offline/offlineStore.js'
import {usePresence} from '../hooks/usePresence.js'
import {schemaRequestFromSearch} from '../features/project/schemaLink.js'
import {signTokenFromSearch} from '../api/businessApi.js'
import Toast, {useToast} from '../components/Toast.jsx'
import {useHistory} from '../hooks/useHistory.js'
import {useAutoSave} from '../hooks/useAutoSave.js'
import {useFillHeight, useNarrowScreen, useWindowWidth} from '../hooks/useFillHeight.js'
import {REQUIRED_FOOTER_FIELDS, rulesNotApplicable, verify} from '../model/rules.js'
import {keepOrphanSymbols, unplacedNodes} from '../model/project.js'
import {flatten} from '../model/tree.js'
import {circuitRows} from '../model/circuitRows.js'
import {readiness} from '../model/workList.js'
import {embedSymbols, OWN_CATEGORY, setLibrary, symbolName} from '../symbols/symbolLibrary.js'
import {I18nProvider, useTranslation} from '../i18n/I18nProvider.jsx'
import LanguageSelect from '../i18n/LanguageSelect.jsx'
import PageBar from './PageBar.jsx'
import {lazyComponent, preloadAll} from '../components/lazy.jsx'
import {loadAllLanguages} from '../i18n/translate.js'

// not on the first screen: loaded when first shown (and in the background right after the start), with the libraries only they use
const SymbolEditor = lazyComponent(() => import('../features/symbolEditor/SymbolEditor.jsx').then((module) => module.default)),
    InfoPage = lazyComponent(() => import('../features/info/InfoPage.jsx').then((module) => module.default)),
    AccountPage = lazyComponent(() => import('../features/account/AccountPage.jsx').then((module) => module.default)),
    TeacherPage = lazyComponent(() => import('../features/admin/TeacherPage.jsx').then((module) => module.default)),
    ConsentPage = lazyComponent(() => import('../features/ai/ConsentPage.jsx').then((module) => module.default)),
    MaterialsDialog = lazyComponent(() => import('../features/project/MaterialsDialog.jsx').then((module) => module.default)),
    QuoteDialog = lazyComponent(() => import('../features/quote/QuoteDialog.jsx').then((module) => module.default)),
    InvoiceDialog = lazyComponent(() => import('../features/invoice/InvoiceDialog.jsx').then((module) => module.default)),
    SignPage = lazyComponent(() => import('../features/quote/SignPage.jsx').then((module) => module.default)),
    QrDialog = lazyComponent(() => import('../features/project/QrDialog.jsx').then((module) => module.QrDialog)),
    OverviewPage = lazyComponent(() => import('../features/overview/OverviewPage.jsx').then((module) => module.default)),
    CircuitsPage = lazyComponent(() => import('../features/circuits/CircuitsPage.jsx').then((module) => module.default)),
    InspectionPage = lazyComponent(() => import('../features/inspection/InspectionPage.jsx').then((module) => module.default)),
    SchemaPdfPage = lazyComponent(() => import('../features/project/SchemaPdfPage.jsx').then((module) => module.default))
import {isProjectEmpty, newProject, normalizeProject} from './projectDocument.js'
import {exportStamp, isNewerVersion, PLUGGED_VERSION} from './version.js'

// the tabs of the top bar, in their order; place: on a phone it is in the bar at the bottom (the others are in the menu of the top bar)
const TABS = [
    {id: 'home', tab: 7, label: 'nav.home', icon: 'home', place: true},
    {id: 'circuits', tab: 8, label: 'nav.circuits', icon: 'list', place: true},
    {id: 'een', tab: 0, label: 'tabs.oneWire', short: 'tabs.oneWireShort', icon: 'schema', place: true},
    {id: 'sit', tab: 1, label: 'tabs.situation', short: 'tabs.situationShort', icon: 'plan', place: true},
    {id: 'wire', tab: 2, label: 'tabs.wiring', short: 'tabs.wiringShort', icon: 'cable'},
    {id: 'inspect', tab: 9, label: 'nav.inspect', short: 'nav.inspectShort', icon: 'clipboard', place: true},
    {id: 'comp', tab: 3, label: 'tabs.components', icon: 'palette'},
]
const ONE_WIRE_TAB = 0,
    SITUATION_TAB = 1,
    WIRING_TAB = 2,
    COMPONENTS_TAB = 3,
    INFO_TAB = 4,
    ACCOUNT_TAB = 5,
    TEACHER_TAB = 6,
    HOME_TAB = 7,
    CIRCUITS_TAB = 8,
    INSPECT_TAB = 9

// Side by side: the eendraadschema and a plan on one screen. Whether it is on is kept in this browser; the divider (percent of the width for
// the eendraadschema) starts half and half every time.
const DUO_KEY = 'plugged.duo',
    // narrower than this (px) the tabs have their short names, so the bar keeps to one line
    SHORT_NAMES = 1680,
    DUO_LIMITS = [20, 80],
    // side by side, a half narrower than this (px) opens its panels one at a time (SituationSchema: compact)
    HALF_WITH_PANELS = 900,
    DUO_HALF = 50
const clampSplit = (value) => Math.min(DUO_LIMITS[1], Math.max(DUO_LIMITS[0], Math.round(value * 10) / 10))
const readSetting = (key, fallback) => {
    try {
        return localStorage.getItem(key) ?? fallback
    } catch {
        return fallback
    }
}
const writeSetting = (key, value) => {
    try {
        localStorage.setItem(key, String(value))
    } catch {
        // private mode or storage full: it is only not remembered
    }
}
// /?project=<number>: the project the link points at, when the user may open it (else null)
const linkedProject = (summaries) => {
    const id = Number(new URLSearchParams(window.location.search).get('project'))
    return (id > 0 && summaries.find((summary) => summary.id === id)) || null
}
// the editor opens with the most recently saved project of the user (null: none yet, a new project)
const latestOwnProject = (summaries) => summaries.filter((summary) => summary.mine).sort((a, b) => (b.updated || '').localeCompare(a.updated || ''))[0] || null

/** Starts a download of `content` as a file. */
const download = (content, type, fileName) => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([content], {type}))
    link.download = fileName
    link.click()
}

// the editor needs the symbol library: show it only when the backend has delivered it
// The letter of an Alt shortcut. On a Mac Option+letter types a special character (Option+S = ß) or starts an accent (Option+E = é), so
// the key on the keyboard (event.code) counts there, except in a text field: that one is typing, not a shortcut.
const shortcutLetter = (event) => {
    if (/^[a-z]$/i.test(event.key)) return event.key.toLowerCase()
    const target = event.target
    if (target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName || '')) return null
    return /^Key[A-Z]$/.test(event.code || '') ? event.code.slice(3).toLowerCase() : null
}

export default function App() {
    // opened from the QR code on a circuit board (/?schema=<number>&key=<secret>): the PDF of that project for anybody with the key, without signing in
    // an AI assistant asks to work in Plugged as the user (OAuth, see features/ai/ConsentPage.jsx): after signing in he agrees or not
    if (window.location.pathname === '/oauth/authorize')
        return (
            <I18nProvider>
                <AuthGate>{({user}) => <ConsentPage user={user} />}</AuthGate>
            </I18nProvider>
        )
    // a client opens the link to sign an offerte (/?sign=<token>): the offerte and the signature form, without signing in
    const signToken = signTokenFromSearch()
    if (signToken)
        return (
            <I18nProvider>
                <SignPage token={signToken} />
            </I18nProvider>
        )
    const schema = schemaRequestFromSearch()
    if (schema)
        return (
            <I18nProvider>
                <SchemaPdfPage id={schema.id} secret={schema.key} />
            </I18nProvider>
        )
    return (
        <I18nProvider>
            <AuthGate>
                {({user, onLogout, onAccountDeleted, desktop}) => <LibraryGate user={user} desktop={desktop} onLogout={onLogout} onAccountDeleted={onAccountDeleted} />}
            </AuthGate>
        </I18nProvider>
    )
}

function LibraryGate({user, desktop, onLogout, onAccountDeleted}) {
    const {t} = useTranslation()
    const library = useSymbolLibrary()
    if (library.status === 'loading')
        return (
            <p id="library-loading" className="ui" style={{padding: 16}}>
                {t('app.loadingSymbols')}
            </p>
        )
    if (library.status === 'error')
        return (
            <div id="library-error" className="ui" style={{padding: 16}}>
                <p>{t('app.symbolsUnavailable')}</p>
                <button id="library-retry" onClick={library.reload}>
                    {t('app.retry')}
                </button>
            </div>
        )
    return <Editor library={library} user={user} desktop={desktop} onLogout={onLogout} onAccountDeleted={onAccountDeleted} />
}

function Editor({library, user, desktop = false, onLogout, onAccountDeleted}) {
    const {t, language} = useTranslation()
    const narrowScreen = useNarrowScreen(),
        windowWidth = useWindowWidth()
    const [initialProject] = useState(newProject)
    // the parts that are not on the first screen, in the background once the editor is shown (lazyComponent), and the other languages (a
    // switch of language is then immediate)
    useEffect(() => {
        const start = () => Promise.all([preloadAll(), loadAllLanguages().catch(() => null)])
        if (typeof requestIdleCallback === 'function') {
            const id = requestIdleCallback(start, {timeout: 3000})
            return () => cancelIdleCallback(id)
        }
        const id = setTimeout(start, 1000)
        return () => clearTimeout(id)
    }, [])
    const {project, latest: latestProject, setProject: setHistoryProject, reset, undo, redo, canUndo, canRedo} = useHistory(initialProject),
        // every change: the symbols on the plans whose element it removed from the eendraadschema stay on the plan as loose symbols
        setProject = useCallback(
            (next) => setHistoryProject((current) => keepOrphanSymbols(current, typeof next === 'function' ? next(current) : next)),
            [setHistoryProject],
        ),
        savedSnapshot = useRef(JSON.stringify(initialProject)), // the project as last saved or loaded: tells whether there are unsaved changes
        [footerDialog, setFooterDialog] = useState(null),
        // a link to the Info page (/#info, public) opens it also for somebody who is signed in
        [tab, setTab] = useState(() => (window.location.hash === '#info' ? INFO_TAB : ONE_WIRE_TAB)),
        // side by side: on or off, the divider (percent for the eendraadschema), the plan shown next to it and the half with the keyboard
        [duo, setDuo] = useState(() => readSetting(DUO_KEY, '0') === '1'),
        [duoSplit, setDuoSplit] = useState(DUO_HALF),
        [duoPlanTab, setDuoPlanTab] = useState(SITUATION_TAB),
        [duoActive, setDuoActive] = useState('een'),
        duoRef = useRef(null),
        [toast, setStatusMessage] = useToast(),
        [materialsOpen, setMaterialsOpen] = useState(false),
        [quoteOpen, setQuoteOpen] = useState(false),
        [invoiceOpen, setInvoiceOpen] = useState(false),
        // the professional features (Mijn account): offerte, factuur, klanten; switched there
        [professional, setProfessional] = useState(!!user.professional),
        [priceListToOpen, setPriceListToOpen] = useState(null),
        [qrTarget, setQrTarget] = useState(null), // {id, title} of the project whose QR code is shown: the open one (Project menu, Alt+Q) or one from the list
        [newerVersion, setNewerVersion] = useState(null), // somebody else saved the open project while it has unsaved changes here
        [oneWirePage, setOneWirePage] = useState(0),
        [situationPage, setSituationPage] = useState(0),
        [wiringPage, setWiringPage] = useState(0),
        [projectId, setProjectId] = useState(null), // null: a new project that was never saved (the server gives it a number)
        // counts the projects opened: the schemas start afresh for another project, also when its pages have the same ids (a new one: e1, s1)
        [opened, setOpened] = useState(0),
        // what the plans show on the screen (model/planView.js): the same on every floor, all of it again for another project
        [planView, setPlanView] = useState(WHOLE_PLAN),
        [ownProject, setOwnProject] = useState(true), // false: a project of somebody else (shared with a group, or seen by the admin)
        [projectListKey, setProjectListKey] = useState(0), // bumped after a save or delete so an open project list reloads
        [loadMenuRequest, setLoadMenuRequest] = useState(0), // bumped by Alt+L: the Project menu opens with its list of projects
        [printJob, setPrintJob] = useState(null),
        [verifyOpen, setVerifyOpen] = useState(false),
        [exportOpen, setExportOpen] = useState(false),
        [focus, setFocus] = useState(null),
        // symbols to show on the plan {itemIds}; side by side: the element selected in the eendraadschema, and that of the symbol selected on the plan
        [planFocus, setPlanFocus] = useState(null),
        [selectedElement, setSelectedElement] = useState(null),
        [selectedSymbolElement, setSelectedSymbolElement] = useState(null),
        // where a job of Overzicht leads (navigate): the page that opens shows it
        [target, setTarget] = useState(null),
        // a tab was clicked, maybe while the project was still on its way: it stays there
        placeChosen = useRef(false),
        // on a narrow screen the schemas open to look at; Bewerken brings the tools
        [phoneEditing, setPhoneEditing] = useState(false),
        [moreOpen, setMoreOpen] = useState(false),
        [tourOpen, setTourOpen] = useState(false),
        [tourAllowed, setTourAllowed] = useState(false), // the project has been fetched and the tour may draw in it
        [waitingUsers, setWaitingUsers] = useState(0), // accounts the administrator has not approved yet
        moreMenu = useRef(null),
        printArea = useRef()
    useEffect(() => {
        if (!moreOpen) return
        const outside = (event) => !moreMenu.current?.contains(event.target) && setMoreOpen(false),
            escape = (event) => event.key === 'Escape' && setMoreOpen(false)
        addEventListener('pointerdown', outside)
        addEventListener('keydown', escape)
        return () => {
            removeEventListener('pointerdown', outside)
            removeEventListener('keydown', escape)
        }
    }, [moreOpen])
    const {library: symbols, save: saveSymbol, remove: removeSymbol, restore: restoreSymbol, makeStandard, restoreAll, template} = library
    setLibrary(symbols)
    // the messages are in the active language: check again when it changes
    // educational mode (see GroupService#isRestricted): a student gets no validation at all, and cannot import or export
    const restricted = !!user.restricted
    // the rules of Controleer this user switched off (Account → Controleregels); all on until they are loaded or when that fails
    const [disabledRules, setDisabledRules] = useState([]),
        [accountSection, setAccountSection] = useState(null)
    useEffect(() => {
        let live = true
        fetchRuleSettings().then((result) => live && result.ok && setDisabledRules(result.disabled))
        // his own colours (Account → Mijn account), also on a browser he did not use before
        fetchTheme().then((result) => live && result.ok && applyTheme(result.theme))
        return () => {
            live = false
        }
    }, [user.id])
    const issues = useMemo(() => (restricted ? [] : verify(project, {disabled: disabledRules})), [project, symbols, language, restricted, disabledRules]),
        errorCount = issues.filter((issue) => issue.level === 'error').length,
        warningCount = issues.filter((issue) => issue.level === 'warn').length
    const openFooter = (field) => {
        setExportOpen(false)
        setFooterDialog({field, openedAt: Date.now()})
    }
    // from the eendraadschema (or a check) to symbols on the plan, and back; side by side the other half shows it, without changing tabs
    const showOnPlan = (symbols) => {
        const pageIndex = symbols[0].pageIndex
        if (duoShown) setDuoPlanTab(SITUATION_TAB)
        if (!duoShown || tab === WIRING_TAB) setTab(SITUATION_TAB)
        setSituationPage(pageIndex)
        setPlanFocus({itemIds: symbols.filter((symbol) => symbol.pageIndex === pageIndex).map((symbol) => symbol.itemId)})
    }
    const showElement = (nodeId) => {
        const pageIndex = project.een.findIndex((page) => flatten(page.tree).some((node) => node.id === nodeId))
        if (pageIndex < 0) return
        if (!duoShown) setTab(ONE_WIRE_TAB)
        setOneWirePage(pageIndex)
        setFocus({id: nodeId, requestedAt: Date.now()})
    }
    // a click on a check message: go to the element it is about
    const goToIssue = (issue) => {
        // the first required field that is still empty
        if (issue.rule === 'footer') return openFooter(REQUIRED_FOOTER_FIELDS.find((key) => !(project.footer?.[key] || '').trim()) || 'eigenaar')
        if (issue.rule === 'measure.earth') return openFooter('aardingsweerstand')
        if (issue.itemId) return showOnPlan([{itemId: issue.itemId, pageIndex: issue.planPage}])
        if (issue.rule.startsWith('plan.')) return setTab(SITUATION_TAB)
        setTab(ONE_WIRE_TAB)
        if (issue.page != null) setOneWirePage(issue.page)
        if (issue.nodeId) setFocus({id: issue.nodeId, requestedAt: Date.now()})
    }
    useEffect(() => {
        // components stored inside a project (old projects, JSON import) move into the shared library
        if (!project.custom?.length) return
        project.custom.forEach((component) => {
            const key = 'custom:' + component.id
            if (!symbols.some((symbol) => symbol.k === key))
                saveSymbol({
                    k: key,
                    name: component.name,
                    cat: component.cat || OWN_CATEGORY,
                    parents: component.parents,
                    place: component.place !== false,
                    shapes: component.shapes,
                })
        })
        setProject((current) => ({...current, custom: []}))
    }, [project.custom])
    const markSaved = (savedProject) => (savedSnapshot.current = JSON.stringify(savedProject))
    // Without a connection a save is kept on this device and sent later (useOffline, offline/sync.js). localId names a project that was
    // never on the server; current: the open project for the reports of the sync, which come in later.
    // localId changes whenever another project is opened, so an answer of the server that comes in later can tell whether the project it is
    // about is still the open one (isOpen). numbers: the numbers the server gave to projects that had none, by their localId.
    const localId = useRef(newLocalId()),
        numbers = useRef(new Map()),
        loading = useRef(null),
        current = useRef({})
    current.current = {projectId, ownProject}
    const isOpen = (opened) => localId.current === opened
    // the open project has this number from now on (null: none) and is of this user or not; what was said about a newer version was about before
    const openAs = (id, own = current.current.ownProject) => {
        current.current = {projectId: id, ownProject: own}
        setProjectId(id)
        setOwnProject(own)
        setNewerVersion(null)
    }
    // with the project as it is now, also after waiting for the server
    const hasUnsavedChanges = () => JSON.stringify(latestProject.current) !== savedSnapshot.current
    // true when the user did not change anything since `before`, or agrees to lose it
    const mayReplace = (before) => latestProject.current === before || !hasUnsavedChanges() || window.confirm(t('app.confirmUnsaved'))
    const offline = useOffline({
        userId: user.id,
        onReport: ({entry, outcome, id, name}) => {
            const open = entry.id != null ? entry.id === current.current.projectId : current.current.projectId == null && entry.localId === localId.current
            if (outcome === 'refused') return setStatusMessage(t('offline.refused'))
            if (outcome === 'copied') {
                setStatusMessage(t('offline.copied', {name, number: id}))
                if (open) {
                    // the user goes on in the copy: another project than the one a save may still be on its way for
                    localId.current = newLocalId()
                    openAs(id, true)
                    draft.refresh()
                }
            } else {
                if (outcome === 'created') numbers.current.set(entry.localId, id)
                // the server has what waited here: what was newer there was our own work
                if (open) openAs(id)
                setStatusMessage(t('offline.synced'))
            }
            setProjectListKey((key) => key + 1)
        },
    })
    // {id, localId, own}: the project the document is of, which may not be the open one any more
    const keepOffline = ({id, localId: opened, own}, document) =>
        offline
            .keep({id, localId: opened, version: id != null ? knownVersion(id) : undefined, own: id == null || own, name: document.name, document: embedSymbols(document)})
            .then(() => {
                if (isOpen(opened)) wasSaved(document)
                setStatusMessage(t('offline.savedLocally'))
                return true
            })
    // the unsaved work, kept on this device until it is saved (hooks/useDraft.js)
    const draft = useDraft({
        changed: project,
        isDirty: hasUnsavedChanges,
        describe: () => {
            const {projectId: id, ownProject: own} = current.current,
                document = latestProject.current
            return {userId: user.id, id, localId: localId.current, version: id != null ? knownVersion(id) : undefined, own, name: document.name, document: embedSymbols(document)}
        },
    })
    // the open project was stored as `document`: its draft goes, or goes on from there when the user changed something meanwhile
    const wasSaved = (document) => {
        markSaved(document)
        draft.refresh()
    }
    // a loaded or new project replaces the open one: the undo history and the page selection start over
    // keepTab: the first project at the start (a link to the Info page stays there)
    const openProject = (loaded, id, own = true, {keepTab = false} = {}) => {
        // the user had no unsaved changes, or agreed to lose them
        draft.drop()
        localId.current = newLocalId()
        reset(loaded)
        setOpened((count) => count + 1)
        markSaved(loaded)
        openAs(id, own)
        setPlanView(WHOLE_PLAN)
        setOneWirePage(0)
        setSituationPage(0)
        setWiringPage(0)
        // drawn by an AI assistant: the situatieschema opens and offers to make the eendraadschema (SituationSchema, project.pending)
        if (loaded.pending?.generateOneWire) setTab(SITUATION_TAB)
        // work that is under way opens with what comes next
        else setTab((shown) => (keepTab && (shown !== ONE_WIRE_TAB || placeChosen.current) ? shown : isProjectEmpty(loaded) ? ONE_WIRE_TAB : HOME_TAB))
    }
    // opens unsaved work that was left behind on this device (offline/drafts.js), as unsaved changes of its project. `stored`: the project as the
    // server has it (null: not known, or it has none)
    const openLeftWork = (left, id, stored, options) => {
        openProject(normalizeProject(left.document), id, id == null || left.own !== false, options)
        if (id == null && left.localId) localId.current = left.localId
        savedSnapshot.current = stored ? JSON.stringify(normalizeProject(stored.document)) : ''
        if (id != null) {
            // a save is based on the version this work was drawn on: when there is a newer one, nothing is overwritten
            if (stored?.etag || !knownVersion(id)) acceptVersion(id, left.version)
            if (stored?.etag && left.version && stored.etag !== left.version) setNewerVersion({})
        }
        draft.refresh().then(() => dropDraftKey(left.key))
        setStatusMessage(t('drafts.restored', {time: new Date(left.savedAt).toLocaleString(language, {dateStyle: 'short', timeStyle: 'short'})}))
    }
    // opens a project of the server ({document, etag}), with the unsaved work of it that was left behind on this device, if any
    const openStored = (stored, id, own, left, options) => {
        const loaded = normalizeProject(stored.document),
            same = (a, b) => JSON.stringify(a) === JSON.stringify(b),
            // the last save on closing the page may have arrived after all
            arrived = left && (same(left.document, stored.document) || same(normalizeProject(left.document), loaded))
        if (left && !arrived) return openLeftWork(left, id, stored, options)
        if (left) dropDraftKey(left.key)
        openProject(loaded, id, own, options)
        acceptVersion(id, stored.etag)
    }
    useEffect(() => {
        ;(async () => {
            const start = latestProject.current,
                // the user did not wait: his drawing stays, the other project is in the list
                startedDrawing = () => {
                    if (latestProject.current === start || !hasUnsavedChanges()) return false
                    setStatusMessage(t('app.startedDrawing'))
                    return true
                }
            let left = []
            try {
                // work kept on this device that did not reach the server yet: that one is the newest (read first: it is being sent already)
                const waiting = (await pendingSaves(user.id)).at(-1)
                left = await leftDrafts(user.id)
                if (waiting) {
                    if (startedDrawing()) return
                    const newer = left.find((work) => work.savedAt > waiting.savedAt && (waiting.id != null ? work.id === waiting.id : work.localId === waiting.localId)),
                        // it may have reached the server while this was read
                        id = waiting.id ?? numbers.current.get(waiting.localId) ?? null
                    if (newer) openLeftWork(newer, id, {document: waiting.document})
                    else {
                        openProject(normalizeProject(waiting.document), id, waiting.own !== false)
                        setStatusMessage(t('offline.restored'))
                    }
                    localId.current = waiting.localId
                    return
                }
                // a link to a project (/?project=12, as an AI assistant gives it) opens that one; else the work that was left behind on this device;
                // else the newest own project
                const summaries = await fetchProjectSummaries(),
                    requested = linkedProject(summaries),
                    work = requested ? left.find((other) => other.id === requested.id) : left[0]
                if (work?.id == null && work) {
                    if (!startedDrawing()) openLeftWork(work, null, null, {keepTab: true})
                    return
                }
                const latest = requested || (work && (summaries.find((summary) => summary.id === work.id) || {id: work.id, mine: true})) || latestOwnProject(summaries)
                const stored = latest && (await fetchStored(latest.id))
                if (requested) history.replaceState(null, '', window.location.pathname + window.location.hash)
                if (startedDrawing()) return
                if (stored) {
                    openStored(stored, latest.id, latest.mine, work, {keepTab: true})
                    // somebody who finds real work on the server is not a beginner: the tour does not draw in it by itself
                    setTourAllowed(isProjectEmpty(latestProject.current))
                    // its project is gone from the server: the work goes on as a new project
                } else if (work) openLeftWork(work, null, null, {keepTab: true})
                else setTourAllowed(true)
            } catch {
                // the server cannot be reached
                if (left[0] && !startedDrawing()) openLeftWork(left[0], left[0].id, null, {keepTab: true})
                else setTourAllowed(true)
            }
        })()
    }, [])
    // closing the page with work that cannot be sent on the way out (too large for that, never saved, or a project of somebody else): the browser asks
    // first. The work is kept on this device too, but on another one it would be missing.
    const losesWork = useRef(null)
    losesWork.current = () =>
        hasUnsavedChanges() && !(projectId != null && ownProject && !newerVersion && JSON.stringify(embedSymbols(latestProject.current)).length < KEEPALIVE_LIMIT)
    useEffect(() => {
        const onBeforeUnload = (event) => {
            if (!losesWork.current()) return
            event.preventDefault()
            event.returnValue = true
        }
        addEventListener('beforeunload', onBeforeUnload)
        return () => removeEventListener('beforeunload', onBeforeUnload)
    }, [])
    // first visit: this user has not seen the tour in this browser yet (see Tour.jsx) and the project is fetched, so the tour does not jump around
    useEffect(() => {
        if (tourAllowed && !tourSeen(user.id)) setTourOpen(true)
    }, [tourAllowed, user.id])
    const closeTour = (how) => {
        markTourSeen(how, user.id)
        setTourOpen(false)
    }
    // started from Info: the tour draws in the open project, so ask first when there is work in it
    const startTour = () => {
        if (isProjectEmpty(project) || window.confirm(t('tour.confirmStart'))) setTourOpen(true)
    }
    useEffect(() => {
        if (!printJob) return
        const job = printJob
        ;(async () => {
            try {
                if (job === 'pdf') await makePdf(project, printArea.current)
                else if (job === 'png' || job === 'svg') {
                    // every sheet as a drawing (SVG) or a picture (PNG): the sheets are rendered off screen (AllSheets below) and zipped
                    const {pagesZipName, sheetsPngZip, sheetsSvgZip} = await import('../features/project/pagesExport.js'),
                        fileName = pagesZipName(project, job)
                    download(await (job === 'svg' ? sheetsSvgZip : sheetsPngZip)(project, printArea.current), 'application/zip', fileName)
                    setStatusMessage(t('pagesExport.done', {file: fileName}))
                } else window.print()
            } catch (error) {
                window.alert(t('app.exportFailed', {reason: error.message}))
            } finally {
                setPrintJob(null)
            }
        })()
    }, [printJob, project])
    useEffect(() => {
        const onKeyDown = (event) => {
            if (!(event.ctrlKey || event.metaKey)) return
            const key = event.key.toLowerCase()
            if (key === 'z' && !event.shiftKey) {
                event.preventDefault()
                undo()
            } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
                event.preventDefault()
                redo()
            }
        }
        addEventListener('keydown', onKeyDown)
        return () => removeEventListener('keydown', onKeyDown)
    }, [undo, redo])
    // a newer version of the open project (saved by somebody else) replaces it, without going to another tab or page
    const followProject = (loaded) => {
        reset(loaded)
        markSaved(loaded)
        setOneWirePage((page) => Math.min(page, Math.max(0, (loaded.een?.length || 1) - 1)))
        setSituationPage((page) => Math.min(page, Math.max(0, (loaded.sit?.length || 1) - 1)))
        setWiringPage((page) => Math.min(page, Math.max(0, (loaded.wire?.length || 1) - 1)))
        setNewerVersion(null)
        draft.refresh()
    }
    const confirmDiscard = () => !hasUnsavedChanges() || window.confirm(t('app.confirmUnsaved'))
    // the copies of the answers of the server go (somebody else may use this browser next); work that did not reach the server yet stays on
    // this device, for this user only, and is sent after he signs in again
    const signOut = () => {
        if (!confirmDiscard() || (offline.pending > 0 && !window.confirm(t('offline.logoutPending', {count: offline.pending})))) return
        clearOfflineCopies()
        draft.drop()
        // nothing to ask or to keep any more
        markSaved(latestProject.current)
        onLogout()
    }
    const countWaiting = useCallback((users) => setWaitingUsers(users.filter((account) => !account.approved).length), [])
    useEffect(() => {
        if (user.admin) fetchUsers().then(countWaiting, () => {})
    }, [user.admin, countWaiting])
    // the project was saved somewhere else in the meantime: the server refused to overwrite that work. Loading that version is offered. When an
    // older save still waits on this device, that newer version may be ours (its answer got lost): sending it again finds out.
    const onConflict = (opened) => () => {
        setStatusMessage(t('app.saveConflict'))
        if (isOpen(opened)) setNewerVersion((known) => known || {})
        if (offline.pending > 0) offline.sync()
    }
    const onRefused = (status) => status === 413 && setStatusMessage(t('app.saveTooLarge'))
    // a message that says why it was not saved stays; else the general one
    const saySaveFailed = (message) => setStatusMessage((shown) => ([t('app.saveConflict'), t('app.saveTooLarge')].includes(shown) ? shown : message))
    // stores the document under `id`, or as a new project when `id` is null (the server gives the number); resolves to the number or null.
    // `opened`: the localId of the project it is of. While the server answers the user may have opened another project: then nothing of the open
    // one changes.
    // The stored document carries a copy of the own symbols it uses (embedSymbols), so it draws for everybody it is shared with.
    // A student in educational mode cannot create a project with content (that would be an import): his new project is created empty first,
    // then his work is saved in it.
    const store = async (id, document, opened) => {
        let storedId = id
        if (storedId == null) {
            storedId = await createProject(embedSymbols(restricted ? {...newProject(), name: document.name, footer: document.footer} : document), {offlineError: true, onRefused})
            if (storedId == null) return null
            numbers.current.set(opened, storedId)
            await offline.settle({id: null, localId: opened})
            if (isOpen(opened)) openAs(storedId)
        }
        if (id != null || restricted) {
            const onStored = () => offline.settle({id: storedId, localId: opened})
            if (!(await saveProject(storedId, embedSymbols(document), {onConflict: onConflict(opened), onRefused, onStored}))) return null
        }
        if (isOpen(opened)) wasSaved(document)
        setProjectListKey((key) => key + 1)
        return storedId
    }
    const save = () => {
        const opened = localId.current,
            document = project,
            number = projectId,
            own = ownProject
        // one at a time: saved twice in a row, a new project is not created twice
        return inTurn(newProjectTurn(opened), async () => {
            const id = number ?? numbers.current.get(opened) ?? null,
                // a slow connection: say that it is not saved yet
                slow = setTimeout(() => isOpen(opened) && setStatusMessage(t('app.saving')), 1000)
            try {
                const stored = await store(id, document, opened)
                if (stored != null) setStatusMessage(t('app.saved'))
                else saySaveFailed(t('app.saveFailed'))
            } catch (error) {
                if (isOffline(error)) await keepOffline({id: numbers.current.get(opened) ?? id, localId: opened, own}, document)
                else setStatusMessage(t('app.saveFailed'))
            } finally {
                clearTimeout(slow)
            }
        })
    }
    const saveAs = async () => {
        const name = window.prompt(t('app.saveAsPrompt'), (project.name || project.footer?.titel || '').trim())
        if (name === null) return
        const document = {...project, name: name.trim()},
            opened = localId.current,
            // the new project, which is the open one once it is stored
            copy = newLocalId()
        // what was drawn while it was stored stays, as unsaved changes of the new project
        const goOnInCopy = (id) => {
            if (!isOpen(opened)) return
            setProject((now) => ({...now, name: document.name}))
            localId.current = copy
            openAs(id, true)
            wasSaved(document)
        }
        try {
            const id = await store(null, document, copy)
            if (id == null) return saySaveFailed(t('app.saveFailed'))
            goOnInCopy(id)
            setStatusMessage(t('app.savedAs', {number: id}))
        } catch (error) {
            if (!isOffline(error)) return setStatusMessage(t('app.saveFailed'))
            // a new project on this device: it gets its number when it reaches the server
            await keepOffline({id: numbers.current.get(copy) ?? null, localId: copy, own: true}, document)
            goOnInCopy(numbers.current.get(copy) ?? null)
        }
    }
    // automatic save: only of an own project that is already on the server (a new one gets its number from a save by hand), and only
    // what changed (see useAutoSave for how seldom); a project of somebody else is only saved by hand, so two people with the same project
    // open do not overwrite each other's work without noticing. Not while there is a newer version to load: the server would refuse it.
    const autoSave = async ({keepalive} = {}) => {
        const document = project,
            opened = localId.current,
            onStored = () => offline.settle({id: projectId, localId: opened})
        let stored
        try {
            stored = await saveProject(projectId, embedSymbols(document), {keepalive, onConflict: onConflict(opened), onRefused, onStored})
        } catch (error) {
            if (isOffline(error)) return keepOffline({id: projectId, localId: opened, own: ownProject}, document)
            throw error
        }
        if (stored) {
            if (isOpen(opened)) wasSaved(document)
            setStatusMessage(t('app.autoSaved', {time: new Date().toLocaleTimeString(language, {hour: '2-digit', minute: '2-digit'})}))
        } else saySaveFailed(t('app.autoSaveFailed'))
        return stored
    }
    useAutoSave({enabled: projectId != null && ownProject && !newerVersion, changed: project, isDirty: hasUnsavedChanges, save: autoSave})
    const startNewProject = async () => {
        if (!confirmDiscard()) return
        // a project that is still being loaded does not come after this one
        loading.current = null
        openProject(newProject(), null)
        setStatusMessage(t('app.newProject'))
    }
    const loadProject = async (id, summary) => {
        if (!confirmDiscard()) return
        const before = latestProject.current,
            request = {}
        loading.current = request
        try {
            const stored = await fetchStored(id),
                left = stored && (await leftDrafts(user.id)).find((work) => work.id === id)
            // another project was opened, or asked for, in the meantime
            if (loading.current !== request) return
            if (!stored) return setStatusMessage(t('app.projectNotFound', {number: id}))
            if (!mayReplace(before)) return
            setStatusMessage(t('app.projectLoaded', {number: id}))
            openStored(stored, id, summary?.mine ?? true, left)
        } catch {
            setStatusMessage(t('app.loadFailed'))
        }
    }
    // working together: who else has the open project, and their saves. Nothing unsaved here: their version is loaded right away (you
    // follow their work); with unsaved changes it is offered (newerVersion), as loading it would throw those changes away
    // asked: the user chose to load it and agreed to lose his changes
    const loadNewerVersion = async (answer, asked = false) => {
        const id = projectId,
            opened = localId.current,
            before = latestProject.current
        try {
            const stored = await fetchStored(id)
            if (!stored || !isOpen(opened)) return
            // drawn while it was loading: that stays, and the newer version is offered
            if (asked ? !mayReplace(before) : hasUnsavedChanges()) return setNewerVersion(answer)
            acceptVersion(id, stored.etag)
            followProject(normalizeProject(stored.document))
            setStatusMessage(answer?.savedBy ? t('presence.followed', {name: answer.savedBy}) : t('presence.followedAnonymous'))
        } catch {
            setStatusMessage(t('app.loadFailed'))
        }
    }
    const others = usePresence({
        projectId,
        isDirty: hasUnsavedChanges,
        onNewerVersion: (answer) => (hasUnsavedChanges() ? setNewerVersion(answer) : loadNewerVersion(answer)),
    })
    const removeProject = async (summary) => {
        if (!window.confirm(t('app.confirmTrash', {name: summary.name || t('projects.defaultName', {number: summary.id})}))) return
        const deleted = await deleteProject(summary.id)
        // the open project was deleted: saving it again makes a new project
        if (deleted && summary.id === current.current.projectId) {
            localId.current = newLocalId()
            openAs(null)
            draft.refresh()
        }
        setStatusMessage(deleted ? t('app.projectTrashed', {number: summary.id}) : t('app.deleteFailed'))
        setProjectListKey((key) => key + 1)
    }
    // a copy of a project in the list, as a new own project (it is not opened)
    const duplicateProject = async (summary) => {
        const name = t('common.copyOf', {name: summary.name || t('projects.defaultName', {number: summary.id})}),
            result = await copyProject(summary.id, name)
        setStatusMessage(result.ok ? t('app.projectCopied', {number: result.id}) : result.error || t('app.copyFailed'))
        setProjectListKey((key) => key + 1)
    }
    // an older version saved again as the newest: when it is the open project, it is loaded (unsaved changes here are asked about first)
    const restoreProjectVersion = async (summary, version) => {
        const current = summary.id === projectId
        if (current && !confirmDiscard()) return false
        const result = await restoreVersion(summary.id, version)
        if (!result.ok) {
            setStatusMessage(result.error || t('app.restoreFailed'))
            return false
        }
        if (current) {
            const document = await fetchProject(summary.id)
            if (document) followProject(normalizeProject(document))
        }
        setStatusMessage(t('app.versionRestored', {version, number: summary.id}))
        setProjectListKey((key) => key + 1)
        return true
    }
    // the project the user is in was put in the trash or restored from it elsewhere: nothing to do here, the list is reloaded
    const onTrashChanged = () => setProjectListKey((key) => key + 1)
    // the QR code of a project from the list (its summary), or of the open project when called without one; a project that was never saved has no number
    const openQr = (summary) => {
        if (summary?.id != null) setQrTarget({id: summary.id, title: summary.name})
        else if (projectId != null) setQrTarget({id: projectId, title: project.footer?.titel || project.name})
    }
    const openImport = () => document.getElementById('import-input').click()
    const openExport = () => {
        setFooterDialog(null)
        setExportOpen((open) => !open)
    }
    // the shortcuts of the Project menu: Alt+S save, Alt+N new, Alt+L load, Alt+I import, Alt+E export (not for a student: see `restricted`),
    // Alt+Q QR code, Alt+P print (Ctrl+P stays the browser's own, which prints the screen as it is).
    // Alt and not Ctrl: the browser keeps several Ctrl keys for itself (Ctrl+N a new window, Ctrl+L the address bar). Only Alt alone: with
    // Ctrl too it is AltGr on Windows (AltGr+E = €), with Shift or Cmd it is not ours either.
    const projectShortcuts = {s: save, n: startNewProject, l: () => setLoadMenuRequest((count) => count + 1), i: openImport, e: openExport, ...(desktop ? {} : {q: () => openQr()}), p: () => setPrintJob('print')}
    // The listener stays and calls the shortcuts of the last render. They are handed over in a layout effect, before the browser handles
    // the next key: a listener added again in a normal effect (after the screen is painted) still had the old ones for a moment, so Alt+S
    // right after Laden saved the previous project instead of the loaded one.
    const shortcuts = useRef({actions: projectShortcuts, restricted})
    useLayoutEffect(() => {
        shortcuts.current = {actions: projectShortcuts, restricted}
    })
    useEffect(() => {
        const onKeyDown = (event) => {
            if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
            const key = shortcutLetter(event),
                action = shortcuts.current.actions[key]
            if (!action) return
            event.preventDefault()
            if (shortcuts.current.restricted && (key === 'i' || key === 'e')) return
            action()
        }
        addEventListener('keydown', onKeyDown)
        return () => removeEventListener('keydown', onKeyDown)
    }, [])
    const showImported = () => {
        setPlanView(WHOLE_PLAN)
        setOneWirePage(0)
        setSituationPage(0)
        setWiringPage(0)
        setTab(ONE_WIRE_TAB)
    }
    const importEdsText = async (text) => {
        try {
            const {importEds} = await import('../model/eds.js'),
                imported = importEds(text)
            // the situatieschema is not imported: keep the pages and walls, but drop symbols that pointed to the replaced nodes
            setProject((current) => ({
                ...current,
                een: imported.een,
                sit: current.sit.map((page) => ({...page, items: []})),
                footer: {...current.footer, ...imported.footer},
            }))
            showImported()
            const {circuits, nodes, unknown} = imported.stats
            setStatusMessage(
                t('app.edsImported', {circuits, nodes}) + (unknown.length ? ' ' + t('app.edsUnknown', {types: unknown.join(', ')}) : ''),
            )
        } catch (error) {
            window.alert(error.message)
        }
    }
    const importJsonText = (text) => {
        try {
            const document = JSON.parse(text)
            setProject(normalizeProject(document))
            showImported()
            // a file of a newer Plugged may hold what this one does not know: say so
            const made = document?.plugged?.version
            setStatusMessage(isNewerVersion(made, PLUGGED_VERSION) ? t('app.newerProjectFile', {file: made, version: PLUGGED_VERSION}) : t('app.projectImported'))
        } catch {
            window.alert(t('app.invalidProjectFile'))
        }
    }
    // one file picker for both kinds: the extension (or the "EDS" header) decides how the file is read
    const importFile = async (event) => {
        const file = event.target.files[0]
        event.target.value = ''
        if (!file || restricted) return
        const text = await file.text()
        if (importKind(file.name, text) === 'eds') await importEdsText(text)
        else importJsonText(text)
    }
    const fileBaseName = () => project.footer.titel || 'schema'
    const exportJson = () => {
        // own components travel along with the project file (as `custom`) so it opens on another installation
        const custom = symbols
            .filter((symbol) => !symbol.builtin)
            .map((symbol) => ({
                id: symbol.k.replace(/^custom:/, ''),
                name: symbol.name,
                cat: symbol.cat,
                parents: symbol.parents,
                place: symbol.place,
                shapes: symbol.shapes,
            }))
        // the Plugged that made the file (app/version.js): to know which version wrote it when a later one reads it
        download(JSON.stringify({...project, custom, plugged: exportStamp()}), 'application/json', fileBaseName() + '.json')
    }
    const exportEdsFile = async () => {
        // the EDS code is loaded when it is used; it recognises the default labels in every language
        const [{exportEds}] = await Promise.all([import('../model/eds.js'), loadAllLanguages()])
        // symbols without an EDS equivalent (own components, ...) are written as a free consumer named after the symbol
        const result = exportEds(project, Object.fromEntries(symbols.map((symbol) => [symbol.k, symbolName(symbol)])))
        download(result.text, 'text/plain', fileBaseName() + '.eds')
        const {circuits, nodes, approximated} = result.stats
        setStatusMessage(
            t('app.edsExported', {circuits, nodes}) + (approximated.length ? ' ' + t('app.edsApproximated', {names: approximated.join(', ')}) : ''),
        )
    }
    const exportAs = (type) => {
        setExportOpen(false)
        if (restricted) return
        if (type === 'eds') exportEdsFile()
        else if (type === 'svg' || type === 'png') setPrintJob(type)
        else exportJson()
    }
    // components still to place on the situatieschema: a warning only while the rule plan.unplaced is on (Account → Controleregels)
    const unplacedRuleOff = disabledRules.includes('plan.unplaced'),
        unplacedCount = unplacedRuleOff ? 0 : unplacedNodes(project).length,
        shownOneWirePage = Math.min(oneWirePage, project.een.length - 1),
        shownSituationPage = Math.min(situationPage, project.sit.length - 1),
        shownWiringPage = Math.min(wiringPage, project.wire.length - 1)
    // side by side: only on the tabs of the schemas and on a wide screen (a phone has no room for two)
    const duoShown = duo && !narrowScreen && [ONE_WIRE_TAB, SITUATION_TAB, WIRING_TAB].includes(tab)
    useEffect(() => writeSetting(DUO_KEY, duo ? '1' : '0'), [duo])
    // every time the schemas come side by side they start half and half; dragged, the divider stays where it is until they part again
    useEffect(() => {
        if (duoShown) setDuoSplit(DUO_HALF)
    }, [duoShown])
    // the tab clicked gives its half the keyboard; a plan tab chooses the plan next to the eendraadschema
    useEffect(() => {
        if (tab === SITUATION_TAB || tab === WIRING_TAB) setDuoPlanTab(tab)
        if (tab === ONE_WIRE_TAB) setDuoActive('een')
        else if (tab === SITUATION_TAB || tab === WIRING_TAB) setDuoActive('plan')
    }, [tab])
    // the two halves reach to the bottom of the window and scroll on their own
    useFillHeight(duoRef, 0)
    const startDuoDrag = (event) => {
        const box = duoRef.current?.getBoundingClientRect()
        if (!box?.width) return
        event.preventDefault()
        const divider = event.currentTarget
        divider.setPointerCapture?.(event.pointerId)
        const move = (moveEvent) => setDuoSplit(clampSplit(((moveEvent.clientX - box.left) / box.width) * 100))
        const stop = () => {
            divider.removeEventListener('pointermove', move)
            divider.removeEventListener('pointerup', stop)
            divider.removeEventListener('pointercancel', stop)
        }
        divider.addEventListener('pointermove', move)
        divider.addEventListener('pointerup', stop)
        divider.addEventListener('pointercancel', stop)
    }
    // The button at the right end of the sheet bar of each schema: shows the other schema next to it (the eendraadschema shows the
    // situatieschema, a plan the eendraadschema), and side by side hides it again. Not on a phone: no room for two.
    const duoButton = (side) => {
        if (narrowScreen) return null
        const shown = duoShown,
            planName = (shown ? duoPlanTab : tab) === WIRING_TAB ? 'Wiring' : 'Situation',
            key = side === 'een' ? (shown ? 'app.hide' + planName : 'app.showSituation') : shown ? 'app.hideOneWire' : 'app.showOneWire'
        return (
            <button
                id={side === 'een' ? 'btn-duo-plan' : 'btn-duo-een'}
                className={'duo-toggle' + (side === 'plan' ? ' duo-toggle-plan' : '') + (shown ? ' on' : '')}
                aria-pressed={shown}
                title={t('app.duoTitle')}
                onClick={() => {
                    if (!shown) {
                        // the eendraadschema shows the situatieschema; a plan the eendraadschema next to itself
                        if (side === 'een') setDuoPlanTab(SITUATION_TAB)
                        setDuo(true)
                        return
                    }
                    // hidden again: this half takes the whole screen
                    setDuo(false)
                    setTab(side === 'een' ? ONE_WIRE_TAB : duoPlanTab)
                }}
            >
                <Icon name="split" size={16} /> {t(key)}
            </button>
        )
    }
    // on a phone or a tablet upright a schema with something on it opens to look at, as large as the screen: one finger moves it, Bewerken brings the tools
    const pageShown = tab === SITUATION_TAB ? project.sit[shownSituationPage] : tab === WIRING_TAB ? project.wire[shownWiringPage] : null,
        somethingDrawn = tab === ONE_WIRE_TAB ? flatten(project.een[shownOneWirePage].tree).some((node) => node.type === 'kring') : !!pageShown && pageShown.walls.length + pageShown.items.length > 0,
        looking = narrowScreen && !phoneEditing && somethingDrawn && !tourOpen,
        editButton = narrowScreen && somethingDrawn && (
            <button id="phone-edit" type="button" className={looking ? 'accent' : ''} aria-pressed={!looking} onClick={() => setPhoneEditing(looking)}>
                <Icon name={looking ? 'edit' : 'check'} size={16} /> {t(looking ? 'nav.edit' : 'nav.editDone')}
            </button>
        )
    // The views of the schemas; keyboard = whether its keys act (side by side only the half last clicked has the keyboard)
    const oneWireView = (keyboard = true) => (
        <>
            <PageBar
                project={project}
                setProject={setProject}
                listKey="een"
                pageIndex={shownOneWirePage}
                setPageIndex={setOneWirePage}
                onStatus={setStatusMessage}
                verify={restricted ? null : {errorCount, warningCount, onToggle: () => setVerifyOpen((open) => !open)}}
                extra={editButton || duoButton('een')}
            />
            <OneWireDiagram
                key={opened + ':' + project.een[shownOneWirePage].id}
                project={project}
                setProject={setProject}
                pageIndex={shownOneWirePage}
                focus={focus}
                onFocused={() => setFocus(null)}
                onFooter={openFooter}
                onGoTo={(page, id) => {
                    setOneWirePage(page)
                    setFocus({id, requestedAt: Date.now()})
                }}
                keyboard={keyboard}
                looking={looking}
                onStatus={setStatusMessage}
                onShowOnPlan={showOnPlan}
                counterpart={duoShown && duoPlanTab === SITUATION_TAB ? selectedSymbolElement : null}
                onSelectElement={setSelectedElement}
            />
        </>
    )
    const situationView = (keyboard = true) => (
        <>
            <PageBar
                project={project}
                setProject={setProject}
                listKey="sit"
                pageIndex={shownSituationPage}
                setPageIndex={setSituationPage}
                onStatus={setStatusMessage}
                extra={editButton || duoButton('plan')}
            />
            <SituationSchema
                key={opened + ':' + project.sit[shownSituationPage].id}
                project={project}
                setProject={setProject}
                pageIndex={shownSituationPage}
                onFooter={openFooter}
                neutral={restricted || unplacedRuleOff}
                view={planView}
                onView={setPlanView}
                onPageIndex={setSituationPage}
                onStatus={setStatusMessage}
                keyboard={keyboard}
                looking={looking}
                compact={duoShown && (windowWidth * (100 - duoSplit)) / 100 < HALF_WITH_PANELS}
                onShowElement={showElement}
                focus={planFocus}
                onFocused={() => setPlanFocus(null)}
                counterpart={duoShown ? selectedElement : null}
                onSelectElement={setSelectedSymbolElement}
            />
        </>
    )
    // from a page of the work to another place: {to: 'home' | 'circuits' | 'schema' | 'plan' | 'inspect' | 'footer' | 'verify', and what to show there:
    // circuit, view, filter, node, page, field, section, make (Eendraadschema maken)}. The pages read what is for them from `target`.
    const navigate = (next) => {
        setTarget({...next, at: Date.now()})
        if (next.to === 'footer') return openFooter(next.field)
        if (next.to === 'verify') {
            setTab(ONE_WIRE_TAB)
            return setVerifyOpen(true)
        }
        if (next.to === 'plan') {
            if (next.page != null) setSituationPage(next.page)
            if (next.circuit !== undefined) setPlanView({...WHOLE_PLAN, circuits: next.circuit ? [next.circuit] : [], fade: true})
            // the plan opens with the dialog (SituationSchema, project.pending)
            if (next.make) setProject((current) => ({...current, pending: {...current.pending, generateOneWire: true}}))
        }
        if (next.to === 'schema') {
            if (next.page != null) setOneWirePage(next.page)
            if (next.node) setFocus({id: next.node, requestedAt: Date.now()})
        }
        setTab({home: HOME_TAB, circuits: CIRCUITS_TAB, schema: ONE_WIRE_TAB, plan: SITUATION_TAB, inspect: INSPECT_TAB}[next.to])
        scrollTo?.(0, 0)
    }
    const pageProps = {project, setProject, issues, narrow: narrowScreen, restricted, target, onNavigate: navigate, onStatus: setStatusMessage, onSave: save, userName: `${user.name} ${user.surname}`.trim()}
    const wiringView = (keyboard = true) => (
        <>
            <PageBar project={project} setProject={setProject} listKey="wire" pageIndex={shownWiringPage} setPageIndex={setWiringPage} onStatus={setStatusMessage} extra={editButton || duoButton('plan')} />
            <SituationSchema
                key={'wire:' + opened + ':' + project.wire[shownWiringPage].id}
                listKey="wire"
                project={project}
                setProject={setProject}
                pageIndex={shownWiringPage}
                onFooter={openFooter}
                onPageIndex={setWiringPage}
                onStatus={setStatusMessage}
                keyboard={keyboard}
                looking={looking}
                compact={duoShown && (windowWidth * (100 - duoSplit)) / 100 < HALF_WITH_PANELS}
            />
        </>
    )

    // the language, Info, Account and signing out: at the right of the bar, or in its menu
    const barRest = (
        <>
            {narrowScreen ? (
                <span className="moremenu-language">
                    <Icon name="language" size={18} />
                    <LanguageSelect />
                </span>
            ) : (
                <LanguageSelect />
            )}
            <button id="tab-info" className={tab === INFO_TAB ? 'on' : ''} title={t('tabs.infoTitle')} onClick={() => setTab(INFO_TAB)}>
                <Icon name="info" size={18} /> <span className="bar-text minor">{t('tabs.info')}</span>
            </button>
            {restricted && (
                <span id="educational-badge" className="edubadge" role="img" title={t('educational.badge')} aria-label={t('educational.badge')}>
                    <Icon name="educational" size={18} />
                </span>
            )}
            {!user.admin && user.ownedGroups?.length > 0 && (
                <button id="tab-teacher" className={tab === TEACHER_TAB ? 'on' : ''} title={t('teacher.tabTitle')} onClick={() => setTab(TEACHER_TAB)}>
                    <Icon name="educational" size={18} /> <span className="bar-text minor">{t('teacher.tab')}</span>
                </button>
            )}
            {/* Account: a page for every user (his own account); an administrator also manages the users, groups and symbols there */}
            <button
                id="tab-account"
                className={tab === ACCOUNT_TAB ? 'on' : ''}
                title={t(user.admin ? 'account.buttonTitleAdmin' : 'account.buttonTitle')}
                onClick={() => (setAccountSection(null), setTab(ACCOUNT_TAB))}
            >
                <Icon name="user" size={18} />
                <span className="bar-text minor">{t('account.button')}</span>
                {user.admin && waitingUsers > 0 && (
                    <span id="tab-account-waiting" className="badge" title={t('users.pending', {count: waitingUsers})}>
                        {waitingUsers}
                    </span>
                )}
            </button>
            {/* as a program on this computer there is nobody else to sign in: no signing out */}
            {!desktop && (
                <button id="btn-logout" title={t('auth.logoutTitle', {name: `${user.name} ${user.surname}`})} onClick={signOut}>
                    <Icon name="power" size={18} />
                    <span className="bar-text minor">{t('auth.logout')}</span>
                </button>
            )}
        </>
    )
    const tabButton = (entry) => {
        const short = (narrowScreen || windowWidth < SHORT_NAMES) && entry.short
        return (
            <button
                key={entry.id}
                id={'tab-' + entry.id}
                type="button"
                // side by side both schemas shown are lit
                className={'tab' + (tab === entry.tab || (duoShown && (entry.tab === ONE_WIRE_TAB || entry.tab === duoPlanTab)) ? ' on' : '')}
                aria-current={tab === entry.tab ? 'page' : undefined}
                title={short ? t(entry.label) : undefined}
                onClick={() => {
                    setMoreOpen(false)
                    placeChosen.current = true
                    // pressed again: the list of the circuits, not what was open there
                    if (tab === entry.tab && tab === CIRCUITS_TAB) return navigate({to: 'circuits'})
                    // the page opens as it was left, not where the last job of the overview led
                    setTarget(null)
                    setTab(entry.tab)
                }}
            >
                {narrowScreen && <Icon name={entry.icon} size={entry.place ? 22 : 18} />}
                <span>{t(short || entry.label)}</span>
                {entry.tab === SITUATION_TAB && unplacedCount > 0 && !restricted && <CountBadge id="tab-sit-unplaced" kind="warning" count={unplacedCount} title={t('tabs.unplacedTitle')} />}
                {entry.tab === ONE_WIRE_TAB && errorCount > 0 && <CountBadge id="tab-een-errors" kind="error" count={errorCount} title={t('tabs.errorsTitle')} />}
                {entry.tab === ONE_WIRE_TAB && warningCount > 0 && <CountBadge id="tab-een-warnings" kind="warning" count={warningCount} title={t('tabs.warningsTitle')} />}
            </button>
        )
    }
    return (
        <>
            <div className="bar ui" id="top-bar">
                <ProjectMenu
                    name={project.name}
                    onNameChange={(name) => setProject((current) => ({...current, name}))}
                    projectId={projectId}
                    refreshKey={projectListKey}
                    loadMenuRequest={loadMenuRequest}
                    onSave={save}
                    onSaveAs={saveAs}
                    onNew={startNewProject}
                    onLoad={loadProject}
                    onDelete={removeProject}
                    onCopy={duplicateProject}
                    onRestoreVersion={restoreProjectVersion}
                    onTrashChanged={onTrashChanged}
                    restricted={restricted}
                    onMaterials={() => setMaterialsOpen(true)}
                    onQuote={professional ? () => setQuoteOpen(true) : undefined}
                    onInvoice={professional ? () => setInvoiceOpen(true) : undefined}
                    onPdf={() => setPrintJob('pdf')}
                    onPrint={() => setPrintJob('print')}
                    onQr={desktop ? undefined : openQr}
                    locked={restricted}
                    onImport={openImport}
                    onExport={openExport}
                />
                <span className="sep" />
                {!narrowScreen && TABS.map(tabButton)}
                <span className="sep" />
                <button id="btn-undo" title={t('app.undoTitle')} disabled={!canUndo} onClick={undo}>
                    <Icon name="undo" size={18} /> <span className="bar-text minor">{t('app.undo')}</span>
                </button>
                <button id="btn-redo" title={t('app.redoTitle')} disabled={!canRedo} onClick={redo}>
                    <Icon name="redo" size={18} /> <span className="bar-text minor">{t('app.redo')}</span>
                </button>
                <button id="btn-footer" className="accent" title={t('app.footer')} onClick={() => openFooter()}>
                    <Icon name="footer" size={18} /> <span className="bar-text">{t('app.footer')}</span>
                </button>
                <span className="bar-spacer" />
                {(!offline.online || offline.pending > 0) && (
                    <button
                        id="offline-status"
                        className={'presence offline' + (offline.online ? '' : ' editing')}
                        title={offline.pending ? t('offline.pendingTitle', {count: offline.pending}) : t('offline.offlineTitle')}
                        onClick={() => offline.sync()}
                    >
                        <Icon name={offline.online ? 'cloudUp' : 'cloudOff'} size={16} />{' '}
                        {offline.pending ? t('offline.pending', {count: offline.pending}) : t('offline.offline')}
                    </button>
                )}
                {others.length > 0 && (
                    <span
                        id="presence"
                        className={'presence' + (others.some((other) => other.editing) ? ' editing' : '')}
                        title={others
                            .map((other) => (other.me ? t('presence.youElsewhere') : other.name) + (other.editing ? ' (' + t('presence.unsaved') + ')' : ''))
                            .join('\n')}
                    >
                        <Icon name="users" size={16} /> {others.length === 1 ? (others[0].me ? t('presence.youElsewhere') : others[0].name) : t('presence.count', {count: others.length})}
                    </span>
                )}
                {newerVersion && (
                    <span id="newer-version" className="presence editing">
                        {newerVersion.savedByMe ? t('presence.newerMine') : newerVersion.savedBy ? t('presence.newer', {name: newerVersion.savedBy}) : t('presence.newerAnonymous')}{' '}
                        <button id="newer-version-load" title={t('presence.loadTitle')} onClick={() => confirmDiscard() && loadNewerVersion(newerVersion, true)}>
                            {t('presence.load')}
                        </button>
                    </span>
                )}
                <input id="import-input" type="file" accept={IMPORT_ACCEPT} hidden onChange={importFile} />
                <span className="sep" />
                {narrowScreen ? (
                    // a phone, a tablet upright: what is used now and then is in a menu
                    <div className="moremenu" ref={moreMenu}>
                        <button id="btn-more" type="button" className={moreOpen ? 'on' : ''} aria-haspopup="menu" aria-expanded={moreOpen} title={t('nav.more')} aria-label={t('nav.more')} onClick={() => setMoreOpen(!moreOpen)}>
                            <Icon name="more" size={20} />
                            {user.admin && waitingUsers > 0 && <span className="dot" aria-hidden="true" />}
                        </button>
                        {moreOpen && (
                            <div id="more-menu" className="moremenu-panel" onClick={(event) => event.target.closest('button') && setMoreOpen(false)}>
                                {TABS.filter((entry) => !entry.place).map(tabButton)}
                                {barRest}
                            </div>
                        )}
                    </div>
                ) : (
                    barRest
                )}
            </div>
            <Toast toast={toast} />
            {materialsOpen && <MaterialsDialog project={project} projectId={projectId} onClose={() => setMaterialsOpen(false)} />}
            {quoteOpen && (
                <QuoteDialog
                    project={project}
                    projectId={projectId}
                    onChange={(quote) => setProject((current) => ({...current, quote}))}
                    onClose={() => setQuoteOpen(false)}
                    onManagePrices={(id) => {
                        setQuoteOpen(false)
                        setPriceListToOpen(id ?? null)
                        setAccountSection('prices')
                        setTab(ACCOUNT_TAB)
                    }}
                    onInvoice={() => (setQuoteOpen(false), setInvoiceOpen(true))}
                    desktop={desktop}
                />
            )}
            {invoiceOpen && (
                <InvoiceDialog
                    project={project}
                    projectId={projectId}
                    onChange={(invoice) => setProject((current) => ({...current, invoice}))}
                    onClose={() => setInvoiceOpen(false)}
                    onManagePrices={(id) => {
                        setInvoiceOpen(false)
                        setPriceListToOpen(id ?? null)
                        setAccountSection('prices')
                        setTab(ACCOUNT_TAB)
                    }}
                />
            )}
            {qrTarget && !desktop && <QrDialog projectId={qrTarget.id} title={qrTarget.title} onClose={() => setQrTarget(null)} />}
            {exportOpen && !restricted && <ExportDialog onExport={exportAs} onClose={() => setExportOpen(false)} />}
            {verifyOpen && !restricted && (
                <VerifyPanel
                    issues={issues}
                    project={project}
                    onGoTo={goToIssue}
                    onClose={() => setVerifyOpen(false)}
                    disabled={disabledRules}
                    onRules={() => (setVerifyOpen(false), setAccountSection('rules'), setTab(ACCOUNT_TAB))}
                    notApplicable={rulesNotApplicable(project).length}
                    installationDate={(project.footer?.installatiedatum || '').trim()}
                    onInstallation={() => openFooter('installatiedatum')}
                    onFooter={openFooter}
                />
            )}
            {footerDialog && (
                <FooterDialog
                    key={footerDialog.openedAt}
                    project={project}
                    setProject={setProject}
                    focus={footerDialog.field}
                    onClose={() => setFooterDialog(null)}
                    // on a plan or a page of the bedradingsschema: also the scale of that page
                    page={tab === SITUATION_TAB ? {listKey: 'sit', pageIndex: shownSituationPage} : tab === WIRING_TAB ? {listKey: 'wire', pageIndex: shownWiringPage} : null}
                />
            )}
            <div className="ui">
                {duoShown ? (
                    // side by side: the eendraadschema left, the plan (situatieschema or bedradingsschema) right, each scrolling on its own;
                    // the divider between them is dragged (or moved with the arrow keys) to give one more room
                    <div id="duo" className="duo" ref={duoRef} style={{'--duo-split': duoSplit + '%'}}>
                        {/* the schema of the tab is edited with its panels; the one opened next to it shows only its drawing (and its sheets) */}
                        <div
                            id="duo-een"
                            className={'duo-pane' + (duoActive === 'een' ? ' active' : '') + (tab === ONE_WIRE_TAB ? '' : ' drawing-only')}
                            onPointerDownCapture={() => setDuoActive('een')}
                        >
                            {oneWireView(duoActive === 'een')}
                        </div>
                        <div
                            id="duo-divider"
                            className="duo-divider"
                            role="separator"
                            tabIndex={0}
                            aria-orientation="vertical"
                            aria-valuemin={DUO_LIMITS[0]}
                            aria-valuemax={DUO_LIMITS[1]}
                            aria-valuenow={Math.round(duoSplit)}
                            aria-label={t('app.duoDivider')}
                            title={t('app.duoDivider')}
                            onPointerDown={startDuoDrag}
                            onDoubleClick={() => setDuoSplit(DUO_HALF)}
                            onKeyDown={(event) => {
                                const step = {ArrowLeft: -5, ArrowRight: 5}[event.key]
                                if (step) (event.preventDefault(), setDuoSplit((split) => clampSplit(split + step)))
                            }}
                        />
                        <div
                            id="duo-plan"
                            className={'duo-pane' + (duoActive === 'plan' ? ' active' : '') + (tab === ONE_WIRE_TAB ? ' drawing-only' : '')}
                            onPointerDownCapture={() => setDuoActive('plan')}
                        >
                            {duoPlanTab === WIRING_TAB ? wiringView(duoActive === 'plan') : situationView(duoActive === 'plan')}
                        </div>
                    </div>
                ) : (
                    <>
                        {[ONE_WIRE_TAB, SITUATION_TAB, WIRING_TAB].includes(tab) && (
                            <div className={looking ? 'looking' : undefined}>{tab === ONE_WIRE_TAB ? oneWireView() : tab === SITUATION_TAB ? situationView() : wiringView()}</div>
                        )}
                    </>
                )}
                {tab === HOME_TAB && <OverviewPage {...pageProps} />}
                {tab === CIRCUITS_TAB && <CircuitsPage {...pageProps} />}
                {tab === INSPECT_TAB && (
                    <InspectionPage
                        {...pageProps}
                        readiness={restricted ? undefined : readiness(circuitRows(project), issues)}
                        onFooter={openFooter}
                        onPdf={() => setPrintJob('pdf')}
                        onPrint={() => setPrintJob('print')}
                        onQr={desktop ? undefined : openQr}
                    />
                )}
                {tab === INFO_TAB && <InfoPage onTour={startTour} />}
                {tab === ACCOUNT_TAB && (
                    <AccountPage
                        key={accountSection || 'account'}
                        currentUser={user}
                        priceListId={priceListToOpen}
                        onDeleted={onAccountDeleted}
                        onUsersChange={user.admin ? countWaiting : undefined}
                        initialSection={accountSection || (user.admin && waitingUsers > 0 ? 'users' : 'account')}
                        disabledRules={disabledRules}
                        onRulesChange={setDisabledRules}
                        desktop={desktop}
                        professional={professional}
                        onProfessionalChange={setProfessional}
                    />
                )}
                {tab === TEACHER_TAB && !user.admin && <TeacherPage />}
                {tab === COMPONENTS_TAB && (
                    <SymbolEditor
                        library={symbols}
                        groups={library.groups}
                        onOpen={library.reloadGroups}
                        onSave={saveSymbol}
                        onRemove={removeSymbol}
                        onRestore={restoreSymbol}
                        onMakeStandard={makeStandard}
                        onRestoreAll={restoreAll}
                        onTemplate={template}
                    />
                )}
            </div>
            {narrowScreen && (
                <nav className="bottomnav ui" aria-label={t('nav.label')}>
                    {TABS.filter((entry) => entry.place).map(tabButton)}
                </nav>
            )}
            {tourOpen && <Tour steps={tourSteps().filter((step) => !(desktop && step.id === 'qr'))} context={{project, tab, setTab, onNew: startNewProject}} onClose={closeTour} />}
            {printJob && (
                <div ref={printArea}>
                    <AllSheets project={project} />
                </div>
            )}
        </>
    )
}
