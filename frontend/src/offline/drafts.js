// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The unsaved work of the open project, kept on this device while the user draws (hooks/useDraft.js), so closing the tab, a crash or a flat
// battery costs a few seconds of drawing at most. It is no save: nothing here is sent by itself. A draft goes when its project is saved or
// when the user agrees to lose his changes; one that is left behind is put back when he opens the project again (App.jsx).
// A draft: {key, window, userId, id (null: never on the server), localId, version (the ETag it is based on), own, name, document, savedAt}.
// A database of its own and not a store next to the waiting saves (offlineStore.js): adding a store waits until every tab with the older
// version is closed. Without IndexedDB the drafts live in memory, which only helps the unit tests.
import {WINDOW_ID} from '../api/projectApi.js'

const DATABASE = 'plugged-drafts',
    STORE = 'drafts',
    CHANNEL = 'plugged-windows',
    // how long another window gets to say that it is still open
    ANSWER_TIME = 300,
    MAX_AGE = 30 * 24 * 60 * 60 * 1000

let memory = new Map(),
    opening = null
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
// one request on the store; resolves when it is really written (never rejects: a draft that cannot be kept must not stop the drawing)
const run = async (mode, work, inMemory) => {
    const db = await database()
    if (!db) return inMemory()
    return new Promise((resolve) => {
        try {
            const transaction = db.transaction(STORE, mode),
                request = work(transaction.objectStore(STORE))
            transaction.oncomplete = () => resolve(request.result)
            transaction.onerror = transaction.onabort = () => resolve(undefined)
            // right away: the page may be closing
            transaction.commit?.()
        } catch {
            resolve(undefined)
        }
    })
}

const keyOf = ({userId, id, localId}, windowId = WINDOW_ID) => userId + ':' + (id != null ? id : 'new-' + localId) + ':' + windowId

/** Keeps the unsaved work of this window: {userId, id, localId, version, own, name, document}; it replaces the earlier draft of that project. */
export const keepDraft = (work, windowId = WINDOW_ID) => {
    const draft = {...work, key: keyOf(work, windowId), window: windowId, savedAt: Date.now()}
    return run('readwrite', (store) => store.put(draft), () => void memory.set(draft.key, draft))
}
/** The draft of this window for the project {userId, id, localId} goes: saved, or the user let go of it. */
export const dropDraft = (project) => dropDraftKey(keyOf(project))
/** Forgets the draft with this key (of another window: its work was taken over). */
export const dropDraftKey = (key) => run('readwrite', (store) => store.delete(key), () => void memory.delete(key))

/** This window answers other ones that ask whether it is still open. Returns the function that stops it. */
export const announceWindow = (windowId = WINDOW_ID) => {
    if (typeof BroadcastChannel !== 'function') return () => {}
    const channel = new BroadcastChannel(CHANNEL)
    channel.onmessage = ({data}) => data?.ask === windowId && channel.postMessage({open: windowId})
    return () => channel.close()
}
// which of these windows are still open
const openWindows = (windowIds) =>
    new Promise((resolve) => {
        const open = new Set()
        if (!windowIds.length || typeof BroadcastChannel !== 'function') return resolve(open)
        const channel = new BroadcastChannel(CHANNEL)
        channel.onmessage = ({data}) => data?.open && open.add(data.open)
        windowIds.forEach((ask) => channel.postMessage({ask}))
        setTimeout(() => {
            channel.close()
            resolve(open)
        }, ANSWER_TIME)
    })

/**
 * The drafts of this user that were left behind, newest first: not those of a window that is still open (somebody is working in it), nor those
 * of more than 30 days old, which go.
 */
export const leftDrafts = async (userId, windowId = WINDOW_ID) => {
    const all = (await run('readonly', (store) => store.getAll(), () => [...memory.values()])) || [],
        oldest = Date.now() - MAX_AGE
    await Promise.all(all.filter((draft) => draft.savedAt < oldest).map((draft) => dropDraftKey(draft.key)))
    const mine = all.filter((draft) => draft.userId === userId && draft.savedAt >= oldest && draft.window !== windowId),
        open = await openWindows([...new Set(mine.map((draft) => draft.window))])
    return mine.filter((draft) => !open.has(draft.window)).sort((a, b) => b.savedAt - a.savedAt)
}

/** Unit tests: start without drafts. */
export const resetDrafts = () => {
    memory = new Map()
}
