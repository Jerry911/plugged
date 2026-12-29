// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// No work gets lost or lands in the wrong project: answers of the server that come late, saves that overtake each other, closing the page,
// and the same user on two devices.
import {act, fireEvent, render, waitFor} from '@testing-library/react'
import App from '../../app/App.jsx'
import standard from '../fixtures/standardSymbols.js'
import {t} from '../../i18n/translate.js'
import {byId, clickId, getById} from '../utils.jsx'
import {keepSave, pendingSaves, resetOfflineStore} from '../../offline/offlineStore.js'
import {keepDraft, leftDrafts, resetDrafts} from '../../offline/drafts.js'
import {PRESENCE_INTERVAL} from '../../hooks/usePresence.js'

vi.mock('jspdf', () => ({jsPDF: class {}}))
vi.mock('svg2pdf.js', () => ({svg2pdf: async () => {}}))

const json = (body, status = 200, etag = null) => ({ok: status < 400, status, headers: {get: (name) => (name === 'ETag' ? etag : null)}, json: async () => body})
const USER = {id: 2, name: 'Jan', surname: 'Peeters', email: 'jan@example.be', admin: false, approved: true, restricted: false, ownedGroups: []}
const project = (pageName) => ({een: [{id: 'p1', name: pageName, tree: []}], sit: [{id: 's1', name: 'Plan 1', walls: [], items: []}], footer: {}})

/**
 * A server with versions: `stored` = {id: {document, version}}. `hold(match)`: requests whose "METHOD url" contains `match` wait; returns the
 * function that lets them through. `server.presence`: extra fields of the presence answer; `server.offline`: nothing can be saved.
 */
