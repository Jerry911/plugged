// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Keeps the unsaved work of the open project on this device (offline/drafts.js): shortly after a change, and while the user goes on drawing at
// least every DRAFT_MAX_WAIT; right away when the page is hidden or closed.
import {useCallback, useEffect, useRef} from 'react'
import {announceWindow, dropDraft, keepDraft} from '../offline/drafts.js'

export const DRAFT_IDLE = 2_000
export const DRAFT_MAX_WAIT = 10_000

/**
 * changed: a value that changes with every edit (the project); isDirty(): whether there is unsaved work; describe(): the open project as
 * {userId, id, localId, version, own, name, document}. Returns {refresh(), drop()}: refresh brings the draft in line with the project as it is
 * now (after a save: gone, or based on the new version; also when it got another number), drop forgets it: the user leaves the project.
 */
export function useDraft({changed, isDirty, describe}) {
    const latest = useRef({})
    latest.current = {isDirty, describe}
    // kept: the project the draft on this device is of ({userId, id, localId}), null without one
    const state = useRef({timer: null, waitingSince: null, kept: null})
    const refresh = useCallback(() => {
        const current = state.current,
            before = current.kept,
            work = latest.current.isDirty() ? latest.current.describe() : null
        clearTimeout(current.timer)
        Object.assign(current, {timer: null, waitingSince: null, kept: work && {userId: work.userId, id: work.id, localId: work.localId}})
        const moved = before && !(work && work.id === before.id && work.localId === before.localId)
        return Promise.all([work && keepDraft(work), moved && dropDraft(before)])
    }, [])
    const drop = useCallback(() => {
        const {timer, kept} = state.current
        clearTimeout(timer)
        Object.assign(state.current, {timer: null, waitingSince: null, kept: null})
        return kept ? dropDraft(kept) : Promise.resolve()
    }, [])
    useEffect(() => {
        const current = state.current,
            now = Date.now()
        current.waitingSince ??= now
        clearTimeout(current.timer)
        current.timer = setTimeout(refresh, Math.max(0, Math.min(DRAFT_IDLE, current.waitingSince + DRAFT_MAX_WAIT - now)))
    }, [changed, refresh])
    useEffect(() => {
        const onVisibility = () => document.visibilityState === 'hidden' && refresh(),
            stopAnnouncing = announceWindow()
        document.addEventListener('visibilitychange', onVisibility)
        addEventListener('pagehide', refresh)
        return () => {
            document.removeEventListener('visibilitychange', onVisibility)
            removeEventListener('pagehide', refresh)
            clearTimeout(state.current.timer)
            stopAnnouncing()
        }
    }, [refresh])
    return {refresh, drop}
}
