// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Shared fixtures of the end-to-end tests:
//  - `backend`  the REST API of the application: an in-memory fake (default) or the real Spring Boot application (E2E_REAL_BACKEND=1).
//               Either way the browser is signed in: the fake says so, against the real application the tests sign in as the
//               administrator (created on the first test of the run, with the address of plugged.admin.email of the test profile).
//  - `request`  (real application) API calls of the tests themselves, signed in as that administrator and with the CSRF token.
//  - `dialogs`  answers the alert / confirm / prompt dialogs of the browser and remembers what was said.
//  - `app`      small helpers to drive the editor (open it, switch tabs, save, click inside the drawing sheet).
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {test as base, expect} from '@playwright/test'
import {REAL, testInfo, testProperties} from './mode.js'

// the requests to the REST API: only paths that start with /api/ (not the source modules under /src/api/ the Vite dev server serves)
const API_REQUEST = (url) => url.pathname.startsWith('/api/')
import {t} from './texts.js'

// what is in the menu at the right of the top bar
const IN_MENU = new Set(['tab-wire', 'tab-comp', 'tab-info', 'tab-account', 'tab-teacher', 'btn-footer', 'btn-logout'])
/** Opens the menu at the right of the top bar (it stays open when it is). */
export const openMenu = async (page) => {
    if (!(await page.locator('#more-menu').isVisible())) await page.locator('#btn-more').click()
}
/** Clicks an entry of that menu. */
export const fromMenu = async (page, id) => {
    await openMenu(page)
    await page.locator('#' + id).click()
}

export {REAL, testInfo}
// the standard symbols of the backend catalog (generated from StandardSymbols.java), the same ones the unit tests use
// the catalog that ships with the application (made with Beheer → Symbolen), as the stored copies of a new installation
const standard = JSON.parse(readFileSync(fileURLToPath(new URL('../../backend/src/main/resources/catalog/standard-symbols.json', import.meta.url)), 'utf8')).map(
    (symbol) => ({...symbol, v: 13, builtin: true, modified: false}),
)
const clone = (x) => JSON.parse(JSON.stringify(x))
/** the localStorage key in which the browser remembers that this user saw the guided tour (see Tour.jsx) */
export const tourKey = (userId) => 'plugged.tour.' + userId
/** the user the fake backend says is signed in */
export const FAKE_USER = {id: 2, name: 'Test', surname: 'Gebruiker', email: 'test@example.be', admin: false, approved: true, created: null}
/** the administrator the tests sign in as against the real application */
export const ADMIN = {email: testInfo.contactEmail, name: 'E2E', surname: 'Beheerder', password: 'e2e-geheim-123'}
const keyOf = (path) => decodeURIComponent(path.split('/').filter(Boolean)[2] ?? '')

