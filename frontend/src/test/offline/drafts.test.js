// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The unsaved work kept on this device, and finding what was left behind.
import {announceWindow, dropDraft, dropDraftKey, keepDraft, leftDrafts, resetDrafts} from '../../offline/drafts.js'

beforeEach(() => resetDrafts())
afterEach(() => vi.useRealTimers())

const work = (id, v, extra = {}) => ({userId: 2, id, localId: 'l' + id, version: '"1"', own: true, name: 'P', document: {v}, ...extra})

test('one draft per project and window, the newest first; not those of another user', async () => {
    await keepDraft(work(5, 1), 'closed')
    await keepDraft(work(5, 2), 'closed')
    await new Promise((resolve) => setTimeout(resolve, 2))
    await keepDraft(work(null, 3), 'closed')
    await keepDraft(work(5, 4, {userId: 3}), 'closed')
    expect((await leftDrafts(2)).map((draft) => [draft.id, draft.document.v])).toEqual([[null, 3], [5, 2]])
})

test('the draft of this window is not left behind; it goes when the project is saved', async () => {
    await keepDraft(work(5, 1))
    expect(await leftDrafts(2)).toEqual([])
    await dropDraft({userId: 2, id: 5})
    const [left] = [await keepDraft(work(6, 1), 'closed'), ...(await leftDrafts(2))].filter(Boolean)
    await dropDraftKey(left.key)
    expect(await leftDrafts(2)).toEqual([])
})

test('somebody is still working in another window: its draft is left alone', async () => {
    await keepDraft(work(5, 1), 'open')
    await keepDraft(work(6, 2), 'closed')
    const stop = announceWindow('open')
    expect((await leftDrafts(2)).map((draft) => draft.id)).toEqual([6])
    stop()
    expect((await leftDrafts(2)).map((draft) => draft.id).sort()).toEqual([5, 6])
})

test('a draft of more than 30 days old goes', async () => {
    vi.useFakeTimers({toFake: ['Date'], now: new Date('2026-01-01')})
    await keepDraft(work(5, 1), 'closed')
    vi.setSystemTime(new Date('2026-02-02'))
    expect(await leftDrafts(2)).toEqual([])
    vi.setSystemTime(new Date('2026-01-02'))
    expect(await leftDrafts(2)).toEqual([])
})
