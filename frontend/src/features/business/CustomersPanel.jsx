// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Account › Klanten (professional): the clients of the electrician, to pick in an offerte or invoice instead of typing them again. A
// company has a VAT number: its invoices go over Peppol (to its KBO number); a private person gets the PDF.
// CustomerPicker: the choice of a client in the offerte and the invoice.
import {useEffect, useState} from 'react'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {deleteCustomer, fetchCustomers, storeCustomer} from '../../api/businessApi.js'
import {CUSTOMER_FIELDS, customerAddress, emptyCustomer, isBusiness, normalizeCustomer, peppolIdOf, splitCity, vatProblem} from '../../model/customers.js'

/** The form of one client. */
function CustomerForm({customer, onSave, onCancel, busy}) {
    const {t} = useTranslation()
    const [draft, setDraft] = useState(customer)
    const set = (field) => (event) => setDraft({...draft, [field]: event.target.value})
    const wrongVat = vatProblem(draft.vat),
        peppol = peppolIdOf(draft)
    return (
        <form
            id="customer-form"
            className="customerform"
            onSubmit={(event) => {
                event.preventDefault()
                onSave(draft)
            }}
        >
            {CUSTOMER_FIELDS.map((field) => (
                <label key={field} className={field === 'name' || field === 'street' ? 'wide' : ''}>
                    {t('customers.fields.' + field)}
                    <input
                        id={'customer-' + field}
                        value={draft[field]}
                        maxLength={field === 'country' ? 2 : 200}
                        type={field === 'email' ? 'email' : 'text'}
                        aria-invalid={field === 'vat' && wrongVat ? true : undefined}
                        onChange={set(field)}
                    />
                </label>
            ))}
            <p id="customer-peppol" className={'hint' + (wrongVat ? ' error' : '')}>
                {wrongVat ? t('customers.wrongVat') : peppol ? t('customers.peppol', {id: peppol.scheme + ':' + peppol.id}) : t('customers.private')}
            </p>
            <div className="tb">
                <button id="customer-save" className="accent" type="submit" disabled={busy || !draft.name.trim()}>
                    {t('customers.save')}
                </button>{' '}
                <button type="button" id="customer-cancel" onClick={onCancel}>
                    {t('common.cancel')}
                </button>
            </div>
        </form>
    )
}

