// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// PDF export and printing: every sheet of the project (eendraadschema and situatieschema), numbered continuously.
import {BoardSheet} from '../oneWire/BoardSheet.jsx'
import {SituationSheet} from '../situation/SituationSheet.jsx'
import {LegendSheet} from './LegendSheet.jsx'
import {sheetPlan} from '../../model/boardLayout.js'
import {svgSheetSize} from '../../model/planPaper.js'
import {addPdfFont, inPdfFont} from './pdfFonts.js'

/** All sheets of the project, rendered for the PDF and for printing (see styles/print.css). `className`: where they are (off screen by default). */
export const AllSheets = ({project, className = 'export'}) => (
    <div className={className}>
        {sheetPlan(project).map((sheet, index) => {
            if (sheet.kind === 'een')
                return <BoardSheet key={sheet.number} project={project} page={sheet.page} board={sheet.board} slice={sheet.slice} number={sheet.number} total={sheet.total} />
            if (sheet.kind === 'blank')
                return (
                    <svg key={'blank-' + index} className="sheet sheet-blank" viewBox="0 0 297 210" aria-hidden="true">
                        <rect width="297" height="210" fill="#fff" />
                    </svg>
                )
            if (sheet.kind === 'legend') return <LegendSheet key={sheet.number} project={project} entries={sheet.entries} number={sheet.number} total={sheet.total} />
            if (sheet.kind === 'sit')
                return (
                    <SituationSheet
                        key={sheet.number}
                        project={project}
                        page={sheet.page}
                        paper={sheet.paper}
                        kinds={sheet.kinds}
                        title={sheet.title}
                        number={sheet.number}
                        total={sheet.total}
                    />
                )
            return <SituationSheet key={sheet.number} project={project} page={sheet.page} number={sheet.number} total={sheet.total} />
        })}
    </div>
)

/** Turns the rendered sheets under `container` into a vector PDF (supporting mixed A4/A3 landscape sheets and blank duplex alignment pages); resolves to the jsPDF document. */
export async function buildPdf(container) {
    // jsPDF and svg2pdf (together about 700 kB) are loaded when a PDF is made, not with the first page
    const [{jsPDF}, {svg2pdf}] = await Promise.all([import('jspdf'), import('svg2pdf.js')]),
        sheets = container.querySelectorAll('svg.sheet'),
        first = svgSheetSize(sheets[0]),
        pdf = new jsPDF({orientation: 'landscape', unit: 'mm', format: first.format})
    await addPdfFont(pdf)
    for (let index = 0; index < sheets.length; index++) {
        const sheet = sheets[index],
            size = svgSheetSize(sheet)
        if (index) pdf.addPage(size.format, 'landscape')
        if (!sheet.classList.contains('sheet-blank')) await svg2pdf(inPdfFont(sheet, pdf), pdf, {x: 0, y: 0, width: size.width, height: size.height})
    }
    return pdf
}

/**
 * The name of the PDF file of a project: the address of the installation from the Kaderinfo ("Grensstraat 80 b001, 2950 Kapellen.pdf"),
 * else the name of the project, else "schema". Characters a file name cannot have (Windows) are left out.
 */
export const pdfFileName = (project) => {
    const footer = project.footer || {},
        join = (parts, separator) => parts.map((part) => String(part || '').trim()).filter(Boolean).join(separator),
        address = join([join([footer.straat, footer.nr], ' '), join([footer.postcode, footer.gemeente], ' ')], ', '),
        name = (address || String(project.name || '').trim() || footer.titel || 'schema').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
    return (name.replace(/[. ]+$/, '') || 'schema') + '.pdf'
}

/** Turns the rendered sheets under `container` into a vector PDF (one A4 landscape page per sheet) and downloads it. */
export async function makePdf(project, container) {
    const pdf = await buildPdf(container)
    pdf.save(pdfFileName(project))
}