/** In-memory stand-in for the Spring Boot REST API (same URLs, status codes and bodies as the controllers). */
export class FakeBackend {
    fake = true
    projects = new Map()
    names = new Map() // id -> name given with ?name= on save
    updated = new Map() // id -> moment of the last save (the editor opens the most recent own project)
    clock = Date.now()
    /** a moment later than every earlier save, even within the same millisecond */
    now() {
        this.clock = Math.max(this.clock + 1, Date.now())
        return new Date(this.clock).toISOString()
    }
    symbols = clone(standard)
    puts = [] // every project save: {id, body}
    failSave = false // PUT /api/projects/:id answers 500
    offline = false // every request that changes something fails as without a network (the GETs still answer: the copies of the PWA)
    priceLists = new Map() // id → {id, name, mine, owner, groups, updated, version, document}
    symbolsDown = false // /api/symbols is not reachable
    gate = null // a promise the first symbol request waits for (to look at the loading state)
    info = {...testInfo} // GET /api/info: what the "test" profile of the real application says
    disabledRules = [] // the rules of Controleer the user switched off
    theme = 'marine' // the colours of the interface (Account → Mijn account)
    professional = true // the professional features (Mijn account): offerte, factuur, klanten
    customers = new Map() // id → {id, name, updated, document}
    invoices = [] // {id, kind, number, date, total, clientName, projectId, creditFor, paid, created, document}
    signRequests = [] // {id, token, projectId, document, created, expires, signedAt, signerName, signature}
    qrKeys = new Map() // project id -> the secret of its QR code (made the first time it is asked for)
    newQrKey() {
        return Array.from({length: 32}, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'[Math.floor(Math.random() * 64)]).join('')
    }

    async install(page) {
        await page.route(API_REQUEST, (route) => this.handle(route))
    }
    /** the number of the n-th project of the test (the fake numbers them 1, 2, ...) */
    id(n) {
        return n
    }

    async handle(route) {
        const req = route.request(),
            path = new URL(req.url()).pathname,
            m = req.method(),
            json = (body, status = 200) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)}),
            empty = (status = 204) => route.fulfill({status})
        if (this.offline && m !== 'GET') return route.abort('internetdisconnected')
        if (path.startsWith('/api/projects')) {
            // working together (usePresence): in the fake nobody else is ever there
            if (path.endsWith('/presence')) return m === 'POST' ? json({others: [], version: 0, savedBy: null, savedByMe: true}) : empty()
            const id = Number(path.split('/')[3])
            // the QR code: GET gives the secret (made the first time), POST a new one
            if (path.endsWith('/qr-key')) {
                if (!this.projects.has(id)) return empty(404)
                if (m === 'POST' || !this.qrKeys.has(id)) this.qrKeys.set(id, this.newQrKey())
                return json({key: this.qrKeys.get(id)})
            }
            // a new project: the server gives the next number
            if (!path.split('/')[3] && m === 'POST') {
                if (this.failSave) return empty(500)
                const newId = Math.max(0, ...this.projects.keys()) + 1,
                    body = JSON.parse(req.postData())
                this.projects.set(newId, body)
                this.names.set(newId, new URL(req.url()).searchParams.get('name'))
                this.updated.set(newId, this.now())
                this.puts.push({id: newId, body})
                return json({id: newId}, 201)
            }
            if (!path.split('/')[3]) return json([...this.projects.keys()])
            if (path === '/api/projects/summaries')
                return json(
                    [...this.projects].map(([pid, d]) => ({
                        id: pid,
                        name: this.names.get(pid) ?? d.name ?? null,
                        updated: this.updated.get(pid) ?? null,
                        owner: {id: FAKE_USER.id, name: FAKE_USER.name + ' ' + FAKE_USER.surname},
                        groups: [],
                        mine: true,
                        canManage: true,
                    })),
                )
            if (m === 'GET') return this.projects.has(id) ? json(this.projects.get(id)) : empty(404)
            if (m === 'PUT') {
                if (this.failSave) return empty(500)
                const body = JSON.parse(req.postData())
                this.projects.set(id, body)
                this.names.set(id, new URL(req.url()).searchParams.get('name'))
                this.updated.set(id, this.now())
                this.puts.push({id, body})
                return empty()
            }
            if (m === 'DELETE') return this.projects.delete(id), empty(200)
        }
        if (path.startsWith('/api/symbols')) {
            if (this.gate) await this.gate
            if (this.symbolsDown) return empty(503)
            const parts = path.split('/').filter(Boolean), // api, symbols, k?, action?
                k = keyOf(path),
                cur = this.symbols.find((s) => s.k === k),
                std = standard.find((s) => s.k === k)
            if (parts.length === 2) return m === 'GET' ? json(this.symbols) : empty(405)
            if (k === 'template') return json({k: 'custom:' + Math.random().toString(36).slice(2, 8), name: '', cat: 'Eigen', parents: ['kring'], place: true, shapes: []})
            if (k === 'restore' && m === 'POST') return (this.symbols = clone(standard)), json(this.symbols)
            if (parts.length === 3 && m === 'GET') return cur ? json(cur) : empty(404)
            if (parts.length === 3 && m === 'PUT') {
                const body = JSON.parse(req.postData()),
                    saved = {cat: 'Eigen', parents: ['kring'], place: true, v: 0, ...body, builtin: !!std, modified: !!std}
                this.symbols = cur ? this.symbols.map((s) => (s.k === k ? saved : s)) : [...this.symbols, saved]
                return json(saved)
            }
            if (parts.length === 3 && m === 'DELETE') return (this.symbols = this.symbols.filter((s) => s.k !== k)), empty()
            if (parts[3] === 'restore' && std) return (this.symbols = this.symbols.some((s) => s.k === k) ? this.symbols.map((s) => (s.k === k ? clone(std) : s)) : [...this.symbols, clone(std)]), json(clone(std))
            if (parts[3] === 'standard') {
                if (!std) return empty(409)
                const s = {...cur, modified: false}
                this.symbols = this.symbols.map((x) => (x.k === k ? s : x))
                return json(s)
            }
        }
        // the page a QR code opens: the newest saved project for whoever has its secret, and the standard symbols
        if (path.startsWith('/api/public/schemas/')) {
            const id = Number(path.split('/')[4]),
                key = req.headers()['x-schema-key']
            return this.projects.has(id) && key && this.qrKeys.get(id) === key ? json(this.projects.get(id)) : empty(404)
        }
        if (path === '/api/public/symbols') return json(this.symbols.filter((s) => s.builtin))
        if (path === '/api/auth/status') return json({setupRequired: false, adminEmail: testInfo.contactEmail, user: {...FAKE_USER, professional: this.professional}})
        // the professional features (backend business/BusinessController)
        if (path === '/api/account/professional') {
            if (m === 'PUT') this.professional = !!JSON.parse(req.postData()).professional
            return json({professional: this.professional})
        }
        if (path.startsWith('/api/customers')) {
            const id = Number(path.split('/')[3])
            if (m === 'GET') return json([...this.customers.values()].sort((a, b) => a.name.localeCompare(b.name)))
            if (m === 'DELETE') return this.customers.delete(id), empty()
            const document = JSON.parse(req.postData()).document,
                customer = {id: id || this.customers.size + 1, name: document.name, updated: this.now(), document}
            this.customers.set(customer.id, customer)
            return json(customer, id ? 200 : 201)
        }
        if (path.startsWith('/api/invoices')) {
            const id = Number(path.split('/')[3]),
                summary = ({document: _document, ...rest}) => rest
            if (path.endsWith('/paid')) {
                const invoice = this.invoices.find((candidate) => candidate.id === id)
                invoice.paid = JSON.parse(req.postData()).paid
                return json(summary(invoice))
            }
            if (id) return json(this.invoices.find((candidate) => candidate.id === id))
            if (m === 'POST') {
                const issue = JSON.parse(req.postData()),
                    year = Number(issue.date.slice(0, 4)),
                    seq = this.invoices.filter((candidate) => candidate.kind === issue.kind && candidate.date.startsWith(String(year))).length + 1
                const invoice = {...issue, id: this.invoices.length + 1, number: (issue.kind === 'credit' ? 'C' : 'F') + year + '-' + String(seq).padStart(4, '0'), paid: null, created: this.now()}
                this.invoices.push(invoice)
                return json(invoice, 201)
            }
            const project = new URL(req.url()).searchParams.get('project')
            return json(this.invoices.filter((invoice) => project == null || String(invoice.projectId) === project).map(summary).reverse())
        }
        if (path.startsWith('/api/sign-requests')) {
            const id = Number(path.split('/')[3])
            if (m === 'DELETE') return (this.signRequests = this.signRequests.filter((request) => request.id !== id)), empty()
            if (m === 'POST') {
                const create = JSON.parse(req.postData()),
                    request = {id: this.signRequests.length + 100, token: 'tok' + Math.random().toString(36).slice(2, 12), projectId: create.projectId, document: create.document, created: this.now(), expires: '2099-01-01T00:00:00Z', signedAt: null, signerName: null, signature: null}
                this.signRequests.push(request)
                return json(request, 201)
            }
            const project = Number(new URL(req.url()).searchParams.get('project'))
            return json(this.signRequests.filter((request) => request.projectId === project).map(({document: _document, ...rest}) => rest).reverse())
        }
        if (path.startsWith('/api/public/sign/')) {
            const request = this.signRequests.find((candidate) => candidate.token === decodeURIComponent(path.split('/')[4]))
            if (!request) return json({detail: 'niet gevonden'}, 404)
            if (m === 'POST') {
                if (request.signedAt) return json({detail: 'al getekend'}, 409)
                const signing = JSON.parse(req.postData())
                Object.assign(request, {signedAt: this.now(), signerName: signing.name, signature: signing.signature})
            }
            const {document, created, expires, signedAt, signerName, signature} = request
            return json({document, created, expires, signedAt, signerName, signature})
        }
        if (path === '/api/groups') return json([])
        if (path === '/api/info') return json(this.info)
        // Account → Prijzen (only own price lists here, not shared)
        if (path === '/api/price-lists/groups') return json([])
        if (path === '/api/price-lists' && m === 'GET')
            return json([...this.priceLists.values()].map(({document: _document, version: _version, ...summary}) => summary))
        if (path === '/api/price-lists' && m === 'POST') {
            const save = JSON.parse(req.postData()),
                list = {id: this.priceLists.size + 1, name: save.name, mine: true, owner: null, groups: [], updated: new Date().toISOString(), version: 0, document: save.document}
            this.priceLists.set(list.id, list)
            return json(list, 201)
        }
        if (path.startsWith('/api/price-lists/')) {
            const list = this.priceLists.get(Number(path.split('/')[3]))
            if (!list) return empty(404)
            if (m === 'PUT') {
                const save = JSON.parse(req.postData())
                if (req.headers()['if-match'] !== '"' + list.version + '"') return json({detail: 'changed'}, 409)
                Object.assign(list, {name: save.name, document: save.document, version: list.version + 1})
            }
            return json(list)
        }
        // Account → Controleregels
        if (path === '/api/account/theme') {
            if (m === 'PUT') {
                const theme = JSON.parse(req.postData()).theme
                if (!['marine', 'werkbank', 'helder'].includes(theme)) return json({messageKey: 'account.invalidTheme', detail: 'Onbekend thema'}, 400)
                this.theme = theme
            }
            return json({theme: this.theme})
        }
        if (path === '/api/account/rules') {
            if (m === 'PUT') this.disabledRules = [...new Set(JSON.parse(req.postData()).disabled)].sort()
            return json({disabled: this.disabledRules})
        }
        return empty(404)
    }

    userId = FAKE_USER.id // the signed-in user (the tour remembers per user that it was seen: plugged.tour.<id>)
    async init() {}
    async seed(id, doc) {
        this.projects.set(id, clone(doc))
        this.updated.set(id, this.now())
    }
    async saved(id = 1) {
        return this.projects.get(id)
    }
    /** the stored project with this number (in the fake: the same as project n of the test) */
    async stored(number) {
        return this.projects.get(number)
    }
    /** the secret in the QR code of project n (made when it is asked for the first time) */
    async qrKey(n = 1) {
        if (!this.qrKeys.has(n)) this.qrKeys.set(n, this.newQrKey())
        return this.qrKeys.get(n)
    }
    async addSymbol(sym) {
        this.symbols.push({cat: 'Eigen', parents: ['kring'], place: true, v: 0, builtin: false, modified: false, ...sym})
    }
    async symbol(k) {
        return this.symbols.find((s) => s.k === k)
    }
    async resetStandard() {} // the fake has no hidden rows
    async symbolByName(name) {
        return this.symbols.find((s) => s.name === name)
    }
}

