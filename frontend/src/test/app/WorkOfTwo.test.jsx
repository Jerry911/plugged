// SPDX-License-Identifier: AGPL-3.0-only
// Nobody's work disappears without a word: two devices, a save that waits for a connection, a question that is open while an answer of the server
// comes in. Each test is an order of events in which that once happened.
import {act, fireEvent, render, waitFor} from '@testing-library/react'
import App from '../../app/App.jsx'
import {t} from '../../i18n/translate.js'
import {knownVersion} from '../../api/projectApi.js'
import {PRESENCE_INTERVAL} from '../../hooks/usePresence.js'
import {withCircuitProperties} from '../../model/cables.js'
import {mergeProjects} from '../../model/merge.js'
import {keepOrphanSymbols} from '../../model/project.js'
import {verify} from '../../model/rules.js'
import {findNode, removeNode} from '../../model/tree.js'
import {keepDraft, resetDrafts} from '../../offline/drafts.js'
import {keepSave, resetOfflineStore} from '../../offline/offlineStore.js'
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
const USER = {id: 2, name: 'Jan', surname: 'Peeters', email: 'jan@example.be', admin: false, approved: true, restricted: false, ownedGroups: []}
const doc = (pageName, extra = {}) => ({
    een: [{id: 'p1', name: pageName, tree: []}],
    sit: [{id: 's1', name: 'Plan 1', walls: [], items: []}],
    wire: [{id: 'w1', name: 'B1', walls: [], items: [], wires: [], boxes: []}],
    footer: {},
    ...extra,
})

