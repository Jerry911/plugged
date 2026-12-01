// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Sending an offerte or invoice to the client. Plugged itself never sends mail: the electrician's own mail program does. On a tablet or
// phone the share sheet of the device takes the PDF as an attachment (Web Share); elsewhere the PDF is downloaded and the mail program
// opens with the address, subject and text filled in (mailto:), and he attaches the downloaded file.
import {download} from '../project/materialsExport.js'

/** A mailto: address with subject and text. */
export const mailtoUrl = ({to = '', subject = '', body = ''}) =>
    'mailto:' + encodeURIComponent(to.trim()).replace(/%40/g, '@') + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body)

/** Whether the device can share this file (a tablet, a phone, some desktops). */
export const canShareFile = (file) => {
    try {
        return typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && typeof File === 'function' && navigator.canShare({files: [file]})
    } catch {
        return false
    }
}

/**
 * Sends `bytes` (a PDF, or another file) by mail: shared with the mail app when the device can, else downloaded with the mail program
 * opened. Answers 'shared', 'mailto' or 'cancelled' (the share sheet was closed).
 */
export async function sendByMail({to, subject, body, bytes, fileName, type = 'application/pdf'}) {
    const file = typeof File === 'function' && bytes ? new File([bytes], fileName, {type}) : null
    if (file && canShareFile(file)) {
        try {
            await navigator.share({files: [file], title: subject, text: body})
            return 'shared'
        } catch (error) {
            if (error?.name === 'AbortError') return 'cancelled'
            // the share sheet failed: the mail program instead
        }
    }
    if (bytes) download(bytes, fileName, type)
    window.location.href = mailtoUrl({to, subject, body})
    return 'mailto'
}
