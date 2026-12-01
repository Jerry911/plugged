// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Project › Factuur (professional): after the installation, the invoice. It starts from the offerte (its material, labour and extra lines)
// and the electrician changes what turned out differently: other material, more or fewer hours (nacalculatie). The draft is kept in the
// project (project.invoice) until it is issued: then the server gives it its number and it never changes again; a creditnota corrects it.
// The issued invoices of the project are listed with their PDF, Peppol e-invoice and mail.
import {useEffect, useMemo, useState} from 'react'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import Icon from '../../components/Icon.jsx'
import {fetchPriceList, fetchPriceLists} from '../../api/pricingApi.js'
import {fetchInvoices, issueInvoice} from '../../api/businessApi.js'
import {VAT_RATES, amountOf, normalizePriceList} from '../../model/pricing.js'
import {quoteOf} from '../../model/quote.js'
import {INVOICE_UNITS, creditFrom, emptyInvoice, invoiceDocument, invoiceFromQuote, invoiceProblems, invoiceTotals} from '../../model/invoice.js'
import {clientDetailsOf} from '../../model/customers.js'
import {money} from '../quote/quoteExport.js'
import {CustomerPicker} from '../business/CustomersPanel.jsx'
import InvoiceList from './InvoiceList.jsx'
import {unitLabel} from './invoiceExport.js'