// Same response-timing model as SaveSafety.test.jsx: the server settles its answer when the request arrives,
// and `hold()` delays the response returning over the network.
const backend = (documents) => {
    const server = {stored: {}, log: [], held: [], presence: {}, offline: false, lastId: 10}
    Object.entries(documents).forEach(([id, document]) => (server.stored[id] = {document: JSON.parse(JSON.stringify(document)), version: 1}))
    server.hold = (match) => {
        let release
        const gate = {match, wait: new Promise((resolve) => (release = resolve))}
        server.held.push(gate)
        return async () => {
            server.held = server.held.filter((other) => other !== gate)
            await act(async () => {
                release()
                await new Promise((resolve) => setTimeout(resolve, 0))
            })
        }
    }
    const etag = (id) => '"' + server.stored[id].version + '"'
    global.fetch = vi.fn(async (url, options = {}) => {
        const method = options.method || 'GET',
            path = url.replace(/\?.*/, ''),
            id = path.match(/^\/api\/projects\/(\d+)$/)?.[1]
        if (url === '/api/auth/status') return json({setupRequired: false, adminEmail: '', user: USER})
        if (url === '/api/symbols') return json(standard)
        if (url.includes('/presence')) {
            const opened = url.match(/projects\/(\d+)/)[1]
            return json({others: [], version: server.stored[opened]?.version, ...server.presence})
        }
        const answer = (() => {
            if (url === '/api/projects/summaries')
                return json(Object.keys(server.stored).map((key) => ({id: +key, name: null, updated: '2026-11-0' + key + 'T10:00:00Z', mine: true, canManage: true, groups: []})))
            if (id && method === 'GET') return server.stored[id] ? json(JSON.parse(JSON.stringify(server.stored[id].document)), 200, etag(id)) : json(null, 404)
            if (server.offline) return null
            if (id && method === 'PUT') {
                const body = JSON.parse(options.body)
                if (!server.stored[id]) return json(null, 404)
                if (options.headers['If-Match'] !== etag(id)) {
                    server.log.push(['PUT', +id, options.headers['If-Match'], 409, body])
                    return json({}, 409)
                }
                server.stored[id] = {document: body, version: server.stored[id].version + 1}
                server.log.push(['PUT', +id, options.headers['If-Match'], 204, body])
                return json(null, 204, etag(id))
            }
            if (path === '/api/projects' && method === 'POST') {
                const created = ++server.lastId
                server.stored[created] = {document: JSON.parse(options.body), version: 0}
                server.log.push(['POST', created, null, 201])
                return json({id: created, version: 0}, 201, '"0"')
            }
            return json(null, 404)
        })()
        for (const gate of server.held.filter(({match}) => (method + ' ' + url).includes(match))) await gate.wait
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
    resetOfflineStore()
    resetDrafts()
    localStorage.clear()
    localStorage.setItem('plugged.tour.2', JSON.stringify({v: 99}))
    window.scrollTo = vi.fn()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
})
afterEach(() => vi.useRealTimers())

describe('work of two people, or of one on two devices', () => {
    test('sync.js sentSave after offline merge must not let a newer offline save overwrite the other user', async () => {
        const p0 = doc('Huis'),
            p1 = {...p0, een: [...p0.een, {id: 'eA1', name: 'Kast A1', tree: []}]},
            p2 = {...p1, een: [...p1.een, {id: 'eA2', name: 'Kast A2', tree: []}]},
            pBob = doc('Huis van Bob')
        const server = backend({1: p0})
        server.stored[1] = {document: pBob, version: 2}
        await keepSave({userId: 2, id: 1, localId: 'loc', version: '"1"', base: p0, name: 'Huis', document: p1})

        // Hold the merged PUT (If-Match: "2") while a newer offline save p2 (without Bob's rename!) arrives
        let releaseMergedPut
        const mergedPutStarted = new Promise((resolve) => {
            const orig = global.fetch
            global.fetch = vi.fn(async (url, options = {}) => {
                if (options.method === 'PUT' && options.headers?.['If-Match'] === '"2"') {
                    const result = await orig(url, options)
                    resolve()
                    await new Promise((done) => (releaseMergedPut = done))
                    return result
                }
                return orig(url, options)
            })
        })
        const firstSync = syncPending(2)
        await mergedPutStarted
        await new Promise((resolve) => setTimeout(resolve, 2))
        await keepSave({userId: 2, id: 1, localId: 'loc', version: '"1"', base: p0, name: 'Huis', document: p2})
        releaseMergedPut()
        await firstSync

        // Next sync runs for p2: Bob's rename ('Huis van Bob') MUST NOT be overwritten by p2 ('Huis')!
        await syncPending(2)
        expect(server.stored[1].document.een[0].name).toBe('Huis van Bob')
    })

    test('loadProject ignores pendingSaves: saving after reopening destroys waiting offline work', async () => {
        const server = backend({1: doc('Huis'), 2: doc('Tuinhuis')})
        await mountApp(2)
        const p1Offline = {...doc('Huis'), een: [doc('Huis').een[0], {id: 'eOff', name: 'Offline blad', tree: []}]}
        await keepSave({userId: 2, id: 1, localId: 'loc1', version: '"1"', base: doc('Huis'), name: 'Huis', document: p1Offline})

        await load(1)
        await waitFor(() => expect(getById('eds-pagebar')).toHaveTextContent('Huis'))
        rename('Huis hernoemd')
        save()
        await waitFor(() => expect(getById('status-message')).toHaveTextContent(t('app.saved')))
        expect(server.stored[1].document.een.map((p) => p.name)).toContain('Offline blad')
    })

    test('loadProject ignores pendingSaves: after sync uploads offline save, editing the stale open view overwrites it', async () => {
        const server = backend({1: doc('Huis'), 2: doc('Tuinhuis')})
        await mountApp(2)
        const p1Offline = {...doc('Huis'), een: [doc('Huis').een[0], {id: 'eOff', name: 'Offline blad', tree: []}]}
        await keepSave({userId: 2, id: 1, localId: 'loc1', version: '"1"', base: doc('Huis'), name: 'Huis', document: p1Offline})

        await load(1)
        await waitFor(() => expect(getById('eds-pagebar')).toHaveTextContent('Huis'))
        // Sync uploads p1Offline -> server becomes v2 with 'Offline blad', knownVersion(1) becomes "2", while editor stays on stale 1-page doc
        await act(async () => dispatchEvent(new Event('online')))
        await waitFor(() => expect(server.stored[1].version).toBe(2))
        expect(server.stored[1].document.een.map((p) => p.name)).toContain('Offline blad')

        // User edits the stale open editor and saves -> sends If-Match: "2" and overwrites 'Offline blad'!
        rename('Huis hernoemd')
        save()
        await waitFor(() => expect(server.stored[1].version).toBe(3))
        expect(server.stored[1].document.een.map((p) => p.name)).toContain('Offline blad')
    })

    test('second queued save() after merge conflict sends stale pre-merge document with new ETag, erasing other user work', async () => {
        const server = backend({1: doc('Huis')})
        await mountApp(1)
        draw() // P1: 2 pages ('Huis', 'Blad 2')
        server.stored[1] = {document: doc('Huis van Bob'), version: 2}

        const releaseFirstPut = server.hold('PUT /api/projects/1')
        save() // save #1 captures P1
        await settle()
        draw() // P2: 3 pages ('Huis', 'Blad 2', 'Blad 3') - does NOT have 'Huis van Bob'
        save() // save #2 captures P2, queued in inTurn behind save #1

        await releaseFirstPut()
        await waitFor(() => expect(server.log.filter((entry) => entry[0] === 'PUT' && entry[3] === 204).length).toBeGreaterThanOrEqual(1))
        // Every accepted PUT must preserve Bob's rename ('Huis van Bob'); save #2 must never overwrite v2 with stale 'Huis'
        const acceptedPuts = server.log.filter((entry) => entry[0] === 'PUT' && entry[3] === 204)
        for (const [, , , , body] of acceptedPuts) {
            expect(body.een[0].name).toBe('Huis van Bob')
        }
    })

    test('unsaved deletion on top of an offline save resurrects when syncPending merges with server', async () => {
        const server = backend({1: doc('Huis')})
        await mountApp(1)
        server.offline = true
        draw() // adds Blad 2
        save() // saved offline (P1 = [Huis, Blad 2], base = P0 = [Huis])
        await waitFor(() => expect(getById('status-message')).toHaveTextContent(t('offline.savedLocally')))

        // Still offline: user deletes Blad 2 (unsaved P2 = [Huis])
        clickId('eds-page-delete')
        await waitFor(() => expect(byId('eds-page-2')).toBeNull())

        // Bob saved v2 on server, device comes back online
        server.stored[1] = {document: doc('Huis van Bob'), version: 2}
        server.offline = false
        await act(async () => dispatchEvent(new Event('online')))
        await waitFor(() => expect(getById('eds-pagebar')).toHaveTextContent('Huis van Bob'))
        await settle()

        // Blad 2 was deleted by the user and must NOT resurrect
        expect(byId('eds-page-2')).toBeNull()
    })

    test('startup with offline save + newer draft: when sync merges, serverCopy is null so editor never merges yet toast says "Samengevoegd"', async () => {
        const p0 = doc('Huis'),
            pOff = {...p0, een: [...p0.een, {id: 'e2', name: 'Offline blad', tree: []}]},
            pMore = {...pOff, een: [...pOff.een, {id: 'e3', name: 'Nog een blad', tree: []}]},
            pBob = doc('Huis van Bob')
        await keepSave({userId: 2, id: 1, localId: 'loc', version: '"1"', base: p0, own: true, name: 'Huis', document: pOff})
        await new Promise((resolve) => setTimeout(resolve, 2))
        await keepDraft({userId: 2, id: 1, localId: 'loc', version: '"1"', base: p0, own: true, name: 'Huis', document: pMore}, 'closed')

        const server = backend({1: p0})
        server.stored[1] = {document: pBob, version: 2}
        const releaseSync = server.hold('PUT /api/projects/1')
        await mountApp(1)
        await waitFor(() => expect(getById('eds-pagebar')).toHaveTextContent('Nog een blad'))

        await releaseSync()
        await waitFor(() => expect(getById('status-message')).toHaveTextContent(t('offline.merged')))
        await settle()
        expect(getById('eds-pagebar').textContent).toContain('Huis van Bob')
    })

    test('presence heartbeat while MergeDialog is open races with user resolving MergeDialog and re-opens it', async () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true})
        const server = backend({1: doc('Huis')})
        await mountApp(1)
        rename('Huis van Jan')
        server.stored[1] = {document: doc('Huis van Bob'), version: 2}
        server.presence = {savedBy: 'Bob', savedByMe: false}

        save()
        await waitFor(() => getById('merge-dialog'))

        // Presence fires while MergeDialog is open and starts a GET (server answers v2 immediately, response delayed over network)
        const releasePresenceGet = server.hold('GET /api/projects/1')
        await act(async () => vi.advanceTimersByTimeAsync(PRESENCE_INTERVAL))

        // User resolves MergeDialog keeping mine ('Huis van Jan'), which saves v3
        clickId('merge-done')
        await waitFor(() => expect(byId('merge-dialog')).toBeNull())
        await waitFor(() => expect(server.stored[1].version).toBe(3))

        // Now the delayed presence GET (v2) arrives: MergeDialog must NOT re-open!
        await releasePresenceGet()
        await settle()
        expect(byId('merge-dialog')).toBeNull()
    })

    test('mergeProjects: keeping an element that the other side deleted must preserve its sit symbol link', () => {
        const base = {
            ...baseProject(),
            een: [{id: 'e1', name: 'Kast', tree: [node('b', 'bord', [node('k1', 'kring', [node('s1', 'stopcontact')], {label: 'A'})])]}],
            sit: [{id: 'p1', name: 'Plan', walls: [], items: [{id: 'i1', kind: 'sym', node: 's1', x: 50, y: 50, r: 0, s: 7}]}],
        }
        const mine = keepOrphanSymbols(base, {...base, een: [{...base.een[0], tree: removeNode(base.een[0].tree, 's1')}]})
        const theirs = {
            ...base,
            een: [{id: 'e1', name: 'Kast', tree: [node('b', 'bord', [node('k1', 'kring', [node('s1', 'stopcontact', [], {label: 'Keuken'})], {label: 'A'})])]}],
        }
        const {project} = mergeProjects(base, mine, theirs, {'een/s1': 'theirs'})
        expect(findNode(project.een[0].tree, 's1')).toBeTruthy()
        expect(project.sit[0].items[0].node).toBe('s1')
    })

    test('mergeProjects: editing cable and amp on the same circuit must not conflict on derived info or mislead rules.js', () => {
        const base = {
            ...baseProject(),
            een: [
                {
                    id: 'e1',
                    name: 'Kast',
                    tree: [
                        node('a', 'aansluiting', [
                            node('b', 'bord', [
                                node('d', 'diff', [
                                    node('k1', 'kring', [node('s1', 'stopcontact_pekid')], {
                                        label: 'A',
                                        info: 'B16 2P XVB Cca 3G1,5',
                                        p: {amp: 16, curve: 'B', polen: 2, kabel: 'XVB Cca 3G1,5', plaatsing: 'inwand', kortsl: 3},
                                    }),
                                ], {p: {amp: 40, polen: 2, delta: 30, diffType: 'A'}, info: '2P 40A 30mA type A'}),
                            ], {p: {geaard: true}}),
                        ], {p: {bescherming: 'differentieel', amp: 40, polen: 2, delta: 300, diffType: 'A', kortsl: 3}}),
                    ],
                },
            ],
        }
        const mine = withCircuitProperties(base, ['k1'], {kabel: 'XVB Cca 3G2,5'}),
            theirs = withCircuitProperties(base, ['k1'], {amp: 20})
        const {project, conflicts} = mergeProjects(base, mine, theirs, {'een/k1/info': 'theirs'})
        const cableIssues = verify(project).filter((issue) => issue.rule === 'kring.cable' || issue.rule === 'kring.section')
        expect({conflicts: conflicts.map((c) => c.key), cableIssues: cableIssues.map((i) => i.rule)}).toEqual({
            conflicts: [],
            cableIssues: [],
        })
    })

    test('beforeunload warns when MergeDialog is open (autoSave is disabled)', async () => {
        const server = backend({1: doc('Huis')})
        await mountApp(1)
        rename('Huis van Jan')
        server.stored[1] = {document: doc('Huis van Bob'), version: 2}
        save()
        await waitFor(() => getById('merge-dialog'))
        const event = new Event('beforeunload', {cancelable: true})
        dispatchEvent(event)
        expect(event.defaultPrevented).toBe(true)
    })

    test('startup with pending offline save without base (> 4MB) still remembers knownVersion', async () => {
        await keepSave({userId: 2, id: 99, localId: 'big', version: '"5"', base: undefined, own: true, name: 'Groot', document: doc('Groot')})
        const server = backend({99: doc('Groot')})
        server.offline = true
        await mountApp(null)
        await waitFor(() => expect(getById('status-message')).toHaveTextContent(t('offline.restored')))
        expect(knownVersion(99)).toBe('"5"')
    })
})

