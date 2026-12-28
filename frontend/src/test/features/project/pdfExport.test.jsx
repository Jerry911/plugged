// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
import {render} from '@testing-library/react'
import {AllSheets, makePdf, pdfFileName} from '../../../features/project/pdfExport.jsx'
import {PDF_FONT} from '../../../features/project/pdfFonts.js'
import {defaultTree} from '../../../model/boardLayout.js'
import {t} from '../../../i18n/translate.js'
import {baseProject as base, node} from '../../utils.jsx'

// the page numbers of the rendered sheets, in order
const pageNumbers = (container) => [...container.querySelectorAll('svg.sheet .sheet-number')].map((text) => text.textContent)

const docs = []
const add = vi.fn(),
    save = vi.fn(),
    s2p = vi.fn(async () => {})
vi.mock('jspdf', () => ({
    jsPDF: class {
        constructor(o) {
            this.o = o
            docs.push(this)
            this.addPage = add
            this.save = save
        }
    },
}))
vi.mock('svg2pdf.js', () => ({svg2pdf: (...a) => s2p(...a)}))
const addPdfFont = vi.fn(async () => {})
vi.mock('../../../features/project/pdfFonts.js', async (original) => ({...(await original()), addPdfFont: (...a) => addPdfFont(...a)}))
const P = () => {
    const p = base()
    p.een = [
        {id: 'e1', name: 'A', tree: [node('x', 'bord')]},
        {id: 'e2', name: 'B', tree: []},
    ]
    return p
}
test('AllSheets renders one sheet per page with global numbering', () => {
    const {container} = render(<AllSheets project={P()} />)
    expect(container.querySelectorAll('svg.sheet')).toHaveLength(3)
    expect(pageNumbers(container).at(-1)).toBe(t('sheet.pageOf', {number: 3, total: 3}))
})
test('makePdf adds pages, renders each svg and saves', async () => {
    const p = P(),
        {container} = render(<AllSheets project={p} />)
    await makePdf(p, container)
    expect(s2p).toHaveBeenCalledTimes(3)
    expect(s2p.mock.calls[0][2]).toEqual({x: 0, y: 0, width: 297, height: 210})
    expect(add).toHaveBeenCalledTimes(2)
    expect(addPdfFont).toHaveBeenCalledWith(docs[0])
    // drawn from copies in the font of the PDF; the sheets themselves keep theirs
    const drawn = s2p.mock.calls.map(([sheet]) => sheet)
    expect(drawn.map((sheet) => sheet.getAttribute('font-family'))).toEqual([PDF_FONT, PDF_FONT, PDF_FONT])
    expect(drawn.flatMap((sheet) => [...sheet.querySelectorAll('[font-family]')])).toHaveLength(0)
    expect(drawn.map((sheet) => sheet.textContent)).toEqual([...container.querySelectorAll('svg.sheet')].map((sheet) => sheet.textContent))
    expect(container.querySelectorAll('svg.sheet [font-family]').length).toBeGreaterThan(0)
    expect(docs[0].o).toMatchObject({orientation: 'landscape', format: 'a4'})
    expect(save).toHaveBeenCalledWith('T.pdf')
})
test('default file name', async () => {
    const p = P()
    p.footer = {}
    const {container} = render(<AllSheets project={p} />)
    await makePdf(p, container)
    expect(save).toHaveBeenLastCalledWith('schema.pdf')
})
test('the PDF is named after the address of the installation, else after the project', () => {
    const footer = {straat: 'Kerkstraat', nr: '12 b001', postcode: '9000', gemeente: 'Gent'}
    expect(pdfFileName({footer})).toBe('Kerkstraat 12 b001, 9000 Gent.pdf')
    expect(pdfFileName({footer: {straat: 'Kerkstraat', nr: '1/2'}})).toBe('Kerkstraat 1 2.pdf')
    expect(pdfFileName({footer: {gemeente: 'Gent'}, name: 'Garage'})).toBe('Gent.pdf')
    expect(pdfFileName({footer: {}, name: ' Garage: nieuw '})).toBe('Garage nieuw.pdf')
    expect(pdfFileName({footer: {}})).toBe('schema.pdf')
})

test('wide boards are exported on several sheets with continuous numbering', () => {
    const p = P()
    p.een[0].tree = defaultTree()
    p.een[0].tree[0].children[0].children = Array.from({length: 40}, (_, i) =>
        node('K' + i, 'kring', [node('s' + i, 'stopcontact')], {p: {polen: 2, amp: 16, curve: 'B', kabel: 'x', kortsl: 3}}),
    )
    const {container} = render(<AllSheets project={p} />)
    const n = container.querySelectorAll('svg.sheet').length
    expect(n).toBeGreaterThan(4)
    expect(pageNumbers(container)).toEqual(Array.from({length: n}, (_, i) => t('sheet.pageOf', {number: i + 1, total: n})))
})
