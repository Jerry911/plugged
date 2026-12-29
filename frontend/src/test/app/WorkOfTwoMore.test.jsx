// SPDX-License-Identifier: AGPL-3.0-only
// More orders of events in which work could disappear without a word, or be asked about over and over (see WorkOfTwo.test.jsx).
import {act, fireEvent, render, waitFor} from '@testing-library/react'
import App from '../../app/App.jsx'
import {t} from '../../i18n/translate.js'
import {PRESENCE_INTERVAL} from '../../hooks/usePresence.js'
import {AUTO_SAVE_IDLE} from '../../hooks/useAutoSave.js'
import {isSound, mergeProjects} from '../../model/merge.js'
import {findNode} from '../../model/tree.js'
import {keepDraft, resetDrafts} from '../../offline/drafts.js'
import {keepSave, pendingSaves, resetOfflineStore} from '../../offline/offlineStore.js'
import {syncPending} from '../../offline/sync.js'
import standard from '../fixtures/standardSymbols.js'
import {baseProject, byId, clickId, getById, node} from '../utils.jsx'

vi.mock('jspdf', () => ({jsPDF: class {}}))
vi.mock('svg2pdf.js', () => ({svg2pdf: async () => {}}))

const json = (body, status = 200, etag = null) => ({
    ok: status < 400,
    status,
    headers: {get: (name) => (name === 'ETag' ? etag : null)},
    json: async () => body,
})
const makeUser = (extra = {}) => ({
    id: 2,
    name: 'Jan',
    surname: 'Peeters',
    email: 'jan@example.be',
    admin: false,
    approved: true,
    restricted: false,
    ownedGroups: [],
    ...extra,
})
const doc = (pageName, extra = {}) => ({
    een: [{id: 'p1', name: pageName, tree: []}],
    sit: [{id: 's1', name: 'Plan 1', walls: [], items: []}],
    wire: [{id: 'w1', name: 'B1', walls: [], items: [], wires: [], boxes: []}],
    footer: {},
    ...extra,
})

const hasWork = (value) => {
    if (!value || typeof value !== 'object') return false
    if (Array.isArray(value)) return value.some(hasWork)
    if (value.type === 'kring') return true
    for (const key of ['walls', 'items', 'wires', 'boxes']) {
        if (Array.isArray(value[key]) && value[key].length > 0) return true
    }
    return Object.values(value).some(hasWork)
}

let activeReleases = []
const trackRelease = (fn) => {
    activeReleases.push(fn)
    return fn
}

