// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The font of the PDF: the real files in a real jsPDF document.
import {readFileSync} from 'node:fs'
import {basename} from 'node:path'
import {jsPDF} from 'jspdf'

const CHARACTERS = 'Δ30mA 4P - 40A Ra = 25 Ω 0,5 MΩ mm² ← vervolg van blad 1 → ≤ ≥ € é ï ç'
const STYLES = ['normal', 'bold', 'italic', 'bolditalic']
const readFont = async (url) => {
    const file = readFileSync('src/fonts/' + basename(String(url).split('?')[0]))
    return {ok: true, arrayBuffer: async () => file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)}
}
const load = async () => (vi.resetModules(), await import('../../../features/project/pdfFonts.js')) // the module keeps the fonts it read
afterEach(() => vi.unstubAllGlobals())

test('the four styles are read once, and hold every character a schema prints', async () => {
    const fetchFont = vi.fn(readFont)
    vi.stubGlobal('fetch', fetchFont)
    const {addPdfFont, PDF_FONT} = await load(),
        pdf = new jsPDF()
    await addPdfFont(pdf)
    await addPdfFont(new jsPDF())
    expect(fetchFont).toHaveBeenCalledTimes(STYLES.length)
    expect(pdf.getFontList()[PDF_FONT].toSorted()).toEqual(STYLES.toSorted())
    for (const style of STYLES) {
        pdf.setFont(PDF_FONT, style)
        const {metadata} = pdf.getFont()
        for (const character of CHARACTERS) expect(metadata.characterToGlyph(character.codePointAt(0)), style + ' ' + character).toBeGreaterThan(0)
    }
})
test('the browser measures in the same font', async () => {
    const faces = [],
        added = []
    vi.stubGlobal('fetch', readFont)
    vi.stubGlobal(
        'FontFace',
        class {
            constructor(family, _data, descriptors) {
                faces.push([family, descriptors])
            }
            load = async () => this
        },
    )
    Object.defineProperty(document, 'fonts', {configurable: true, value: {add: (face) => added.push(face)}})
    try {
        const {addPdfFont, PDF_FONT} = await load()
        await addPdfFont(new jsPDF())
        expect(faces).toEqual([[PDF_FONT, {}], [PDF_FONT, {weight: 'bold'}], [PDF_FONT, {style: 'italic'}], [PDF_FONT, {weight: 'bold', style: 'italic'}]])
        expect(added).toHaveLength(STYLES.length)
    } finally {
        delete document.fonts
    }
})
test('a font that cannot be read gives no PDF with wrong characters, and is tried again', async () => {
    vi.stubGlobal('fetch', async () => ({ok: false, status: 503}))
    const {addPdfFont, PDF_FONT} = await load(),
        pdf = new jsPDF()
    await expect(addPdfFont(pdf)).rejects.toThrow('503')
    vi.stubGlobal('fetch', readFont)
    await addPdfFont(pdf)
    expect(pdf.getFontList()[PDF_FONT]).toHaveLength(STYLES.length)
})
