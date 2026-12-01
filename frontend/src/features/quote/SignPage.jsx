// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The page of the link an electrician sends to sign his offerte (/?sign=<token>): the client sees the offerte as it was sent, downloads it
// as a PDF and signs it with his name and a drawn signature. No account: whoever has the link can sign, once, until it expires.
import {useEffect, useState} from 'react'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {fetchPublicSignRequest, signPublicRequest} from '../../api/businessApi.js'
import {download} from '../project/materialsExport.js'
import {money, optionalRows, quoteNumber, quotePdf, quoteRows, validUntil} from './quoteExport.js'
import {SignatureForm} from './SignaturePad.jsx'

const dateText = (iso, locale) => (iso ? new Date(iso.length === 10 ? iso + 'T12:00:00Z' : iso).toLocaleDateString(locale) : '')

export default function SignPage({token}) {
    const {t, locale} = useTranslation()
    const [state, setState] = useState({loading: true}),
        [busy, setBusy] = useState(false),
        [error, setError] = useState('')
    useEffect(() => {
        fetchPublicSignRequest(token).then((result) => setState(result.ok ? {request: result.body} : {failed: result.status}))
    }, [token])
    if (state.loading) return <p className="signpage">{t('auth.loading')}</p>
    if (state.failed)
        return (
            <div id="sign-page" className="signpage ui">
                <p id="sign-failed" className="authmsg error">
                    {t(state.failed === 404 ? 'signing.notFound' : state.failed === 410 ? 'signing.expired' : 'auth.unreachable')}
                </p>
            </div>
        )
    const {request} = state,
        {quote, details, company = {}} = request.document || {}
    if (!quote || !details) return <p className="signpage authmsg error">{t('signing.notFound')}</p>
    const signature = request.signedAt ? {name: request.signerName, date: request.signedAt, image: request.signature} : null
    const pdf = () => download(quotePdf(quote, {...details, signature}, company, locale), t('quote.fileName') + '-' + quoteNumber(details).replace(/\s+/g, '-') + '.pdf', 'application/pdf')
    const sign = async ({name, image}) => {
        setBusy(true)
        const result = await signPublicRequest(token, name, image)
        setBusy(false)
        if (!result.ok) return setError(result.error)
        setError('')
        setState({request: result.body})
    }
    return (
        <div id="sign-page" className="signpage ui">
            <header className="signhead">
                {company.logo && <img src={company.logo} alt="" className="signlogo" />}
                <div>
                    <b>{company.name}</b>
                    <small>{[company.address, company.city, company.phone, company.email].filter(Boolean).join(' · ')}</small>
                </div>
            </header>
            <h1>
                {t('quote.title')} {quoteNumber(details)}
            </h1>
            <p>
                {[details.client, details.site].filter(Boolean).join(' · ')}
                <br />
                {t('quote.date')}: {dateText(details.date, locale)} · {t('quote.validUntil')}: {dateText(validUntil(details.date, details.validDays), locale)}
            </p>
            {(details.intro || company.intro) && <p className="signintro">{details.intro || company.intro}</p>}
            <table id="sign-lines" className="businesstable">
                <tbody>
                    {quoteRows(quote, locale).map((row, index) =>
                        row.heading ? (
                            <tr key={index} className="heading">
                                <td colSpan={3}>{row.heading}</td>
                            </tr>
                        ) : (
                            <tr key={index}>
                                <td>{row.text}</td>
                                <td className="num">
                                    {row.qtyText} {row.unit}
                                </td>
                                <td className="num">{money(row.total, locale)}</td>
                            </tr>
                        ),
                    )}
                </tbody>
                <tfoot>
                    <tr>
                        <td colSpan={2}>{t('quote.subtotal')}</td>
                        <td className="num">{money(quote.subtotal, locale)}</td>
                    </tr>
                    <tr>
                        <td colSpan={2}>{quote.vat.rate === 0 ? t('quote.vatShifted') : t('quote.vatOf', {rate: quote.vat.rate})}</td>
                        <td className="num">{money(quote.vat.amount, locale)}</td>
                    </tr>
                    <tr className="total">
                        <td colSpan={2}>{t('quote.total')}</td>
                        <td id="sign-total" className="num">
                            {money(quote.total, locale)}
                        </td>
                    </tr>
                </tfoot>
            </table>
            {quote.optional && (
                <p className="hint">
                    {t('quote.optionalTitle')}: {optionalRows(quote, locale).map((row) => row.text + ' (' + money(row.total, locale) + ')').join(' · ')}
                </p>
            )}
            <p>
                <button id="sign-pdf" onClick={pdf}>
                    {t('quote.downloadPdf')}
                </button>
            </p>
            {signature ? (
                <div id="sign-done" className="authmsg info">
                    {t('signing.signedBy', {name: signature.name, date: new Date(signature.date).toLocaleString(locale)})}
                    {signature.image && <img src={signature.image} alt="" className="signatureimage" />}
                </div>
            ) : (
                <section className="signsection">
                    <h2>{t('signing.forAgreement')}</h2>
                    <SignatureForm idPrefix="sign" defaultName={details.client || ''} busy={busy} onSign={sign} agreeText={t('signing.agreeQuote', {number: quoteNumber(details), total: money(quote.total, locale)})} />
                    {error && (
                        <p id="sign-error" className="authmsg error">
                            {error}
                        </p>
                    )}
                </section>
            )}
        </div>
    )
}
