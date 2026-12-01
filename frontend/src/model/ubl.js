// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// An issued invoice or creditnota (model/invoice.js) as a Peppol e-invoice: UBL 2.1 after Peppol BIS Billing 3.0 (EN 16931), as Belgian
// companies have to send each other since 2026. Plugged does not send it itself: the electrician uploads the file to his Peppol access
// point (his accounting software, Billit, Digiteal, B2Brouter, ...), which delivers it to the client by his KBO number (scheme 0208).
import {cleanVat, kboOf, peppolIdOf, splitCity, validBelgianNumber} from './customers.js'
import {structuredCommunication} from './invoice.js'

const CUSTOMIZATION = 'urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0',
    PROFILE = 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0'
/** The units of the lines in the codes of UN/ECE recommendation 20. */
const UNIT_CODES = {st: 'C62', m: 'MTR', h: 'HUR', '': 'C62'}

const escape = (text) =>
    String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
const amount = (value) => (Math.round((Number(value) || 0) * 100) / 100).toFixed(2)
const quantity = (value) => String(Math.round((Number(value) || 0) * 10000) / 10000)

/** An element with text, left out when the text is empty. */
const element = (name, text, attributes = '') => (text === '' || text == null ? '' : `<${name}${attributes}>${escape(text)}</${name}>`)
const money = (name, value) => `<${name} currencyID="EUR">${amount(value)}</${name}>`

/** The VAT category: S (standard, 21 or 6 %) or AE (verlegd: the client pays it). */
const category = (rate) =>
    rate === 0
        ? '<cac:TaxCategory><cbc:ID>AE</cbc:ID><cbc:Percent>0</cbc:Percent><cbc:TaxExemptionReasonCode>VATEX-EU-AE</cbc:TaxExemptionReasonCode><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory>'
        : `<cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>${rate}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory>`
const lineCategory = (rate) =>
    `<cac:ClassifiedTaxCategory><cbc:ID>${rate === 0 ? 'AE' : 'S'}</cbc:ID><cbc:Percent>${rate}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory>`

