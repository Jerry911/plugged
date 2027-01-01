// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// A CAD file as lines per layer (model/cad.js), read in a worker of its own (cad.worker.js; it goes away again, with its memory).
import {MAX_FILE_BYTES} from '../../model/underlay.js'
import {megabytes, UnderlayError} from './underlayImage.js'

export const CAD_ACCEPT = '.dwg,.dxf'
export const isCad = (file) => /\.(dwg|dxf)$/i.test(file.name || '')
// a damaged file can keep the reader busy for ever
const TIMEOUT_MS = 60_000

/** What is drawn in a DWG or DXF file (model/cad.js flattenCad). Throws an UnderlayError with a message for the user. */
export async function readCad(file, t) {
    if (file.size > MAX_FILE_BYTES) throw new UnderlayError(t('underlay.fileTooLarge', {size: megabytes(file.size), max: megabytes(MAX_FILE_BYTES)}))
    const buffer = await file.arrayBuffer(),
        worker = new Worker(new URL('./cad.worker.js', import.meta.url), {type: 'module'})
    try {
        const cad = await new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS)
            worker.onmessage = ({data}) => {
                clearTimeout(timer)
                if (data.error) reject(new Error(data.error))
                else resolve(data.cad)
            }
            worker.onerror = (event) => {
                clearTimeout(timer)
                reject(new Error(event.message || 'worker'))
            }
            worker.postMessage({buffer, dxf: /\.dxf$/i.test(file.name)}, [buffer])
        })
        if (!cad.lines.length && !cad.fills.length) throw new Error('empty')
        return cad
    } catch (error) {
        throw new UnderlayError(t(error.message === 'empty' ? 'cad.empty' : 'cad.unreadable'))
    } finally {
        worker.terminate()
    }
}
