// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Signing an offerte: by the client on the device of the electrician (on the spot, SignatureDialog), or at home through a link (the
// sign request on the server and its page, SignPage). Either way the signature is kept in the details of the offerte (project.quote.signature):
//   {name, date (ISO moment), image (PNG data URL), version, total, via ('device' | 'link')}
// with the version and total it was given for, so a change to the offerte after signing shows.

/** What the page of the link shows: the offerte as it is now (to draw its PDF there too). */
export const signDocument = (quote, details, company, locale) => ({quote, details: {...details, signature: undefined}, company, locale})

/** The signature for these details and this quote. */
export const signatureOf = ({name, image, date = new Date().toISOString(), via = 'device'}, details, quote) => ({
    name: String(name || '').trim(),
    image,
    date,
    version: Number(details?.version) || 1,
    total: quote?.total ?? null,
    via,
})

/** Whether the offerte changed since it was signed: another version or another total. */
export const changedSinceSigning = (signature, details, quote) =>
    !!signature && ((Number(details?.version) || 1) !== signature.version || (quote && signature.total != null && Math.abs(quote.total - signature.total) > 0.005))