const backend = (documents) => {
    const server = {stored: {}, log: [], held: [], presence: {}, offline: false, lastId: 10}
    Object.entries(documents).forEach(([id, document]) => (server.stored[id] = {document, version: 1}))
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
        // what the server answers is settled when the request comes in
        const answer = (() => {
            if (url === '/api/projects/summaries')
                return json(Object.keys(server.stored).map((key) => ({id: +key, name: null, updated: '2026-11-0' + key + 'T10:00:00Z', mine: true, canManage: true, groups: []})))
            if (id && method === 'GET') return server.stored[id] ? json(server.stored[id].document, 200, etag(id)) : json(null, 404)
            if (server.offline) return null
            if (id && method === 'PUT') {
                server.log.push(['PUT', +id, options.headers['If-Match'], JSON.parse(options.body)])
                if (server.refuse) return json({}, server.refuse)
                if (!server.stored[id]) return json(null, 404)
                if (options.headers['If-Match'] !== etag(id)) return json({}, 409)
                server.stored[id] = {document: JSON.parse(options.body), version: server.stored[id].version + 1}
                return json(null, 204, etag(id))
            }
            if (path === '/api/projects' && method === 'POST') {
                const created = ++server.lastId
                server.stored[created] = {document: JSON.parse(options.body), version: 0}
                server.log.push(['POST', created])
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
const mount = async (id = 1) => {
    const view = render(<App />)
    await waitFor(() => getById('top-bar'))
    if (id) await waitFor(() => expect(global.fetch.mock.calls.some(([url]) => url === `/api/projects/${id}/presence`)).toBe(true))
    await settle()
    clickId('tab-een')
    return view
}
const key = (letter) => fireEvent.keyDown(window, {key: letter, altKey: true})
const save = () => key('s')
// a change: one more page (named Blad 2, 3, ...)
const draw = () => clickId('eds-page-add')
const pages = () => getById('eds-pagebar').textContent
const status = () => getById('status-message').textContent
const pageCount = (document) => document.een.length
const load = async (id) => {
    clickId('tab-project')
    clickId('btn-load')
    fireEvent.click(await waitFor(() => getById('project-load-' + id)))
}

beforeEach(() => {
    resetOfflineStore()
    resetDrafts()
    localStorage.setItem('plugged.tour.2', JSON.stringify({v: 99}))
    vi.spyOn(window, 'confirm').mockReturnValue(true)
})

afterEach(() => vi.useRealTimers())

describe('another project is opened before the server has answered', () => {
    test('a new one: it does not get the number of the project that was being saved', async () => {
        const server = backend({1: project('Huis')})
        await mount()
        draw()
        const answer = server.hold('PUT /api/projects/1')
        save()
        await settle()
        key('n')
        await answer()
        draw()
        save()
        await waitFor(() => expect(server.log.map(([method, id]) => [method, id])).toEqual([['PUT', 1], ['POST', 11]]))
        expect(server.stored[1].document.een[0].name).toBe('Huis')
        expect(pageCount(server.stored[1].document)).toBe(2)
    })
    test('another one of the list: a save goes to the project that is open', async () => {
        const server = backend({1: project('Huis'), 2: project('Tuinhuis')})
        await mount(2)
        draw()
        const answer = server.hold('PUT /api/projects/2')
        save()
        await settle()
        await load(1)
        await waitFor(() => expect(pages()).toContain('Huis'))
        await answer()
        draw()
        save()
        await waitFor(() => expect(server.log.map(([, id]) => id)).toEqual([2, 1]))
        expect(server.stored[1].document.een[0].name).toBe('Huis')
        expect(server.stored[2].document.een[0].name).toBe('Tuinhuis')
    })
    test('a project that loads slowly does not come after the one opened since', async () => {
        const server = backend({1: project('Huis'), 2: project('Tuinhuis')})
        await mount(2)
        const answer = server.hold('GET /api/projects/1')
        await load(1)
        await settle()
        key('n')
        await answer()
        expect(pages()).not.toContain('Huis')
        expect(status()).toBe(t('app.newProject'))
    })
})

test('a new project saved twice in a row is created once', async () => {
    const server = backend({})
    await mount(null)
    draw()
    const answer = server.hold('POST /api/projects')
    save()
    draw()
    save()
    await answer()
    await waitFor(() => expect(server.log.map(([method, id]) => [method, id])).toEqual([['POST', 11], ['PUT', 11]]))
    expect(pageCount(server.stored[11].document)).toBe(3)
})

test('two saves at the same time do not count as a conflict', async () => {
    const server = backend({1: project('Huis')})
    await mount()
    draw()
    const answer = server.hold('PUT /api/projects/1')
    save()
    draw()
    save()
    await answer()
    await waitFor(() => expect(server.stored[1].version).toBe(3))
    expect(server.log.map(([, , version]) => version)).toEqual(['"1"', '"2"'])
    expect(byId('newer-version')).toBeNull()
})

test('an older save that still waited on this device goes when a newer one reached the server', async () => {
    const server = backend({1: project('Huis')})
    await mount()
    draw()
    server.offline = true
    save()
    await waitFor(() => expect(status()).toBe(t('offline.savedLocally')))
    draw()
    server.offline = false
    save()
    await waitFor(() => expect(status()).toBe(t('app.saved')))
    expect(await pendingSaves(2)).toEqual([])
    await act(async () => dispatchEvent(new Event('online')))
    await settle()
    expect(server.log.map(([method, id]) => [method, id])).toEqual([['PUT', 1]])
    expect(pageCount(server.stored[1].document)).toBe(3)
    expect(byId('offline-status')).toBeNull()
})

describe('unsaved work that was left behind on this device', () => {
    const left = (id, document, extra = {}) => keepDraft({userId: 2, id, localId: 'old', version: '"1"', own: true, document, ...extra}, 'closed window')
    test('is put back at the start, as unsaved changes of its project', async () => {
        const server = backend({1: project('Huis'), 2: project('Tuinhuis')})
        await left(1, project('Huis, verder getekend'))
        await mount(1)
        expect(pages()).toContain('Huis, verder getekend')
        expect(status()).toContain(t('drafts.restored', {time: ''}).slice(0, 20))
        expect(byId('newer-version')).toBeNull()
        save()
        await waitFor(() => expect(server.stored[1].document.een[0].name).toBe('Huis, verder getekend'))
        expect(await leftDrafts(2)).toEqual([])
    })
    test('also of a project that was never saved', async () => {
        const server = backend({1: project('Huis')})
        await left(null, project('Nieuw huis'))
        await mount(null)
        await waitFor(() => expect(pages()).toContain('Nieuw huis'))
        save()
        await waitFor(() => expect(server.log.map(([method, id]) => [method, id])).toEqual([['POST', 11]]))
        expect(server.stored[1].document.een[0].name).toBe('Huis')
    })
    test('is not needed when it reached the server after all', async () => {
        backend({1: project('Huis')})
        await left(1, project('Huis'), {version: '"0"'})
        await mount()
        expect(status()).toBe('')
        expect(await leftDrafts(2)).toEqual([])
    })
    test('while the project was saved somewhere else since: nothing is overwritten, the newer version is offered', async () => {
        const server = backend({1: project('Huis van de tablet')})
        server.stored[1].version = 4
        await left(1, project('Huis van de pc'))
        await mount()
        expect(pages()).toContain('Huis van de pc')
        getById('newer-version')
        save()
        await waitFor(() => expect(status()).toBe(t('app.saveConflict')))
        expect(server.stored[1].document.een[0].name).toBe('Huis van de tablet')
        clickId('newer-version-load')
        await waitFor(() => expect(pages()).toContain('Huis van de tablet'))
        expect(byId('newer-version')).toBeNull()
    })
    test('comes back when its project is opened from the list', async () => {
        backend({1: project('Huis'), 2: project('Tuinhuis')})
        await mount(2)
        await left(1, project('Huis, verder getekend'))
        await load(1)
        await waitFor(() => expect(pages()).toContain('Huis, verder getekend'))
    })
    test('goes on top of a save that still waited for a connection', async () => {
        const server = backend({1: project('Huis')})
        await keepSave({userId: 2, id: 1, localId: 'old', version: '"1"', own: true, document: project('Bewaard zonder verbinding')})
        await new Promise((resolve) => setTimeout(resolve, 2))
        await left(1, project('Daarna getekend'))
        await mount()
        await waitFor(() => expect(server.stored[1].document.een[0].name).toBe('Bewaard zonder verbinding'))
        expect(pages()).toContain('Daarna getekend')
        save()
        await waitFor(() => expect(server.stored[1].document.een[0].name).toBe('Daarna getekend'))
        expect(server.log.map(([method, id]) => [method, id])).toEqual([['PUT', 1], ['PUT', 1]])
    })
})

describe('what is drawn is kept on this device when the page is hidden', () => {
    const drawAndHide = async () => {
        // a project that was never saved: there is no number to send it to while the page closes
        backend({})
        const view = await mount(null)
        draw()
        await act(async () => dispatchEvent(new Event('pagehide')))
        return view
    }
    test('as long as the window is open it is not left behind; closed, it is', async () => {
        const {unmount} = await drawAndHide()
        expect(await leftDrafts(2, 'another window')).toEqual([])
        unmount()
        const left = await leftDrafts(2, 'another window')
        expect(left.map((draft) => [draft.id, draft.version, pageCount(draft.document)])).toEqual([[null, undefined, 2]])
    })
    test('it goes when the user agrees to lose it (a new project)', async () => {
        const {unmount} = await drawAndHide()
        key('n')
        await settle()
        unmount()
        expect(await leftDrafts(2, 'another window')).toEqual([])
    })
    test('it goes when the project is saved', async () => {
        const {unmount} = await drawAndHide()
        save()
        await waitFor(() => expect(status()).toBe(t('app.saved')))
        unmount()
        expect(await leftDrafts(2, 'another window')).toEqual([])
    })
})

describe('drawing while something else loads', () => {
    test('a newer version of somebody else: it is put together with what was drawn, and saved like that', async () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true})
        const server = backend({1: project('Huis')})
        await mount()
        server.stored[1] = {document: project('Huis van Bob'), version: 2}
        server.presence = {savedBy: 'Bob Test', savedByMe: false}
        const answer = server.hold('GET /api/projects/1')
        // the next heartbeat sees version 2 and starts to load it
        await act(async () => vi.advanceTimersByTimeAsync(PRESENCE_INTERVAL))
        expect(global.fetch.mock.calls.filter(([url, options]) => url === '/api/projects/1' && !options?.method)).toHaveLength(2)
        draw()
        await answer()
        await waitFor(() => expect(pages()).toContain('Huis van Bob'))
        expect(getById('eds-page-2')).toBeTruthy()
        expect(status()).toBe(t('merge.done', {name: 'Bob Test'}))
        expect(byId('newer-version')).toBeNull()
        // undoing does not take the work of Bob away
        expect(getById('btn-undo')).toBeDisabled()
        save()
        await waitFor(() => expect(status()).toBe(t('app.saved')))
        expect(server.stored[1].document.een.map((page) => page.name)).toEqual(['Huis van Bob', t('pages.sheetName', {number: 2})])
        expect(server.log.map(([, , version]) => version)).toEqual(['"2"'])
    })
    test('a newer version of the same user, from another device: put together too, and saved by itself', async () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true})
        const server = backend({1: project('Huis')})
        await mount()
        draw()
        server.stored[1] = {document: project('Van de tablet'), version: 2}
        server.presence = {savedBy: 'Jan Peeters', savedByMe: true}
        await act(async () => vi.advanceTimersByTimeAsync(PRESENCE_INTERVAL))
        expect(status()).toBe(t('merge.doneAnonymous'))
        await act(async () => vi.advanceTimersByTimeAsync(60_000))
        expect(server.log.map(([method, id, version]) => [method, id, version])).toEqual([['PUT', 1, '"2"']])
        expect(server.stored[1].document.een.map((page) => page.name)).toEqual(['Van de tablet', t('pages.sheetName', {number: 2})])
    })
    test('both changed the same thing: the user says which one stays; closed without a choice nothing is saved over the other', async () => {
        const server = backend({1: project('Huis')}),
            rename = (name) => {
                clickId('eds-page-rename')
                fireEvent.change(getById('eds-page-name'), {target: {value: name}})
                fireEvent.keyDown(getById('eds-page-name'), {key: 'Enter'})
            }
        await mount()
        rename('Huis van Jan')
        server.stored[1] = {document: project('Huis van Bob'), version: 2}
        save()
        await waitFor(() => getById('merge-dialog'))
        expect(getById('merge-dialog')).toHaveTextContent('Huis van Jan')
        expect(getById('merge-dialog')).toHaveTextContent('Huis van Bob')
        clickId('merge-dialog-close')
        expect(pages()).toContain('Huis van Jan')
        getById('newer-version')
        expect(server.stored[1].document.een[0].name).toBe('Huis van Bob')
        // asked again with the next save
        save()
        await waitFor(() => getById('merge-dialog'))
        fireEvent.click(getById('merge-dialog').querySelector('[data-side="theirs"]'))
        clickId('merge-done')
        expect(byId('merge-dialog')).toBeNull()
        expect(pages()).toContain('Huis van Bob')
        expect(byId('newer-version')).toBeNull()
    })
    test('a place clicked while the first project loads stays open', async () => {
        const server = backend({1: project('Huis')}),
            answer = server.hold('GET /api/projects/1')
        await mount(null)
        clickId('tab-een')
        await answer()
        await waitFor(() => expect(pages()).toContain('Huis'))
        expect(getById('tab-een')).toHaveClass('on')
        expect(getById('tab-home')).not.toHaveClass('on')
    })
    test('the first project at the start: what was drawn already stays', async () => {
        const server = backend({1: project('Huis')}),
            answer = server.hold('GET /api/projects/1')
        await mount(null)
        draw()
        await answer()
        expect(pages()).not.toContain('Huis')
        expect(status()).toBe(t('app.startedDrawing'))
    })
})

