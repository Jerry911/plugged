// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The front view of the distribution boards of a page of the bedradingsschema (model/dinBoard.js): the enclosure with its DIN rails, the
// modular devices on them and the comb busbars. Drawn black on white like the rest of the sheet; the empty modules, the place a device or
// rail will land and the selection only show in the editor.
import {
    barSpans,
    boardGeometry,
    boardsById,
    CONDUCTOR_COLOURS,
    deviceRect,
    deviceTerminals,
    DIN_TYPES,
    railGeometry,
    railTeeth,
    widthOf,
} from '../../model/dinBoard.js'

const SELECTION_COLOUR = '#0a6cff'
const INK = '#000'
const FACE = '#fbfbfb'
const BAND = '#e4e4e4'
const RAIL_GREY = '#d6d6d6'

const round2 = (value) => Math.round(value * 100) / 100

/** The toggle of a protective device: a dark handle in the middle of the face, as wide as the device allows. */
const Lever = ({cx, cy, width, mw, tall = 1, share = 0.62}) => {
    const w = Math.min(width * share, Math.max(mw * 0.42, width - mw * 0.5)),
        h = mw * tall
    return (
        <>
            <rect
                x={round2(cx - w / 2 - mw * 0.08)}
                y={round2(cy - h / 2 - mw * 0.08)}
                width={round2(w + mw * 0.16)}
                height={round2(h + mw * 0.16)}
                fill="#fff"
                stroke={INK}
                strokeWidth={round2(mw * 0.04)}
            />
            <rect x={round2(cx - w / 2)} y={round2(cy - h / 2)} width={round2(w)} height={round2(h * 0.5)} fill="#333" />
        </>
    )
}