export default function CustomersPanel() {
    const {t} = useTranslation()
    const [customers, setCustomers] = useState(undefined),
        [editing, setEditing] = useState(null), // {id, document}
        [message, setMessage] = useState({kind: '', text: ''}),
        [busy, setBusy] = useState(false),
        [search, setSearch] = useState('')
    const load = async () => setCustomers(await fetchCustomers())
    useEffect(() => {
        load()
    }, [])
    const save = async (document) => {
        setBusy(true)
        const result = await storeCustomer(editing.id, normalizeCustomer(document))
        setBusy(false)
        if (!result.ok) return setMessage({kind: 'error', text: result.error})
        setMessage({kind: 'ok', text: t('customers.saved', {name: result.body.name})})
        setEditing(null)
        load()
    }
    const remove = async (customer) => {
        if (!window.confirm(t('customers.deleteConfirm', {name: customer.name}))) return
        const result = await deleteCustomer(customer.id)
        setMessage(result.ok ? {kind: 'ok', text: t('customers.deleted', {name: customer.name})} : {kind: 'error', text: result.error})
        load()
    }
    const shown = (customers || []).filter((customer) => !search.trim() || JSON.stringify(customer.document).toLowerCase().includes(search.trim().toLowerCase()))
    return (
        <div id="customers-panel" className="accountpanel">
            <section className="accountcard">
                <h2>{t('customers.title')}</h2>
                <p>{t('customers.intro')}</p>
                {message.text && (
                    <p id="customers-message" className={'authmsg ' + (message.kind === 'ok' ? 'info' : 'error')} role="status">
                        {message.text}
                    </p>
                )}
                {customers === null && <p id="customers-unavailable">{t('customers.unavailable')}</p>}
                {editing ? (
                    <CustomerForm customer={normalizeCustomer(editing.document)} busy={busy} onSave={save} onCancel={() => setEditing(null)} />
                ) : (
                    <div className="tb">
                        <button id="customers-new" className="accent" onClick={() => setEditing({id: null, document: emptyCustomer()})}>
                            {t('customers.new')}
                        </button>{' '}
                        {customers?.length > 5 && <input id="customers-search" placeholder={t('pricing.search')} aria-label={t('pricing.search')} value={search} onChange={(event) => setSearch(event.target.value)} />}
                    </div>
                )}
                {customers?.length === 0 && !editing && <p id="customers-none">{t('customers.none')}</p>}
                {shown.length > 0 && (
                    <table id="customers-list" className="businesstable">
                        <thead>
                            <tr>
                                <th>{t('customers.fields.name')}</th>
                                <th>{t('customers.address')}</th>
                                <th>{t('customers.fields.vat')}</th>
                                <th>{t('customers.fields.email')}</th>
                                <th />
                            </tr>
                        </thead>
                        <tbody>
                            {shown.map((customer) => (
                                <tr key={customer.id} data-customer={customer.id}>
                                    <td>
                                        <b>{customer.name}</b>
                                        {customer.document.contact && <small> · {customer.document.contact}</small>}
                                    </td>
                                    <td>{customerAddress(customer.document)}</td>
                                    <td>{isBusiness(customer.document) ? customer.document.vat : <small>{t('customers.privatePerson')}</small>}</td>
                                    <td>{customer.document.email}</td>
                                    <td className="actions">
                                        <button className="customer-edit" onClick={() => setEditing(customer)}>
                                            {t('customers.edit')}
                                        </button>{' '}
                                        <button className="danger customer-delete" onClick={() => remove(customer)}>
                                            {t('pricing.delete')}
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </section>
        </div>
    )
}

/**
 * The client of an offerte or invoice: a choice from the register, and storing the one typed in it. `onPick(customer)` with
 * {id, ...document}; `typed` {client, clientAddress, clientVat, clientEmail}: what is in the form now.
 */
export function CustomerPicker({id, value, onPick, typed}) {
    const {t} = useTranslation()
    const [customers, setCustomers] = useState(undefined),
        [stored, setStored] = useState('')
    useEffect(() => {
        let live = true
        fetchCustomers().then((list) => live && setCustomers(list))
        return () => {
            live = false
        }
    }, [])
    if (!customers) return null
    const known = customers.some((customer) => customer.id === value)
    const store = async () => {
        const [street, ...rest] = String(typed.clientAddress || '').split(/,\s*/),
            place = splitCity(rest.join(', '))
        const document = normalizeCustomer({
            name: typed.client,
            street: rest.length ? street : '',
            postcode: place.postcode,
            city: rest.length ? place.city : street,
            vat: typed.clientVat || '',
            email: typed.clientEmail || '',
        })
        const result = await storeCustomer(null, document)
        if (!result.ok) return setStored(result.error)
        setCustomers([...customers, result.body])
        setStored(t('customers.saved', {name: result.body.name}))
        onPick({id: result.body.id, ...result.body.document})
    }
    return (
        <span className="customerpicker">
            <select
                id={id}
                value={known ? value : ''}
                aria-label={t('customers.pick')}
                onChange={(event) => {
                    const customer = customers.find((candidate) => String(candidate.id) === event.target.value)
                    if (customer) onPick({id: customer.id, ...customer.document})
                }}
            >
                <option value="">{customers.length ? t('customers.pick') : t('customers.none')}</option>
                {customers.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                        {customer.name}
                    </option>
                ))}
            </select>
            {!known && typed?.client?.trim() && (
                <button type="button" id={id + '-store'} title={t('customers.storeTitle')} onClick={store}>
                    {t('customers.store')}
                </button>
            )}
            {stored && <small id={id + '-stored'}> {stored}</small>}
        </span>
    )
}
