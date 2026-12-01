// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The clients of a professional user (Account › Klanten, backend business/CustomerEntity): a company (with a VAT number: it gets its
// invoices over Peppol) or a private person (without: a PDF by mail is enough).
//   {name, contact, street, postcode, city, country, vat, email, phone, reference}

export const CUSTOMER_FIELDS = ['name', 'contact', 'street', 'postcode', 'city', 'country', 'vat', 'email', 'phone', 'reference']

/** A new client: in Belgium, nothing filled in. */
export const emptyCustomer = () => ({name: '', contact: '', street: '', postcode: '', city: '', country: 'BE', vat: '', email: '', phone: '', reference: ''})

/** A client as stored, with every field a string. */
export const normalizeCustomer = (document) => {
    const customer = emptyCustomer()
    for (const field of CUSTOMER_FIELDS) if (document && typeof document[field] === 'string') customer[field] = document[field]
    customer.country = (customer.country || 'BE').trim().toUpperCase().slice(0, 2) || 'BE'
    return customer
}

/** A VAT number as it is written on an invoice: BE0123456749 (spaces, dots and dashes away, upper case); '' for none. */
export const cleanVat = (vat) => String(vat || '').replace(/[\s.\-/]/g, '').toUpperCase()

/** A Belgian enterprise number (KBO/BCE) is right: 10 digits, the last two 97 minus the first eight modulo 97. */
export const validBelgianNumber = (digits) => /^[01]\d{9}$/.test(digits) && 97 - (Number(digits.slice(0, 8)) % 97) === Number(digits.slice(8))

/** The KBO number (10 digits) of a Belgian VAT number, or '' when it is not one. Also from a bare number of 9 or 10 digits. */
export const kboOf = (vat) => {
    const clean = cleanVat(vat),
        digits = clean.startsWith('BE') ? clean.slice(2) : /^\d{9,10}$/.test(clean) ? clean : ''
    if (!digits) return ''
    return digits.length === 9 ? '0' + digits : digits.length === 10 ? digits : ''
}

/** Whether the VAT number is wrong as typed: a Belgian one that does not check out (other countries are not checked). */
export const vatProblem = (vat) => {
    const clean = cleanVat(vat)
    if (!clean) return false
    if (clean.startsWith('BE') || /^\d+$/.test(clean)) return !validBelgianNumber(kboOf(clean))
    return !/^[A-Z]{2}[0-9A-Z]{2,13}$/.test(clean)
}

/** A company (it has a VAT number): its invoices go over Peppol. */
export const isBusiness = (customer) => !!cleanVat(customer?.vat)

/** The Peppol address of a Belgian company: 0208:0123456749 (scheme 0208 = KBO number); null for others. */
export const peppolIdOf = (customer) => {
    const kbo = isBusiness(customer) && (cleanVat(customer.vat).startsWith('BE') || /^\d+$/.test(cleanVat(customer.vat))) ? kboOf(customer.vat) : ''
    return kbo && validBelgianNumber(kbo) ? {scheme: '0208', id: kbo} : null
}

/** The address on one line: "Straat 1, 9000 Gent" (the country when not Belgium). */
export const customerAddress = (customer) =>
    [customer?.street, [customer?.postcode, customer?.city].filter(Boolean).join(' '), customer?.country && customer.country !== 'BE' ? customer.country : '']
        .map((part) => (part || '').trim())
        .filter(Boolean)
        .join(', ')

/** "9000 Gent" split in postcode and city (the company of a price list has them in one field). */
export const splitCity = (text) => {
    const match = String(text || '')
        .trim()
        .match(/^(?:([A-Z]{1,2})-)?(\d{4,5})\s+(.+)$/)
    return match ? {postcode: match[2], city: match[3], country: match[1] || ''} : {postcode: '', city: String(text || '').trim(), country: ''}
}

/** The client of an offerte or invoice from a client of the register: the fields the documents print. */
export const clientDetailsOf = (customer) => ({
    customerId: customer.id ?? null,
    client: customer.name,
    clientAddress: customerAddress(customer),
    clientVat: cleanVat(customer.vat),
    clientEmail: (customer.email || '').trim(),
    customer: normalizeCustomer(customer),
})