/** What the front of a device shows besides its texts: a handle, a test button, a display, ... (style of DIN_TYPES). */
const DeviceFace = ({style, rect, mw}) => {
    const width = rect.x1 - rect.x0,
        cx = (rect.x0 + rect.x1) / 2,
        cy = rect.y0 + (rect.y1 - rect.y0) * 0.535,
        line = {fill: 'none', stroke: INK, strokeWidth: round2(mw * 0.05)}
    switch (style) {
        case 'breaker':
        case 'fuse':
            return style === 'fuse' ? (
                <rect
                    x={round2(cx - Math.min(width * 0.3, mw * 0.3))}
                    y={round2(cy - mw * 0.7)}
                    width={round2(Math.min(width * 0.6, mw * 0.6))}
                    height={round2(mw * 1.4)}
                    rx={round2(mw * 0.12)}
                    {...line}
                />
            ) : (
                <Lever cx={cx} cy={cy} width={width} mw={mw} />
            )
        case 'rcd':
        case 'rcbo': {
            // the test button right of the handle (a device of one module has no room for it)
            if (width < mw * 1.5) return <Lever cx={cx} cy={cy} width={width} mw={mw} />
            const buttonX = round2(cx + width * 0.21 + (rect.x1 - cx - width * 0.21) / 2)
            return (
                <>
                    <Lever cx={cx} cy={cy} width={width} mw={mw} share={0.42} />
                    <circle cx={buttonX} cy={round2(cy)} r={round2(mw * 0.19)} {...line} />
                    <text x={buttonX} y={round2(cy + mw * 0.085)} fontSize={round2(mw * 0.24)} textAnchor="middle">
                        T
                    </text>
                </>
            )
        }
        case 'switch':
            return <Lever cx={cx} cy={cy} width={width} mw={mw} tall={1.2} />
        case 'spd':
            return (
                <>
                    <rect x={round2(cx - width * 0.3)} y={round2(cy - mw * 0.35)} width={round2(width * 0.6)} height={round2(mw * 0.7)} {...line} />
                    <path
                        d={`M${round2(cx - mw * 0.15)} ${round2(cy - mw * 0.25)}l${round2(mw * 0.2)} ${round2(mw * 0.25)}h${round2(-mw * 0.15)}l${round2(mw * 0.2)} ${round2(mw * 0.25)}`}
                        {...line}
                    />
                </>
            )
        case 'meter':
            return (
                <rect
                    x={round2(rect.x0 + width * 0.12)}
                    y={round2(cy - mw * 0.9)}
                    width={round2(width * 0.76)}
                    height={round2(mw * 0.75)}
                    fill="#eef3ee"
                    stroke={INK}
                    strokeWidth={round2(mw * 0.05)}
                />
            )
        case 'relay':
        case 'contactor':
            return (
                <>
                    <rect
                        x={round2(cx - Math.min(width, mw) * 0.3)}
                        y={round2(cy - mw * 0.45)}
                        width={round2(Math.min(width, mw) * 0.6)}
                        height={round2(mw * 0.9)}
                        {...line}
                    />
                    <path
                        d={`M${round2(cx - Math.min(width, mw) * 0.3)} ${round2(cy + mw * 0.45)}L${round2(cx + Math.min(width, mw) * 0.3)} ${round2(cy - mw * 0.45)}`}
                        {...line}
                    />
                </>
            )
        case 'timer':
            return (
                <>
                    <circle cx={round2(cx)} cy={round2(cy)} r={round2(Math.min(width, mw) * 0.34)} {...line} />
                    <path d={`M${round2(cx)} ${round2(cy)}v${round2(-mw * 0.24)}M${round2(cx)} ${round2(cy)}h${round2(mw * 0.17)}`} {...line} />
                </>
            )
        case 'smart':
            return (
                <>
                    <rect
                        x={round2(cx - Math.min(width, mw) * 0.32)}
                        y={round2(cy - mw * 0.32)}
                        width={round2(Math.min(width, mw) * 0.64)}
                        height={round2(mw * 0.64)}
                        rx={round2(mw * 0.15)}
                        {...line}
                    />
                    <circle cx={round2(cx)} cy={round2(cy)} r={round2(mw * 0.08)} fill={INK} />
                </>
            )
        case 'dimmer':
            return (
                <>
                    <circle cx={round2(cx)} cy={round2(cy)} r={round2(Math.min(width * 0.32, mw * 0.5))} {...line} />
                    <path d={`M${round2(cx)} ${round2(cy - Math.min(width * 0.32, mw * 0.5))}v${round2(mw * 0.3)}`} {...line} />
                </>
            )
        case 'transformer':
            return (
                <>
                    <circle cx={round2(cx - mw * 0.18)} cy={round2(cy)} r={round2(mw * 0.32)} {...line} />
                    <circle cx={round2(cx + mw * 0.18)} cy={round2(cy)} r={round2(mw * 0.32)} {...line} />
                </>
            )
        case 'psu':
            return (
                <text x={round2(cx)} y={round2(cy)} fontSize={round2(mw * 0.42)} textAnchor="middle" dominantBaseline="central">
                    ~/=
                </text>
            )
        case 'socket':
            return (
                <>
                    <circle cx={round2(cx)} cy={round2(cy)} r={round2(Math.min(width * 0.3, mw * 1.1))} {...line} />
                    <circle cx={round2(cx - mw * 0.35)} cy={round2(cy)} r={round2(mw * 0.1)} fill={INK} />
                    <circle cx={round2(cx + mw * 0.35)} cy={round2(cy)} r={round2(mw * 0.1)} fill={INK} />
                </>
            )
        case 'lamp': {
            const r = Math.min(width, mw) * 0.3,
                d = r * 0.7
            return (
                <>
                    <circle cx={round2(cx)} cy={round2(cy)} r={round2(r)} {...line} />
                    <path
                        d={`M${round2(cx - d)} ${round2(cy - d)}L${round2(cx + d)} ${round2(cy + d)}M${round2(cx + d)} ${round2(cy - d)}L${round2(cx - d)} ${round2(cy + d)}`}
                        {...line}
                    />
                </>
            )
        }
        case 'terminal':
            return <circle cx={round2(cx)} cy={round2(cy)} r={round2(Math.min(width, mw) * 0.25)} {...line} />
        default:
            return null
    }
}

