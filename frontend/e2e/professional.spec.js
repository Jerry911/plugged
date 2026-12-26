// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The professional features: switched on the account; a client from the register, the client signing the offerte on the tablet or at
// home through a link, and the invoice from the offerte after the installation, issued with its number and downloaded for Peppol.
import {readFileSync} from 'node:fs'
import {test, expect, t} from './fixtures.js'

const node = (id, type, children = [], extra = {}) => ({id, type, label: '', info: '', children, ...extra})
const project = () => ({
    name: 'Professioneel e2e',
    footer: {schaal: '1:50', eigenaar: 'Testa Voorbeeldenaar', straat: 'Kerkstraat', nr: '1', postcode: '9000', gemeente: 'Gent'},
    een: [
        {
            id: 'e1',
            name: 'Blad 1',
            tree: [
                node('bord', 'bord', [
                    node('A', 'kring', [node('s1', 'stopcontact_pekid', [], {label: 'Keuken 1'})], {
                        label: 'A',
                        p: {polen: '2', amp: '20', curve: 'B', kabel: 'XVB 3G2,5', bescherming: 'automatisch', lengte: '12'},
                    }),
                ]),
            ],
        },
    ],
    sit: [{id: 'p1', name: 'Plan 1', walls: [], items: []}],
})

/** A price list with a price for the socket, an hourly rate and the company (Account › Prijzen). */
const priceList = async (page, app) => {
    await app.tab('account')
    await page.locator('#account-tab-prices').click()
    await page.locator('#pricing-new').click()
    await page.locator('#article-socket input.price').fill('4,50')
    await page.locator('#pricing-tab-labour').click()
    await page.locator('#pricing-hourly').fill('50')
    await page.locator('#pricing-tab-company').click()
    await page.locator('#company-name').fill('Elektro Voorbeeld')
    await page.locator('#company-vat').fill('BE0123456749')
    await page.locator('#company-city').fill('9000 Gent')
    await page.locator('#company-iban').fill('BE68539007547034')
    await page.locator('#pricing-save').click()
    await expect(page.locator('#pricing-status')).toHaveText(t('pricing.saved'))
}

/** Draws a signature on a canvas. */
const draw = async (page, selector) => {
    // the mouse only reaches what is on the screen: on the page of the link the pad can be below the fold
    await page.locator(selector).scrollIntoViewIfNeeded()
    const box = await page.locator(selector).boundingBox()
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.6)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.3, {steps: 4})
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.7, {steps: 4})
    await page.mouse.up()
}

test('the professional features are switched on the account: off, no offerte or factuur', async ({page, app, backend}) => {
    await app.open(backend, project())
    await app.tab('account')
    await expect(page.locator('#account-professional-on')).toBeChecked()
    await page.locator('#account-professional-on').uncheck()
    await expect(page.locator('#account-tab-prices')).toHaveCount(0)
    await app.project()
    await expect(page.locator('#btn-quote')).toHaveCount(0)
    await expect(page.locator('#btn-invoice')).toHaveCount(0)
    await app.project()
    await page.locator('#account-professional-on').check()
    await expect(page.locator('#account-tab-customers')).toBeVisible()
    await app.project()
    await expect(page.locator('#btn-invoice')).toBeVisible()
})

