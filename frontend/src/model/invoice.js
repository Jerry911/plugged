// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The factuur of a project (Project › Factuur): after the installation the electrician starts from the offerte (model/quote.js) and
// changes what turned out differently (other material, more hours), then issues it. The draft lives in the project (project.invoice); an
// issued invoice lives on the server and never changes (backend business/InvoiceEntity): a mistake is corrected with a creditnota.
//   draft: {kind ('invoice' | 'credit'), creditFor ({id, number}), date, dueDays, reference, site, vat (21, 6, 0), prepaid,
//           lines: [{text, qty, unit ('st', 'm', 'h' or ''), price}], client, clientAddress, clientVat, clientEmail, customerId, customer, note}
import {amountOf} from './pricing.js'

const roundCents = (value) => Math.round(value * 100) / 100
const today = () => new Date().toISOString().slice(0, 10)
export const INVOICE_UNITS = ['st', 'm', 'h', '']

/**
 * A draft from the offerte: every line of it (material, labour, extra lines), and the optional lines the client took (`optional`: their
 * indexes). `labels.labour`: the text of the labour line. The client, site and VAT come along.
 */
export function invoiceFromQuote(quote, details, {optional = [], labels = {}} = {}) {
    const lines = []
    for (const line of quote?.lines || []) lines.push({text: line.name + (line.code ? ' (' + line.code + ')' : ''), qty: line.qty, unit: line.unit || 'st', price: line.price})
    if (quote?.labour && (quote.labour.hours > 0 || quote.labour.total > 0)) lines.push({text: labels.labour || '', qty: quote.labour.hours, unit: 'h', price: quote.labour.rate})
    for (const extra of quote?.extras || []) lines.push({text: extra.text, qty: extra.qty, unit: '', price: extra.price})
    ;(quote?.optional?.lines || []).forEach((line, index) => optional.includes(index) && lines.push({text: line.text, qty: line.qty, unit: '', price: line.price}))
    return {
        kind: 'invoice',
        date: today(),
        dueDays: 30,
        reference: details?.number ? details.number + (Number(details.version) > 1 ? ' v' + Number(details.version) : '') : '',
        site: details?.site || '',
        vat: [21, 6, 0].includes(Number(details?.vat)) ? Number(details.vat) : 21,
        prepaid: '',
        client: details?.client || '',
        clientAddress: details?.clientAddress || '',
        clientVat: details?.clientVat || '',
        clientEmail: details?.clientEmail || '',
        customerId: details?.customerId ?? null,
        customer: details?.customer || null,
        lines,
        note: '',
    }
}

/** An empty draft (no offerte): one empty line. */
export const emptyInvoice = (details) => ({...invoiceFromQuote(null, details), lines: [{text: '', qty: 1, unit: 'st', price: ''}]})

/** A creditnota for an issued invoice: the same lines (to adjust), dated today. */
export function creditFrom(invoice) {
    const document = invoice.document || {}
    return {
        ...document,
        vat: [21, 6, 0].includes(Number(document.vat?.rate)) ? Number(document.vat.rate) : 21,
        kind: 'credit',
        creditFor: {id: invoice.id, number: invoice.number},
        date: today(),
        prepaid: '',
        lines: (document.lines || []).map(({text, qty, unit, price}) => ({text, qty, unit, price})),
        note: '',
    }
}

/**
 * The amounts of a draft: {lines: [{text, qty, unit, price, total}] (those with a text), subtotal, vat: {rate, amount}, total, prepaid,
 * payable}. prepaid: already paid (a deposit, incl. VAT), deducted from what is still to pay.
 */
export function invoiceTotals(draft) {
    const lines = (draft?.lines || [])
        .filter((line) => String(line.text || '').trim())
        .map((line) => {
            const qty = amountOf(line.qty) ?? 1,
                price = amountOf(line.price) ?? 0
            return {text: String(line.text).trim(), qty, unit: INVOICE_UNITS.includes(line.unit) ? line.unit : '', price, total: roundCents(qty * price)}
        })
    const subtotal = roundCents(lines.reduce((sum, line) => sum + line.total, 0)),
        rate = [21, 6, 0].includes(Number(draft?.vat)) ? Number(draft.vat) : 21,
        amount = roundCents((subtotal * rate) / 100),
        total = roundCents(subtotal + amount),
        prepaid = Math.max(0, roundCents(amountOf(draft?.prepaid) ?? 0))
    return {lines, subtotal, vat: {rate, amount}, total, prepaid, payable: roundCents(total - prepaid)}
}

/** What can stop the issue: no client, no line, a line without price, nothing to pay. [keys of invoice.problems] */
export function invoiceProblems(draft, totals = invoiceTotals(draft)) {
    const problems = []
    if (!String(draft?.client || '').trim()) problems.push('noClient')
    if (!totals.lines.length) problems.push('noLines')
    if ((draft?.lines || []).some((line) => String(line.text || '').trim() && amountOf(line.price) == null)) problems.push('noPrice')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft?.date || '')) problems.push('noDate')
    return problems
}

/** The date by which it is to be paid (date + days). */
export const dueDateOf = (date, days) => {
    const start = new Date((date || today()) + 'T12:00:00Z')
    start.setUTCDate(start.getUTCDate() + (Number(days) >= 0 && days !== '' ? Number(days) : 30))
    return start.toISOString().slice(0, 10)
}

/**
 * The gestructureerde mededeling of an invoice number (+++123/4567/89012+++): the year and the sequence number in ten digits, and the
 * check of the banks (modulo 97, 97 for 0). Null for a number it cannot read.
 */
export const structuredCommunication = (number) => {
    const match = String(number || '').match(/(\d{4})-(\d+)$/)
    if (!match) return null
    const base = match[1] + match[2].padStart(6, '0').slice(-6),
        check = Number(BigInt(base) % 97n) || 97,
        digits = base + String(check).padStart(2, '0')
    return '+++' + digits.slice(0, 3) + '/' + digits.slice(3, 7) + '/' + digits.slice(7) + '+++'
}

/** The invoice as it is issued: the draft with its amounts and the company, frozen (backend: the document of the invoice). */
export function invoiceDocument(draft, company) {
    const totals = invoiceTotals(draft)
    return {
        kind: draft.kind === 'credit' ? 'credit' : 'invoice',
        creditFor: draft.creditFor || null,
        date: draft.date,
        dueDate: dueDateOf(draft.date, draft.dueDays),
        dueDays: draft.dueDays,
        reference: draft.reference || '',
        site: draft.site || '',
        client: (draft.client || '').trim(),
        clientAddress: draft.clientAddress || '',
        clientVat: draft.clientVat || '',
        clientEmail: draft.clientEmail || '',
        customer: draft.customer || null,
        note: draft.note || '',
        company: company || {},
        ...totals,
    }
}
