// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The issued invoices and creditnota's: as a list with what can be done with one (PDF, Peppol e-invoice, mail it, paid, a creditnota for
// it). In the invoice of a project (InvoiceDialog) and under Account › Facturen (InvoicesPanel), for all of them.
import {useEffect, useState} from 'react'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {fetchInvoice, fetchInvoices, markInvoicePaid} from '../../api/businessApi.js'
import {download} from '../project/materialsExport.js'
import {money} from '../quote/quoteExport.js'
import {sendByMail} from '../business/sendByMail.js'
import {isBusiness} from '../../model/customers.js'
import {ublProblems} from '../../model/ubl.js'
import {invoiceFileName, invoicePdf, invoiceUbl} from './invoiceExport.js'

const dateText = (iso, locale) => (iso ? new Date(iso + 'T12:00:00Z').toLocaleDateString(locale) : '')
const today = () => new Date().toISOString().slice(0, 10)

/** The text of the mail with an invoice. */
export const invoiceMail = (invoice, t, locale) => {
    const document = invoice.document || {}
    return {
        to: document.clientEmail || '',
        subject: t(invoice.kind === 'credit' ? 'invoice.mailSubjectCredit' : 'invoice.mailSubject', {number: invoice.number, company: document.company?.name || ''}).trim(),
        body: t(invoice.kind === 'credit' ? 'invoice.mailBodyCredit' : 'invoice.mailBody', {
            client: document.client || '',
            number: invoice.number,
            amount: money(document.payable ?? document.total, locale),
            date: dateText(document.dueDate, locale),
            company: document.company?.name || '',
        }),
    }
}

/**
 * `invoices`: [{id, kind, number, date, total, clientName, paid}] (summaries; the documents are fetched when needed); `onChanged()` after
 * one was marked paid; `onCredit(invoice)` (with document) to start a creditnota for it.
 */
export default function InvoiceList({id = 'invoice-list', invoices, onChanged, onCredit}) {
    const {t, locale} = useTranslation()
    const [message, setMessage] = useState(null)
    const full = async (summary) => {
        const invoice = await fetchInvoice(summary.id)
        if (!invoice) setMessage({kind: 'error', text: t('invoice.unavailable')})
        return invoice
    }
    const pdf = async (summary) => {
        const invoice = await full(summary)
        if (invoice) download(invoicePdf(invoice, locale), invoiceFileName(invoice, 'pdf'), 'application/pdf')
    }
    const peppol = async (summary) => {
        const invoice = await full(summary)
        if (!invoice) return
        download(invoiceUbl(invoice, locale), invoiceFileName(invoice, 'xml'), 'application/xml')
        const problems = ublProblems(invoice)
        setMessage(
            problems.length
                ? {kind: 'warn', text: t('invoice.peppolProblems', {problems: problems.map((problem) => t('invoice.peppol.' + problem)).join(' · ')})}
                : {kind: 'ok', text: t('invoice.peppolDone')},
        )
    }
    const mail = async (summary) => {
        const invoice = await full(summary)
        if (!invoice) return
        await sendByMail({...invoiceMail(invoice, t, locale), bytes: invoicePdf(invoice, locale), fileName: invoiceFileName(invoice, 'pdf')})
        if (isBusiness(invoice.document?.customer || {vat: invoice.document?.clientVat})) setMessage({kind: 'warn', text: t('invoice.alsoPeppol')})
    }
    const paid = async (summary, on) => {
        const result = await markInvoicePaid(summary.id, on ? today() : null)
        if (!result.ok) setMessage({kind: 'error', text: result.error})
        onChanged?.()
    }
    const credit = async (summary) => {
        const invoice = await full(summary)
        if (invoice) onCredit(invoice)
    }
    if (!invoices?.length) return null
    return (
        <>
            {message && (
                <p id={id + '-message'} className={'authmsg ' + (message.kind === 'ok' ? 'info' : message.kind === 'warn' ? 'warn' : 'error')} role="status">
                    {message.text}
                </p>
            )}
            <table id={id} className="businesstable">
                <thead>
                    <tr>
                        <th>{t('invoice.number')}</th>
                        <th>{t('invoice.date')}</th>
                        <th>{t('quote.client')}</th>
                        <th className="num">{t('quote.total')}</th>
                        <th>{t('invoice.paid')}</th>
                        <th />
                    </tr>
                </thead>
                <tbody>
                    {invoices.map((invoice) => (
                        <tr key={invoice.id} data-invoice={invoice.number}>
                            <td>
                                <b>{invoice.number}</b>
                                {invoice.kind === 'credit' && <small> · {t('invoice.creditTitle')}</small>}
                            </td>
                            <td>{dateText(invoice.date, locale)}</td>
                            <td>{invoice.clientName}</td>
                            <td className="num">{money(Number(invoice.total) * (invoice.kind === 'credit' ? -1 : 1), locale)}</td>
                            <td>
                                <label className="check" title={invoice.paid ? dateText(invoice.paid, locale) : ''}>
                                    <input type="checkbox" className="invoice-paid" checked={!!invoice.paid} onChange={(event) => paid(invoice, event.target.checked)} />{' '}
                                    {invoice.paid ? dateText(invoice.paid, locale) : ''}
                                </label>
                            </td>
                            <td className="actions">
                                <button className="invoice-pdf" onClick={() => pdf(invoice)}>
                                    PDF
                                </button>{' '}
                                <button className="invoice-peppol" title={t('invoice.peppolTitle')} onClick={() => peppol(invoice)}>
                                    Peppol
                                </button>{' '}
                                <button className="invoice-mail" title={t('invoice.mailTitle')} onClick={() => mail(invoice)}>
                                    {t('invoice.mail')}
                                </button>
                                {invoice.kind === 'invoice' && onCredit && (
                                    <>
                                        {' '}
                                        <button className="invoice-credit" title={t('invoice.creditStartTitle')} onClick={() => credit(invoice)}>
                                            {t('invoice.creditStart')}
                                        </button>
                                    </>
                                )}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </>
    )
}

/** Account › Facturen: every invoice and creditnota of the user, the newest first. */
export function InvoicesPanel() {
    const {t} = useTranslation()
    const [invoices, setInvoices] = useState(undefined)
    const load = () => fetchInvoices().then(setInvoices)
    useEffect(() => {
        load()
    }, [])
    const open = (invoices || []).filter((invoice) => invoice.kind === 'invoice' && !invoice.paid)
    return (
        <div id="invoices-panel" className="accountpanel">
            <section className="accountcard">
                <h2>{t('invoice.allTitle')}</h2>
                <p>{t('invoice.allIntro')}</p>
                {invoices === null && <p id="invoices-unavailable">{t('invoice.unavailable')}</p>}
                {invoices?.length === 0 && <p id="invoices-none">{t('invoice.none')}</p>}
                {open.length > 0 && <p id="invoices-open">{t('invoice.openCount', {count: open.length})}</p>}
                <InvoiceList id="invoices-list" invoices={invoices} onChanged={load} />
            </section>
        </div>
    )
}
