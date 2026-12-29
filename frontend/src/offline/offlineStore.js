// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Working without a connection (the PWA, see offline/sw.js): a save that cannot reach the server is kept on this device (IndexedDB) and
// sent later (offline/sync.js). One entry per project, user and editing session (localId): a newer save replaces the older one, but keeps the
// version of the server it was based on, so the server can still tell whether somebody else saved in between.
// An entry: {key, userId, id (null: a project that was never on the server), localId, version (the ETag it is based on), base (the project as
// it was in that version, to put this work together with that of somebody else), name, document, savedAt}. Without IndexedDB (an old browser, the unit tests) the entries live in memory for as long as the page is open.

const DATABASE = 'plugged-offline',
    STORE = 'pending',
    API_CACHE = 'plugged-api'

let memory = new Map()
let opening = null
const database = () => {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null)
    opening ||= new Promise((resolve) => {
        try {
            const request = indexedDB.open(DATABASE, 1)
            request.onupgradeneeded = () => request.result.createObjectStore(STORE, {keyPath: 'key'})
            request.onsuccess = () => resolve(request.result)
            request.onerror = () => resolve(null)
        } catch {
            resolve(null)
        }
    })
    return opening
}

const transaction = async (mode, work) => {
    const db = await database()
    if (!db) return work(null)
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode),
            store = tx.objectStore(STORE)
        let result
        Promise.resolve(work(store)).then((value) => (result = value), reject)
        tx.oncomplete = () => resolve(result)
        tx.onerror = () => reject(tx.error)
    })
}
const asPromise = (request) =>
    new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
    })

const read = (store, key) => (store ? asPromise(store.get(key)) : Promise.resolve(memory.get(key)))
const write = (store, entry) => (store ? asPromise(store.put(entry)) : Promise.resolve(memory.set(entry.key, entry)))
const remove = (store, key) => (store ? asPromise(store.delete(key)) : Promise.resolve(memory.delete(key)))
const all = (store) => (store ? asPromise(store.getAll()) : Promise.resolve([...memory.values()]))

/**
 * The key of an entry: per user, the number of the project (none when it was never stored) and the session it was edited in. Two windows that
 * each keep a save of the same project do not replace each other's: both are sent, and put together.
 */
export const pendingKey = (userId, id, localId) => userId + ':' + (id != null ? id + (localId ? ':' + localId : '') : 'new-' + localId)

/** A new local id for a project that was never on the server. */
export const newLocalId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

// an entry of before the sessions were in the key, of this same session
const oldEntry = async (store, {userId, id, localId}) => {
    if (id == null || !localId) return null
    const entry = await read(store, pendingKey(userId, id))
    return entry?.localId === localId ? entry : null
}

/**
 * Keeps a save on this device: {userId, id, localId, version, base, name, document}. An entry that is already there for this project keeps its
 * version and base (the ones the first unsent change was based on). Resolves to the stored entry.
 */
export const keepSave = (save) =>
    transaction('readwrite', async (store) => {
        const key = pendingKey(save.userId, save.id, save.localId),
            old = await oldEntry(store, save),
            earlier = (await read(store, key)) || old,
            entry = {...save, key, version: earlier ? earlier.version : save.version, base: earlier ? earlier.base : save.base, savedAt: Date.now()}
        await write(store, entry)
        if (old) await remove(store, old.key)
        return entry
    })

/** The entries of this user, oldest first. */
export const pendingSaves = async (userId) => ((await transaction('readonly', all)) || []).filter((entry) => entry.userId === userId).sort((a, b) => a.savedAt - b.savedAt)

/**
 * The entry was sent (the server answered with `version`): it goes, unless a newer save replaced it in the meantime; that one is now based
 * on the version just stored. `version` null: what is on the server holds more than this entry (it was put together with the work of somebody
 * else). The newer save knows nothing of that: it keeps its version, so it is put together with it as well when its turn comes.
 */
export const sentSave = (entry, version) =>
    transaction('readwrite', async (store) => {
        const current = await read(store, entry.key)
        if (!current) return
        if (current.savedAt === entry.savedAt) await remove(store, entry.key)
        else await write(store, {...current, ...(version == null ? {} : {version}), base: entry.document})
    })

/**
 * What this entry holds became project `id` on the server (a project that was never stored, or a copy): the entry goes, or moves to that number when
 * a newer save came in meanwhile. document: how it is on the server.
 */
export const createdSave = (entry, id, version, document = entry.document) =>
    transaction('readwrite', async (store) => {
        const current = await read(store, entry.key)
        if (!current) return
        await remove(store, entry.key)
        if (current.savedAt !== entry.savedAt) {
            const moved = {...current, id, version, base: document, key: pendingKey(current.userId, id, current.localId)}
            await write(store, moved)
        }
    })

/** Forgets an entry (whatever its state). */
export const dropSave = (entry) => transaction('readwrite', (store) => remove(store, entry.key))
/** Forgets the save of session `localId` of a project: it is on the server now, in a newer save. */
export const dropSession = (session) =>
    transaction('readwrite', async (store) => {
        const old = await oldEntry(store, session)
        await remove(store, pendingKey(session.userId, session.id, session.localId))
        if (old) await remove(store, old.key)
    })

/** A failed fetch() because there is no connection (not an answer of the server). */
export const isOffline = (error) => error instanceof TypeError || error?.name === 'TypeError' || error?.name === 'AbortError'

/** Signing out: the copies of the API answers the service worker kept go (another person may use this browser next). */
export const clearOfflineCopies = async () => {
    try {
        if (typeof caches !== 'undefined') await caches.delete(API_CACHE)
    } catch {
        // no cache storage: nothing kept
    }
}

/** Unit tests: start without entries. */
export const resetOfflineStore = () => {
    memory = new Map()
}
