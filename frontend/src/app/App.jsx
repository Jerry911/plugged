// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The application: signing in first (AuthGate), then the top bar (project menu, tabs, undo/redo, Kaderinfo, PDF, print, language, Info,
// Account (own account; users, groups and symbols for an administrator), Afmelden) and the tab that is open.
import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react'
import OneWireDiagram, {BESIDE_WIDTH} from '../features/oneWire/OneWireDiagram.jsx'
import SituationSchema from '../features/situation/SituationSchema.jsx'
import {nodePlaces} from '../model/circuitPoints.js'
import {planPoints, WHOLE_PLAN} from '../model/planView.js'
import AuthGate from '../features/auth/AuthGate.jsx'
import {fetchRuleSettings, fetchUsers, fetchTheme} from '../api/authApi.js'
import {ExportDialog, IMPORT_ACCEPT, importKind} from '../features/project/ExportDialog.jsx'
import ProjectMenu from '../features/project/ProjectMenu.jsx'
import {FooterDialog} from '../features/footer/FooterDialog.jsx'
import Icon from '../components/Icon.jsx'
import {applyTheme} from './theme.js'
import VerifyPanel from '../features/verify/VerifyPanel.jsx'
import {AllSheets, makePdf} from '../features/project/pdfExport.jsx'
import Tour, {markTourSeen, tourSeen} from '../features/tour/Tour.jsx'
import {shortTourSteps, tourSteps} from '../features/tour/tourSteps.jsx'
import {useSymbolLibrary} from '../api/useSymbolLibrary.js'
import {
    acceptVersion,
    copyProject,
    createProject,
    deleteProject,
    fetchProject,
    fetchProjectSummaries,
    fetchStored,
    fitsKeepalive,
    inTurn,
    knownVersion,
    restoreVersion,
    saveUnderWay,
    sendProject,
    versionNumber,
} from '../api/projectApi.js'
import {useOffline} from '../hooks/useOffline.js'
import {useDraft} from '../hooks/useDraft.js'
import {dropDraftKey, leftDrafts} from '../offline/drafts.js'
import {newProjectTurn} from '../offline/sync.js'
import {clearOfflineCopies, isOffline, newLocalId, pendingKey, pendingSaves} from '../offline/offlineStore.js'
import {usePresence} from '../hooks/usePresence.js'
import {schemaRequestFromSearch} from '../features/project/schemaLink.js'
import {signTokenFromSearch} from '../api/businessApi.js'
import Toast, {useToast} from '../components/Toast.jsx'
import {useHistory} from '../hooks/useHistory.js'
import {useAutoSave} from '../hooks/useAutoSave.js'
import {isSound, mergeProjects, same} from '../model/merge.js'
import {circuitRows} from '../model/circuitRows.js'
import {findNode} from '../model/tree.js'
import {readiness} from '../model/workList.js'
import MergeDialog from '../features/merge/MergeDialog.jsx'
import {readSetting, writeSetting} from '../hooks/settings.js'
import {setSimpleView, useSimpleView} from '../hooks/useSimpleView.js'
import {useFillHeight, useNarrowScreen, useWindowWidth} from '../hooks/useFillHeight.js'
import {REQUIRED_FOOTER_FIELDS, rulesNotApplicable, verify} from '../model/rules.js'
import {keepOrphanSymbols, unplacedNodes} from '../model/project.js'
import {embedSymbols, OWN_CATEGORY, setLibrary, symbolName} from '../symbols/symbolLibrary.js'
import {I18nProvider, useTranslation} from '../i18n/I18nProvider.jsx'
import LanguageSelect from '../i18n/LanguageSelect.jsx'
import PageBar from './PageBar.jsx'
import TopBar from './TopBar.jsx'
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
    OverviewPage = lazyComponent(() => import('../features/overview/OverviewPage.jsx').then((module) => module.default)),
    CircuitsPage = lazyComponent(() => import('../features/circuits/CircuitsPage.jsx').then((module) => module.default)),
    InspectionPage = lazyComponent(() => import('../features/inspection/InspectionPage.jsx').then((module) => module.default)),
    SignPage = lazyComponent(() => import('../features/quote/SignPage.jsx').then((module) => module.default)),
    QrDialog = lazyComponent(() => import('../features/project/QrDialog.jsx').then((module) => module.QrDialog)),
    SchemaPdfPage = lazyComponent(() => import('../features/project/SchemaPdfPage.jsx').then((module) => module.default))
import {isProjectEmpty, newProject, normalizeProject, withFirstCircuit} from './projectDocument.js'
import StartCard from '../features/start/StartCard.jsx'
import {exportStamp, isNewerVersion, PLUGGED_VERSION} from './version.js'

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
// the places of the navigation, in the order of the work; the others are in the menu at the right (TopBar)
const PLACES = [
    {id: 'home', tab: HOME_TAB, icon: 'home', label: 'nav.home', short: 'nav.home'},
    {id: 'circuits', tab: CIRCUITS_TAB, icon: 'list', label: 'nav.circuits', short: 'nav.circuits'},
    {id: 'een', tab: ONE_WIRE_TAB, icon: 'schema', label: 'tabs.oneWire', short: 'tabs.oneWireShort'},
    {id: 'sit', tab: SITUATION_TAB, icon: 'plan', label: 'tabs.situation', short: 'tabs.situationShort'},
    {id: 'inspect', tab: INSPECT_TAB, icon: 'clipboard', label: 'nav.inspect', short: 'nav.inspectShort'},
]

// Side by side: the eendraadschema and a plan on one screen. Whether it is on is kept in this browser; the divider (percent of the width for
// the eendraadschema) starts half and half every time.
// the work left behind on this device that was drawn on top of a save that waits there
const drawnOnTop = (waiting, left) =>
    left.find((work) => work.savedAt > waiting.savedAt && work.localId === waiting.localId && (waiting.id == null || work.id === waiting.id))