/** The largest font size (mm) at which `text` fits in `width`, at most `max`. */
const fitFont = (text, width, max) => round2(Math.min(max, (width * 0.9) / Math.max(1, String(text).length * 0.66)))

/** One device on its board: its face, terminals (with their labels when there is room), marking and specification. */
export function DinDevice({board, item, editor, selected, props}) {
    const g = boardGeometry(board),
        mw = g.mw,
        rect = deviceRect(board, item),
        width = rect.x1 - rect.x0,
        type = DIN_TYPES[item.type] || DIN_TYPES.free,
        blank = type.style === 'blank',
        terminals = deviceTerminals(board, item),
        band = mw * 0.55,
        stroke = round2(mw * 0.05)
    return (
        <g {...props} className="din-device" data-type={item.type}>
            <rect
                x={round2(rect.x0)}
                y={round2(rect.y0)}
                width={round2(width)}
                height={round2(rect.y1 - rect.y0)}
                fill={blank ? '#ececec' : FACE}
                stroke={INK}
                strokeWidth={stroke}
            />
            {!blank && (
                <>
                    <rect x={round2(rect.x0)} y={round2(rect.y0)} width={round2(width)} height={round2(band)} fill={BAND} stroke={INK} strokeWidth={stroke} />
                    <rect
                        x={round2(rect.x0)}
                        y={round2(rect.y1 - band)}
                        width={round2(width)}
                        height={round2(band)}
                        fill={BAND}
                        stroke={INK}
                        strokeWidth={stroke}
                    />
                </>
            )}
            {['top', 'bottom'].map((side) => {
                const own = terminals.filter((terminal) => terminal.side === side),
                    spacing = width / Math.max(1, own.length),
                    font = round2(Math.min(mw * 0.3, spacing * 0.5)),
                    labelled = own.every((terminal) => terminal.label.length * font * 0.6 <= spacing * 0.9)
                return own.map((terminal, index) => (
                    <g key={side + index}>
                        <circle
                            cx={terminal.x}
                            cy={round2(side === 'top' ? rect.y0 + band * 0.42 : rect.y1 - band * 0.42)}
                            r={round2(Math.min(mw * 0.13, spacing * 0.22))}
                            fill="#fff"
                            stroke={INK}
                            strokeWidth={round2(stroke * 0.8)}
                        />
                        {labelled && (
                            <text
                                x={terminal.x}
                                y={round2(side === 'top' ? rect.y0 + band + font * 0.95 : rect.y1 - band - font * 0.35)}
                                fontSize={font}
                                textAnchor="middle"
                                fill="#444"
                            >
                                {terminal.label}
                            </text>
                        )}
                    </g>
                ))
            })}
            <DeviceFace style={type.style} rect={rect} mw={mw} />
            {item.lbl && (
                <text
                    className="din-mark"
                    x={round2((rect.x0 + rect.x1) / 2)}
                    y={round2(rect.y0 + band + mw * 0.9)}
                    fontSize={fitFont(item.lbl, width, mw * 0.55)}
                    fontWeight="bold"
                    textAnchor="middle"
                >
                    {item.lbl}
                </text>
            )}
            {item.spec && (
                <text
                    className="din-spec"
                    x={round2((rect.x0 + rect.x1) / 2)}
                    y={round2(rect.y1 - band - mw * 0.62)}
                    fontSize={fitFont(item.spec, width, mw * 0.36)}
                    textAnchor="middle"
                >
                    {item.spec}
                </text>
            )}
            {selected && (
                <rect
                    x={round2(rect.x0 - 0.5)}
                    y={round2(rect.y0 - 0.5)}
                    width={round2(width + 1)}
                    height={round2(rect.y1 - rect.y0 + 1)}
                    fill={SELECTION_COLOUR}
                    fillOpacity=".12"
                    stroke={SELECTION_COLOUR}
                    strokeWidth=".5"
                    pointerEvents="none"
                />
            )}
            {editor && <rect x={round2(rect.x0)} y={round2(rect.y0)} width={round2(width)} height={round2(rect.y1 - rect.y0)} fill="transparent" />}
        </g>
    )
}

