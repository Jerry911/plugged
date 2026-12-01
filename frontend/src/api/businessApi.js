// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The professional features (backend business/BusinessController): the switch on the account, the clients, the issued invoices and the
// offertes sent to sign; and the page of the link the client signs on (PublicSignController, without signing in).
import {apiFetch, JSON_HEADERS} from './http.js'
import {t} from '../i18n/translate.js'

const problem = async (response) => (await response.json().catch(() => null))?.detail || t('auth.unreachable')

/** A request: {ok, body} or {ok: false, status, error} (the message of the server, or "unreachable"). */
const call = async (url, method = 'GET', body) => {
    try {
        const response = await apiFetch(url, body === undefined ? {method} : {method, headers: JSON_HEADERS, body: JSON.stringify(body)})
        if (!response.ok) return {ok: false, status: response.status, error: await problem(response)}
        return {ok: true, body: response.status === 204 ? null : await response.json()}
    } catch {
        return {ok: false, status: 0, error: t('auth.unreachable')}
    }
}

/** Switches the professional features of the signed-in user: {ok, body: {professional}}. */
export const saveProfessional = (professional) => call('/api/account/professional', 'PUT', {professional})

/** His clients: [{id, name, updated, document}] or null when they cannot be loaded. */
export const fetchCustomers = async () => {
    const result = await call('/api/customers')
    return result.ok && Array.isArray(result.body) ? result.body : null
}
/** A new client (id null) or a changed one: {ok, body: {id, name, updated, document}}. */
export const storeCustomer = (id, document) => (id == null ? call('/api/customers', 'POST', {document}) : call('/api/customers/' + id, 'PUT', {document}))
export const deleteCustomer = (id) => call('/api/customers/' + id, 'DELETE')

/** His issued invoices (those of one project with `projectId`), without documents; null when they cannot be loaded. */
export const fetchInvoices = async (projectId) => {
    const result = await call('/api/invoices' + (projectId != null ? '?project=' + encodeURIComponent(projectId) : ''))
    return result.ok && Array.isArray(result.body) ? result.body : null
}
/** One issued invoice with its document, or null. */
export const fetchInvoice = async (id) => {
    const result = await call('/api/invoices/' + id)
    return result.ok ? result.body : null
}
/** Issues an invoice or creditnota (the server gives the number): {ok, body: invoice} or {ok: false, error}. */
export const issueInvoice = (issue) => call('/api/invoices', 'POST', issue)
/** Paid on `paid` (yyyy-mm-dd) or not (null). */
export const markInvoicePaid = (id, paid) => call('/api/invoices/' + id + '/paid', 'PUT', {paid})

/** The offertes of a project sent to sign, the newest first: [{id, token, created, expires, signedAt, signerName, signature}] or null. */
export const fetchSignRequests = async (projectId) => {
    const result = await call('/api/sign-requests?project=' + encodeURIComponent(projectId))
    return result.ok && Array.isArray(result.body) ? result.body : null
}
/** A link to sign the offerte `document` (as signing.js makes it): {ok, body: {id, token, ...}}. */
export const createSignRequest = (projectId, document) => call('/api/sign-requests', 'POST', {projectId, document})
export const deleteSignRequest = (id) => call('/api/sign-requests/' + id, 'DELETE')

/** The page of the link: {ok, body: {document, created, expires, signedAt, signerName, signature}} or {ok: false, status (404, 410), error}. */
export const fetchPublicSignRequest = (token) => call('/api/public/sign/' + encodeURIComponent(token))
/** The client signs: {ok, body} or {ok: false, status, error}. */
export const signPublicRequest = (token, name, signature) => call('/api/public/sign/' + encodeURIComponent(token), 'POST', {name, signature})

/** The token of the link a client opened (?sign=...), or null. */
export const signTokenFromSearch = (search = window.location.search) => new URLSearchParams(search).get('sign') || null

/** The address of the page a client signs on. */
export const signLink = (token) => window.location.origin + '/?sign=' + encodeURIComponent(token)