test('a refusal because of the size says so', async () => {
    const server = backend({1: project('Huis')})
    await mount()
    draw()
    server.refuse = 413
    save()
    await waitFor(() => expect(status()).toBe(t('app.saveTooLarge')))
})

test('a save that meets a newer version puts both together and goes on', async () => {
    const server = backend({1: project('Huis')})
    await mount()
    draw()
    server.stored[1] = {document: project('Van de tablet'), version: 2}
    save()
    await waitFor(() => expect(status()).toBe(t('app.saved')))
    expect(server.stored[1]).toMatchObject({version: 3, document: {een: [{name: 'Van de tablet'}, {name: t('pages.sheetName', {number: 2})}]}})
    expect(byId('newer-version')).toBeNull()
    expect(server.log.map(([method, id, version]) => [method, id, version])).toEqual([['PUT', 1, '"1"'], ['PUT', 1, '"2"']])
})
test('a newer version that cannot be read is offered: Opslaan als keeps both', async () => {
    const server = backend({1: project('Huis')})
    await mount()
    draw()
    // a document this version cannot put together with its own
    server.stored[1] = {document: project('Van de tablet'), version: 2}
    const real = global.fetch.getMockImplementation()
    global.fetch.mockImplementation(async (url, options) => (url === '/api/projects/1' && !options?.method ? json(null, 500) : real(url, options)))
    save()
    await waitFor(() => expect(status()).toBe(t('app.saveConflict')))
    getById('newer-version')
    vi.spyOn(window, 'prompt').mockReturnValue('Van de pc')
    clickId('tab-project')
    clickId('btn-saveas')
    await waitFor(() => expect(status()).toBe(t('app.savedAs', {number: 11})))
    expect(byId('newer-version')).toBeNull()
    expect(server.stored[1].document.een[0].name).toBe('Van de tablet')
    expect(pageCount(server.stored[11].document)).toBe(2)
})
test('drawing while Opslaan als is on its way stays, as unsaved changes of the new project', async () => {
    const server = backend({1: project('Huis')})
    await mount()
    vi.spyOn(window, 'prompt').mockReturnValue('Kopie')
    const answer = server.hold('POST /api/projects')
    clickId('tab-project')
    clickId('btn-saveas')
    draw()
    await answer()
    await waitFor(() => expect(status()).toBe(t('app.savedAs', {number: 11})))
    expect(pages()).toContain('2')
    save()
    await waitFor(() => expect(pageCount(server.stored[11].document)).toBe(2))
    expect(pageCount(server.stored[1].document)).toBe(1)
})

test('closing the page: the browser asks when the work cannot be sent on the way out', async () => {
    const server = backend({1: project('Huis')})
    await mount()
    const closing = () => {
        const event = new Event('beforeunload', {cancelable: true})
        dispatchEvent(event)
        return event.defaultPrevented
    }
    expect(closing()).toBe(false)
    // a small own project: it is sent while the page closes
    draw()
    expect(closing()).toBe(false)
    // a newer version waits that cannot be put together with this one: the server would refuse it
    server.stored[1] = {document: {...server.stored[1].document, een: [{...server.stored[1].document.een[0], name: 'Huis van Bob'}]}, version: 2}
    clickId('eds-page-1')
    clickId('eds-page-rename')
    fireEvent.change(getById('eds-page-name'), {target: {value: 'Huis van Jan'}})
    fireEvent.keyDown(getById('eds-page-name'), {key: 'Enter'})
    save()
    await waitFor(() => getById('merge-dialog'))
    clickId('merge-dialog-close')
    await waitFor(() => getById('newer-version'))
    expect(closing()).toBe(true)
    // a new project has no number to save it under
    key('n')
    expect(closing()).toBe(false)
    draw()
    expect(closing()).toBe(true)
})