/** A comb busbar: a bar per conductor in its colour, its teeth up (or down) to the terminals of the devices it covers, its feed end. */
export function DinRail({board, rail, devices, selected, props, feedProps, ends = []}) {
    const g = boardGeometry(board),
        mw = g.mw,
        geometry = railGeometry(board, rail),
        teeth = railTeeth(board, rail, devices),
        ys = geometry.bars.map((bar) => bar.y),
        top = Math.min(...ys, geometry.edge) - mw * 0.2,
        bottom = Math.max(...ys, geometry.edge) + mw * 0.2,
        dot = round2(Math.max(geometry.barWidth * 0.7, mw * 0.1))
    return (
        <g {...props} className="din-rail" data-cond={rail.cond}>
            {props?.id && (
                <rect
                    x={round2(geometry.barX0 - mw * 0.2)}
                    y={round2(top)}
                    width={round2(geometry.barX1 - geometry.barX0 + mw * 0.4)}
                    height={round2(bottom - top)}
                    fill="transparent"
                />
            )}
            {teeth.map((tooth, index) => (
                <line
                    key={index}
                    x1={tooth.x}
                    y1={tooth.y1}
                    x2={tooth.x}
                    y2={tooth.y2}
                    stroke={CONDUCTOR_COLOURS[tooth.conductor] || INK}
                    strokeWidth={round2(mw * 0.09)}
                />
            ))}
            {/* each bar from its first to its last tooth or wire */}
            {barSpans(board, rail, devices, ends).map((bar) => (
                <line
                    key={bar.conductor}
                    x1={bar.x0}
                    y1={bar.y}
                    x2={bar.x1}
                    y2={bar.y}
                    stroke={CONDUCTOR_COLOURS[bar.conductor] || INK}
                    strokeWidth={geometry.barWidth}
                    strokeLinecap="round"
                />
            ))}
            {teeth.map((tooth, index) => (
                <circle key={'d' + index} cx={tooth.x} cy={tooth.y2} r={round2(mw * 0.09)} fill={CONDUCTOR_COLOURS[tooth.conductor] || INK} />
            ))}
            {/* selected: its connection points, a small ring on every bar (a wire also attaches anywhere along a bar) */}
            {selected &&
                geometry.bars.map((bar) => (
                    <circle
                        key={'feed' + bar.conductor}
                        className="din-rail-feed"
                        cx={geometry.feedX}
                        cy={bar.y}
                        r={dot}
                        fill="#fff"
                        stroke={CONDUCTOR_COLOURS[bar.conductor] || INK}
                        strokeWidth={round2(dot * 0.45)}
                    />
                ))}
            {selected && (
                <rect
                    x={round2(geometry.barX0 - mw * 0.3)}
                    y={round2(top - 0.3)}
                    width={round2(geometry.barX1 - geometry.barX0 + mw * 0.6)}
                    height={round2(bottom - top + 0.6)}
                    fill={SELECTION_COLOUR}
                    fillOpacity=".12"
                    stroke={SELECTION_COLOUR}
                    strokeWidth=".4"
                    pointerEvents="none"
                />
            )}
            {/* selected in the editor: a handle over the connection points, to drag them along the rail (or past its ends) */}
            {selected && feedProps && (
                <rect
                    {...feedProps}
                    className="din-rail-feed-handle"
                    x={round2(geometry.feedX - Math.max(1.2, mw * 0.25))}
                    y={round2(Math.min(...ys) - Math.max(1.2, mw * 0.25))}
                    width={round2(2 * Math.max(1.2, mw * 0.25))}
                    height={round2(Math.max(...ys) - Math.min(...ys) + 2 * Math.max(1.2, mw * 0.25))}
                    rx=".6"
                    fill={SELECTION_COLOUR}
                    fillOpacity=".25"
                    stroke={SELECTION_COLOUR}
                    strokeWidth=".4"
                    style={{...feedProps.style, cursor: 'ew-resize'}}
                />
            )}
        </g>
    )
}

