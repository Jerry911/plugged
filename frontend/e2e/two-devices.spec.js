// SPDX-License-Identifier: AGPL-3.0-only
// Two devices on the same project, against the real server (the versions of the projects are its work): whatever the order of saving, losing the
// connection and coming back, the work of both is there in the end, and then it is quiet.
import {test, expect, t, REAL, tourKey} from './fixtures.js'
import {withCircuit} from './data.js'

test.skip(!REAL, 'the fake backend knows no versions')

/** A second browser of the same user on the same project, with its own connection. */
const secondDevice = async (page, browser, baseURL, userId) => {
    const context = await browser.newContext({baseURL, locale: 'nl-BE', viewport: page.viewportSize(), storageState: await page.context().storageState()})
    await context.addInitScript((key) => localStorage.setItem(key, JSON.stringify({v: 99, how: 'e2e'})), tourKey(userId))
    return context.newPage()
}
const open = async (page) => {
    await page.goto('/')
    await expect(page.locator('#page-overview')).toBeVisible()
    await page.locator('#tab-een').click()
}
const names = (page) => page.locator('#eds-pagebar [id^="eds-page-"]').filter({hasNotText: /^$/}).evaluateAll((tabs) => tabs.filter((tab) => /^eds-page-\d+$/.test(tab.id)).map((tab) => tab.textContent))
const rename = async (page, number, name) => {
    await page.locator('#eds-page-' + number).dblclick()
    await page.locator('#eds-page-name').fill(name)
    await page.locator('#eds-page-name').press('Enter')
}
const addPage = async (page, name) => {
    await page.locator('#eds-page-add').click()
    await rename(page, (await names(page)).length, name)
}
const save = (page) => page.keyboard.press('Alt+s')
const status = (page) => page.locator('#status-message')

test('both save something else: both have everything, and each sees the work of the other', async ({page, app, backend, browser, baseURL}) => {
    await app.open(backend, withCircuit())
    const other = await secondDevice(page, browser, baseURL, backend.userId)
    await open(other)
    await addPage(page, 'Van hier')
    await rename(other, 1, 'Van daar')
    await save(other)
    await expect(status(other)).toHaveText(t('app.saved'))
    // the version this device started from is an older one by now: both are put together, and saved
    await save(page)
    await expect.poll(async () => (await backend.saved(1)).een.map((sheet) => sheet.name)).toEqual(['Van daar', 'Van hier'])
    await expect.poll(() => names(page)).toEqual(['Van daar', 'Van hier'])
    // the other one follows with its next heartbeat
    await expect.poll(() => names(other), {timeout: 15_000}).toEqual(['Van daar', 'Van hier'])
    await other.context().close()
})

test('both rename the same page: a question, and the answer is what everybody gets', async ({page, app, backend, browser, baseURL}) => {
    await app.open(backend, withCircuit())
    const other = await secondDevice(page, browser, baseURL, backend.userId)
    await open(other)
    await rename(page, 1, 'Van hier')
    await rename(other, 1, 'Van daar')
    await save(other)
    await expect(status(other)).toHaveText(t('app.saved'))
    await save(page)
    await expect(page.locator('#merge-dialog')).toBeVisible()
    expect((await backend.saved(1)).een[0].name).toBe('Van daar')
    await page.locator('#merge-dialog [data-side="mine"]').click()
    await page.locator('#merge-done').click()
    await expect.poll(async () => (await backend.saved(1)).een[0].name).toBe('Van hier')
    await expect.poll(() => names(other), {timeout: 15_000}).toEqual(['Van hier'])
    await other.context().close()
})

// more days: E2E_DAYS=11,12,13; days with pauses long enough for the automatic save (20 s): E2E_LONG=1
for (const day of (process.env.E2E_DAYS || '11').split(',').map(Number)) test(`a random day (${day}) of work on two devices, with a connection that comes and goes: nothing is lost, and then it is quiet`, async ({page, app, backend, browser, baseURL}) => {
    test.setTimeout(process.env.E2E_LONG ? 420_000 : 180_000)
    await app.open(backend, withCircuit())
    const other = await secondDevice(page, browser, baseURL, backend.userId),
        devices = [page, other],
        online = [true, true],
        written = []
    await open(other)
    // (the same number is the same day)
    // (mulberry32: a simpler generator gave each device only half of the actions, and never a pause)
    let state = day * 7919
    const random = (n) => {
        state = (state + 0x6d2b79f5) | 0
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
        return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296) * n)
    }
    const did = {}
    const connect = async (which, on) => {
        online[which] = on
        await devices[which].context().setOffline(!on)
    }
    const act = async (which, step) => {
        const device = devices[which],
            action = random(12)
        did['ab'[which] + action] = (did['ab'[which] + action] || 0) + 1
        if (action < 4) {
            const name = 'ab'[which] + step
            await addPage(device, name)
            written.push(name)
        } else if (action < 8) await save(device)
        else if (action < 11) {
            await connect(which, !online[which])
            // whoever comes back online and saves at once meets what waited, the heartbeat and the other one all together
            if (online[which] && random(2)) await save(device)
        } else if (process.env.E2E_LONG && random(2)) {
            did.pause = (did.pause || 0) + 1
            await device.waitForTimeout(21_000)
        } else if (online[which] && !(await device.locator('#bar-save.dirty').count())) {
            // closed and opened again
            await device.waitForTimeout(300)
            await open(device)
        }
    }
    for (let step = 0; step < 30; step++) {
        // one of them, or both at the same moment
        if (random(2)) await Promise.all([act(0, step), act(1, step)])
        else await act(random(2), step)
        await page.waitForTimeout(random(500))
    }
    console.log('DAY ' + day + ' ' + JSON.stringify(did))
    await Promise.all([0, 1].map((which) => connect(which, true)))
    await Promise.all(devices.map(save))
    const everything = ['Hoofd', ...written].sort()
    await expect.poll(async () => (await backend.saved(1)).een.map((sheet) => sheet.name).sort(), {timeout: 60_000}).toEqual(everything)
    for (const device of devices) await expect.poll(async () => (await names(device)).sort(), {timeout: 40_000}).toEqual(everything)
    // no copies were made, and the two do not keep each other busy
    expect(await (await backend.request.get('/api/projects')).json()).toHaveLength(1)
    const saves = []
    for (const device of devices) device.on('request', (request) => request.method() === 'PUT' && request.url().includes('/api/projects/') && saves.push(request.url()))
    await page.waitForTimeout(32_000)
    expect(saves.length).toBeLessThanOrEqual(1)
    // still everything: an automatic save, half a minute later, once wiped what had just been put together
    expect((await backend.saved(1)).een.map((sheet) => sheet.name).sort()).toEqual(everything)
    for (const device of devices) expect((await names(device)).sort()).toEqual(everything)
    await other.context().close()
})
