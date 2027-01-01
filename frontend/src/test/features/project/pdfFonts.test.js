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

test('a text of the PDF stands where the screen shows it: beside its symbol, centred, measured in its own font', async () => {
    vi.stubGlobal('fetch', readFont)
    const {addPdfFont, inPdfFont, PDF_FONT} = await load(),
        pdf = new jsPDF()
    await addPdfFont(pdf)
    const holder = document.createElement('div')
    holder.innerHTML =
        '<svg><text x="50" y="20" font-size="2" font-weight="bold" text-anchor="middle" dominant-baseline="middle">AB12</text>' +
        '<text x="80" y="30" font-size="2" text-anchor="end">AB12</text><text x="5" y="6" font-size="3">Hal</text></svg>'
    const [centred, ending, plain] = inPdfFont(holder.querySelector('svg'), pdf).querySelectorAll('text'),
        width = (style) => pdf.setFont(PDF_FONT, style).getStringUnitWidth('AB12') * 2
    expect(+centred.getAttribute('x')).toBeCloseTo(50 - width('bold') / 2, 5)
    expect(+centred.getAttribute('y')).toBeCloseTo(20.52, 5)
    expect(centred.hasAttribute('text-anchor') || centred.hasAttribute('dominant-baseline')).toBe(false)
    expect(+ending.getAttribute('x')).toBeCloseTo(80 - width('normal'), 5)
    expect(ending.getAttribute('y')).toBe('30')
    expect([plain.getAttribute('x'), plain.getAttribute('y')]).toEqual(['5', '6'])
    // the sheet on the screen is not touched
    expect(holder.querySelector('text').getAttribute('text-anchor')).toBe('middle')
})
