// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Sends the saves kept on this device (offline/offlineStore.js) to the server, once there is a connection again, oldest first.
// - a project on the server: saved on top of the version it was based on. When somebody else saved it in between, both are put together
//   (model/merge.js). When they changed the same thing differently nothing is overwritten: the work of this device becomes a new project (a
//   copy, "<name> (offline <date>)") and the user is told. The same when the project is gone.
//   When the server turns out to have exactly this work already (only its answer got lost), there is nothing to copy;
// - a project that was never on the server: created.
// It stops at the first entry that cannot reach the server (still offline). An entry that the server refuses for another reason (signed out, too
// large) stays, and the others still get their turn. Every outcome goes to `report`: {entry, outcome: 'saved' | 'merged' | 'created' | 'copied' | 'refused', id, version, project}
// (version and project: what the server has now).
// An entry waits for a save of the same project from the editor (inTurn), and is not sent any more when that one replaced it.
import {newProject} from '../app/projectDocument.js'
import {isSound, mergeProjects, same} from '../model/merge.js'
import {acceptVersion, createProject, fetchStored, inTurn, knownVersion, sendProject} from '../api/projectApi.js'
import {createdSave, isOffline, pendingSaves, sentSave} from './offlineStore.js'

let running = null

/** The key of the turns of a project that was never on the server: the editor creates it, or a save that waited here (App.jsx, save). */
export const newProjectTurn = (localId) => 'new-' + localId

/** The name of the copy that keeps the work of this device when the project changed on the server in the meantime. */
export const offlineCopyName = (name, translate, locale) => translate('offline.copyName', {name: name || translate('offline.unnamed'), date: new Date().toLocaleString(locale)})

// A student in educational mode cannot create a project with content (App.jsx, store): it is created empty, then his work is saved in it.
// Resolves to the number, or null.
const createWith = async (document, restricted) => {
    if (!restricted) return createProject(document, {offlineError: true})
    const id = await createProject({...newProject(), name: document.name, footer: document.footer}, {offlineError: true})
    return id != null && (await sendProject(id, document)) ? id : null
}

// sends the entry with this key; true when it needs no more attention, false when the server refused it
const sendEntry = async (userId, key, {report, translate, locale, restricted}) => {
    // as it is now: the editor may have saved the project, or kept a newer save, since the list was read
    const entry = (await pendingSaves(userId)).find((waiting) => waiting.key === key)
    if (!entry) return true
    if (entry.id == null) {
        const id = await createWith(entry.document, restricted)
        if (id == null) return false
        await createdSave(entry, id, knownVersion(id))
        report({entry, outcome: 'created', id, version: knownVersion(id)})
        return true
    }
    let status = null
    const stored = await sendProject(entry.id, entry.document, {version: entry.version, onConflict: () => (status = 409), onRefused: (refused) => (status = refused)})
    if (stored) {
        await sentSave(entry, knownVersion(entry.id))
        report({entry, outcome: 'saved', id: entry.id, version: knownVersion(entry.id)})
        return true
    }
    if (status !== 409 && status !== 404) return false
    const onServer = status === 409 ? await fetchStored(entry.id) : null
    if (onServer && JSON.stringify(onServer.document) === JSON.stringify(entry.document)) {
        acceptVersion(entry.id, onServer.etag)
        await sentSave(entry, onServer.etag)
        report({entry, outcome: 'saved', id: entry.id, version: onServer.etag})
        return true
    }
    if (onServer && entry.base) {
        const {project, conflicts} = mergeProjects(entry.base, entry.document, onServer.document)
        if (!conflicts.length && isSound(project, entry.document, onServer.document)) {
            let version = onServer.etag
            // The editor does not show this version yet: it is not a known one (projectApi.js), so its next save asks for it first. Nothing is
            // sent when the server has everything of this device already
            if (!same(project, onServer.document) && !(await sendProject(entry.id, project, {version: onServer.etag, onVersion: (etag) => (version = etag)}))) return false
            await sentSave(entry, null)
            report({entry, outcome: 'merged', id: entry.id, version, project})
            return true
        }
    }
    const name = offlineCopyName(entry.name || entry.document?.name, translate, locale),
        copy = {...entry.document, name},
        id = await createWith(copy, restricted)
    if (id == null) return false
    await createdSave(entry, id, knownVersion(id), copy)
    report({entry, outcome: 'copied', id, name, version: knownVersion(id)})
    return true
}

/** Sends what is kept for `userId`; resolves to the number of entries that are still waiting. One run at a time. */
export const syncPending = (userId, {report = () => {}, translate = (key) => key, locale, restricted = false} = {}) => {
    running ||= (async () => {
        try {
            let refused = null
            for (const entry of await pendingSaves(userId)) {
                try {
                    const send = () => sendEntry(userId, entry.key, {report, translate, locale, restricted})
                    if (!(await inTurn(entry.id ?? newProjectTurn(entry.localId), send))) refused ||= entry
                } catch (error) {
                    if (isOffline(error)) break
                    refused ||= entry
                }
            }
            if (refused) report({entry: refused, outcome: 'refused'})
            return (await pendingSaves(userId)).length
        } finally {
            running = null
        }
    })()
    return running
}
