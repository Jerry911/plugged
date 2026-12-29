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
            this.setFont = () => this
            this.getStringUnitWidth = (text) => text.length * 0.5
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

test('A3 paper exports mixed A4 (eendraadschema, legend) and A3 (floor plans) pages in buildPdf', async () => {
    add.mockClear()
    s2p.mockClear()
    const p = {
        ...base(),
        planStyle: {paper: 'a3'},
        een: [{id: 'e1', name: 'Hoofd', tree: [node('A', 'aansluiting', [node('B', 'bord', [node('K', 'kring', [node('R', 'relais'), node('S', 'stopcontact')])])])]}],
        sit: [{id: 's1', name: 'Gelijkvloers', walls: [{id: 'w1', x1: 40, y1: 40, x2: 140, y2: 40}], items: [{id: 'i1', kind: 'sym', node: 'S', x: 60, y: 60, s: 7}]}],
    }
    const {container} = render(<AllSheets project={p} />)
    const sheets = [...container.querySelectorAll('svg.sheet')]
    expect(sheets.map((svg) => svg.getAttribute('viewBox'))).toEqual(['0 0 297 210', '0 0 420 297', '0 0 297 210'])
    expect(sheets[1].classList.contains('sheet-a3')).toBe(true)

    await makePdf(p, container)
    expect(add.mock.calls).toEqual([
        ['a3', 'landscape'],
        ['a4', 'landscape'],
    ])
    expect(s2p.mock.calls.map((call) => call[2])).toEqual([
        {x: 0, y: 0, width: 297, height: 210},
        {x: 0, y: 0, width: 420, height: 297},
        {x: 0, y: 0, width: 297, height: 210},
    ])
})

test('duplex paper inserts an unnumbered blank PDF page when a recto plan would fall on an even page', async () => {
    add.mockClear()
    s2p.mockClear()
    const p = {
        ...base(),
        planStyle: {paper: 'duplex'},
        een: [{id: 'e1', name: 'Hoofd', tree: [node('A', 'aansluiting', [node('B', 'bord', [node('K', 'kring', [node('S', 'stopcontact'), node('L', 'lichtpunt')])])])]}],
        sit: [
            {
                id: 's1',
                name: 'Gelijkvloers',
                walls: [{id: 'w1', x1: 40, y1: 40, x2: 140, y2: 40}],
                items: [
                    {id: 'i1', kind: 'sym', node: 'S', x: 60, y: 60, s: 7},
                    {id: 'i2', kind: 'sym', node: 'L', x: 90, y: 60, s: 7},
                ],
            },
        ],
    }
    const {container} = render(<AllSheets project={p} />)
    const sheets = [...container.querySelectorAll('svg.sheet')]
    // 1 een + 1 blank + 2 duplex sides = 4 PDF pages, 3 numbered sheets
    expect(sheets).toHaveLength(4)
    expect(sheets[1].classList.contains('sheet-blank')).toBe(true)
    expect(pageNumbers(container)).toEqual([
        t('sheet.pageOf', {number: 1, total: 3}),
        t('sheet.pageOf', {number: 2, total: 3}),
        t('sheet.pageOf', {number: 3, total: 3}),
    ])
    await makePdf(p, container)
    expect(add).toHaveBeenCalledTimes(3)
    // blank page is added to the PDF but svg2pdf is not called on it
    expect(s2p).toHaveBeenCalledTimes(3)
})
