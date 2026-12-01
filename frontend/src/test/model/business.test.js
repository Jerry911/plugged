import {cleanVat, clientDetailsOf, customerAddress, isBusiness, kboOf, normalizeCustomer, peppolIdOf, splitCity, validBelgianNumber, vatProblem} from '../../model/customers.js'
import {creditFrom, dueDateOf, emptyInvoice, invoiceDocument, invoiceFromQuote, invoiceProblems, invoiceTotals, structuredCommunication} from '../../model/invoice.js'
import {buyerOf, sellerOf, ublOf, ublProblems} from '../../model/ubl.js'
import {changedSinceSigning, signatureOf} from '../../features/quote/signing.js'

const COMPANY = {name: 'Elektro Voorbeeld', address: 'Stationsstraat 1', city: '9000 Gent', vat: 'BE 0123.456.749', iban: 'BE68 5390 0754 7034', email: 'info@voorbeeld.be'}
const CLIENT = normalizeCustomer({name: 'Klant BV', street: 'Kerkstraat 5', postcode: '2000', city: 'Antwerpen', vat: 'be0123456749', email: 'boekhouding@klant.example'})

test('Belgian VAT numbers: cleaned, checked with modulo 97, and the KBO number is the Peppol address', () => {
    expect(cleanVat('be 0123.456.749')).toBe('BE0123456749')
    expect(kboOf('BE0123456749')).toBe('0123456749')
    expect(kboOf('123456749')).toBe('0123456749')
    expect(validBelgianNumber('0123456749')).toBe(true)
    expect(validBelgianNumber('0123456748')).toBe(false)
    expect(vatProblem('BE0123456748')).toBe(true)
    expect(vatProblem('BE0123456749')).toBe(false)
    expect(vatProblem('NL123456789B01')).toBe(false)
    expect(vatProblem('')).toBe(false)
    expect(isBusiness(CLIENT)).toBe(true)
    expect(isBusiness({vat: ''})).toBe(false)
    expect(peppolIdOf(CLIENT)).toEqual({scheme: '0208', id: '0123456749'})
    expect(peppolIdOf({vat: 'NL123456789B01'})).toBeNull()
})

test('a client of the register fills in the client of an offerte or invoice', () => {
    expect(customerAddress(CLIENT)).toBe('Kerkstraat 5, 2000 Antwerpen')
    expect(customerAddress({...CLIENT, country: 'NL'})).toBe('Kerkstraat 5, 2000 Antwerpen, NL')
    expect(splitCity('9000 Gent')).toEqual({postcode: '9000', city: 'Gent', country: ''})
    expect(splitCity('NL-1012 Amsterdam')).toEqual({postcode: '1012', city: 'Amsterdam', country: 'NL'})
    expect(clientDetailsOf({id: 4, ...CLIENT})).toMatchObject({customerId: 4, client: 'Klant BV', clientVat: 'BE0123456749', clientEmail: 'boekhouding@klant.example'})
})

const QUOTE = {
    lines: [
        {name: 'Stopcontact', code: 'N1', qty: 4, unit: 'st', price: 10},
        {name: 'XVB 3G2,5', code: '', qty: 25, unit: 'm', price: 1.5},
    ],
    labour: {hours: 3, rate: 50, total: 150},
    extras: [{text: 'Keuring', qty: 1, price: 150}],
    optional: {lines: [{text: 'Laadpaal', qty: 1, price: 900, total: 900}]},
    total: 0,
}

test('the invoice starts from the offerte and changes with what really happened', () => {
    const draft = invoiceFromQuote(QUOTE, {number: 'OFF-1', version: 2, client: 'Klant BV', vat: 6, site: 'Kerkstraat 5'}, {optional: [0], labels: {labour: 'Arbeid'}})
    expect(draft.reference).toBe('OFF-1 v2')
    expect(draft.vat).toBe(6)
    expect(draft.lines.map((line) => line.text)).toEqual(['Stopcontact (N1)', 'XVB 3G2,5', 'Arbeid', 'Keuring', 'Laadpaal'])
    expect(draft.lines[2]).toMatchObject({qty: 3, unit: 'h', price: 50})
    // two more hours than expected, and a deposit already paid
    draft.lines[2].qty = '5'
    draft.prepaid = '500'
    const totals = invoiceTotals(draft)
    expect(totals.subtotal).toBe(40 + 37.5 + 250 + 150 + 900)
    expect(totals.vat).toEqual({rate: 6, amount: 82.65})
    expect(totals.total).toBe(1460.15)
    expect(totals.payable).toBe(960.15)
    expect(invoiceProblems(draft)).toEqual([])
    expect(invoiceProblems({...emptyInvoice({}), client: ''})).toEqual(['noClient', 'noLines'])
    expect(invoiceProblems({...draft, lines: [{text: 'x', qty: 1, price: ''}]})).toEqual(['noPrice'])
})

test('the structured communication and the due date of an invoice', () => {
    expect(structuredCommunication('F2026-0001')).toBe('+++202/6000/00192+++')
    expect(Number(BigInt('2026000001') % 97n)).toBe(92)
    expect(structuredCommunication('rubbish')).toBeNull()
    expect(dueDateOf('2026-12-01', 30)).toBe('2026-12-31')
    expect(dueDateOf('2026-12-01', 0)).toBe('2026-12-01')
})

test('a creditnota takes the client and lines of the invoice it corrects', () => {
    const document = invoiceDocument({...invoiceFromQuote(QUOTE, {client: 'Klant BV', vat: 21}, {labels: {labour: 'Arbeid'}}), date: '2026-12-01'}, COMPANY)
    const credit = creditFrom({id: 9, number: 'F2026-0001', document})
    expect(credit).toMatchObject({kind: 'credit', creditFor: {id: 9, number: 'F2026-0001'}, vat: 21, client: 'Klant BV'})
    expect(credit.lines).toHaveLength(4)
    expect(invoiceTotals(credit).total).toBe(document.total)
})