const backend = (documents, {user = makeUser()} = {}) => {
    const server = {stored: {}, log: [], held: [], presence: {}, offline: false, lastId: 10, staleGet: null}
    Object.entries(documents).forEach(([id, document]) => (server.stored[id] = {document: JSON.parse(JSON.stringify(document)), version: 1}))
    server.hold = (match, {once = false} = {}) => {
        let release
        const gate = {match, once, used: false, wait: new Promise((resolve) => (release = resolve))}
        server.held.push(gate)
        return trackRelease(async () => {
            server.held = server.held.filter((other) => other !== gate)
            await act(async () => {
                release()
                await new Promise((resolve) => setTimeout(resolve, 0))
            })
        })
    }
    const etag = (id) => '"' + server.stored[id].version + '"'
    global.fetch = vi.fn(async (url, options = {}) => {
        const method = options.method || 'GET',
            path = url.replace(/\?.*/, ''),
            id = path.match(/^\/api\/projects\/(\d+)$/)?.[1]
        if (url === '/api/auth/status') return json({setupRequired: false, adminEmail: '', user})
        if (url === '/api/symbols') return json(standard)
        if (url.includes('/presence')) {
            const opened = url.match(/projects\/(\d+)/)[1]
            return json({others: [], version: server.stored[opened]?.version, ...server.presence})
        }
        const answer = (() => {
            if (url === '/api/projects/summaries')
                return json(Object.keys(server.stored).map((key) => ({id: +key, name: null, updated: '2026-11-0' + key + 'T10:00:00Z', mine: true, canManage: true, groups: []})))
            if (id && method === 'GET') {
                if (server.staleGet) return json(JSON.parse(JSON.stringify(server.staleGet.document)), 200, server.staleGet.etag)
                return server.stored[id] ? json(JSON.parse(JSON.stringify(server.stored[id].document)), 200, etag(id)) : json(null, 404)
            }
            if (server.offline) return null
            if (id && method === 'PUT') {
                const body = JSON.parse(options.body)
                if (!server.stored[id]) return json(null, 404)
                if (options.headers['If-Match'] !== etag(id)) {
                    server.log.push(['PUT', +id, options.headers['If-Match'], 409, body, options.keepalive])
                    return json({}, 409)
                }
                server.stored[id] = {document: body, version: server.stored[id].version + 1}
                server.log.push(['PUT', +id, options.headers['If-Match'], 204, body, options.keepalive])
                return json(null, 204, etag(id))
            }
            if (path === '/api/projects' && method === 'POST') {
                const body = JSON.parse(options.body)
                if (user.restricted && hasWork(body)) {
                    server.log.push(['POST', null, null, 403, body])
                    return json({detail: 'importNotAllowed'}, 403)
                }
                const created = ++server.lastId
                server.stored[created] = {document: body, version: 0}
                server.log.push(['POST', created, null, 201, body])
                return json({id: created, version: 0}, 201, '"0"')
            }
            return json(null, 404)
        })()
        for (const gate of [...server.held]) {
            if (!(method + ' ' + url).includes(gate.match)) continue
            if (gate.once && gate.used) continue
            gate.used = true
            await gate.wait
        }
        if (!answer) throw new TypeError('Failed to fetch')
        return answer
    })
    return server
}

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
const mountApp = async (id = 1) => {
    const view = render(<App />)
    await waitFor(() => getById('top-bar'))
    if (id) await waitFor(() => expect(global.fetch.mock.calls.some(([url]) => url === `/api/projects/${id}/presence`)).toBe(true))
    await settle()
    clickId('tab-een')
    return view
}
const key = (letter) => fireEvent.keyDown(window, {key: letter, altKey: true})
const save = () => key('s')
const draw = () => clickId('eds-page-add')
const rename = (name) => {
    clickId('eds-page-rename')
    fireEvent.change(getById('eds-page-name'), {target: {value: name}})
    fireEvent.keyDown(getById('eds-page-name'), {key: 'Enter'})
}
const load = async (id) => {
    clickId('tab-project')
    clickId('btn-load')
    fireEvent.click(await waitFor(() => getById('project-load-' + id)))
}

beforeEach(() => {
    activeReleases = []
    resetOfflineStore()
    resetDrafts()
    localStorage.clear()
    localStorage.setItem('plugged.tour.2', JSON.stringify({v: 99}))
    window.scrollTo = vi.fn()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
})
afterEach(async () => {
    vi.useRealTimers()
    for (const release of activeReleases) await release()
    activeReleases = []
    await settle()
})