/** The real application: the same operations through its REST API. */
class RealBackend {
    fake = false
    // The same switches as the fake has. A backend that breaks on purpose is simulated in the browser: the requests of the page are answered
    // here instead of by the application (the requests of the tests themselves, through `request`, always reach the real one).
    failSave = false // saving a project (PUT /api/projects/:id, POST /api/projects) answers 500
    offline = false // every request of the page that changes something fails as without a network
    symbolsDown = false // /api/symbols answers 503
    gate = null // a promise every /api/symbols request waits for (to look at the loading state)
    info = null // GET /api/info answers this instead of the settings of the application
    constructor(request) {
        this.request = request
    }
    async install(page) {
        await page.route(API_REQUEST, async (route) => {
            const req = route.request(),
                path = new URL(req.url()).pathname
            if (this.offline && req.method() !== 'GET') return route.abort('internetdisconnected')
            if (path === '/api/info' && this.info) return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(this.info)})
            if (path.startsWith('/api/symbols')) {
                if (this.gate) await this.gate
                if (this.symbolsDown) return route.fulfill({status: 503})
            }
            const saving = (path.startsWith('/api/projects/') && req.method() === 'PUT') || (path === '/api/projects' && req.method() === 'POST')
            if (saving && this.failSave) return route.fulfill({status: 500})
            return route.continue()
        })
    }
    // "Maak standaard" keeps the chosen standard in a hidden row that the API cannot delete: make the original drawing the standard again
    async resetStandard(k) {
        const original = standard.find((s) => s.k === k)
        expect((await this.request.put('/api/symbols/' + encodeURIComponent(k), {data: original})).ok()).toBeTruthy()
        expect((await this.request.post('/api/symbols/' + encodeURIComponent(k) + '/standard')).ok()).toBeTruthy()
    }
    // clean slate: no projects, only the standard symbols
    userId = null // the signed-in administrator (the tour remembers per user that it was seen: plugged.tour.<id>)
    // The server numbers the projects itself (a database sequence that never starts over), so project n of a test is not number n as in
    // the fake: a seeded project gets the number the server gave it; any other project n (made in the editor) is the last number init()
    // saw handed out + n.
    base = 0
    numbers = new Map()
    id(n) {
        return this.numbers.get(n) ?? this.base + n
    }
    async init() {
        this.userId = (await (await this.request.get('/api/auth/status')).json()).user.id
        for (const id of await (await this.request.get('/api/projects')).json()) await this.request.delete('/api/projects/' + id)
        const probe = await this.request.post('/api/projects', {data: '{}', headers: {'Content-Type': 'application/json'}})
        expect(probe.ok(), 'create a project: ' + (await probe.text())).toBeTruthy()
        this.base = (await probe.json()).id
        await this.request.delete('/api/projects/' + this.base)
        // a deleted project goes to the trash and still counts for the maximum number of projects of the user: empty the trash too, or
        // after a few runs of the suite on the same database every test fails with "maximum of 500 projects"
        const trash = await this.request.get('/api/projects/trash')
        if (trash.ok()) for (const project of await trash.json()) await this.request.delete('/api/projects/trash/' + project.id)
        const list = await (await this.request.get('/api/symbols')).json()
        for (const s of list.filter((x) => !x.builtin)) await this.request.delete('/api/symbols/' + encodeURIComponent(s.k))
        await this.request.post('/api/symbols/restore')
        // every rule of Controleer on again (a test may have switched some off)
        await this.request.put('/api/account/rules', {data: {disabled: []}})
        // the default colours again (a test may have chosen another theme)
        await this.request.put('/api/account/theme', {data: {theme: 'marine'}})
        // the professional features on (offerte, factuur), as in the fake
        await this.request.put('/api/account/professional', {data: {professional: true}})
    }
    /** stores `doc` as project n of the test */
    async seed(n, doc) {
        const r = await this.request.post('/api/projects' + (doc.name ? '?name=' + encodeURIComponent(doc.name) : ''), {data: JSON.stringify(doc), headers: {'Content-Type': 'application/json'}})
        expect(r.ok()).toBeTruthy()
        this.numbers.set(n, (await r.json()).id)
    }
    /** the secret in the QR code of project n, as its owner gets it */
    async qrKey(n = 1) {
        const r = await this.request.get('/api/projects/' + this.id(n) + '/qr-key')
        expect(r.ok(), 'the QR key: ' + (await r.text())).toBeTruthy()
        return (await r.json()).key
    }
    async saved(n = 1) {
        const r = await this.request.get('/api/projects/' + this.id(n))
        return r.ok() ? r.json() : undefined
    }
    /** the stored project with this number (as the editor shows it), not project n of the test */
    async stored(number) {
        const r = await this.request.get('/api/projects/' + number)
        return r.ok() ? r.json() : undefined
    }
    async addSymbol(sym) {
        const r = await this.request.put('/api/symbols/' + encodeURIComponent(sym.k), {data: sym})
        expect(r.ok()).toBeTruthy()
    }
    async symbol(k) {
        const r = await this.request.get('/api/symbols/' + encodeURIComponent(k))
        return r.ok() ? r.json() : undefined
    }
    async symbolByName(name) {
        return (await (await this.request.get('/api/symbols')).json()).find((s) => s.name === name)
    }
}

