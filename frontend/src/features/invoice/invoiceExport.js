// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// An issued invoice or creditnota as files: the PDF for the client (jsPDF, A4, like the offerte) and the Peppol e-invoice (UBL, model/ubl.js)
// with that PDF inside.
import {jsPDF} from 'jspdf'
import {t} from '../../i18n/translate.js'
import {structuredCommunication} from '../../model/invoice.js'
import {ublOf} from '../../model/ubl.js'
import {money} from '../quote/quoteExport.js'

const MARGIN = 15,
    WIDTH = 210,
    BOTTOM = 280
const dateText = (iso, locale) => (iso ? new Date(iso + 'T12:00:00Z').toLocaleDateString(locale) : '')
const quantity = (qty, locale) => Number(qty || 0).toLocaleString(locale, {maximumFractionDigits: 2})
const vatLabel = (rate) => (rate === 0 ? t('quote.vatShifted') : t('quote.vatOf', {rate}))
export const unitLabel = (unit) => (unit === 'h' ? t('quote.hours') : unit ? t('pricing.units.' + unit) : '')

/** The name of its files: "factuur-F2026-0001.pdf". */
export const invoiceFileName = (invoice, extension) =>
    (t(invoice.kind === 'credit' ? 'invoice.creditFileName' : 'invoice.fileName') + '-' + invoice.number + (extension === 'xml' ? '-peppol' : '') + '.' + extension).replace(/[^\p{L}\p{N}._-]+/gu, '-')

