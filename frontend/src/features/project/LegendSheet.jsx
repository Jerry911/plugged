// SPDX-License-Identifier: AGPL-3.0-only
// Rendering of the legend: as an inline box in free room of a printed situatieschema sheet (PlanLegend) and as a dedicated A4 "Legende"
// sheet at the end of a project when symbols outside AREI Table 2.23 are used on the eendraadschema or did not fit on their plan (LegendSheet).
import Sheet from '../../components/Sheet.jsx'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import SymbolGraphic from '../../symbols/SymbolGraphic.jsx'
import {unionBounds} from '../../symbols/shapeHit.js'
import {LEGEND_KEY_FONT_SIZE} from '../../model/legend.js'

const round2 = (value) => Math.round(value * 100) / 100

// Draws a legend symbol visually centred on (cx, cy) inside its icon slot, using the same colour, line weight and enlargement factor as on the plan.
const LegendIcon = ({entry, cx, cy, size}) => {
    if (entry.questionMark)
        return (
            <text x={cx} y={round2(cy + size * 0.24)} fontSize={round2(Math.max(2.6, size * 0.65))} fontWeight="bold" textAnchor="middle" fill={entry.colour}>
                ?
            </text>
        )
    const drawnSize = size * (entry.planFactor || 1),
        bounds = entry.shapes?.length ? unionBounds(entry.shapes) : null,
        // shift slightly so symbols drawn off-centre on their 24x24 grid sit centred in the legend icon slot
        offsetX = bounds ? ((12 - (bounds.x1 + bounds.x2) / 2) * drawnSize) / 24 : 0,
        offsetY = bounds ? ((12 - (bounds.y1 + bounds.y2) / 2) * drawnSize) / 24 : 0
    return (
        <SymbolGraphic
            shapes={entry.shapes}
            x={round2(cx + offsetX)}
            y={round2(cy + offsetY)}
            size={round2(drawnSize)}
            stroke={entry.colour}
            strokeWidth={entry.strokeWeight}
        />
    )
}

/** Compact legend box placed in free room of a printed situatieschema sheet (null when nothing was placed). */
export function PlanLegend({placed}) {
    if (!placed) return null
    const {x, y, layout, entries, reduced} = placed,
        {cols, colWidths, width, height, rowHeight, headerHeight, padX, padY, iconSize, iconSlot, iconGap, colGap, fontSize, titleFontSize, titleText} = layout,
        colX = []
    let cursor = x + padX
    for (let col = 0; col < cols; col++) {
        colX.push(cursor)
        cursor += colWidths[col] + colGap
    }
    const headerBaseline = y + padY + titleFontSize * 0.9,
        dividerY = y + padY + headerHeight - 0.5,
        rowsTop = y + padY + headerHeight
    return (
        <g className="plan-legend" data-reduced={reduced ? 'true' : undefined}>
            <rect x={x} y={y} width={round2(width)} height={round2(height)} rx="0.8" fill="#fff" stroke="#b8c0ca" strokeWidth="0.3" />
            <text x={round2(x + padX)} y={round2(headerBaseline)} fontSize={titleFontSize} fontWeight="bold" fill="#222">
                {titleText}
            </text>
            {(layout.key || []).map((entry) => (
                <g key={entry.kind} className="plan-legend-colour">
                    <circle cx={round2(x + entry.x + 0.9)} cy={round2(headerBaseline - 0.8)} r="0.9" fill={entry.colour} />
                    <text x={round2(x + entry.x + 2.6)} y={round2(headerBaseline)} fontSize={LEGEND_KEY_FONT_SIZE} fill="#333">
                        {entry.text}
                    </text>
                </g>
            ))}
            <line x1={round2(x + padX)} y1={round2(dividerY)} x2={round2(x + width - padX)} y2={round2(dividerY)} stroke="#d5dbe2" strokeWidth="0.25" />
            {entries.map((entry, index) => {
                const col = index % cols,
                    row = Math.floor(index / cols),
                    cx = colX[col] + iconSlot / 2,
                    cy = rowsTop + (row + 0.5) * rowHeight,
                    textX = colX[col] + iconSlot + iconGap,
                    textY = cy + fontSize * 0.35
                return (
                    <g key={entry.key} className="plan-legend-entry" data-symbol={entry.key}>
                        <LegendIcon entry={entry} cx={cx} cy={cy} size={iconSize} />
                        <text x={round2(textX)} y={round2(textY)} fontSize={fontSize} fill="#111">
                            {entry.name}
                        </text>
                    </g>
                )
            })}
        </g>
    )
}

// Drawing area of the A4 legend sheet below its title ("Legende" at y = 10.3) and above the footer (y = 185).
const SHEET_LEFT = 12,
    SHEET_TOP = 18,
    SHEET_WIDTH = 273,
    SHEET_HEIGHT = 162

/** Dedicated A4 "Legende" sheet at the end of a project for symbols outside AREI Table 2.23 and entries that could not fit on their plan. */
export function LegendSheet({project, entries = [], number, total}) {
    const {t} = useTranslation()
    const count = Math.max(1, entries.length),
        cols = count <= 10 ? 1 : count <= 26 ? 2 : 3,
        rows = Math.ceil(count / cols),
        rowHeight = Math.min(12, SHEET_HEIGHT / Math.max(1, rows)),
        iconSize = Math.min(7.2, rowHeight * 0.72),
        iconSlot = iconSize + 3,
        fontSize = Math.max(2.4, Math.min(3.3, rowHeight * 0.32)),
        colGap = 8,
        colWidth = (SHEET_WIDTH - colGap * (cols - 1)) / cols
    return (
        <Sheet project={project} number={number} total={total} scaleText="" title={t('planPrint.legend.title')}>
            <g className="legend-sheet-entries">
                {entries.map((entry, index) => {
                    const col = Math.floor(index / rows),
                        row = index % rows,
                        left = SHEET_LEFT + col * (colWidth + colGap),
                        cy = SHEET_TOP + (row + 0.5) * rowHeight
                    return (
                        <g key={entry.key} className="legend-sheet-entry" data-symbol={entry.key}>
                            <LegendIcon entry={entry} cx={left + iconSlot / 2} cy={cy} size={iconSize} />
                            <text x={round2(left + iconSlot + 2.5)} y={round2(cy + fontSize * 0.35)} fontSize={round2(fontSize)} fill="#111">
                                {entry.name}
                            </text>
                        </g>
                    )
                })}
            </g>
        </Sheet>
    )
}