/** The CSRF token the application handed out to this request context (the XSRF-TOKEN cookie). */
const csrfOf = async (context) => (await context.storageState()).cookies.find((cookie) => cookie.name === 'XSRF-TOKEN')?.value
/**
 * Signs `context` (an APIRequestContext) in as the administrator; on the very first test of the run the administrator does not exist yet,
 * so it is created (the first start of the application). Answers the cookies of the session.
 */
export const signInAsAdmin = async (context) => {
    const status = await (await context.get('/api/auth/status')).json()
    const headers = {'X-XSRF-TOKEN': await csrfOf(context)}
    const response = status.setupRequired
        ? await context.post('/api/auth/setup', {data: {name: ADMIN.name, surname: ADMIN.surname, password: ADMIN.password, setupKey: testProperties['plugged.setup.key']}, headers})
        : await context.post('/api/auth/login', {data: {email: ADMIN.email, password: ADMIN.password}, headers})
    expect(response.ok(), 'sign in as the administrator: ' + (await response.text())).toBeTruthy()
    return (await context.storageState()).cookies
}
/** An APIRequestContext whose put/post/delete/patch/fetch carry the CSRF token, like the frontend does. */
const withCsrf = (context) =>
    new Proxy(context, {
        get(target, name) {
            const original = target[name]
            if (!['put', 'post', 'delete', 'patch', 'fetch'].includes(name)) return typeof original === 'function' ? original.bind(target) : original
            return async (url, options = {}) => original.call(target, url, {...options, headers: {'X-XSRF-TOKEN': await csrfOf(target), ...options.headers}})
        },
    })

