// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The font of the PDF of the sheets. The fonts jsPDF has by itself only know the characters of Western European text: 'Δ30mA', 'Ω' and the
// arrows of 'vervolg op blad 2 →' came out as other characters. Arimo has them, and is as wide as Arial and Helvetica (src/fonts/README.md).
// Only the characters that are used go into the PDF.
import bold from '../../fonts/Arimo-Bold.ttf?url'
import boldItalic from '../../fonts/Arimo-BoldItalic.ttf?url'
import italic from '../../fonts/Arimo-Italic.ttf?url'
import regular from '../../fonts/Arimo-Regular.ttf?url'

export const PDF_FONT = 'Arimo'
// `style` as jsPDF calls it, `face` as the browser does
const STYLES = [
    {style: 'normal', url: regular, face: {}},
    {style: 'bold', url: bold, face: {weight: 'bold'}},
    {style: 'italic', url: italic, face: {style: 'italic'}},
    {style: 'bolditalic', url: boldItalic, face: {weight: 'bold', style: 'italic'}},
]

const binaryString = (buffer) => {
    const bytes = new Uint8Array(buffer)
    let binary = ''
    for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
    return binary
}

const loadStyle = async ({style, url, face}) => {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`${url}: ${response.status}`)
    const buffer = await response.arrayBuffer()
    // svg2pdf lets the browser measure a text that is centred or ends at a point: in the same font, or it lands beside its place
    if (typeof FontFace === 'function') document.fonts.add(await new FontFace(PDF_FONT, buffer, face).load())
    return {style, file: `${PDF_FONT}-${style}.ttf`, data: binaryString(buffer)}
}

let loading = null // the fonts are read once; after a failure the next PDF tries again
const loadFonts = () =>
    (loading ??= Promise.all(STYLES.map(loadStyle)).catch((error) => {
        loading = null
        throw error
    }))

/** Gives the jsPDF document `pdf` the font PDF_FONT in its four styles. */
export async function addPdfFont(pdf) {
    for (const {style, file, data} of await loadFonts()) {
        pdf.addFileToVFS(file, data)
        pdf.addFont(file, PDF_FONT, style)
    }
}

/** A copy of a rendered sheet with every text in PDF_FONT. */
export const inPdfFont = (sheet) => {
    const copy = sheet.cloneNode(true)
    copy.querySelectorAll('[font-family]').forEach((element) => element.removeAttribute('font-family'))
    copy.setAttribute('font-family', PDF_FONT)
    return copy
}