test('two windows that each keep a save of the same project without a connection: both arrive', async () => {
    const start = doc('Huis'),
        page = (id, name) => ({...start, een: [...start.een, {id, name, tree: []}]}),
        server = backend({1: start})
    await keepSave({userId: 2, id: 1, localId: 'a', version: '"1"', base: start, name: 'Huis', document: page('eA', 'Uit venster A')})
    await keepSave({userId: 2, id: 1, localId: 'b', version: '"1"', base: start, name: 'Huis', document: page('eB', 'Uit venster B')})
    expect(await syncPending(2)).toBe(0)
    expect(server.stored[1].document.een.map((sheet) => sheet.name).sort()).toEqual(['Huis', 'Uit venster A', 'Uit venster B'])
})
test('a save asked for while the question is open goes on once it is answered, on top of the other version', async () => {
    const server = backend({1: doc('Huis')})
    await mountApp(1)
    rename('Huis van Jan')
    server.stored[1] = {document: doc('Huis van Bob', {footer: {straat: 'Dorp 1'}}), version: 2}
    save()
    await waitFor(() => getById('merge-dialog'))
    save()
    await settle()
    expect(server.stored[1].version).toBe(2)
    clickId('merge-done')
    await waitFor(() => expect(server.stored[1].version).toBe(3))
    expect(server.stored[1].document).toMatchObject({een: [{name: 'Huis van Jan'}], footer: {straat: 'Dorp 1'}})
    await waitFor(() => expect(getById('status-message')).toHaveTextContent(t('app.saved')))
})
test('another project opened while the question is open: the question goes, nothing of it reaches that project', async () => {
    const server = backend({1: doc('Huis'), 2: doc('Tuinhuis')})
    await mountApp(2)
    rename('Tuinhuis van Jan')
    server.stored[2] = {document: doc('Tuinhuis van Bob'), version: 2}
    save()
    await waitFor(() => getById('merge-dialog'))
    key('n')
    await settle()
    expect(byId('merge-dialog')).toBeNull()
    expect(byId('newer-version')).toBeNull()
    expect(server.stored[2].document.een[0].name).toBe('Tuinhuis van Bob')
})
test('a question to the server that never gets an answer (wifi that drops) does not stop following the others', async () => {
    vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true})
    const server = backend({1: doc('Huis')})
    await mountApp(1)
    const real = global.fetch.getMockImplementation()
    let hanging = 0
    // the next heartbeat hangs: only giving up on it ends it
    global.fetch.mockImplementation((url, options = {}) =>
        url.includes('/presence') && options.method === 'POST' && !hanging++
            ? new Promise((resolve, reject) => options.signal?.addEventListener('abort', () => reject(new DOMException('gone', 'AbortError'))))
            : real(url, options),
    )
    await act(async () => vi.advanceTimersByTimeAsync(PRESENCE_INTERVAL))
    expect(hanging).toBe(1)
    server.stored[1] = {document: doc('Huis van Bob'), version: 2}
    await act(async () => vi.advanceTimersByTimeAsync(3 * PRESENCE_INTERVAL))
    await waitFor(() => expect(getById('eds-pagebar')).toHaveTextContent('Huis van Bob'))
})
test('back on this page, or back online: what the others did is there at once, before anything is drawn on an old version', async () => {
    vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true})
    const server = backend({1: doc('Huis')})
    await mountApp(1)
    server.stored[1] = {document: doc('Huis van Bob'), version: 2}
    await act(async () => dispatchEvent(new Event('online')))
    await waitFor(() => expect(getById('eds-pagebar')).toHaveTextContent('Huis van Bob'))
    server.stored[1] = {document: doc('Huis van Els'), version: 3}
    await act(async () => document.dispatchEvent(new Event('visibilitychange')))
    await waitFor(() => expect(getById('eds-pagebar')).toHaveTextContent('Huis van Els'))
})
