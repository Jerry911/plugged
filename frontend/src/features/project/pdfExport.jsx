// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// PDF export and printing: every sheet of the project (eendraadschema and situatieschema), numbered continuously.
import {BoardSheet} from '../oneWire/BoardSheet.jsx'
import {SituationSheet} from '../situation/SituationSheet.jsx'
import {sheetPlan} from '../../model/boardLayout.js'
import {addPdfFont, inPdfFont} from './pdfFonts.js'

/** All sheets of the project, rendered for the PDF and for printing (see styles/print.css). `className`: where they are (off screen by default). */
export const AllSheets = ({project, className = 'export'}) => (
    <div className={className}>
        {sheetPlan(project).map((sheet) =>
            sheet.kind === 'een' ? (
                <BoardSheet key={sheet.number} project={project} page={sheet.page} board={sheet.board} slice={sheet.slice} number={sheet.number} total={sheet.total} />
            ) : (
                <SituationSheet key={sheet.number} project={project} page={sheet.page} number={sheet.number} total={sheet.total} />
            ),
        )}
    </div>
)

// an A4 landscape page in mm
const PAGE_WIDTH = 297,
    PAGE_HEIGHT = 210

/** Turns the rendered sheets under `container` into a vector PDF (one A4 landscape page per sheet); resolves to the jsPDF document. */
export async function buildPdf(container) {
    // jsPDF and svg2pdf (together about 700 kB) are loaded when a PDF is made, not with the first page
    const [{jsPDF}, {svg2pdf}] = await Promise.all([import('jspdf'), import('svg2pdf.js')]),
        sheets = container.querySelectorAll('svg.sheet'),
        pdf = new jsPDF({orientation: 'landscape', unit: 'mm', format: 'a4'})
    await addPdfFont(pdf)
    for (let index = 0; index < sheets.length; index++) {
        if (index) pdf.addPage()
        await svg2pdf(inPdfFont(sheets[index]), pdf, {x: 0, y: 0, width: PAGE_WIDTH, height: PAGE_HEIGHT})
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