test('a client from the register signs the offerte on the tablet; the invoice follows the installation and goes out for Peppol', async ({page, app, backend}) => {
    await app.open(backend, project())
    await priceList(page, app)
    // the client
    await page.locator('#account-tab-customers').click()
    await page.locator('#customers-new').click()
    await page.locator('#customer-name').fill('Klant BV')
    await page.locator('#customer-street').fill('Markt 1')
    await page.locator('#customer-postcode').fill('8000')
    await page.locator('#customer-city').fill('Brugge')
    await page.locator('#customer-vat').fill('BE 0123.456.749')
    await page.locator('#customer-email').fill('klant@example.be')
    await expect(page.locator('#customer-peppol')).toContainText('0208:0123456749')
    await page.locator('#customer-save').click()
    await expect(page.locator('#customers-list')).toContainText('Klant BV')

    // the offerte, for that client, signed on the spot
    await app.project()
    await page.locator('#btn-quote').click()
    await page.locator('#quote-customer').selectOption({label: 'Klant BV'})
    await expect(page.locator('#quote-client-address')).toHaveValue('Markt 1, 8000 Brugge')
    await page.locator('#quote-sign-here').click()
    await expect(page.locator('#signature-name')).toHaveValue('Klant BV')
    await draw(page, '#signature-pad')
    await page.locator('#signature-agree').check()
    await page.locator('#signature-submit').click()
    await expect(page.locator('#quote-signed')).toContainText('Klant BV')
    const signed = page.waitForEvent('download')
    await page.locator('#quote-pdf').click()
    expect((await signed).suggestedFilename()).toMatch(/\.pdf$/)

    // after the installation: the invoice from the offerte, with an extra line
    await page.locator('#quote-invoice').click()
    await page.locator('#invoice-from-quote').click()
    await expect(page.locator('#invoice-client')).toHaveValue('Klant BV')
    await page.locator('#invoice-add-line').click()
    const last = page.locator('#invoice-lines tbody tr').last()
    await last.locator('input.text').fill('Extra kabelgoot')
    await last.locator('input.invoice-qty').fill('2')
    await last.locator('input.invoice-price').fill('15')
    await expect(page.locator('#invoice-compare')).toContainText('+')
    await page.locator('#invoice-issue').click()
    await expect(page.locator('#invoice-message')).toContainText(/F\d{4}-\d{4}/)
    await expect(page.locator('#invoice-issued tbody tr')).toHaveCount(1)
    const peppol = page.waitForEvent('download')
    await page.locator('#invoice-issued .invoice-peppol').click()
    const file = await peppol
    expect(file.suggestedFilename()).toMatch(/peppol\.xml$/)
    const xml = readFileSync(await file.path(), 'utf8')
    expect(xml).toContain('<cbc:EndpointID schemeID="0208">0123456749</cbc:EndpointID>')
    expect(xml).toContain('Extra kabelgoot')
    await expect(page.locator('#invoice-issued-message')).toHaveText(t('invoice.peppolDone'))
    // paid
    await page.locator('#invoice-issued .invoice-paid').click()
    await expect(page.locator('#invoice-issued .invoice-paid')).toBeChecked()
    // the draft is gone from the project, the offerte keeps its signature
    await page.locator('#invoice-close').click()
    const stored = await app.save(backend)
    expect(stored.invoice).toBeNull()
    expect(stored.quote.signature).toMatchObject({name: 'Klant BV', via: 'device'})
})

test('the offerte signed at home through a link', async ({page, context, app, backend}) => {
    await app.open(backend, project())
    await priceList(page, app)
    await app.project()
    await page.locator('#btn-quote').click()
    await page.locator('#quote-sign-link').click()
    const url = await page.locator('#quote-link-url').inputValue()
    expect(url).toMatch(/\/\?sign=[\w-]+$/)
    // the client opens the link
    const client = await context.newPage()
    await backend.install(client)
    await client.goto(url)
    await expect(client.locator('#sign-lines')).toContainText(t('pricing.standard.socket'))
    await expect(client.locator('#sign-name')).toHaveValue('Testa Voorbeeldenaar')
    await draw(client, '#sign-pad')
    await client.locator('#sign-agree').check()
    await client.locator('#sign-submit').click()
    await expect(client.locator('#sign-done')).toContainText('Testa Voorbeeldenaar')
    await client.close()
    // the next time the offerte is opened, the signature is there
    await page.locator('#quote-close').click()
    await app.project()
    await page.locator('#btn-quote').click()
    await expect(page.locator('#quote-signed')).toContainText(t('signing.viaLink'))
})
