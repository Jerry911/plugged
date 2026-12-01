// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The professional features: the switch on the account, clients, the client signing the offerte (here and through a link), the invoice
// from the offerte, and the page of the signing link.
import {act, fireEvent, render, waitFor} from '@testing-library/react'
import AccountPage from '../../../features/account/AccountPage.jsx'
import CustomersPanel from '../../../features/business/CustomersPanel.jsx'
import QuoteDialog, {newQuoteDetails} from '../../../features/quote/QuoteDialog.jsx'
import InvoiceDialog from '../../../features/invoice/InvoiceDialog.jsx'
import SignPage from '../../../features/quote/SignPage.jsx'
import {mailtoUrl} from '../../../features/business/sendByMail.js'
import {newPriceList} from '../../../model/pricing.js'
import {quoteOf} from '../../../model/quote.js'
import {t} from '../../../i18n/translate.js'
import {byId, getById} from '../../utils.jsx'

vi.mock('jspdf', () => ({
    jsPDF: class {
        text() {}
        setFont() {}
        setFontSize() {}
        setFillColor() {}
        rect() {}
        line() {}
        addPage() {}
        setPage() {}
        addImage() {}
        getNumberOfPages() {
            return 1
        }
        splitTextToSize(text) {
            return [text]
        }
        output() {
            return new ArrayBuffer(8)
        }
    },
}))

const json = (body, status = 200) => ({ok: status < 400, status, json: async () => body})
const PROJECT = {
    name: 'Kerkstraat',
    footer: {eigenaar: 'Testa Voorbeeldenaar', straat: 'Kerkstraat', nr: '1', postcode: '9000', gemeente: 'Gent'},
    een: [{id: 'e1', name: 'B', tree: [{id: 'k', type: 'kring', label: 'A', children: [{id: 's', type: 'stopcontact_pekid', children: []}], p: {polen: '2', amp: '20', curve: 'B', bescherming: 'automatisch'}}]}],
    sit: [{id: 'p', name: 'Plan', walls: [], items: []}],
}
const LIST = (() => {
    const list = newPriceList()
    list.articles = list.articles.map((article) => ({...article, price: '2'}))
    list.labour.hourly = 50
    list.company = {name: 'Elektro Voorbeeld', vat: 'BE0123456749', city: '9000 Gent', iban: 'BE68539007547034'}
    return list
})()
const ME = {id: 2, name: 'Test', surname: 'Gebruiker', email: 'test@example.be', admin: false, approved: true}
const PNG = 'data:image/png;base64,AAAA'

beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = () => null
    HTMLCanvasElement.prototype.toDataURL = () => PNG
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
})

/** A backend with a price list and whatever `extra(url, options)` answers. */
const backend = (extra = () => null) => {
    const calls = []
    global.fetch = vi.fn(async (url, options = {}) => {
        calls.push([options.method || 'GET', url, options.body && JSON.parse(options.body)])
        const answer = extra(url, options)
        if (answer) return answer
        if (url === '/api/price-lists') return json([{id: 5, name: 'Mijn prijzen', mine: true, groups: []}])
        if (url === '/api/price-lists/5') return json({id: 5, name: 'Mijn prijzen', mine: true, groups: [], version: 1, document: LIST})
        if (url === '/api/customers') return json([{id: 4, name: 'Klant BV', document: {name: 'Klant BV', street: 'Markt 1', postcode: '8000', city: 'Brugge', vat: 'BE0123456749', email: 'klant@example.be'}}])
        return json([], 200)
    })
    return calls
}

test('the professional features are off for a new account: no prices, clients or invoices until switched on', async () => {
    const calls = backend((url) => (url === '/api/account/professional' ? json({professional: true}) : null))
    const change = vi.fn()
    const {rerender} = render(<AccountPage currentUser={ME} professional={false} onProfessionalChange={change} />)
    await waitFor(() => getById('account-professional'))
    expect(byId('account-tab-prices')).toBeNull()
    expect(byId('account-tab-customers')).toBeNull()
    await act(async () => fireEvent.click(getById('account-professional-on')))
    expect(change).toHaveBeenCalledWith(true)
    expect(calls).toContainEqual(['PUT', '/api/account/professional', {professional: true}])
    rerender(<AccountPage currentUser={ME} professional onProfessionalChange={change} />)
    expect(getById('account-tab-prices')).toBeTruthy()
    fireEvent.click(getById('account-tab-invoices'))
    await waitFor(() => getById('invoices-none'))
    fireEvent.click(getById('account-tab-customers'))
    await waitFor(() => getById('customers-list'))
})