// a project with large pictures behind its pages is not kept twice on the device
const MAX_BASE = 4_000_000
const DUO_KEY = 'plugged.duo',
    DUO_LIMITS = [20, 80],
    // side by side, a half narrower than this (px) opens its panels one at a time (SituationSchema, OneWireDiagram: compact)
    HALF_WITH_PANELS = 1060,
    DUO_HALF = 50
const clampSplit = (value) => Math.min(DUO_LIMITS[1], Math.max(DUO_LIMITS[0], Math.round(value * 10) / 10))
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
    const simple = useSimpleView(),
        narrowScreen = useNarrowScreen(),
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
        // phone / narrow screen: schemas open in view mode until the user taps Bewerken
        [mobileEdit, setMobileEdit] = useState(false),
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
        // where a step of the work list leads (navigate): the page that opens shows it
        [target, setTarget] = useState(null),
        [ownProject, setOwnProject] = useState(true), // false: a project of somebody else (shared with a group, or seen by the admin)
        [projectListKey, setProjectListKey] = useState(0), // bumped after a save or delete so an open project list reloads
        [loadMenuRequest, setLoadMenuRequest] = useState(0), // bumped by Alt+L: the Project menu opens with its list of projects
        [printJob, setPrintJob] = useState(null),
        [verifyOpen, setVerifyOpen] = useState(false),
        [exportOpen, setExportOpen] = useState(false),
        [focus, setFocus] = useState(null),
        // the guided tour: false, 'short' (a first visit: where everything is) or 'full' (drawing along, from Info)
        [tourOpen, setTourOpen] = useState(false),
        // an empty project shows how to begin (StartCard) until it is put away; what the plan opens with when it was chosen there
        [startHidden, setStartHidden] = useState(false),
        // the project of the last time is still on its way: not empty, only not there yet
        [firstLoaded, setFirstLoaded] = useState(false),
        [planStart, setPlanStart] = useState(null),
        [tourAllowed, setTourAllowed] = useState(false), // the project has been fetched and the tour may draw in it
        [waitingUsers, setWaitingUsers] = useState(0), // accounts the administrator has not approved yet
        printArea = useRef()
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
        // nothing drawn yet: no counts of what is missing (Controleer itself lists it when asked)
        projectEmpty = useMemo(() => isProjectEmpty(project), [project]),
        errorCount = projectEmpty ? 0 : issues.filter((issue) => issue.level === 'error').length,
        warningCount = projectEmpty ? 0 : issues.filter((issue) => issue.level === 'warn').length
    const openFooter = (field) => {
        setExportOpen(false)
        setFooterDialog({field, openedAt: Date.now()})
    }
    // a click on a check message: go to the element it is about
    const goToIssue = (issue) => {
        // the first required field that is still empty
        if (issue.rule === 'footer') return openFooter(REQUIRED_FOOTER_FIELDS.find((key) => !(project.footer?.[key] || '').trim()) || 'eigenaar')
        if (issue.rule === 'measure.earth') return openFooter('aardingsweerstand')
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
    // What the editor shows is based on this version of the server: {id, etag, document (JSON, null when only the version is known)}. A save always
    // says this version, not the newest one this window heard of: the server then refuses it when it knows more than what is on the screen. What
    // the user changed and what somebody else changed since then are put together with it (model/merge.js). A save kept on this device does not
    // count: that is not on the server yet.
    const basis = useRef(null),
        basedOn = (id, etag, document) => (basis.current = {id, etag, document: document ? JSON.stringify(document) : null}),
        basisOf = (id) => (id != null && basis.current?.id === id ? basis.current : null),
        versionOf = (id) => basisOf(id)?.etag ?? (id != null ? knownVersion(id) : undefined),
        // that version of the project, to keep next to work on this device
        keptBase = (id) => {
            const document = basisOf(id)?.document
            return document && document.length < MAX_BASE ? JSON.parse(document) : undefined
        }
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
    // Does the screen show something the server does not have? Also what was kept on this device without a connection: that counts as saved
    // (hasUnsavedChanges), but a newer version must never replace it.
    const hasOwnWork = () => {
        const document = basisOf(current.current.projectId)?.document
        return document ? JSON.stringify(latestProject.current) !== document : hasUnsavedChanges()
    }
    // true when the user did not change anything since `before`, or agrees to lose it
    const mayReplace = (before) => latestProject.current === before || !hasUnsavedChanges() || window.confirm(t('app.confirmUnsaved'))
    // What became of a save that waited on this device. The open project goes on from there: when it was drawn on top of that save (the same
    // session, localId) the server now has what was on the screen then; else it is news, as from somebody else.
    const reports = useRef(new Map())
    const applyReport = ({entry, outcome, id, name, version, project: stored}) => {
        const open = entry.id != null ? entry.id === current.current.projectId : (current.current.projectId ?? id) === id && entry.localId === localId.current,
            onTop = entry.localId === localId.current
        if (!open) return
        if (outcome === 'copied') {
            if (!onTop) return
            // the user goes on in the copy: another project than the one a save may still be on its way for
            const unchanged = !hasUnsavedChanges(),
                copy = {...normalizeProject(entry.document), name}
            localId.current = newLocalId()
            openAs(id, true)
            basedOn(id, version, copy)
            setProject((now) => ({...now, name}))
            if (unchanged) markSaved(latestProject.current)
            draft.refresh()
        } else if (!onTop) onNewerVersion({})
        else if (outcome === 'merged') {
            const question = {base: normalizeProject(entry.document), theirs: normalizeProject(stored), etag: version, id, opened: localId.current, name: '', saveAfter: false}
            if (!combine(question)) setNewerVersion({})
        } else {
            openAs(id)
            basedOn(id, version, normalizeProject(entry.document))
        }
    }
    const offline = useOffline({
        userId: user.id,
        restricted,
        onReport: (report) => {
            const {entry, outcome, id, name} = report
            if (outcome === 'refused') return setStatusMessage(t('offline.refused'))
            if (outcome === 'created') numbers.current.set(entry.localId, id)
            // (the project it is about may still be opening: openWaiting)
            reports.current.set(entry.key, report)
            applyReport(report)
            setStatusMessage(outcome === 'copied' ? t('offline.copied', {name, number: id}) : t(outcome === 'merged' ? 'offline.merged' : 'offline.synced'))
            setProjectListKey((key) => key + 1)
        },
    })
    // {id, localId, own, version, base}: the project the document is of, which may not be the open one any more, and what it is based on
    const keepOffline = ({id, localId: opened, own, version, base}, document) =>
        offline
            .keep({id, localId: opened, version, base, own: id == null || own, name: document.name, document: embedSymbols(document)})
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
            return {userId: user.id, id, localId: localId.current, version: versionOf(id), base: keptBase(id), own, name: document.name, document: embedSymbols(document)}
        },
    })
    // the open project was stored as `document`: its draft goes, or goes on from there when the user changed something meanwhile
    const wasSaved = (document) => {
        markSaved(document)
        draft.refresh()
    }
    // a loaded or new project replaces the open one: the undo history and the page selection start over
    // keepTab: the first project at the start (a link to the Info page stays there, and so does a place clicked while it was loading)
    const placeChosen = useRef(false)
    const openProject = (loaded, id, own = true, {keepTab = false} = {}) => {
        // the user had no unsaved changes, or agreed to lose them
        draft.drop()
        localId.current = newLocalId()
        ask(null)
        dismissed.current = null
        reset(loaded)
        // (not for the project the page starts with: what was unfolded or typed meanwhile stays)
        if (firstLoaded) setOpened((count) => count + 1)
        markSaved(loaded)
        openAs(id, own)
        setPlanView(WHOLE_PLAN)
        setOneWirePage(0)
        setSituationPage(0)
        setWiringPage(0)
        // drawn by an AI assistant: the situatieschema opens and offers to make the eendraadschema (SituationSchema, project.pending)
        if (loaded.pending?.generateOneWire) setTab(SITUATION_TAB)
        // work that is under way opens with what comes next; an empty project with how to begin (StartCard)
        else setTab((shown) => (keepTab && (shown !== ONE_WIRE_TAB || placeChosen.current) ? shown : isProjectEmpty(loaded) ? ONE_WIRE_TAB : HOME_TAB))
    }
    // set when that work turns out to be based on an older version: put together with the newer one once the project is open (below)
    const newerAfterOpening = useRef(false)
    // opens unsaved work that was left behind on this device (offline/drafts.js), as unsaved changes of its project. `stored`: the project as the
    // server has it (null: not known, or it has none)
    const openLeftWork = (left, id, stored, options) => {
        openProject(normalizeProject(left.document), id, id == null || left.own !== false, options)
        if (id == null && left.localId) localId.current = left.localId
        savedSnapshot.current = stored ? JSON.stringify(normalizeProject(stored.document)) : ''
        if (id != null) {
            // a save is based on the version this work was drawn on: when there is a newer one, nothing is overwritten
            if (stored?.etag || !knownVersion(id)) acceptVersion(id, left.version)
            if (stored?.etag && left.version && stored.etag !== left.version) {
                // with what it was based on, both are put together; else the newer version is offered
                newerAfterOpening.current = !!left.base
                if (!left.base) setNewerVersion({})
            }
            if (stored?.etag && stored.etag === left.version) basedOn(id, stored.etag, normalizeProject(stored.document))
            else basedOn(id, left.version, left.base && normalizeProject(left.base))
        }
        draft.refresh().then(() => dropDraftKey(left.key))
        setStatusMessage(t('drafts.restored', {time: new Date(left.savedAt).toLocaleString(language, {dateStyle: 'short', timeStyle: 'short'})}))
    }
    // opens a project of the server ({document, etag}), with the unsaved work of it that was left behind on this device, if any
    const openStored = (stored, id, own, leftWork, options) => {
        // The save it was drawn on top of reached the server since: that is what both have in common. (Only when that is known: a save that did not
        // arrive would look like something the other one took away.)
        const report = leftWork && reports.current.get(pendingKey(user.id, id, leftWork.localId)),
            left = report && ['saved', 'merged'].includes(report.outcome) ? {...leftWork, base: report.entry.document} : leftWork,
            loaded = normalizeProject(stored.document),
            same = (a, b) => JSON.stringify(a) === JSON.stringify(b),
            // the last save on closing the page may have arrived after all
            arrived = left && (same(left.document, stored.document) || same(normalizeProject(left.document), loaded))
        if (left && !arrived) return openLeftWork(left, id, stored, options)
        if (left) dropDraftKey(left.key)
        openProject(loaded, id, own, options)
        acceptVersion(id, stored.etag)
        basedOn(id, stored.etag, loaded)
    }
    // opens a save that still waits on this device for a connection (offline/offlineStore.js); newer: work that was drawn on top of it
    const openWaiting = (waiting, newer) => {
        // it may have reached the server in the meantime
        const id = waiting.id ?? numbers.current.get(waiting.localId) ?? null
        if (newer) openLeftWork(newer, id, {document: waiting.document})
        else {
            openProject(normalizeProject(waiting.document), id, waiting.own !== false)
            if (id != null) {
                if (!knownVersion(id)) acceptVersion(id, waiting.version)
                basedOn(id, waiting.version, waiting.base && normalizeProject(waiting.base))
            }
            setStatusMessage(t('offline.restored'))
        }
        localId.current = waiting.localId || newLocalId()
        const report = reports.current.get(waiting.key)
        if (report) applyReport(report)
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
                    openWaiting(waiting, drawnOnTop(waiting, left))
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
            } finally {
                setFirstLoaded(true)
            }
        })()
    }, [])
    // closing the page with work that cannot be sent on the way out (too large for that, never saved, or a project of somebody else): the browser asks
    // first. The work is kept on this device too, but on another one it would be missing.
    const losesWork = useRef(null)
    losesWork.current = () =>
        hasUnsavedChanges() && !(projectId != null && ownProject && offline.online && !newerVersion && !mergeQuestion && !saveUnderWay(projectId) && fitsKeepalive(embedSymbols(latestProject.current)))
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
        if (tourAllowed && !tourSeen(user.id)) setTourOpen('short')
    }, [tourAllowed, user.id])
    const closeTour = (how) => {
        markTourSeen(how, user.id)
        setTourOpen(false)
    }
    // started from Info: the tour draws in the open project, so ask first when there is work in it
    const startTour = () => {
        if (isProjectEmpty(project) || window.confirm(t('tour.confirmStart'))) setTourOpen('full')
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
    // Somebody else (or the user on another device) saved this project while there are unsaved changes here: both are put together, change by
    // change. Asks which one to keep where both changed the same thing (MergeDialog). Resolves to false when that is not possible: then the newer
    // version is offered as before. saveAfter: the save that found this out goes on after it.
    const [mergeQuestion, setMergeQuestion] = useState(null),
        [saveAgain, setSaveAgain] = useState(null),
        // the question that is open, also for an answer of the server that comes in before the next render
        question = useRef(null),
        // the version (number) of the last question that was closed without an answer
        dismissed = useRef(null),
        ask = (next) => {
            question.current = next
            setMergeQuestion(next)
        }
    const putTogether = async (answer, {saveAfter = false, refused = false} = {}) => {
        const id = current.current.projectId,
            opened = localId.current,
            before = basisOf(id)
        if (!hasOwnWork()) return loadNewerVersion(answer).then(() => true)
        // asked already: the save goes on once there is an answer
        if (question.current) {
            question.current.saveAfter ||= saveAfter
            return true
        }
        if (!before?.document) return false
        let stored
        try {
            stored = await fetchStored(id)
        } catch {
            return false
        }
        if (!stored?.etag || !isOpen(opened)) return false
        // while this was on its way another answer put them together, or asks
        if (question.current) {
            question.current.saveAfter ||= saveAfter
            return true
        }
        if (basis.current !== before) {
            if (saveAfter) setSaveAgain({})
            return true
        }
        // no newer version than what is on the screen (an old copy of the answer): nothing to put together. A save that was refused did not get
        // anywhere: then the newer version is offered
        if (before.etag != null && versionNumber(stored.etag) <= versionNumber(before.etag)) return !refused
        return combine({base: JSON.parse(before.document), theirs: normalizeProject(stored.document), etag: stored.etag, id, opened, name: answer?.savedByMe ? '' : answer?.savedBy || '', saveAfter})
    }
    // {base, theirs, etag, ...}: what both started from and what the server has now; false when they cannot be put together
    const combine = (work) => {
        const mine = latestProject.current,
            {project: merged, conflicts} = mergeProjects(work.base, mine, work.theirs)
        if (!isSound(merged, mine, work.theirs)) return false
        if (conflicts.length) ask({...work, conflicts})
        else finishMerge(work, merged)
        return true
    }
    const finishMerge = ({theirs, etag, id, opened, name, saveAfter}, merged) => {
        ask(null)
        if (!isOpen(opened)) return
        const page = (pages) => (shown) => Math.min(shown, Math.max(0, pages.length - 1)),
            // nothing of here that the server does not have: there is nothing to save
            result = same(merged, theirs) ? theirs : merged
        // the undo history starts over: undoing past this point would take the work of the other one away without saying so
        reset(result)
        markSaved(theirs)
        acceptVersion(id, etag)
        basedOn(id, etag, theirs)
        setOneWirePage(page(result.een))
        setSituationPage(page(result.sit))
        setWiringPage(page(result.wire || []))
        setNewerVersion(null)
        draft.refresh()
        setStatusMessage(name ? t('merge.done', {name}) : t('merge.doneAnonymous'))
        if (saveAfter) setSaveAgain({})
    }
    useEffect(() => {
        if (saveAgain && hasUnsavedChanges()) save()
    }, [saveAgain])
    const onNewerVersion = async (answer) => {
        // (while a question is open its answer comes first; the next save finds out about anything newer)
        if (question.current) return
        // the user closed the question about this version without an answer: it is offered in the top bar, and asked again with the next save
        if (answer?.version != null && answer.version === dismissed.current) return
        if (!hasOwnWork()) return loadNewerVersion(answer)
        if (!(await putTogether(answer))) setNewerVersion(answer)
    }
    useEffect(() => {
        if (!firstLoaded || !newerAfterOpening.current) return
        newerAfterOpening.current = false
        onNewerVersion({})
    }, [firstLoaded, projectId, project])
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
    const onConflict = (opened, manual = false) => () => {
        const offer = () => {
            setStatusMessage(t('app.saveConflict'))
            if (isOpen(opened)) setNewerVersion((known) => known || {})
            if (offline.pending > 0) offline.sync()
        }
        conflictSolving.current = isOpen(opened) ? putTogether(newerVersion || {}, {saveAfter: manual, refused: true}).then((done) => (done ? true : (offer(), false))) : (offer(), Promise.resolve(false))
    }
    const conflictSolving = useRef(Promise.resolve(false))
    const onRefused = (status) => status === 413 && setStatusMessage(t('app.saveTooLarge'))
    // a message that says why it was not saved stays; else the general one
    const saySaveFailed = (message) => setStatusMessage((shown) => ([t('app.saveConflict'), t('app.saveTooLarge')].includes(shown) ? shown : message))
    // the last version each session (localId) saved: for a save whose project is no longer the open one when its turn comes
    const sessions = useRef(new Map())
    // Saves the project of session `opened`, when its turn comes and as it is then: a save that waited for another one has the changes made in
    // the meantime, also those of somebody else that were put together with it. `clicked`: {document, version} for when another project was opened
    // since. `sent.work` tells the caller what was sent. The stored document carries a copy of the own symbols it uses (embedSymbols), so it draws
    // for everybody it is shared with. Resolves to true when it was stored.
    const sendWork = (opened, id, clicked, sent, {keepalive, manual = false} = {}) =>
        inTurn(id, async () => {
            const open = isOpen(opened),
                work = open ? {document: latestProject.current, version: versionOf(id), base: keptBase(id)} : {...clicked, version: sessions.current.get(opened) ?? clicked.version}
            let etag
            sent.work = work
            const stored = await sendProject(id, embedSymbols(work.document), {
                version: work.version,
                keepalive,
                onConflict: onConflict(opened, manual),
                onRefused,
                onStored: () => offline.settle({id, localId: opened}),
                onVersion: (version) => (etag = version),
            })
            if (!stored) return false
            sessions.current.set(opened, etag)
            acceptVersion(id, etag)
            if (isOpen(opened)) {
                wasSaved(work.document)
                basedOn(id, etag, work.document)
            }
            return true
        })
    // Stores the work ({id, document, version, base}) of session `opened`, as a new project when it has no number yet (the server gives it);
    // resolves to the number or null. While the server answers the user may have opened another project: then nothing of the open one changes.
    // A student in educational mode cannot create a project with content (that would be an import): his new project is created empty first,
    // then his work is saved in it.
    const store = async (work, opened, sent) => {
        if (work.id != null) {
            if (!(await sendWork(opened, work.id, work, sent, {manual: true}))) return null
        } else {
            const {document} = work,
                created = restricted ? {...newProject(), name: document.name, footer: document.footer} : document,
                id = await createProject(embedSymbols(created), {offlineError: true, onRefused})
            if (id == null) return null
            work.id = id
            numbers.current.set(opened, id)
            sessions.current.set(opened, knownVersion(id))
            await offline.settle({id: null, localId: opened})
            if (isOpen(opened)) {
                openAs(id)
                basedOn(id, knownVersion(id), created)
                if (!restricted) wasSaved(document)
            }
            if (restricted && !(await sendWork(opened, id, work, sent, {manual: true}))) return null
        }
        setProjectListKey((key) => key + 1)
        return work.id
    }
    // a save that was refused because of a newer version: was that put together with the work here?
    const solved = () => {
        const solving = conflictSolving.current
        conflictSolving.current = Promise.resolve(false)
        return solving
    }
    // the open project as it is now, with what it is based on
    const workNow = () => {
        const {projectId: id, ownProject: own} = current.current
        return {id, own, document: latestProject.current, version: versionOf(id), base: keptBase(id)}
    }
    const save = () => {
        const opened = localId.current,
            clicked = workNow()
        // one at a time: saved twice in a row, a new project is not created twice
        return inTurn(newProjectTurn(opened), async () => {
            const work = isOpen(opened) ? workNow() : clicked,
                sent = {work},
                // a slow connection: say that it is not saved yet
                slow = setTimeout(() => isOpen(opened) && setStatusMessage(t('app.saving')), 1000)
            work.id ??= numbers.current.get(opened) ?? null
            try {
                const stored = await store(work, opened, sent)
                if (stored != null) setStatusMessage(t('app.saved'))
                else if (!(await solved())) saySaveFailed(t('app.saveFailed'))
            } catch (error) {
                if (isOffline(error)) await keepOffline({...sent.work, id: work.id, localId: opened, own: work.own}, sent.work.document)
                else setStatusMessage(t('app.saveFailed'))
            } finally {
                clearTimeout(slow)
            }
        })
    }
    const saveAs = async () => {
        const name = window.prompt(t('app.saveAsPrompt'), (project.name || project.footer?.titel || '').trim())
        if (name === null) return
        const document = {...latestProject.current, name: name.trim()},
            opened = localId.current,
            // the new project, which is the open one once it is stored
            copy = newLocalId()
        // what was drawn while it was stored stays, as unsaved changes of the new project
        const goOnInCopy = (id) => {
            if (!isOpen(opened)) return
            setProject((now) => ({...now, name: document.name}))
            localId.current = copy
            openAs(id, true)
            if (id != null) basedOn(id, knownVersion(id), document)
            wasSaved(document)
        }
        try {
            const id = await store({id: null, document}, copy, {})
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
        const opened = localId.current,
            work = workNow(),
            sent = {work}
        let stored
        try {
            stored = await sendWork(opened, work.id, work, sent, {keepalive})
        } catch (error) {
            if (isOffline(error)) return keepOffline({...sent.work, id: work.id, localId: opened, own: work.own}, sent.work.document)
            throw error
        }
        if (stored) setStatusMessage(t('app.autoSaved', {time: new Date().toLocaleTimeString(language, {hour: '2-digit', minute: '2-digit'})}))
        else if (!(await solved())) saySaveFailed(t('app.autoSaveFailed'))
        return stored
    }
    useAutoSave({enabled: projectId != null && ownProject && !newerVersion && !mergeQuestion, changed: project, isDirty: hasUnsavedChanges, save: autoSave})
    const startNewProject = async () => {
        if (!confirmDiscard()) return
        // a project that is still being loaded does not come after this one
        loading.current = null
        openProject(newProject(), null)
        setStartHidden(false)
        setStatusMessage(t('app.newProject'))
    }
    const loadProject = async (id, summary) => {
        if (!confirmDiscard()) return
        const before = latestProject.current,
            request = {}
        loading.current = request
        try {
            // a save of it that still waits on this device is newer than what the server has
            const waiting = (await pendingSaves(user.id)).filter((entry) => entry.id === id).at(-1)
            if (waiting) {
                const newer = drawnOnTop(waiting, await leftDrafts(user.id))
                if (loading.current !== request || !mayReplace(before)) return
                openWaiting(waiting, newer)
                return void offline.sync()
            }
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
    // follow their work); with unsaved changes both are put together (onNewerVersion), or it is offered when that is not possible
    // asked: the user chose to load it and agreed to lose his changes
    const loadNewerVersion = async (answer, asked = false) => {
        const id = current.current.projectId,
            opened = localId.current,
            before = latestProject.current
        try {
            const stored = await fetchStored(id)
            // (or what is on the screen became newer than this answer)
            if (!stored || !isOpen(opened) || (stored.etag && versionNumber(stored.etag) < versionNumber(versionOf(id)))) return
            // drawn while it was loading: that stays, and both are put together
            if (asked ? !mayReplace(before) : hasOwnWork()) return asked ? setNewerVersion(answer) : onNewerVersion(answer)
            acceptVersion(id, stored.etag)
            const loaded = normalizeProject(stored.document)
            followProject(loaded)
            basedOn(id, stored.etag, loaded)
            setStatusMessage(answer?.savedBy ? t('presence.followed', {name: answer.savedBy}) : t('presence.followedAnonymous'))
        } catch {
            setStatusMessage(t('app.loadFailed'))
        }
    }
    const others = usePresence({
        projectId,
        isDirty: hasUnsavedChanges,
        onNewerVersion,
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
        const isCurrent = summary.id === projectId,
            opened = localId.current
        if (isCurrent && !confirmDiscard()) return false
        const result = await restoreVersion(summary.id, version)
        if (!result.ok) {
            setStatusMessage(result.error || t('app.restoreFailed'))
            return false
        }
        if (isCurrent) {
            const document = await fetchProject(summary.id)
            if (document && isOpen(opened)) {
                const loaded = normalizeProject(document)
                followProject(loaded)
                basedOn(summary.id, knownVersion(summary.id), loaded)
            }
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
        unplacedCount = unplacedRuleOff || projectEmpty ? 0 : unplacedNodes(project).length,
        shownOneWirePage = Math.min(oneWirePage, project.een.length - 1),
        shownSituationPage = Math.min(situationPage, project.sit.length - 1),
        shownWiringPage = Math.min(wiringPage, project.wire.length - 1)
    // the simple view: the two schemas of the inspection, and what has something drawn on it or is open
    const wiringDrawn = (project.wire || []).some((page) => page.walls.length || page.items.length || page.wires.length || page.boxes.length),
        tabShown = (index) => !simple || tab === index || (index === WIRING_TAB ? wiringDrawn : index !== COMPONENTS_TAB)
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
    useEffect(() => setMobileEdit(false), [tab, opened])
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
    // the switch in the top bar: from a page that is no schema it opens both
    const toggleDuo = () => {
        if (duoShown) return setDuo(false)
        // also while the first project is still loading
        placeChosen.current = true
        if (![ONE_WIRE_TAB, SITUATION_TAB, WIRING_TAB].includes(tab)) setTab(ONE_WIRE_TAB)
        else if (tab === ONE_WIRE_TAB) setDuoPlanTab(SITUATION_TAB)
        setDuo(true)
    }
    const goToTab = (next) => {
        setTab(next)
        scrollTo?.(0, 0)
    }
    // Side by side the two schemas follow each other: a circuit (or something on it) chosen in the eendraadschema stands out on the plan, on the
    // floor it is on; a symbol chosen on the plan is shown in the eendraadschema.
    const linkedCircuit = useRef(''),
        chosenOnPlan = useRef(null)
    // the circuit that stood out because of the schema no longer does; one the user chose above the plan himself stays
    const showWholePlan = () => {
        const before = linkedCircuit.current
        linkedCircuit.current = ''
        if (before) setPlanView((view) => (view.circuit === before ? {...view, circuit: ''} : view))
    }
    const followSchema = (id) => {
        if (!duoShown || duoPlanTab !== SITUATION_TAB || (id && id === chosenOnPlan.current)) return
        if (id) chosenOnPlan.current = null
        const circuit = (id && nodePlaces(project).get(id)?.circuit?.id) || '',
            sheets = circuit ? [...new Set(planPoints(project).filter((point) => point.circuit === circuit).map((point) => point.page))] : []
        if (!sheets.length) return showWholePlan()
        linkedCircuit.current = circuit
        setPlanView((view) => ({...view, circuit}))
        if (!sheets.includes(shownSituationPage)) setSituationPage(Math.min(...sheets))
    }
    const followPlan = (id) => {
        if (!duoShown || !id) return
        const page = project.een.findIndex((candidate) => findNode(candidate.tree, id))
        if (page < 0) return
        // (the plan does not fade around a symbol somebody is about to move)
        showWholePlan()
        chosenOnPlan.current = id
        setOneWirePage(page)
        setFocus({id, requestedAt: Date.now()})
    }
    // A step of the work list or a circuit leads somewhere: {to: 'circuits' | 'schema' | 'plan' | 'inspect' | 'footer' | 'verify', circuit, filter,
    // view, node, page, field, section}. The pages read what is for them from `target`.
    const navigate = (next) => {
        setTarget({...next, at: Date.now()})
        if (next.to === 'footer') return openFooter(next.field)
        if (next.to === 'verify') {
            setTab(ONE_WIRE_TAB)
            return setVerifyOpen(true)
        }
        if (next.to === 'plan') {
            if (next.page != null) setSituationPage(next.page)
            if (next.circuit !== undefined) setPlanView({...WHOLE_PLAN, circuit: next.circuit || ''})
        }
        if (next.to === 'schema') {
            if (next.page != null) setOneWirePage(next.page)
            if (next.node) setFocus({id: next.node, requestedAt: Date.now()})
        }
        goToTab({circuits: CIRCUITS_TAB, schema: ONE_WIRE_TAB, plan: SITUATION_TAB, inspect: INSPECT_TAB, home: HOME_TAB}[next.to])
    }
    // a place of the bar: it opens as it was left; the one that is open already starts again (from a test round back to the list of the circuits)
    const openPlace = (next) => {
        placeChosen.current = true
        if (next === tab && next === CIRCUITS_TAB) return navigate({to: 'circuits'})
        setTarget(null)
        goToTab(next)
    }
    const placeBadges = {
        een: errorCount > 0 ? {id: 'tab-een-errors', kind: 'error', count: errorCount, title: t('tabs.errorsTitle')} : null,
        sit: restricted ? null : {id: 'tab-sit-unplaced', kind: 'warning', count: unplacedCount, title: t('tabs.unplacedTitle')},
    }
    // side by side each half has a cross at the right end of its sheet bar: it goes, the other one takes the whole screen
    const closeHalf = (side) => {
        if (!duoShown) return null
        const label = t(side === 'een' ? 'app.hideOneWire' : duoPlanTab === WIRING_TAB ? 'app.hideWiring' : 'app.hideSituation')
        return (
            <button
                id={'btn-duo-' + side}
                type="button"
                className={'pageact duo-close' + (side === 'plan' ? ' duo-close-plan' : '')}
                title={label}
                aria-label={label}
                onClick={() => {
                    setDuo(false)
                    setTab(side === 'een' ? duoPlanTab : ONE_WIRE_TAB)
                }}
            >
                <Icon name="close" />
            </button>
        )
    }
    const mobileEditFor = (prefix) => (narrowScreen ? {id: prefix + '-edit-toggle', on: mobileEdit, onToggle: () => setMobileEdit((on) => !on)} : null)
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
                edit={mobileEditFor('eds')}
                extra={closeHalf('een')}
            />
            {projectEmpty && firstLoaded && !startHidden && !duoShown && (
                <StartCard
                    onPlan={(way) => {
                        setPlanStart(way)
                        setTab(SITUATION_TAB)
                    }}
                    onBoard={() => {
                        const {project: started, circuitId} = withFirstCircuit(project)
                        setProject(started)
                        setFocus({id: circuitId, requestedAt: Date.now()})
                    }}
                    onImport={restricted ? undefined : openImport}
                    simple={simple}
                    onSimple={setSimpleView}
                    onClose={() => setStartHidden(true)}
                />
            )}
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
                compact={duoShown && (windowWidth * duoSplit) / 100 < BESIDE_WIDTH}
                onSelect={followSchema}
                mobileEdit={mobileEdit}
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
                edit={mobileEditFor('sit')}
                extra={closeHalf('plan')}
            />
            <SituationSchema
                key={opened + ':' + project.sit[shownSituationPage].id}
                project={project}
                setProject={setProject}
                pageIndex={shownSituationPage}
                onFooter={openFooter}
                neutral={restricted || unplacedRuleOff}
                startWith={planStart}
                onStarted={() => setPlanStart(null)}
                view={planView}
                onView={setPlanView}
                onSelect={followPlan}
                onPageIndex={setSituationPage}
                onStatus={setStatusMessage}
                keyboard={keyboard}
                compact={duoShown && (windowWidth * (100 - duoSplit)) / 100 < HALF_WITH_PANELS}
                mobileEdit={mobileEdit}
            />
        </>
    )
    const wiringView = (keyboard = true) => (
        <>
            <PageBar
                project={project}
                setProject={setProject}
                listKey="wire"
                pageIndex={shownWiringPage}
                setPageIndex={setWiringPage}
                onStatus={setStatusMessage}
                edit={mobileEditFor('wire')}
                extra={closeHalf('plan')}
            />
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
                compact={duoShown && (windowWidth * (100 - duoSplit)) / 100 < HALF_WITH_PANELS}
                mobileEdit={mobileEdit}
            />
        </>
    )

    // what the pages of the work (Overzicht, Kringen, Naar keuring) get
    const pageProps = {project, setProject, issues, narrow: narrowScreen, restricted, target, onNavigate: navigate, onStatus: setStatusMessage, onSave: save, userName: user.name}

    return (
        <>
            <TopBar
                narrow={narrowScreen}
                projectMenu={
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
                }
                places={PLACES.map((place) => ({
                    ...place,
                    label: t(place.label),
                    short: t(place.short),
                    // side by side both schemas shown are lit
                    on: tab === place.tab || (duoShown && (place.tab === ONE_WIRE_TAB || place.tab === duoPlanTab)),
                    badge: placeBadges[place.id],
                }))}
                onTab={openPlace}
                duo={narrowScreen ? null : {on: duoShown, onToggle: toggleDuo}}
                undo={{disabled: !canUndo, onClick: undo}}
                redo={{disabled: !canRedo, onClick: redo}}
                saved={{dirty: hasUnsavedChanges(), onSave: save}}
                onPdf={() => setPrintJob('pdf')}
                status={
                    <>
                        {(!offline.online || offline.pending > 0) && (
                            <button
                                id="offline-status"
                                className={'presence offline' + (offline.online ? '' : ' editing')}
                                title={offline.pending ? t('offline.pendingTitle', {count: offline.pending}) : t('offline.offlineTitle')}
                                onClick={() => offline.sync()}
                            >
                                <Icon name={offline.online ? 'cloudUp' : 'cloudOff'} size={16} />{' '}
                                <span className="presence-text">{offline.pending ? t('offline.pending', {count: offline.pending}) : t('offline.offline')}</span>
                            </button>
                        )}
                        {others.length > 0 && (
                            <span
                                id="presence"
                                className={'presence' + (others.some((other) => other.editing) ? ' editing' : '')}
                                title={others
                                    .map((other) => (other.me ? t('presence.youElsewhere') : other.name) + (other.editing ? ' (' + t('presence.unsaved') + ')' : ''))
                                    .join('\n')}
                                // a phone has no room for the words: the number
                                {...(narrowScreen && others.length > 1 ? {role: 'img', 'aria-label': t('presence.count', {count: others.length})} : {})}
                            >
                                <Icon name="users" size={16} />{' '}
                                <span className="presence-text">
                                    {others.length > 1 ? (narrowScreen ? others.length : t('presence.count', {count: others.length})) : others[0].me ? t('presence.youElsewhere') : others[0].name}
                                </span>
                            </span>
                        )}
                        {newerVersion && (
                            <span id="newer-version" className="presence editing">
                                <span className="presence-text">
                                    {newerVersion.savedByMe ? t('presence.newerMine') : newerVersion.savedBy ? t('presence.newer', {name: newerVersion.savedBy}) : t('presence.newerAnonymous')}
                                </span>{' '}
                                <button id="newer-version-load" title={t('presence.loadTitle')} onClick={() => confirmDiscard() && loadNewerVersion(newerVersion, true)}>
                                    {t('presence.load')}
                                </button>
                            </span>
                        )}
                        {restricted && (
                            <span id="educational-badge" className="edubadge" role="img" title={t('educational.badge')} aria-label={t('educational.badge')}>
                                <Icon name="educational" size={18} />
                            </span>
                        )}
                    </>
                }
                language={<LanguageSelect />}
                more={[
                    {id: 'btn-footer', icon: 'footer', label: t('app.footer'), onClick: () => openFooter()},
                    ...(tabShown(WIRING_TAB) ? [{id: 'tab-wire', icon: 'cable', label: t('tabs.wiring'), on: tab === WIRING_TAB, onClick: () => setTab(WIRING_TAB)}] : []),
                    ...(tabShown(COMPONENTS_TAB) ? [{id: 'tab-comp', icon: 'palette', label: t('tabs.components'), on: tab === COMPONENTS_TAB, onClick: () => setTab(COMPONENTS_TAB)}] : []),
                    null,
                    {id: 'tab-info', icon: 'info', label: t('tabs.info'), title: t('tabs.infoTitle'), on: tab === INFO_TAB, onClick: () => setTab(INFO_TAB)},
                    ...(!user.admin && user.ownedGroups?.length > 0
                        ? [{id: 'tab-teacher', icon: 'educational', label: t('teacher.tab'), title: t('teacher.tabTitle'), on: tab === TEACHER_TAB, onClick: () => setTab(TEACHER_TAB)}]
                        : []),
                    // Account: a page for every user (his own account); an administrator also manages the users, groups and symbols there
                    {
                        id: 'tab-account',
                        icon: 'user',
                        label: t('account.button'),
                        title: t(user.admin ? 'account.buttonTitleAdmin' : 'account.buttonTitle'),
                        on: tab === ACCOUNT_TAB,
                        onClick: () => (setAccountSection(null), setTab(ACCOUNT_TAB)),
                        badge: user.admin && waitingUsers > 0 && (
                            <span id="tab-account-waiting" className="badge" title={t('users.pending', {count: waitingUsers})}>
                                {waitingUsers}
                            </span>
                        ),
                    },
                    // as a program on this computer there is nobody else to sign in: no signing out
                    ...(desktop ? [] : [{id: 'btn-logout', icon: 'power', label: t('auth.logout'), title: t('auth.logoutTitle', {name: `${user.name} ${user.surname}`}), onClick: signOut}]),
                ]}
            />
            <input id="import-input" type="file" accept={IMPORT_ACCEPT} hidden onChange={importFile} />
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
            {mergeQuestion && (
                <MergeDialog
                    question={mergeQuestion}
                    mine={project}
                    onDone={(choices) => {
                        const work = question.current || mergeQuestion,
                            merged = mergeProjects(work.base, latestProject.current, work.theirs, choices).project
                        // (both took away what the other one kept: nothing would be left to work on)
                        if (isSound(merged, latestProject.current, work.theirs)) return finishMerge(work, merged)
                        ask(null)
                        setNewerVersion({savedBy: work.name})
                        setStatusMessage(t('merge.notPossible'))
                    }}
                    onClose={() => {
                        ask(null)
                        dismissed.current = versionNumber(mergeQuestion.etag)
                        if (isOpen(mergeQuestion.opened)) setNewerVersion({savedBy: mergeQuestion.name})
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
                        {tab === ONE_WIRE_TAB && oneWireView()}
                        {tab === SITUATION_TAB && situationView()}
                        {tab === WIRING_TAB && wiringView()}
                    </>
                )}
                {tab === HOME_TAB && <OverviewPage {...pageProps} />}
                {tab === CIRCUITS_TAB && <CircuitsPage {...pageProps} />}
                {tab === INSPECT_TAB && <InspectionPage {...pageProps} readiness={restricted ? undefined : readiness(circuitRows(project), issues)} onFooter={openFooter} onPdf={() => setPrintJob('pdf')} onPrint={() => setPrintJob('print')} onQr={desktop || projectId == null ? undefined : () => openQr()} />}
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
            {tourOpen && (
                <Tour
                    key={tourOpen}
                    steps={tourOpen === 'short' ? shortTourSteps().filter((step) => !(restricted && step.id === 'kort-controleer')) : tourSteps().filter((step) => !(desktop && step.id === 'qr'))}
                    context={{project, tab, setTab, onNew: startNewProject, onFull: () => setTourOpen('full')}}
                    onClose={closeTour}
                />
            )}
            {printJob && (
                <div ref={printArea}>
                    <AllSheets project={project} />
                </div>
            )}
        </>
    )
}