test('two windows that each keep a save: the one on the screen stays, also when the other one arrives first', async () => {
    const p0 = doc('Huis'),
        pA = {...p0, een: [...p0.een, {id: 'eA', name: 'Uit venster A', tree: []}]},
        pB = {...p0, een: [...p0.een, {id: 'eB', name: 'Uit venster B', tree: []}]}
    await keepSave({userId: 2, id: 1, localId: 'locA', version: '"1"', base: p0, own: true, name: 'Huis', document: pA})
    await new Promise((resolve) => setTimeout(resolve, 2))
    await keepSave({userId: 2, id: 1, localId: 'locB', version: '"1"', base: p0, own: true, name: 'Huis', document: pB})

    const server = backend({1: p0})
    const releasePuts = server.hold('PUT /api/projects/1')
    await mountApp(1)
    await waitFor(() => expect(getById('eds-pagebar')).toHaveTextContent('Uit venster B'))

    await releasePuts()
    await waitFor(() => expect(server.stored[1].version).toBeGreaterThanOrEqual(3))
    await settle()
    // Window B's work is gone from the screen, and the next save (or autoSave) overwrites v3 on server with v4 without 'Uit venster B'!
    const screenBeforeSave = getById('eds-pagebar').textContent
    save()
    await waitFor(() => expect(server.stored[1].version).toBe(4))
    expect({screen: screenBeforeSave.includes('Uit venster B'), server: server.stored[1].document.een.map((p) => p.name)}).toEqual({
        screen: true,
        server: expect.arrayContaining(['Uit venster A', 'Uit venster B']),
    })
})
test('a heartbeat that sees a newer version while the waiting save is being sent does not take that work off the screen', async () => {
    const p0 = doc('Huis'),
        pJan = {...p0, een: [...p0.een, {id: 'eJan', name: 'Werk van Jan', tree: []}]},
        pBob = doc('Huis van Bob')
    await keepSave({userId: 2, id: 21, localId: 'locJan', version: '"1"', base: p0, own: true, name: 'Huis', document: pJan})

    const server = backend({21: p0})
    server.stored[21] = {document: pBob, version: 2}
    server.presence = {savedBy: 'Bob', savedByMe: false}
    // Hold ONLY the first GET /api/projects/21 (syncPending's GET after 409, while saveUnderWay(21) is 0!).
    // Meanwhile openWaiting mounts project 21 -> usePresence runs -> loadNewerVersion's GET succeeds immediately -> followProject(pBob)!
    const releaseSyncGet = server.hold('GET /api/projects/21', {once: true})
    await mountApp(21)
    await waitFor(() => expect(getById('eds-pagebar')).toHaveTextContent('Huis van Bob'))

    await releaseSyncGet()
    await waitFor(() => expect(server.stored[21].version).toBeGreaterThanOrEqual(3))
    await settle()

    const screenBeforeSave = getById('eds-pagebar').textContent
    save()
    await waitFor(() => expect(server.stored[21].version).toBe(4))
    expect({screen: screenBeforeSave.includes('Werk van Jan'), server: server.stored[21].document.een.map((p) => p.name)}).toEqual({
        screen: true,
        server: expect.arrayContaining(['Huis van Bob', 'Werk van Jan']),
    })
})
test('what a differential says beyond its properties (S, or only a text) survives putting two versions together', () => {
    const base = {
        ...baseProject(),
        een: [
            {
                id: 'e1',
                name: 'Kast',
                tree: [
                    node('b', 'bord', [
                        node('d1', 'diff', [], {p: {polen: 2, amp: 40, delta: 30, diffType: 'A'}, info: '2P 40A 30mA type A S'}),
                        node('d2', 'diff', [], {p: {}, info: '2P 40A 300mA type A'}),
                    ]),
                ],
            },
        ],
    }
    const mine = {...base, footer: {...base.footer, straat: 'Dorp 1'}},
        theirs = {...base, footer: {...base.footer, gemeente: 'Gent'}}
    const {project} = mergeProjects(base, mine, theirs)
    expect([findNode(project.een[0].tree, 'd1').info, findNode(project.een[0].tree, 'd2').info]).toEqual([
        '2P 40A 30mA type A S',
        '2P 40A 300mA type A',
    ])
})
test('a save that waited since before the sessions had a key of their own goes too when a newer one is stored', async () => {
    const p0 = doc('Huis'),
        pOff = {...p0, een: [...p0.een, {id: 'eOff', name: 'Oud offline blad', tree: []}]}
    // Exact shape of a pre-9de6fe0 IndexedDB record: key = '2:1' (no :localId), while entry.localId = 'oldLoc'
    const entry = await keepSave({userId: 2, id: 1, version: '"1"', base: p0, own: true, name: 'Huis', document: pOff})
    entry.localId = 'oldLoc'

    const server = backend({1: p0})
    server.offline = true
    await mountApp(1)
    await waitFor(() => expect(getById('eds-pagebar')).toHaveTextContent('Oud offline blad'))

    // Back online: user deletes 'Oud offline blad' and saves cleanly to server
    server.offline = false
    clickId('eds-page-2')
    clickId('eds-page-delete')
    await waitFor(() => expect(byId('eds-page-2')).toBeNull())
    save()
    await waitFor(() => expect(getById('status-message')).toHaveTextContent(t('app.saved')))

    // The old waiting entry must be settled; syncing must NOT resurrect 'Oud offline blad'!
    await act(async () => dispatchEvent(new Event('online')))
    await settle()
    expect(await pendingSaves(2)).toEqual([])
    expect(server.stored[1].document.een.map((p) => p.name)).not.toContain('Oud offline blad')
})
test('a student: a new project made without a connection arrives, although he cannot create one with content', async () => {
    const student = makeUser({restricted: true}),
        withCircuit = {
            ...doc('Oefening'),
            een: [{id: 'p1', name: 'Oefening', tree: [node('b', 'bord', [node('k1', 'kring', [], {label: 'A'})])]}],
        }
    await keepSave({userId: 2, id: null, localId: 'stu1', own: true, name: 'Oefening', document: withCircuit})
    const server = backend({}, {user: student})
    const reports = []
    const remaining = await syncPending(2, {restricted: true, report: (r) => reports.push(r.outcome)})
    expect(server.log.some((entry) => entry[3] === 403)).toBe(false)
    expect(remaining).toBe(0)
    expect(reports).not.toContain('refused')
})
test('a student: the copy of work that met another version arrives as well', async () => {
    const student = makeUser({restricted: true}),
        p0 = {
            ...doc('Oefening'),
            een: [{id: 'p1', name: 'Oefening', tree: [node('b', 'bord', [node('k1', 'kring', [], {label: 'A'})])]}],
        },
        pStu = {...p0, een: [{...p0.een[0], name: 'Oefening leerling'}]},
        pTeacher = {...p0, een: [{...p0.een[0], name: 'Oefening leerkracht'}]}
    await keepSave({userId: 2, id: 1, localId: 'stu2', version: '"1"', base: p0, own: true, name: 'Oefening', document: pStu})
    const server = backend({1: p0}, {user: student})
    server.stored[1] = {document: pTeacher, version: 2}
    const reports = []
    const remaining = await syncPending(2, {restricted: true, report: (r) => reports.push(r.outcome)})
    expect(server.log.some((entry) => entry[3] === 403)).toBe(false)
    expect(remaining).toBe(0)
    expect(reports).not.toContain('refused')
})
test('a new project that reached the server while it was being opened: what others do to it can still be put together with it', async () => {
    const p1 = doc('Nieuw huis')
    await keepSave({userId: 2, id: null, localId: 'locNew', own: true, name: 'Nieuw huis', document: p1})
    // Any draft from another window makes leftDrafts wait 300ms (BroadcastChannel ANSWER_TIME), during which syncPending's POST finishes!
    await keepDraft({userId: 2, id: 99, localId: 'other', version: '"1"', own: true, document: doc('Ander')}, 'closedOther')

    const server = backend({})
    await mountApp(11)
    await waitFor(() => expect(getById('eds-pagebar')).toHaveTextContent('Nieuw huis'))

    // Now another device saves v1 (renames page), while user adds Blad 2 and saves -> MUST merge instead of failing with conflict banner!
    server.stored[11] = {document: doc('Nieuw huis (tablet)'), version: 1}
    draw()
    save()
    await waitFor(() => expect(getById('status-message')).toHaveTextContent(t('app.saved')))
    expect(server.stored[11].document.een.map((p) => p.name)).toContain('Nieuw huis (tablet)')
})
test('each took away the plan the other one kept: that is no project any more, so it is not put together', () => {
    const base = {
        ...doc('Huis'),
        sit: [
            {id: 's1', name: 'Plan 1', walls: [], items: []},
            {id: 's2', name: 'Plan 2', walls: [], items: []},
        ],
    }
    const mine = {...base, sit: [base.sit[1]]},
        theirs = {...base, sit: [base.sit[0]]}
    const {project, conflicts} = mergeProjects(base, mine, theirs)
    expect(conflicts).toEqual([])
    expect(project.sit).toEqual([])
    expect(isSound(project, mine, theirs)).toBe(false)
})
test('an answer that would leave no sheet at all is not carried out: the newer version is offered', async () => {
    const base = {
        ...doc('Blad 1'),
        een: [
            {id: 'e1', name: 'Blad 1', tree: []},
            {id: 'e2', name: 'Blad 2', tree: []},
        ],
    }
    const server = backend({1: base})
    await mountApp(1)
    // Mine deletes e1 and renames e2
    clickId('eds-page-delete')
    await waitFor(() => expect(byId('eds-page-2')).toBeNull())
    rename('Blad 2 van Jan')

    // Theirs deleted e2 and renamed e1
    server.stored[1] = {document: {...base, een: [{id: 'e1', name: 'Blad 1 van Bob', tree: []}]}, version: 2}
    save()
    await waitFor(() => getById('merge-dialog'))

    const e2Choice = getById('merge-dialog').querySelector('[data-conflict="een/e2"] [data-side="theirs"]')
    fireEvent.click(e2Choice)
    expect(() => clickId('merge-done')).not.toThrow()
})
test('a question closed without an answer does not come back by itself, only with the next save', async () => {
    vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true})
    const server = backend({1: doc('Huis')})
    await mountApp(1)
    rename('Huis van Jan')
    server.stored[1] = {document: doc('Huis van Bob'), version: 2}
    server.presence = {savedBy: 'Bob', savedByMe: false}

    save()
    await waitFor(() => getById('merge-dialog'))
    clickId('merge-dialog-close')
    expect(byId('merge-dialog')).toBeNull()
    getById('newer-version')

    // Next presence heartbeat (10s later) must NOT pop MergeDialog back up!
    await act(async () => vi.advanceTimersByTimeAsync(PRESENCE_INTERVAL))
    await settle()
    expect(byId('merge-dialog')).toBeNull()
})
test('a newer save that comes in while a copy of the older one is made waits for its turn', async () => {
    const p0 = doc('Huis'),
        p1 = doc('Huis van Jan 1'),
        p2 = doc('Huis van Jan 2'),
        pBob = doc('Huis van Bob')
    const server = backend({1: p0})
    server.stored[1] = {document: pBob, version: 2}
    await keepSave({userId: 2, id: 1, localId: 'loc', version: '"1"', base: p0, name: 'Huis', document: p1})

    const releasePost = server.hold('POST /api/projects', {once: true})
    const syncing = syncPending(2)
    await waitFor(() => expect(server.log.some(([m]) => m === 'POST')).toBe(true))
    await new Promise((resolve) => setTimeout(resolve, 2))
    await keepSave({userId: 2, id: 1, localId: 'loc', version: '"1"', base: p0, name: 'Huis', document: p2})
    await releasePost()
    await syncing

    // Newer offline save p2 must NOT have been deleted by dropSave(entry)!
    const left = await pendingSaves(2)
    expect(left.length).toBe(1)
    expect(left[0].document.een[0].name).toBe('Huis van Jan 2')
})
test('work taken away after a save that waited stays away, also when that save arrived in the meantime', async () => {
    const p0 = doc('Huis'),
        p1 = {...p0, een: [...p0.een, {id: 'e2', name: 'Tijdelijk blad', tree: []}]},
        p2 = doc('Huis') // user deleted 'Tijdelijk blad' while still offline
    await keepSave({userId: 2, id: 1, localId: 'loc1', version: '"1"', base: p0, own: true, name: 'Huis', document: p1})
    await new Promise((resolve) => setTimeout(resolve, 2))
    await keepDraft({userId: 2, id: 1, localId: 'loc1', version: '"1"', base: p0, own: true, name: 'Huis', document: p2}, 'closed')
    await new Promise((resolve) => setTimeout(resolve, 2))
    await keepSave({userId: 2, id: 2, localId: 'loc2', version: '"1"', base: doc('Tuinhuis'), own: true, name: 'Tuinhuis', document: doc('Tuinhuis 2')})

    const server = backend({1: p0, 2: doc('Tuinhuis')})
    await mountApp(2)
    await waitFor(() => expect(server.stored[1].version).toBe(2))
    expect(await pendingSaves(2)).toEqual([])

    // User opens project 1: their draft p2 (where they deleted 'Tijdelijk blad') must NOT resurrect 'Tijdelijk blad'!
    await load(1)
    await waitFor(() => expect(getById('eds-pagebar')).toHaveTextContent('Huis'))
    await settle()
    expect(byId('eds-page-2')).toBeNull()
})
test('closing the page: the size that counts is that in bytes', async () => {
    const bigNote = 'Ω'.repeat(40_000),
        server = backend({1: doc('Huis', {footer: {opmerking: bigNote}})})
    await mountApp(1)
    draw()
    const event = new Event('beforeunload', {cancelable: true})
    dispatchEvent(event)
    await act(async () => dispatchEvent(new Event('pagehide')))
    await settle()
    const put = server.log.find(([m]) => m === 'PUT')
    expect(put[5]).toBeUndefined() // keepalive was NOT set on fetch!
    expect(event.defaultPrevented).toBe(true) // therefore beforeunload MUST have warned!
})
test('closing the page while a save is on its way: the browser asks', async () => {
    vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true})
    const server = backend({1: doc('Huis')})
    await mountApp(1)
    draw()
    const releaseAutoPut = server.hold('PUT /api/projects/1')
    await act(async () => vi.advanceTimersByTimeAsync(AUTO_SAVE_IDLE))
    await waitFor(() => expect(server.log.filter(([m]) => m === 'PUT')).toHaveLength(1))
    expect(server.log[0][5]).toBeFalsy() // in-flight autoSave is NOT keepalive

    const event = new Event('beforeunload', {cancelable: true})
    dispatchEvent(event)
    await act(async () => dispatchEvent(new Event('pagehide')))
    await settle()
    const sentKeepalive = server.log.some((entry) => entry[0] === 'PUT' && entry[5] === true)
    expect(sentKeepalive || event.defaultPrevented).toBe(true)
    await releaseAutoPut()
})
test('work of another window that was left behind is not taken for work on top of a waiting save: both arrive in the end', async () => {
    const p0 = doc('Huis'),
        page = (id, name) => ({...p0, een: [...p0.een, {id, name, tree: []}]})
    await keepSave({userId: 2, id: 1, localId: 'locA', version: '"1"', base: p0, own: true, name: 'Huis', document: page('eA', 'Blad van venster A')})
    await new Promise((resolve) => setTimeout(resolve, 2))
    await keepDraft({userId: 2, id: 1, localId: 'locB', version: '"1"', base: p0, own: true, name: 'Huis', document: page('eB', 'Blad van venster B')}, 'closedB')
    const server = backend({1: p0})
    await mountApp(1)
    await waitFor(() => expect(getById('eds-pagebar')).toHaveTextContent('Blad van venster A'))
    await waitFor(() => expect(server.stored[1].version).toBe(2))
    // the next time the project is opened the other work comes back, together with this
    await load(1)
    await waitFor(() => expect(getById('eds-pagebar')).toHaveTextContent('Blad van venster B'))
    await waitFor(() => expect(getById('eds-pagebar')).toHaveTextContent('Blad van venster A'))
    save()
    await waitFor(() => expect(server.stored[1].version).toBe(3))
    expect(server.stored[1].document.een.map((sheet) => sheet.name).sort()).toEqual(['Blad van venster A', 'Blad van venster B', 'Huis'])
})
test('a refused save whose newer version cannot be read (an old copy of the answer) is not tried over and over', async () => {
    const p0 = doc('Huis'),
        server = backend({1: p0})
    await mountApp(1)
    draw()
    server.stored[1] = {document: doc('Huis van Bob'), version: 2}
    server.staleGet = {document: p0, etag: '"1"'}
    save()
    await waitFor(() => getById('newer-version'))
    await settle()
    expect(server.log.filter(([method]) => method === 'PUT')).toHaveLength(1)
    expect(getById('status-message')).toHaveTextContent(t('app.saveConflict'))
})