/** The enclosure of a board with its name and a DIN rail per row; in the editor the free modules as faint slots. */
export function DinBoard({board, editor, selected, props}) {
    const g = boardGeometry(board),
        mw = g.mw,
        rows = Array.from({length: board.rows}, (_, row) => row)
    return (
        <g {...props} className="din-board">
            <rect
                x={g.x}
                y={g.y}
                width={g.width}
                height={g.height}
                rx={round2(mw * 0.35)}
                fill="#fff"
                stroke={INK}
                strokeWidth={round2(Math.max(0.35, mw * 0.08))}
            />
            {board.name && (
                <text className="din-board-name" x={round2(g.x + mw * 0.8)} y={round2(g.headY)} fontSize={round2(mw * 0.62)} fontWeight="bold">
                    {board.name}
                </text>
            )}
            {rows.map((row) => (
                <g key={row}>
                    <rect
                        x={round2(g.x0 - mw * 0.5)}
                        y={round2(g.railY(row) - mw * 0.7)}
                        width={round2(board.mods * mw + mw)}
                        height={round2(mw * 1.4)}
                        fill={RAIL_GREY}
                        stroke="#9a9a9a"
                        strokeWidth={round2(mw * 0.03)}
                    />
                    {editor &&
                        Array.from({length: board.mods}, (_, mod) => (
                            <rect
                                key={mod}
                                className="din-slot"
                                x={round2(g.x0 + mod * mw + mw * 0.06)}
                                y={round2(g.deviceTop(row))}
                                width={round2(mw * 0.88)}
                                height={round2(g.deviceBottom(row) - g.deviceTop(row))}
                                fill="none"
                                stroke="#c4c4c4"
                                strokeWidth={round2(mw * 0.03)}
                                strokeDasharray={`${round2(mw * 0.15)} ${round2(mw * 0.15)}`}
                                pointerEvents="none"
                            />
                        ))}
                </g>
            ))}
            {selected && (
                <rect
                    x={round2(g.x - 0.6)}
                    y={round2(g.y - 0.6)}
                    width={round2(g.width + 1.2)}
                    height={round2(g.height + 1.2)}
                    rx={round2(mw * 0.35)}
                    fill="none"
                    stroke={SELECTION_COLOUR}
                    strokeWidth=".7"
                    pointerEvents="none"
                />
            )}
        </g>
    )
}

/**
 * All boards of a page with their devices and rails, behind the wires. interaction(kind, id) = the pointer handlers of the editor; preview =
 * {board, row, from, to, ok} the modules a device or rail will take (dashed, red when it does not fit).
 */