test('a client is added to the register; a wrong Belgian VAT number shows', async () => {
    const calls = backend((url, options) => (url === '/api/customers' && options.method === 'POST' ? json({id: 9, name: 'Nieuw BV', document: JSON.parse(options.body).document}, 201) : null))
    render(<CustomersPanel />)
    await waitFor(() => getById('customers-list'))
    fireEvent.click(getById('customers-new'))
    fireEvent.change(getById('customer-name'), {target: {value: 'Nieuw BV'}})
    fireEvent.change(getById('customer-vat'), {target: {value: 'BE0123456748'}})
    expect(getById('customer-peppol')).toHaveTextContent(t('customers.wrongVat'))
    fireEvent.change(getById('customer-vat'), {target: {value: 'BE 0123.456.749'}})
    expect(getById('customer-peppol')).toHaveTextContent('0208:0123456749')
    await act(async () => fireEvent.submit(getById('customer-form')))
    expect(calls.find((call) => call[0] === 'POST')[2].document).toMatchObject({name: 'Nieuw BV', vat: 'BE 0123.456.749', country: 'BE'})
    await waitFor(() => expect(getById('customers-message')).toHaveTextContent(t('customers.saved', {name: 'Nieuw BV'})))
})

const quoteDialog = async (props = {}) => {
    let project = {...PROJECT, quote: {...newQuoteDetails(PROJECT, LIST), number: 'OFF-7', priceList: 5}}
    const changes = vi.fn((quote) => (project = {...project, quote}))
    const view = render(<QuoteDialog project={project} projectId={3} onChange={changes} onClose={() => {}} onManagePrices={() => {}} {...props} />)
    const again = () => view.rerender(<QuoteDialog project={project} projectId={3} onChange={changes} onClose={() => {}} onManagePrices={() => {}} {...props} />)
    await waitFor(() => getById('quote-signing'))
    return {project: () => project, again, changes}
}

test('Offerte: a client from the register, and the client signs on this device', async () => {
    backend()
    const {project, again} = await quoteDialog()
    await waitFor(() => getById('quote-customer'))
    fireEvent.change(getById('quote-customer'), {target: {value: '4'}})
    expect(project().quote).toMatchObject({customerId: 4, client: 'Klant BV', clientAddress: 'Markt 1, 8000 Brugge', clientVat: 'BE0123456749', clientEmail: 'klant@example.be'})
    again()
    fireEvent.click(getById('quote-sign-here'))
    expect(getById('signature-name').value).toBe('Klant BV')
    expect(getById('signature-submit')).toBeDisabled()
    const pad = getById('signature-pad')
    fireEvent.pointerDown(pad, {clientX: 5, clientY: 5})
    fireEvent.pointerMove(pad, {clientX: 50, clientY: 20})
    fireEvent.pointerUp(pad)
    fireEvent.click(getById('signature-agree'))
    fireEvent.submit(getById('signature-submit').closest('form'))
    expect(project().quote.signature).toMatchObject({name: 'Klant BV', image: PNG, version: 1, via: 'device', total: expect.any(Number)})
    again()
    expect(getById('quote-signed')).toHaveTextContent('Klant BV')
    expect(byId('quote-signed-changed')).toBeNull()
    // a new version after signing: it shows the offerte changed
    fireEvent.click(getById('quote-new-version'))
    again()
    expect(getById('quote-signed-changed')).toBeTruthy()
})

test('Offerte: a link to sign at home, and the signature it brings back; not in the desktop program', async () => {
    let signed = false
    const calls = backend((url, options) => {
        if (url === '/api/sign-requests' && options.method === 'POST') return json({id: 11, token: 'tok123', created: '2026-12-01T10:00:00Z'}, 201)
        if (url === '/api/sign-requests?project=3') return json([{id: 11, token: 'tok123', signedAt: signed ? '2026-12-02T09:00:00Z' : null, signerName: signed ? 'Klant BV' : null, signature: signed ? PNG : null}])
        return null
    })
    const {project, again} = await quoteDialog()
    await act(async () => fireEvent.click(getById('quote-sign-link')))
    const post = calls.find((call) => call[1] === '/api/sign-requests')
    expect(post[2]).toMatchObject({projectId: 3, document: {details: {number: 'OFF-7'}, company: {name: 'Elektro Voorbeeld'}, quote: {total: expect.any(Number)}}})
    expect(project().quote.signLink).toMatchObject({id: 11, token: 'tok123', version: 1})
    again()
    expect(getById('quote-link-url').value).toBe(window.location.origin + '/?sign=tok123')
    // the client signed in the meantime: it comes in when the offerte with the link is opened again
    signed = true
    let withLink = {...PROJECT, quote: {...newQuoteDetails(PROJECT, LIST), number: 'OFF-7', priceList: 5, signLink: {id: 11, token: 'tok123', version: 1, total: 10}}}
    const changes = vi.fn((quote) => (withLink = {...withLink, quote}))
    render(<QuoteDialog project={withLink} projectId={3} onChange={changes} onClose={() => {}} onManagePrices={() => {}} />)
    await waitFor(() => expect(withLink.quote.signature).toMatchObject({name: 'Klant BV', via: 'link', version: 1, total: 10}))
    // the desktop program: no link
    document.body.innerHTML = ''
    backend()
    await quoteDialog({desktop: true})
    expect(byId('quote-sign-link')).toBeNull()
    expect(getById('quote-signing')).toHaveTextContent(t('signing.desktop'))
})