/** A party: {name, street, postcode, city, country, vat, email, phone, endpoint: {scheme, id}}. */
function party({name, street, postcode, city, country, vat, email, phone, endpoint}) {
    const kbo = kboOf(vat),
        belgian = cleanVat(vat).startsWith('BE') && validBelgianNumber(kbo)
    return (
        '<cac:Party>' +
        (endpoint ? element('cbc:EndpointID', endpoint.id, ` schemeID="${endpoint.scheme}"`) : '') +
        `<cac:PartyName>${element('cbc:Name', name)}</cac:PartyName>` +
        '<cac:PostalAddress>' +
        element('cbc:StreetName', street) +
        element('cbc:CityName', city) +
        element('cbc:PostalZone', postcode) +
        `<cac:Country><cbc:IdentificationCode>${escape(country || 'BE')}</cbc:IdentificationCode></cac:Country>` +
        '</cac:PostalAddress>' +
        (cleanVat(vat) ? `<cac:PartyTaxScheme>${element('cbc:CompanyID', cleanVat(vat))}<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : '') +
        `<cac:PartyLegalEntity>${element('cbc:RegistrationName', name)}${belgian ? element('cbc:CompanyID', kbo, ' schemeID="0208"') : ''}</cac:PartyLegalEntity>` +
        (phone || email ? `<cac:Contact>${element('cbc:Telephone', phone)}${element('cbc:ElectronicMail', email)}</cac:Contact>` : '') +
        '</cac:Party>'
    )
}

/** The seller: the company of the price list ({name, address, city: "9000 Gent", vat, email, phone, iban}). */
export function sellerOf(company = {}) {
    const place = splitCity(company.city),
        kbo = kboOf(company.vat)
    return {
        name: company.name || '',
        street: company.address || '',
        postcode: place.postcode,
        city: place.city,
        country: place.country || (cleanVat(company.vat).slice(0, 2).match(/^[A-Z]{2}$/) ? cleanVat(company.vat).slice(0, 2) : 'BE'),
        vat: company.vat || '',
        email: company.email || '',
        phone: company.phone || '',
        endpoint: validBelgianNumber(kbo) ? {scheme: '0208', id: kbo} : company.email ? {scheme: 'EM', id: company.email} : null,
    }
}

/** The buyer: the client of the register when the invoice has one, else what was typed ("Straat 1, 9000 Gent"). */
export function buyerOf(document) {
    const customer = document.customer
    if (customer) return {...customer, name: document.client || customer.name, endpoint: peppolIdOf(customer) || (customer.email ? {scheme: 'EM', id: customer.email} : null)}
    const [street, ...rest] = String(document.clientAddress || '').split(/,\s*/),
        place = splitCity(rest.join(', '))
    const fromVat = peppolIdOf({vat: document.clientVat})
    return {
        name: document.client,
        street: rest.length ? street : '',
        postcode: place.postcode,
        city: rest.length ? place.city : street,
        country: place.country || 'BE',
        vat: document.clientVat,
        email: document.clientEmail,
        endpoint: fromVat || (document.clientEmail ? {scheme: 'EM', id: document.clientEmail} : null),
    }
}

/** What a Peppol access point will refuse, before it is sent: [keys of invoice.peppol]. */
export function ublProblems(invoice) {
    const document = invoice.document || {},
        seller = sellerOf(document.company),
        buyer = buyerOf(document),
        problems = []
    if (!seller.name) problems.push('sellerName')
    if (!cleanVat(seller.vat)) problems.push('sellerVat')
    else if (seller.endpoint?.scheme !== '0208') problems.push('sellerKbo')
    if (!seller.city || !seller.postcode) problems.push('sellerAddress')
    if (!document.company?.iban) problems.push('iban')
    if (!buyer.endpoint || buyer.endpoint.scheme !== '0208') problems.push('buyerPeppol')
    if (!buyer.city) problems.push('buyerAddress')
    return problems
}

/**
 * The UBL of an issued invoice {kind, number, date, document}. `pdf` (optional): the PDF of the invoice as base64, sent along so the client
 * sees it as it was printed.
 */
export function ublOf(invoice, {pdf, pdfName} = {}) {
    const document = invoice.document || {},
        credit = invoice.kind === 'credit',
        root = credit ? 'CreditNote' : 'Invoice',
        rate = document.vat?.rate ?? 21,
        communication = structuredCommunication(invoice.number),
        iban = String(document.company?.iban || '').replace(/\s/g, '')
    const lines = (document.lines || [])
        .map(
            (line, index) =>
                `<cac:${root}Line><cbc:ID>${index + 1}</cbc:ID>` +
                `<cbc:${credit ? 'CreditedQuantity' : 'InvoicedQuantity'} unitCode="${UNIT_CODES[line.unit] || 'C62'}">${quantity(line.qty)}</cbc:${credit ? 'CreditedQuantity' : 'InvoicedQuantity'}>` +
                money('cbc:LineExtensionAmount', line.total) +
                `<cac:Item>${element('cbc:Name', String(line.text).slice(0, 200))}${lineCategory(rate)}</cac:Item>` +
                `<cac:Price>${money('cbc:PriceAmount', line.price)}</cac:Price>` +
                `</cac:${root}Line>`,
        )
        .join('')
    const xml =
        '<?xml version="1.0" encoding="UTF-8"?>' +
        `<${root} xmlns="urn:oasis:names:specification:ubl:schema:xsd:${root}-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">` +
        `<cbc:CustomizationID>${CUSTOMIZATION}</cbc:CustomizationID><cbc:ProfileID>${PROFILE}</cbc:ProfileID>` +
        element('cbc:ID', invoice.number) +
        element('cbc:IssueDate', invoice.date) +
        (credit ? '' : element('cbc:DueDate', document.dueDate)) +
        (credit ? '<cbc:CreditNoteTypeCode>381</cbc:CreditNoteTypeCode>' : '<cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>') +
        element('cbc:Note', [document.note, rate === 0 ? 'Btw verlegd' : ''].filter(Boolean).join(' – ')) +
        '<cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>' +
        element('cbc:BuyerReference', document.reference || invoice.number) +
        (credit && document.creditFor?.number ? `<cac:BillingReference><cac:InvoiceDocumentReference>${element('cbc:ID', document.creditFor.number)}</cac:InvoiceDocumentReference></cac:BillingReference>` : '') +
        (pdf
            ? `<cac:AdditionalDocumentReference>${element('cbc:ID', invoice.number)}<cac:Attachment><cbc:EmbeddedDocumentBinaryObject mimeCode="application/pdf" filename="${escape(pdfName || invoice.number + '.pdf')}">${pdf}</cbc:EmbeddedDocumentBinaryObject></cac:Attachment></cac:AdditionalDocumentReference>`
            : '') +
        `<cac:AccountingSupplierParty>${party(sellerOf(document.company))}</cac:AccountingSupplierParty>` +
        `<cac:AccountingCustomerParty>${party(buyerOf(document))}</cac:AccountingCustomerParty>` +
        (iban
            ? `<cac:PaymentMeans><cbc:PaymentMeansCode>30</cbc:PaymentMeansCode>${element('cbc:PaymentID', communication)}<cac:PayeeFinancialAccount>${element('cbc:ID', iban)}</cac:PayeeFinancialAccount></cac:PaymentMeans>`
            : '') +
        `<cac:TaxTotal>${money('cbc:TaxAmount', document.vat?.amount)}<cac:TaxSubtotal>${money('cbc:TaxableAmount', document.subtotal)}${money('cbc:TaxAmount', document.vat?.amount)}${category(rate)}</cac:TaxSubtotal></cac:TaxTotal>` +
        '<cac:LegalMonetaryTotal>' +
        money('cbc:LineExtensionAmount', document.subtotal) +
        money('cbc:TaxExclusiveAmount', document.subtotal) +
        money('cbc:TaxInclusiveAmount', document.total) +
        (document.prepaid > 0 ? money('cbc:PrepaidAmount', document.prepaid) : '') +
        money('cbc:PayableAmount', document.payable ?? document.total) +
        '</cac:LegalMonetaryTotal>' +
        lines +
        `</${root}>`
    return xml
}
