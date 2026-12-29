// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
import {useTranslation} from '../i18n/I18nProvider.jsx'
import {MEASUREMENT_BOXES, measurementValue} from '../model/measurements.js'
import {sheetSizeOf} from '../model/planPaper.js'

/** Font size (mm) of the titles of the footer (Titel, Adres, ...): the eendraadschema is never drawn with smaller text (see MM_PER_UNIT). */
export const FOOTER_TITLE_FONT_SIZE = 2.2

const joinFilled = (parts, separator = ' ') => parts.filter((part) => part && String(part).trim()).join(separator)

// Cell positions [x, width] in the 20 mm title block: spread proportionally across the 410 mm width of A3 while keeping text sizes identical.
const FOOTER_COLUMNS = {
    a4: {ean: [5, 70], straat: [75, 75], eigenaar: [150, 50], tekenaar: [200, 35], datum: [235, 33], rev: [268, 24]},
    a3: {ean: [5, 100], straat: [105, 110], eigenaar: [215, 72], tekenaar: [287, 50], datum: [337, 45], rev: [382, 33]},
}
// Measurement boxes on A3 aligned under the wider address (105..215) and owner (215..287) columns.
const A3_MEASUREMENTS = {
    aardingsweerstand: {x: 106, from: 111, to: 146, cell: [105, 154]},
    isolatieweerstand: {x: 155, from: 162.5, to: 205, cell: [154, 215]},
    meetdatum: {x: 216, from: 233, to: 285.5, cell: [215, 287]},
}

/**
 * A landscape sheet (A4: 297 x 210 mm by default; A3: 420 x 297 mm when `paper === 'a3'`) with the 20 mm title block fixed at the bottom.
 * With onFooter the footer cells are clickable to edit them (onFooter(fieldKey)); with a sheetId they get the ids `<sheetId>-footer-<field>`
 * (a page can show several sheets, so the ids are scoped to the sheet).
 * title: the name of the page (pageTitle, '' = nothing), on the height titleY where the drawing leaves room.
 */