const issued = (vat = 21, customer = CLIENT, kind = 'invoice') => {
    const draft = {...invoiceFromQuote(QUOTE, {client: customer.name, vat, customer}, {labels: {labour: 'Arbeid'}}), date: '2026-12-01', kind, creditFor: kind === 'credit' ? {id: 1, number: 'F2026-0001'} : null}
    return {kind, number: kind === 'credit' ? 'C2026-0001' : 'F2026-0001', date: '2026-12-01', document: invoiceDocument(draft, COMPANY)}
}

test('the Peppol e-invoice: UBL after Peppol BIS Billing 3.0, its sums matching', () => {
    const invoice = issued(),
        xml = ublOf(invoice, {pdf: 'JVBERi0=', pdfName: 'factuur.pdf'})
    expect(xml).toContain('<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"')
    expect(xml).toContain('<cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0</cbc:CustomizationID>')
    expect(xml).toContain('<cbc:ID>F2026-0001</cbc:ID><cbc:IssueDate>2026-12-01</cbc:IssueDate><cbc:DueDate>2026-12-31</cbc:DueDate><cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>')
    expect(xml).toContain('<cbc:EndpointID schemeID="0208">0123456749</cbc:EndpointID>')
    expect(xml).toContain('<cbc:CompanyID>BE0123456749</cbc:CompanyID>')
    expect(xml).toContain('<cbc:PaymentID>+++202/6000/00192+++</cbc:PaymentID><cac:PayeeFinancialAccount><cbc:ID>BE68539007547034</cbc:ID>')
    expect(xml).toContain('mimeCode="application/pdf" filename="factuur.pdf">JVBERi0=')
    // material 77.50 + labour 150 + keuring 150 = 377.50; VAT 79.28
    expect(xml).toContain('<cbc:TaxAmount currencyID="EUR">79.28</cbc:TaxAmount>')
    expect(xml).toContain('<cbc:LineExtensionAmount currencyID="EUR">377.50</cbc:LineExtensionAmount><cbc:TaxExclusiveAmount currencyID="EUR">377.50</cbc:TaxExclusiveAmount><cbc:TaxInclusiveAmount currencyID="EUR">456.78</cbc:TaxInclusiveAmount><cbc:PayableAmount currencyID="EUR">456.78</cbc:PayableAmount>')
    expect(xml).toContain('<cbc:InvoicedQuantity unitCode="HUR">3</cbc:InvoicedQuantity>')
    expect(xml).toContain('<cbc:InvoicedQuantity unitCode="MTR">25</cbc:InvoicedQuantity>')
    expect((xml.match(/<cac:InvoiceLine>/g) || []).length).toBe(4)
    expect(new DOMParser().parseFromString(xml, 'application/xml').querySelector('parsererror')).toBeNull()
    expect(ublProblems(invoice)).toEqual([])
})

test('VAT shifted to the client, a creditnota, and what an access point would refuse', () => {
    const shifted = ublOf(issued(0))
    expect(shifted).toContain('<cbc:ID>AE</cbc:ID><cbc:Percent>0</cbc:Percent><cbc:TaxExemptionReasonCode>VATEX-EU-AE</cbc:TaxExemptionReasonCode>')
    const credit = ublOf(issued(21, CLIENT, 'credit'))
    expect(credit).toContain('<CreditNote xmlns="urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2"')
    expect(credit).toContain('<cbc:CreditNoteTypeCode>381</cbc:CreditNoteTypeCode>')
    expect(credit).toContain('<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>F2026-0001</cbc:ID>')
    expect(credit).toContain('<cbc:CreditedQuantity unitCode="C62">4</cbc:CreditedQuantity>')
    expect(credit).not.toContain('DueDate')
    const privatePerson = issued(21, normalizeCustomer({name: 'Jan Particulier', street: 'Dorp 1', postcode: '3000', city: 'Leuven'}))
    expect(ublProblems(privatePerson)).toEqual(['buyerPeppol'])
    expect(ublProblems({...privatePerson, document: {...privatePerson.document, company: {name: 'X'}}})).toEqual(['sellerVat', 'sellerAddress', 'iban', 'buyerPeppol'])
    expect(sellerOf(COMPANY)).toMatchObject({postcode: '9000', city: 'Gent', endpoint: {scheme: '0208', id: '0123456749'}})
    expect(buyerOf({client: 'Typed BV', clientAddress: 'Markt 2, 8000 Brugge', clientVat: 'BE0123456749'})).toMatchObject({street: 'Markt 2', postcode: '8000', city: 'Brugge', endpoint: {scheme: '0208'}})
    expect(ublOf(issued(21, {...CLIENT, name: 'A & B <BV>'}))).toContain('A &amp; B &lt;BV&gt;')
})

test('a signature belongs to the version and total it was given for', () => {
    const signature = signatureOf({name: ' Klant ', image: 'data:image/png;base64,x', date: '2026-12-01T10:00:00Z'}, {version: 2}, {total: 100})
    expect(signature).toEqual({name: 'Klant', image: 'data:image/png;base64,x', date: '2026-12-01T10:00:00Z', version: 2, total: 100, via: 'device'})
    expect(changedSinceSigning(signature, {version: 2}, {total: 100})).toBe(false)
    expect(changedSinceSigning(signature, {version: 3}, {total: 100})).toBe(true)
    expect(changedSinceSigning(signature, {version: 2}, {total: 120})).toBe(true)
    expect(changedSinceSigning(null, {version: 2}, {total: 120})).toBe(false)
})