export const test = base.extend({
    // against the real application: the API calls of the tests are made by the signed-in administrator
    request: async ({request, playwright, baseURL}, use) => {
        if (!REAL) return use(request)
        const context = await playwright.request.newContext({baseURL})
        await signInAsAdmin(context)
        await use(withCsrf(context))
        await context.dispose()
    },
    backend: async ({page, request}, use) => {
        const b = REAL ? new RealBackend(request) : new FakeBackend()
        // the browser shares the session of `request`: it opens the editor signed in
        if (REAL) await page.context().addCookies((await request.storageState()).cookies)
        await b.init()
        await b.install(page)
        await use(b)
    },
    // alert/confirm/prompt: `messages` lists what the application said; `answers` queues the answers to the next prompts (null = cancel)
    dialogs: async ({page}, use) => {
        const d = {messages: [], answers: [], confirm: true}
        page.on('dialog', async (dlg) => {
            d.messages.push(dlg.message())
            if (dlg.type() === 'prompt') {
                const a = d.answers.length ? d.answers.shift() : dlg.defaultValue()
                return a === null ? dlg.dismiss() : dlg.accept(a)
            }
            if (dlg.type() === 'confirm') return d.confirm ? dlg.accept() : dlg.dismiss()
            return dlg.accept()
        })
        await use(d)
    },
    app: async ({page, backend, dialogs}, use) => {
        void backend, void dialogs
        // the editor opens as a user who has seen the guided tour; tour.spec.js starts as a new user (and sets the session flag below)
        await page.addInitScript((key) => {
            if (!sessionStorage.getItem('e2e-new-visitor') && localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify({v: 99, how: 'e2e'}))
        }, tourKey(backend.userId))
        await use(new App(page, backend))
    },
})
export {expect}
export {t, textPattern} from './texts.js'