export default function InvoiceDialog({project, projectId, onChange, onClose, onManagePrices}) {
    const {t, locale} = useTranslation()
    const draft = project.invoice || null,
        details = project.quote || null
    const [lists, setLists] = useState(undefined),
        [list, setList] = useState(null),
        [invoices, setInvoices] = useState(undefined),
        [message, setMessage] = useState(null),
        [busy, setBusy] = useState(false)
    const listId = details?.priceList ?? lists?.[0]?.id
    useEffect(() => {
        fetchPriceLists().then(setLists)
    }, [])
    useEffect(() => {
        if (listId == null) return
        let live = true
        fetchPriceList(listId).then((found) => live && setList(found ? {...found, document: normalizePriceList(found.document)} : null))
        return () => {
            live = false
        }
    }, [listId])
    const loadInvoices = () => (projectId != null ? fetchInvoices(projectId).then(setInvoices) : setInvoices([]))
    useEffect(() => {
        loadInvoices()
    }, [projectId])
    // the offerte as it was priced: the start of the invoice, and what the invoice is compared with
    const quote = useMemo(
        () =>
            list && details
                ? quoteOf(project, list.document, {margin: details.margin, vat: details.vat, extras: details.extras, labour: details.labour, optional: details.optional, deposit: details.deposit})
                : null,
        [project, list, details],
    )
    const company = list?.document.company || {}
    const totals = useMemo(() => (draft ? invoiceTotals(draft) : null), [draft])
    const set = (patch) => onChange({...draft, ...patch})
    const setLine = (index, patch) => set({lines: draft.lines.map((line, at) => (at === index ? {...line, ...patch} : line))})
    const problems = draft ? invoiceProblems(draft, totals) : []
    const issue = async () => {
        if (!window.confirm(t(draft.kind === 'credit' ? 'invoice.confirmIssueCredit' : 'invoice.confirmIssue', {total: money(totals.total, locale)}))) return
        setBusy(true)
        const document = invoiceDocument(draft, company)
        const result = await issueInvoice({
            kind: document.kind,
            date: document.date,
            total: document.total.toFixed(2),
            clientName: document.client,
            projectId,
            creditFor: draft.creditFor?.id ?? null,
            document,
        })
        setBusy(false)
        if (!result.ok) return setMessage({kind: 'error', text: result.error})
        setMessage({kind: 'ok', text: t(document.kind === 'credit' ? 'invoice.issuedCredit' : 'invoice.issued', {number: result.body.number})})
        onChange(null)
        loadInvoices()
    }
    const optionalLeft = (quote?.optional?.lines || []).filter((line) => !draft?.lines.some((taken) => taken.text === line.text))
    return (
        <div id="invoice-dialog" className="dlg ui quotedlg" role="dialog" aria-label={t('invoice.title')} onKeyDown={(event) => event.key === 'Escape' && onClose()}>
            <div className="tb">
                <b>{t('invoice.title')}</b>
                <button id="invoice-close" className="sheetInfoBtn" title={t('common.close')} onClick={onClose}>
                    <Icon name="close" />
                </button>
            </div>
            <div className="quotebody">
                {message && (
                    <p id="invoice-message" className={'authmsg ' + (message.kind === 'ok' ? 'info' : 'error')} role="status">
                        {message.text}
                    </p>
                )}
                {projectId == null && <p id="invoice-save-first">{t('invoice.saveFirst')}</p>}
                {invoices?.length > 0 && (
                    <>
                        <b>{t('invoice.issuedTitle')}</b>
                        <InvoiceList id="invoice-issued" invoices={invoices} onChanged={loadInvoices} onCredit={(invoice) => draft && !window.confirm(t('invoice.replaceDraft')) ? null : onChange(creditFrom(invoice))} />
                    </>
                )}
                {!company.name && lists !== undefined && (
                    <p id="invoice-no-company" className="hint">
                        {t('invoice.noCompany')}{' '}
                        <button onClick={() => onManagePrices(listId ?? null)}>{t('quote.managePrices')}</button>
                    </p>
                )}
                {!draft && projectId != null && (
                    <div className="tb" id="invoice-start">
                        <span>{t('invoice.start')}</span>{' '}
                        <button id="invoice-from-quote" className="accent" disabled={!quote} title={quote ? '' : t('invoice.noQuote')} onClick={() => onChange(invoiceFromQuote(quote, details, {labels: {labour: t('quote.labourLine')}}))}>
                            {t('invoice.fromQuote')}
                        </button>{' '}
                        <button id="invoice-empty" onClick={() => onChange(emptyInvoice(details))}>
                            {t('invoice.empty')}
                        </button>
                    </div>
                )}
                {draft && (
                    <>
                        {draft.kind === 'credit' && (
                            <p id="invoice-credit-banner" className="hint">
                                {t('invoice.creditBanner', {number: draft.creditFor?.number || ''})}
                            </p>
                        )}
                        <div className="quotefields">
                            <label className="wide">
                                {t('quote.client')}
                                <span className="clientrow">
                                    <input id="invoice-client" value={draft.client} onChange={(event) => set({client: event.target.value, customerId: null, customer: null})} />
                                    <CustomerPicker id="invoice-customer" value={draft.customerId} typed={draft} onPick={(customer) => set(clientDetailsOf(customer))} />
                                </span>
                            </label>
                            <label>
                                {t('quote.clientAddress')}
                                <input id="invoice-client-address" value={draft.clientAddress} onChange={(event) => set({clientAddress: event.target.value, customer: null})} />
                            </label>
                            <label>
                                {t('customers.fields.vat')}
                                <input id="invoice-client-vat" value={draft.clientVat || ''} onChange={(event) => set({clientVat: event.target.value, customer: null})} />
                            </label>
                            <label>
                                {t('customers.fields.email')}
                                <input id="invoice-client-email" type="email" value={draft.clientEmail || ''} onChange={(event) => set({clientEmail: event.target.value})} />
                            </label>
                            <label>
                                {t('invoice.date')}
                                <input id="invoice-date" type="date" value={draft.date} onChange={(event) => set({date: event.target.value})} />
                            </label>
                            {draft.kind !== 'credit' && (
                                <label>
                                    {t('invoice.dueDays')}
                                    <input id="invoice-due" inputMode="numeric" value={draft.dueDays} onChange={(event) => set({dueDays: event.target.value})} />
                                </label>
                            )}
                            <label>
                                {t('invoice.reference')}
                                <input id="invoice-reference" value={draft.reference} onChange={(event) => set({reference: event.target.value})} />
                            </label>
                            <label>
                                {t('quote.site')}
                                <input id="invoice-site" value={draft.site} onChange={(event) => set({site: event.target.value})} />
                            </label>
                            <label>
                                {t('quote.vat')}
                                <select id="invoice-vat" value={draft.vat} onChange={(event) => set({vat: Number(event.target.value)})}>
                                    {VAT_RATES.map((rate) => (
                                        <option key={rate} value={rate}>
                                            {t('quote.vatRates.' + rate)}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            {draft.kind !== 'credit' && (
                                <label title={t('invoice.prepaidTitle')}>
                                    {t('invoice.prepaid')}
                                    <input id="invoice-prepaid" inputMode="decimal" placeholder={quote?.deposit ? money(quote.deposit.amount, locale) : '0'} value={draft.prepaid} onChange={(event) => set({prepaid: event.target.value})} />
                                </label>
                            )}
                            <label className="wide">
                                {t('invoice.note')}
                                <textarea id="invoice-note" rows={2} value={draft.note || ''} onChange={(event) => set({note: event.target.value})} />
                            </label>
                        </div>
                        <div className="quotetable">
                            <table id="invoice-lines" className="invoicelines">
                                <thead>
                                    <tr>
                                        <th>{t('quote.columns.description')}</th>
                                        <th className="num">{t('quote.columns.qty')}</th>
                                        <th>{t('quote.columns.unit')}</th>
                                        <th className="num">{t('quote.columns.price')}</th>
                                        <th className="num">{t('quote.columns.total')}</th>
                                        <th />
                                    </tr>
                                </thead>
                                <tbody>
                                    {draft.lines.map((line, index) => (
                                        <tr key={index}>
                                            <td>
                                                <input className="text" aria-label={t('quote.columns.description')} value={line.text} onChange={(event) => setLine(index, {text: event.target.value})} />
                                            </td>
                                            <td className="num">
                                                <input className="num invoice-qty" aria-label={t('quote.columns.qty')} value={line.qty} onChange={(event) => setLine(index, {qty: event.target.value})} />
                                            </td>
                                            <td>
                                                <select aria-label={t('quote.columns.unit')} value={line.unit || ''} onChange={(event) => setLine(index, {unit: event.target.value})}>
                                                    {INVOICE_UNITS.map((unit) => (
                                                        <option key={unit} value={unit}>
                                                            {unitLabel(unit) || '—'}
                                                        </option>
                                                    ))}
                                                </select>
                                            </td>
                                            <td className="num">
                                                <input className="num invoice-price" aria-label={t('quote.columns.price')} value={line.price} onChange={(event) => setLine(index, {price: event.target.value})} />
                                            </td>
                                            <td className="num">{money(Math.round((amountOf(line.qty) ?? 1) * (amountOf(line.price) ?? 0) * 100) / 100, locale)}</td>
                                            <td>
                                                <button className="danger" aria-label={t('invoice.removeLine')} onClick={() => set({lines: draft.lines.filter((_, at) => at !== index)})}>
                                                    ×
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot>
                                    <tr>
                                        <td colSpan={4}>{t('quote.subtotal')}</td>
                                        <td id="invoice-subtotal" className="num">
                                            {money(totals.subtotal, locale)}
                                        </td>
                                        <td />
                                    </tr>
                                    <tr>
                                        <td colSpan={4}>{totals.vat.rate === 0 ? t('quote.vatShifted') : t('quote.vatOf', {rate: totals.vat.rate})}</td>
                                        <td className="num">{money(totals.vat.amount, locale)}</td>
                                        <td />
                                    </tr>
                                    <tr className="total">
                                        <td colSpan={4}>{t('quote.total')}</td>
                                        <td id="invoice-total" className="num">
                                            {money(totals.total, locale)}
                                        </td>
                                        <td />
                                    </tr>
                                    {totals.prepaid > 0 && (
                                        <tr>
                                            <td colSpan={4}>{t('invoice.payable')}</td>
                                            <td id="invoice-payable" className="num">
                                                {money(totals.payable, locale)}
                                            </td>
                                            <td />
                                        </tr>
                                    )}
                                </tfoot>
                            </table>
                        </div>
                        <div className="tb">
                            <button id="invoice-add-line" onClick={() => set({lines: [...draft.lines, {text: '', qty: 1, unit: 'st', price: ''}]})}>
                                {t('invoice.addLine')}
                            </button>{' '}
                            {optionalLeft.length > 0 && (
                                <select
                                    id="invoice-add-optional"
                                    value=""
                                    aria-label={t('invoice.addOptional')}
                                    onChange={(event) => {
                                        const line = optionalLeft[Number(event.target.value)]
                                        if (line) set({lines: [...draft.lines, {text: line.text, qty: line.qty, unit: '', price: line.price}]})
                                    }}
                                >
                                    <option value="">{t('invoice.addOptional')}</option>
                                    {optionalLeft.map((line, index) => (
                                        <option key={index} value={index}>
                                            {line.text}
                                        </option>
                                    ))}
                                </select>
                            )}
                        </div>
                        {quote && draft.kind !== 'credit' && (
                            <p id="invoice-compare" className="hint">
                                {t('invoice.compare', {
                                    quote: money(quote.total, locale),
                                    invoice: money(totals.total, locale),
                                    difference: (totals.total >= quote.total ? '+' : '') + money(totals.total - quote.total, locale),
                                })}
                            </p>
                        )}
                        {problems.length > 0 && (
                            <ul id="invoice-problems" className="quoteproblems">
                                {problems.map((problem) => (
                                    <li key={problem}>{t('invoice.problems.' + problem)}</li>
                                ))}
                            </ul>
                        )}
                        <div className="tb" style={{marginTop: 8}}>
                            <button id="invoice-issue" className="accent" disabled={busy || problems.length > 0 || projectId == null} onClick={issue}>
                                {t(draft.kind === 'credit' ? 'invoice.issueCredit' : 'invoice.issue')}
                            </button>{' '}
                            <button id="invoice-discard" className="danger" onClick={() => window.confirm(t('invoice.discardConfirm')) && onChange(null)}>
                                {t('invoice.discard')}
                            </button>
                        </div>
                        <p className="hint">{t('invoice.issueHint')}</p>
                    </>
                )}
            </div>
        </div>
    )
}