/** The PDF of an issued invoice {kind, number, date, document} (an ArrayBuffer). */
export function invoicePdf(invoice, locale) {
    const document = invoice.document || {},
        company = document.company || {},
        credit = invoice.kind === 'credit',
        title = t(credit ? 'invoice.creditTitle' : 'invoice.title')
    const doc = new jsPDF({unit: 'mm', format: 'a4'})
    const right = WIDTH - MARGIN
    let y = MARGIN
    if (company.logo) {
        try {
            const properties = doc.getImageProperties(company.logo),
                height = Math.min(22, (properties.height / properties.width) * 50)
            doc.addImage(company.logo, 'PNG', MARGIN, y, (properties.width / properties.height) * height, height)
        } catch {
            // without logo
        }
    }
    doc.setFontSize(10)
    const companyLines = [company.address, company.city, company.vat && t('pricing.company.vat') + ' ' + company.vat, company.iban && 'IBAN ' + company.iban, company.email, company.phone, company.website].filter(Boolean)
    if (company.name) {
        doc.setFont('helvetica', 'bold')
        doc.text(company.name, right, y + 4, {align: 'right'})
        doc.setFont('helvetica', 'normal')
    }
    companyLines.forEach((line, index) => doc.text(line, right, y + 9 + index * 4.5, {align: 'right'}))
    y = Math.max(y + 28, y + 12 + companyLines.length * 4.5)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(18)
    doc.text(title.toUpperCase(), MARGIN, y)
    doc.setFontSize(10)
    doc.setFont('helvetica', 'normal')
    const facts = [
        [t('invoice.number'), invoice.number],
        [t('invoice.date'), dateText(invoice.date, locale)],
        ...(credit ? [] : [[t('invoice.dueDate'), dateText(document.dueDate, locale)]]),
        ...(credit && document.creditFor?.number ? [[t('invoice.creditFor'), document.creditFor.number]] : []),
        ...(document.reference ? [[t('invoice.reference'), document.reference]] : []),
        ...(document.site ? [[t('quote.site'), document.site]] : []),
    ]
    facts.forEach(([label, value], index) => {
        doc.text(label, MARGIN, y + 7 + index * 5)
        doc.text(String(value), MARGIN + 32, y + 7 + index * 5)
    })
    const client = [document.client, ...(document.clientAddress || '').split(/\n|,\s*/), document.clientVat && t('pricing.company.vat') + ' ' + document.clientVat].filter(Boolean)
    client.forEach((line, index) => {
        doc.setFont('helvetica', index === 0 ? 'bold' : 'normal')
        doc.text(line, 120, y + 7 + index * 5)
    })
    doc.setFont('helvetica', 'normal')
    y += 12 + Math.max(facts.length, client.length) * 5
    const newPage = () => {
        doc.addPage()
        y = MARGIN + 5
    }
    const paragraph = (text) => {
        for (const line of doc.splitTextToSize(text, right - MARGIN)) {
            if (y > BOTTOM) newPage()
            doc.text(line, MARGIN, y)
            y += 4.5
        }
        y += 2
    }
    const QTY = 132,
        UNIT = 134,
        PRICE = 166
    const header = () => {
        doc.setFont('helvetica', 'bold')
        doc.setFillColor(232, 238, 245)
        doc.rect(MARGIN, y - 4, right - MARGIN, 6, 'F')
        doc.text(t('quote.columns.description'), MARGIN + 1, y)
        doc.text(t('quote.columns.qty'), QTY, y, {align: 'right'})
        doc.text(t('quote.columns.unit'), UNIT, y)
        doc.text(t('quote.columns.price'), PRICE, y, {align: 'right'})
        doc.text(t('quote.columns.total'), right - 1, y, {align: 'right'})
        doc.setFont('helvetica', 'normal')
        y += 6
    }
    if (document.note) paragraph(document.note)
    header()
    for (const line of document.lines || []) {
        if (y > BOTTOM - 6) {
            newPage()
            header()
        }
        const text = doc.splitTextToSize(line.text, QTY - MARGIN - 16)
        doc.text(text, MARGIN + 1, y)
        doc.text(quantity(line.qty, locale), QTY, y, {align: 'right'})
        doc.text(unitLabel(line.unit), UNIT, y)
        doc.text(money(line.price, locale), PRICE, y, {align: 'right'})
        doc.text(money(line.total, locale), right - 1, y, {align: 'right'})
        y += 5 * text.length
    }
    if (y > BOTTOM - 35) newPage()
    y += 3
    doc.line(120, y - 3, right, y - 3)
    const total = (label, amount, bold) => {
        doc.setFont('helvetica', bold ? 'bold' : 'normal')
        doc.text(label, 122, y)
        doc.text(money(amount, locale), right - 1, y, {align: 'right'})
        y += 6
    }
    total(t('quote.subtotal'), document.subtotal)
    total(vatLabel(document.vat?.rate ?? 21), document.vat?.amount)
    total(t('quote.total'), document.total, !(document.prepaid > 0))
    if (document.prepaid > 0) {
        total(t('invoice.prepaid'), -document.prepaid)
        total(t('invoice.payable'), document.payable, true)
    }
    doc.setFont('helvetica', 'normal')
    y += 4
    if (document.vat?.rate === 0) paragraph(t('quote.vatShiftedNote'))
    if (document.vat?.rate === 6) paragraph(t('quote.vatSixNote'))
    if (!credit && document.payable > 0) {
        const communication = structuredCommunication(invoice.number)
        paragraph(
            t(company.iban ? 'invoice.payTo' : 'invoice.payBy', {
                amount: money(document.payable, locale),
                date: dateText(document.dueDate, locale),
                iban: company.iban || '',
                communication: communication || invoice.number,
            }),
        )
    }
    if (credit) paragraph(t('invoice.creditNote', {number: document.creditFor?.number || ''}))
    if (company.terms) {
        doc.setFontSize(8.5)
        paragraph(company.terms)
    }
    const pages = doc.getNumberOfPages()
    for (let page = 1; page <= pages; page++) {
        doc.setPage(page)
        doc.setFontSize(8)
        doc.text([company.name, title + ' ' + invoice.number].filter(Boolean).join(' · '), MARGIN, 290)
        doc.text(t('quote.page', {page, pages}), right, 290, {align: 'right'})
    }
    return doc.output('arraybuffer')
}

const base64 = (bytes) => {
    const array = new Uint8Array(bytes)
    let binary = ''
    for (let at = 0; at < array.length; at += 0x8000) binary += String.fromCharCode(...array.subarray(at, at + 0x8000))
    return btoa(binary)
}

/** The Peppol e-invoice (UBL XML text) with its PDF inside. */
export const invoiceUbl = (invoice, locale) => ublOf(invoice, {pdf: base64(invoicePdf(invoice, locale)), pdfName: invoiceFileName(invoice, 'pdf')})