test('Factuur: from the offerte, with more hours than planned, issued with the number the server gives', async () => {
    const calls = backend((url, options) => {
        if (url === '/api/invoices' && options.method === 'POST') return json({id: 1, number: 'F2026-0001', ...JSON.parse(options.body)}, 201)
        if (url === '/api/invoices?project=3') return json(calls.some((call) => call[0] === 'POST') ? [{id: 1, kind: 'invoice', number: 'F2026-0001', date: '2026-12-01', total: '10.00', clientName: 'Testa Voorbeeldenaar', paid: null}] : [])
        return null
    })
    const details = {...newQuoteDetails(PROJECT, LIST), number: 'OFF-7', priceList: 5}
    let project = {...PROJECT, quote: details}
    const quote = quoteOf(project, LIST, {margin: details.margin, vat: details.vat, labour: true})
    const changes = vi.fn((invoice) => (project = {...project, invoice}))
    const view = render(<InvoiceDialog project={project} projectId={3} onChange={changes} onClose={() => {}} onManagePrices={() => {}} />)
    const again = () => view.rerender(<InvoiceDialog project={project} projectId={3} onChange={changes} onClose={() => {}} onManagePrices={() => {}} />)
    await waitFor(() => expect(getById('invoice-from-quote')).not.toBeDisabled())
    fireEvent.click(getById('invoice-from-quote'))
    expect(project.invoice).toMatchObject({kind: 'invoice', reference: 'OFF-7', client: 'Testa Voorbeeldenaar'})
    again()
    expect(getById('invoice-total').textContent).toBe(getById('invoice-compare').textContent.match(/· .+? (.+?) \(/)[1])
    // the labour line: one hour more
    const labour = project.invoice.lines.findIndex((line) => line.unit === 'h')
    fireEvent.change(getById('invoice-lines').querySelectorAll('input.invoice-qty')[labour], {target: {value: String(quote.labour.hours + 1)}})
    again()
    expect(getById('invoice-compare').textContent).toContain('+')
    window.confirm = vi.fn(() => true)
    await act(async () => fireEvent.click(getById('invoice-issue')))
    const post = calls.find((call) => call[1] === '/api/invoices' && call[0] === 'POST')[2]
    expect(post).toMatchObject({kind: 'invoice', projectId: 3, clientName: 'Testa Voorbeeldenaar', creditFor: null, document: {reference: 'OFF-7', company: {name: 'Elektro Voorbeeld'}}})
    expect(Number(post.total)).toBeCloseTo(quote.total + 50 * 1.21, 2)
    expect(project.invoice).toBeNull()
    again()
    await waitFor(() => expect(getById('invoice-message')).toHaveTextContent(t('invoice.issued', {number: 'F2026-0001'})))
    await waitFor(() => getById('invoice-issued'))
})

test('the page of the link: the client sees the offerte and signs it once', async () => {
    const quote = quoteOf(PROJECT, LIST, {vat: 21}),
        details = {...newQuoteDetails(PROJECT, LIST), number: 'OFF-7', version: 2}
    let signedAt = null
    const calls = []
    global.fetch = vi.fn(async (url, options = {}) => {
        calls.push([options.method || 'GET', url, options.body && JSON.parse(options.body)])
        if (options.method === 'POST') signedAt = '2026-12-02T09:00:00Z'
        return json({document: {quote, details, company: LIST.company}, created: '', expires: '', signedAt, signerName: signedAt && 'Testa Voorbeeldenaar', signature: signedAt && PNG})
    })
    render(<SignPage token="tok123" />)
    await waitFor(() => getById('sign-lines'))
    expect(getById('sign-page')).toHaveTextContent('OFF-7 v2')
    expect(getById('sign-page')).toHaveTextContent('Elektro Voorbeeld')
    const pad = getById('sign-pad')
    fireEvent.pointerDown(pad, {clientX: 5, clientY: 5})
    fireEvent.pointerUp(pad)
    fireEvent.click(getById('sign-agree'))
    await act(async () => fireEvent.submit(getById('sign-submit').closest('form')))
    expect(calls.find((call) => call[0] === 'POST')).toEqual(['POST', '/api/public/sign/tok123', {name: 'Testa Voorbeeldenaar', signature: PNG}])
    await waitFor(() => getById('sign-done'))
    fireEvent.click(getById('sign-pdf'))
    expect(URL.createObjectURL).toHaveBeenCalled()
})

test('the page of a link that expired or never existed', async () => {
    global.fetch = vi.fn(async () => json({detail: 'gone'}, 410))
    render(<SignPage token="old" />)
    await waitFor(() => expect(getById('sign-failed')).toHaveTextContent(t('signing.expired')))
})

test('mail goes through the mail program of the user, with the address, subject and text', () => {
    expect(mailtoUrl({to: 'klant@example.be', subject: 'Offerte OFF-7', body: 'Beste\nklant'})).toBe('mailto:klant@example.be?subject=Offerte%20OFF-7&body=Beste%0Aklant')
})