export default function Sheet({project, number, total = 2, children, svgRef, onFooter, sheetId, scaleText, title, titleY = 10.3, paper = 'a4', ...svgProps}) {
    const {t} = useTranslation()
    const footer = project.footer || {},
        isA3 = paper === 'a3',
        size = sheetSizeOf(paper),
        columns = isA3 ? FOOTER_COLUMNS.a3 : FOOTER_COLUMNS.a4,
        footerTop = size.footerTop,
        dividerY = footerTop + 13,
        footerBottom = footerTop + 20,
        frameWidth = size.width - 10,
        frameHeight = size.height - 10,
        measurements = isA3 ? MEASUREMENT_BOXES.map((box) => ({...box, ...A3_MEASUREMENTS[box.field]})) : MEASUREMENT_BOXES
    // [x, width, field that opens when clicked, label, value]
    const cells = [
        [...columns.ean, 'ean', t('sheet.cells.ean'), footer.ean],
        [...columns.straat, 'straat', t('sheet.cells.address'), joinFilled([joinFilled([footer.straat, footer.nr]), joinFilled([footer.postcode, footer.gemeente])], ', ')],
        [...columns.eigenaar, 'eigenaar', t('sheet.cells.owner'), footer.eigenaar],
        [...columns.tekenaar, 'tekenaar', t('sheet.cells.drawnBy'), footer.tekenaar],
        [...columns.datum, 'datum', t('sheet.cells.date'), footer.datum],
        [...columns.rev, 'rev', t('sheet.cells.revision'), footer.rev],
    ]
    const [datumX, datumWidth] = columns.datum
    return (
        <svg ref={svgRef} id={sheetId} {...svgProps} className={isA3 ? 'sheet sheet-a3' : 'sheet'} viewBox={`0 0 ${size.width} ${size.height}`}>
            <rect x="5" y="5" width={frameWidth} height={frameHeight} fill="none" stroke="#000" strokeWidth=".6" />
            {children}
            {title && (
                <text className="sheet-title" x="8" y={titleY} fontSize="3.8" fontWeight="700">
                    {title}
                </text>
            )}
            <g stroke="#000" strokeWidth=".3" fill="#000">
                <rect x="5" y={footerTop} width={frameWidth} height="20" fill="#fff" />
                {cells.map(([x, width, field, label, value]) => (
                    <g key={field}>
                        <line x1={x} y1={footerTop} x2={x} y2={footerBottom} />
                        <text x={x + 1} y={footerTop + 3.5} fontSize={FOOTER_TITLE_FONT_SIZE} fill="#666" stroke="none">
                            {label}
                        </text>
                        {value ? (
                            <text x={x + 1} y={footerTop + 10} fontSize="3.6" fill="#000" stroke="none">
                                {value}
                            </text>
                        ) : (
                            onFooter && (
                                <text x={x + 1} y={footerTop + 10} fontSize="2.8" fontStyle="italic" fill="#aaa" stroke="none">
                                    {t('sheet.clickToFill')}
                                </text>
                            )
                        )}
                        {onFooter && (
                            <rect
                                id={sheetId && `${sheetId}-footer-${field}`}
                                className="fcell"
                                x={x}
                                y={footerTop}
                                width={width}
                                height="13"
                                stroke="none"
                                onClick={() => onFooter(field)}
                            />
                        )}
                    </g>
                ))}
                <line x1="5" y1={dividerY} x2={5 + frameWidth} y2={dividerY} />
                <text x="6" y={footerTop + 18} fontSize="3" stroke="none">
                    {joinFilled([footer.stelsel, footer.dossier ? t('sheet.dossier', {number: footer.dossier}) : ''], ' - ')}
                </text>
                {/* the measurements for the inspection (Kaderinfo → Metingen) in the lower row under the address and the owner: always there,
                    with a dotted line to write on by hand where nothing is filled in yet (the inspector often measures them himself) */}
                <g className="sheet-measurements" stroke="none">
                    {measurements.map(({field, label, x, from, to, unit}) => {
                        const value = measurementValue(footer, field)
                        return (
                            <g key={field} className={'sheet-measurement' + (value ? ' filled' : '')} data-field={field}>
                                <text x={x} y={footerTop + 17.8} fontSize="2.6">
                                    {t(label)}
                                </text>
                                {value ? (
                                    <text className="sheet-measurement-value" x={(from + to) / 2} y={footerTop + 17.8} fontSize="3" textAnchor="middle">
                                        {value}
                                    </text>
                                ) : (
                                    <line className="sheet-measurement-blank" x1={from} y1={footerTop + 18.4} x2={to} y2={footerTop + 18.4} stroke="#000" strokeWidth=".2" strokeDasharray=".5 .7" />
                                )}
                                {unit && (
                                    <text x={to + 1} y={footerTop + 17.8} fontSize="2.6">
                                        {unit}
                                    </text>
                                )}
                            </g>
                        )
                    })}
                </g>
                {/* the scale: its own box in the lower row, under the date */}
                <text id={sheetId && sheetId + '-scale'} className="sheet-scale" x={datumX + 1} y={footerTop + 18} fontSize="3" stroke="none">
                    <tspan fontSize={FOOTER_TITLE_FONT_SIZE} fill="#666">
                        {t('sheet.cells.scale')}
                    </tspan>{' '}
                    {scaleText ?? (footer.schaal || '')}
                </text>
                {onFooter && (
                    <rect
                        id={sheetId && `${sheetId}-footer-dossier`}
                        className="fcell"
                        x="5"
                        y={dividerY}
                        width={datumX - 5}
                        height="7"
                        stroke="none"
                        onClick={() => onFooter('dossier')}
                    />
                )}
                {onFooter &&
                    measurements.map(({field, cell}) => (
                        <rect
                            key={field}
                            id={sheetId && `${sheetId}-footer-${field}`}
                            className="fcell"
                            x={cell[0]}
                            y={dividerY}
                            width={cell[1] - cell[0]}
                            height="7"
                            stroke="none"
                            onClick={() => onFooter(field)}
                        />
                    ))}
                {onFooter && (
                    <rect
                        id={sheetId && `${sheetId}-footer-schaal`}
                        data-tour="sheet-scale"
                        className="fcell"
                        x={datumX}
                        y={dividerY}
                        width={datumWidth}
                        height="7"
                        stroke="none"
                        onClick={() => onFooter('schaal')}
                    />
                )}
                <text id={sheetId && sheetId + '-number'} className="sheet-number" x={size.width - 11} y={footerTop + 18} fontSize="3" textAnchor="end" stroke="none">
                    {t('sheet.pageOf', {number, total})}
                </text>
            </g>
        </svg>
    )
}
