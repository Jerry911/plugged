// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The signature of the client under the offerte (part of QuoteDialog): on the spot, on this device (a tablet), or at home through a link
// the electrician sends him. The link needs a Plugged server the client can reach (not the desktop program). The link that was made is
// kept in the details of the offerte (signLink: {id, token, version, total, created}); when the client signed it, his signature comes in
// here the next time the offerte is opened.
import {useEffect, useState} from 'react'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {createSignRequest, deleteSignRequest, fetchSignRequests, signLink} from '../../api/businessApi.js'
import {sendByMail} from '../business/sendByMail.js'
import {money, quoteNumber, quotePdf} from './quoteExport.js'
import {changedSinceSigning, signDocument, signatureOf} from './signing.js'
import {SignatureForm} from './SignaturePad.jsx'

export default function QuoteSigning({details, quote, company, projectId, desktop, onChange, fileName}) {
    const {t, locale} = useTranslation()
    const [open, setOpen] = useState(false),
        [message, setMessage] = useState(''),
        [busy, setBusy] = useState(false)
    const signature = details.signature || null,
        link = details.signLink || null
    // a link that was sent: did the client sign it in the meantime?
    useEffect(() => {
        if (signature || !link || projectId == null) return
        let live = true
        fetchSignRequests(projectId).then((requests) => {
            const request = live && requests?.find((candidate) => candidate.id === link.id)
            if (request?.signedAt)
                onChange({
                    signature: {...signatureOf({name: request.signerName, image: request.signature, date: request.signedAt, via: 'link'}, {version: link.version}, {total: link.total})},
                })
            else if (live && requests && !request) onChange({signLink: null}) // withdrawn or gone
        })
        return () => {
            live = false
        }
    }, [projectId, link?.id, !!signature])
    const signHere = ({name, image}) => {
        setOpen(false)
        onChange({signature: signatureOf({name, image}, details, quote), signLink: null})
        if (link) deleteSignRequest(link.id)
    }
    const makeLink = async () => {
        setBusy(true)
        const result = await createSignRequest(projectId, signDocument(quote, details, company, locale))
        setBusy(false)
        if (!result.ok) return setMessage(result.error)
        setMessage('')
        if (link) deleteSignRequest(link.id)
        onChange({signLink: {id: result.body.id, token: result.body.token, version: Number(details.version) || 1, total: quote.total, created: result.body.created}})
    }
    const withdraw = async () => {
        if (link) await deleteSignRequest(link.id)
        onChange({signLink: null})
    }
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(signLink(link.token))
            setMessage(t('ai.copied'))
        } catch {
            setMessage(signLink(link.token))
        }
    }
    const mailLink = () =>
        sendByMail({
            to: details.clientEmail || '',
            subject: t('signing.mailSubject', {number: quoteNumber(details), company: company.name || ''}).trim(),
            body: t('signing.mailBody', {client: details.client || '', number: quoteNumber(details), total: money(quote.total, locale), link: signLink(link.token), company: company.name || ''}),
            bytes: quotePdf(quote, details, company, locale),
            fileName,
        })
    const changed = changedSinceSigning(signature, details, quote)
    return (
        <div id="quote-signing" className="quotesigning">
            <b>{t('signing.title')}</b>
            {signature ? (
                <div id="quote-signed" className={'signedbox' + (changed ? ' changed' : '')}>
                    {signature.image && <img src={signature.image} alt="" className="signatureimage" />}
                    <span>
                        {t('signing.signedFor', {
                            name: signature.name,
                            date: new Date(signature.date).toLocaleString(locale),
                            version: signature.version,
                            total: signature.total != null ? money(signature.total, locale) : '',
                        })}
                        {signature.via === 'link' && ' ' + t('signing.viaLink')}
                    </span>
                    {changed && (
                        <span id="quote-signed-changed" className="error">
                            {t('signing.changed')}
                        </span>
                    )}
                    <button id="quote-signature-remove" className="danger" onClick={() => window.confirm(t('signing.removeConfirm')) && onChange({signature: null})}>
                        {t('signing.remove')}
                    </button>
                </div>
            ) : (
                <>
                    <span className="hint"> {t('signing.hint')}</span>
                    <div className="tb">
                        <button id="quote-sign-here" className="accent" onClick={() => setOpen(true)}>
                            {t('signing.here')}
                        </button>{' '}
                        {!desktop && projectId != null && (
                            <button id="quote-sign-link" disabled={busy} onClick={makeLink}>
                                {link ? t('signing.newLink') : t('signing.link')}
                            </button>
                        )}
                    </div>
                    {desktop && <p className="hint">{t('signing.desktop')}</p>}
                    {!desktop && projectId == null && <p className="hint">{t('signing.saveFirst')}</p>}
                    {link && (
                        <div id="quote-link" className="signlink">
                            <input id="quote-link-url" readOnly value={signLink(link.token)} onFocus={(event) => event.target.select()} aria-label={t('signing.link')} />
                            <button id="quote-link-copy" onClick={copy}>
                                {t('ai.copy')}
                            </button>
                            <button id="quote-link-mail" onClick={mailLink}>
                                {t('signing.mailLink')}
                            </button>
                            <button id="quote-link-withdraw" className="danger" onClick={withdraw}>
                                {t('signing.withdraw')}
                            </button>
                            <small>{t('signing.waiting', {version: link.version, total: money(link.total, locale)})}</small>
                        </div>
                    )}
                </>
            )}
            {message && (
                <p id="quote-signing-message" className="hint" role="status">
                    {message}
                </p>
            )}
            {open && (
                <div id="signature-dialog" className="dlg ui signaturedialog" role="dialog" aria-label={t('signing.here')} onKeyDown={(event) => event.key === 'Escape' && setOpen(false)}>
                    <div className="tb">
                        <b>
                            {t('signing.forAgreement')} · {t('quote.title')} {quoteNumber(details)} · {money(quote.total, locale)}
                        </b>
                        <button id="signature-cancel" onClick={() => setOpen(false)}>
                            {t('common.cancel')}
                        </button>
                    </div>
                    <SignatureForm idPrefix="signature" defaultName={details.client || ''} onSign={signHere} agreeText={t('signing.agreeQuote', {number: quoteNumber(details), total: money(quote.total, locale)})} />
                </div>
            )}
        </div>
    )
}