export function BoardsLayer({items, wires = [], resolve = null, editor, prefix, isSelected, interaction, preview}) {
    const boards = boardsById(items)
    if (!boards.size) return null
    const devices = items.filter((item) => item.kind === 'din' && boards.has(item.board)),
        rails = items.filter((item) => item.kind === 'rail' && boards.has(item.board)),
        propsOf = (item) => (editor ? {id: `${prefix}-item-${item.id}`, ...interaction('item', item.id)} : {})
    const previewBoard = preview && boards.get(preview.board)
    // the ends of the wires on a rail ({pin, x}): its bars reach to them
    const railEnds = (railId) =>
        resolve
            ? wires
                  .flatMap((wire) => [wire.a, wire.b])
                  .filter((end) => end?.item === railId)
                  .map((end) => ({pin: end.pin, x: resolve(end)?.x}))
                  .filter((end) => Number.isFinite(end.x))
            : []
    return (
        <g className="din-boards">
            {[...boards.values()].map((board) => (
                <DinBoard key={board.id} board={board} editor={editor} selected={isSelected(board.id)} props={propsOf(board)} />
            ))}
            {devices.map((item) => (
                <DinDevice key={item.id} board={boards.get(item.board)} item={item} editor={editor} selected={isSelected(item.id)} props={propsOf(item)} />
            ))}
            {rails.map((rail) => (
                <DinRail
                    key={rail.id}
                    board={boards.get(rail.board)}
                    rail={rail}
                    devices={devices}
                    selected={isSelected(rail.id)}
                    props={propsOf(rail)}
                    feedProps={editor ? interaction('item', rail.id, 'feed') : null}
                    ends={railEnds(rail.id)}
                />
            ))}
            {previewBoard &&
                (() => {
                    const g = boardGeometry(previewBoard)
                    return (
                        <rect
                            id={prefix + '-din-preview'}
                            x={round2(g.x0 + preview.from * g.mw)}
                            y={round2(g.deviceTop(preview.row) - (preview.rail ? g.mw * 0.4 : 0))}
                            width={round2((preview.to - preview.from) * g.mw)}
                            height={round2(g.deviceBottom(preview.row) - g.deviceTop(preview.row) + (preview.rail ? g.mw * 2.2 : 0))}
                            fill={preview.ok ? SELECTION_COLOUR : '#d32f2f'}
                            fillOpacity=".15"
                            stroke={preview.ok ? SELECTION_COLOUR : '#d32f2f'}
                            strokeWidth=".4"
                            strokeDasharray="1.2 .8"
                            pointerEvents="none"
                        />
                    )
                })()}
        </g>
    )
}

/** A small picture of a DIN component for the palette (a front view in a 20 × 20 box). */
export function DinTile({type, size = 20}) {
    if (type === 'board')
        return (
            <svg className="symtile" width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{flex: 'none'}}>
                <rect x="1.5" y="2" width="17" height="16" rx="1" fill="#fff" stroke="#000" strokeWidth=".9" />
                <rect x="3" y="6" width="14" height="2" fill="#ccc" />
                <rect x="3" y="12.5" width="14" height="2" fill="#ccc" />
                <path d="M5 4.5v5.5M8 4.5v5.5M11 4.5v5.5M5 11v5.5M8 11v5.5" stroke="#000" strokeWidth=".9" />
            </svg>
        )
    if (type === 'rail')
        return (
            <svg className="symtile" width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{flex: 'none'}}>
                <path d="M4 4v9M8 4v9M12 4v9M16 4v9" stroke="#7b4a1e" strokeWidth="1" />
                <path d="M2 13h16" stroke="#7b4a1e" strokeWidth="2" strokeLinecap="round" />
                <path d="M6 6v10M10 6v10M14 6v10" stroke="#1565c0" strokeWidth="1" />
                <path d="M2 16h16" stroke="#1565c0" strokeWidth="2" strokeLinecap="round" />
            </svg>
        )
    const definition = DIN_TYPES[type] || DIN_TYPES.free,
        w = Math.min(3, definition.variants[definition.def].w),
        width = 4.6 * w,
        board = {
            id: 'tile',
            kind: 'board',
            x: 10 - width / 2 - 1.2 * 4.6,
            y: 10 - 5.8 * 4.6,
            rows: 1,
            mods: w,
            mw: 4.6,
        },
        item = {
            id: 'tile-item',
            kind: 'din',
            board: 'tile',
            row: 0,
            mod: 0,
            type,
            poles: definition.def,
            w,
        },
        // the height fills the tile; a narrow device is drawn wider than it is, so it reads as one
        scaleY = round2(18 / (4.6 * 4.4)),
        scaleX = round2(Math.min(16 / width, scaleY * 2.2))
    return (
        <svg className="symtile" width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{flex: 'none'}}>
            <g transform={`translate(10 10) scale(${scaleX} ${scaleY}) translate(-10 -10)`}>
                <DinDevice board={board} item={item} editor={false} selected={false} />
            </g>
        </svg>
    )
}

export {widthOf}