export class App {
    constructor(page, backend) {
        this.page = page
        this.backend = backend
    }
    /** opens the editor (optionally with a project in the database) and waits until the symbol library has loaded */
    async open(backend, doc, id = 1) {
        if (doc) await backend.seed(id, doc)
        // subscribe before navigating: the project is fetched right after the page has started
        const loaded = doc ? this.page.waitForResponse((r) => r.url().endsWith('/api/projects/' + backend.id(id)) && r.request().method() === 'GET') : null
        await this.page.goto('/')
        await expect(this.page.locator('#top-bar')).toBeVisible()
        await loaded
        // work that is under way opens with the overview; the tests start on the eendraadschema
        if (doc) await this.page.locator('#tab-een').click()
    }
    /** opens a place: 'home', 'circuits', 'een' (eendraadschema), 'sit' (situatieschema), 'inspect', or from the menu 'wire', 'comp' (componenten), 'info' */
    tab(id) {
        return IN_MENU.has('tab-' + id) ? fromMenu(this.page, 'tab-' + id) : this.page.locator('#tab-' + id).click()
    }
    /** the message in the top bar */
    status() {
        return this.page.locator('#status-message')
    }
    /** opens (or closes again) the Project menu: Opslaan, Laden, Importeren, Exporteren */
    project() {
        return this.page.locator('#tab-project').click()
    }
    /** loads a stored project through Project -> Laden */
    async load(id) {
        await this.project()
        await this.page.locator('#btn-load').click()
        await this.page.locator('#project-load-' + this.backend.id(id)).click()
    }
    /** saves with Alt+S (works on every tab) and returns the saved project document */
    /** saves with Alt+S and answers what the backend stored; `language` = the language the application is in (the status message is checked) */
    async save(backend, id = 1, language = 'nl') {
        // wait for the PUT itself: the "Opgeslagen ✓" message stays on screen after a first save, so on a second save it proves nothing
        // a stored project is saved with PUT /api/projects/{id}; a new one with POST /api/projects (the server gives it its number)
        const put = this.page.waitForResponse(
            (r) =>
                (r.request().method() === 'PUT' && new RegExp('/api/projects/' + backend.id(id) + '(\\?|$)').test(r.url())) ||
                (r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/projects'),
        )
        await this.page.keyboard.press('Alt+s')
        await put
        await expect(this.status()).toHaveText(t('app.saved', {}, language))
        return backend.saved(id)
    }
    /** the row of the element with this id in the "Opbouw" list of the eendraadschema */
    treeRowById(id) {
        return this.page.locator('#eds-tree-' + id)
    }
    /** the row in the "Opbouw" list of the element that carries this label (a label the test typed, or a default label of the application) */
    treeRow(label) {
        return this.page.locator('#eds-tree > div').filter({has: this.page.locator('.tree-name', {hasText: new RegExp('^' + label.replace(/[()]/g, '\\$&') + '$')})}).first()
    }
    /** a symbol of the palette of the eendraadschema, by its symbol key */
    paletteButton(key) {
        return this.page.locator('#eds-palette-' + key.replace(/[^A-Za-z0-9_-]/g, '_'))
    }
    /** adds an element from the component palette (left of the eendraadschema) to the schema, by its symbol key */
    async add(key) {
        const button = this.paletteButton(key)
        // the categories are folded: open the one of this symbol first
        await button.evaluate((element) => (element.closest('details').open = true))
        await button.click()
    }
    /** the drawn element (circuit letter or symbol) with this id in the schema */
    drawn(id) {
        return this.page.locator(`svg.sheet [data-nid="${id}"]`).first()
    }
    /** screen position of a point in the coordinates (mm, 297 x 210) of the first drawing sheet */
    async sheetPoint(x, y, sheet = 'svg.sheet') {
        const loc = this.page.locator(sheet).first()
        await loc.scrollIntoViewIfNeeded()
        return loc.evaluate(
            (svg, [px, py]) => {
                const pt = svg.createSVGPoint()
                pt.x = px
                pt.y = py
                const r = pt.matrixTransform(svg.getScreenCTM())
                return {x: r.x, y: r.y}
            },
            [x, y],
        )
    }
    /** click in a small svg (e.g. the 24 x 24 drawing board of the Components tab) */
    async clickSvg(selector, x, y) {
        const p = await this.sheetPoint(x, y, selector)
        await this.page.mouse.click(p.x, p.y)
    }
    async clickSheet(x, y, opts = {}) {
        const p = await this.sheetPoint(x, y)
        await this.page.mouse.click(p.x, p.y, opts)
    }
    async moveSheet(x, y) {
        const p = await this.sheetPoint(x, y)
        await this.page.mouse.move(p.x, p.y)
    }
    async dragSheet(from, to) {
        const a = await this.sheetPoint(...from),
            b = await this.sheetPoint(...to)
        await this.page.mouse.move(a.x, a.y)
        await this.page.mouse.down()
        await this.page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, {steps: 4})
        await this.page.mouse.move(b.x, b.y, {steps: 4})
        await this.page.mouse.up()
    }
}