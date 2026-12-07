// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The front view of a distribution board (verdeelkast) on a page of the bedradingsschema: a board with rows of DIN rail, the modular devices
// (DIN components: differentials, circuit breakers, relays, smart relays, ...) clipped on the rows, and the comb busbars (kamrails) that join
// the terminals of the devices of a row. All three are items of the page:
//   board: {id, kind: 'board', x, y, rows, mods, mw, name}    x, y = top left on the sheet (mm); rows and modules per row; mw = the width of
//                                                             one module on the sheet (mm, a real module is 17.5 mm)
//   din:   {id, kind: 'din', board, row, mod, type, poles, w, lbl, spec}
//                                                             on board `board`, row `row` (0 = top), first module `mod` (0 = left); type = a key
//                                                             of DIN_TYPES, poles = one of its variants; w (optional) = another width in
//                                                             modules; lbl = the marking (A, B1, ...), spec = what is written on it (C16, 30 mA)
//   rail:  {id, kind: 'rail', board, row, from, to, cond, side, feed}
//                                                             a comb busbar under (side 'bottom', the default) or over ('top') modules
//                                                             from..to-1 of a row; cond = a key of RAIL_TYPES (which conductors it has);
//                                                             feed = where its connection points are, in modules from its start (0, the
//                                                             default: at its left end; dragged along it, or past an end)
// A wire attaches to a terminal of a device ({item, pin}), to the connection points of a rail ({item, pin}: pin = its conductor), or anywhere
// along a bar of a rail ({item, pin, at}: at = modules from the start of the rail), so it can go straight to a terminal above or below.
// A bar is drawn from its first to its last tooth or wire (the whole rail when it has none).
// A device and a rail have no position of their own: they follow their board. Their connection points (pins) take wires like the
// connection points of a symbol: an end {item, pin} stays on its terminal when the board moves.

import {WIRE_COLOURS, WIRE_WIDTHS} from './wiring.js'

/** The kinds of item that make up a board. */
export const BOARD_KINDS = new Set(['board', 'din', 'rail'])
export const isBoardKind = (item) => BOARD_KINDS.has(item?.kind)

/** Rows and modules per row offered for a new board (any other number can be typed). */
export const BOARD_ROW_LIMITS = [1, 8]
export const BOARD_MODULE_LIMITS = [4, 48]
export const BOARD_MODULE_CHOICES = [12, 13, 18, 24, 36]
/** The width of a module on the sheet (mm): the range of its slider. */
export const MODULE_WIDTH_LIMITS = [3, 12]

// the parts of a row, in module widths: the room above the devices (terminals, a rail on top), the devices, the room under them
const HEAD = 1.6,
    PAD = 1.2,
    ABOVE = 2,
    DEVICE = 4.4,
    BELOW = 2.2,
    FOOT = 0.4
export const ROW_PITCH = ABOVE + DEVICE + BELOW
// where the bars of a rail lie, from the edge of the devices outward
const BAR_FIRST = 0.55,
    BAR_STEP = 0.4

/**
 * The DIN components, generic and without brand. style = how the front is drawn (features/wiring/BoardLayer.jsx); variants = the pole
 * versions with their width in modules and the labels of their terminals on top and at the bottom (L, N, L1..L3 can take a rail); def = the
 * default variant; spec = what is written on a new one.
 */
export const DIN_TYPES = {
    main: {
        style: 'switch',
        def: '2P',
        spec: '40A',
        variants: {
            '2P': {w: 2, top: ['L', 'N'], bottom: ['L', 'N']},
            '4P': {
                w: 4,
                top: ['L1', 'L2', 'L3', 'N'],
                bottom: ['L1', 'L2', 'L3', 'N'],
            },
        },
    },
    rcd: {
        style: 'rcd',
        def: '2P',
        spec: '40A 30mA A',
        variants: {
            '2P': {w: 2, top: ['L', 'N'], bottom: ['L', 'N']},
            '4P': {
                w: 4,
                top: ['L1', 'L2', 'L3', 'N'],
                bottom: ['L1', 'L2', 'L3', 'N'],
            },
        },
    },
    mcb: {
        style: 'breaker',
        def: '1P+N',
        spec: 'C16',
        variants: {
            '1P': {w: 1, top: ['L'], bottom: ['L']},
            // one module per pole: a breaker of phase and neutral takes two
            '1P+N': {w: 2, top: ['L', 'N'], bottom: ['L', 'N']},
            '2P': {w: 2, top: ['L', 'N'], bottom: ['L', 'N']},
            '3P': {w: 3, top: ['L1', 'L2', 'L3'], bottom: ['L1', 'L2', 'L3']},
            '4P': {
                w: 4,
                top: ['L1', 'L2', 'L3', 'N'],
                bottom: ['L1', 'L2', 'L3', 'N'],
            },
        },
    },
    rcbo: {
        style: 'rcbo',
        def: '1P+N',
        spec: 'C16 30mA',
        variants: {
            '1P+N': {w: 2, top: ['L', 'N'], bottom: ['L', 'N']},
            '4P': {
                w: 4,
                top: ['L1', 'L2', 'L3', 'N'],
                bottom: ['L1', 'L2', 'L3', 'N'],
            },
        },
    },
    spd: {
        style: 'spd',
        def: '2P',
        spec: 'T2',
        variants: {
            '2P': {w: 2, top: ['L', 'N'], bottom: ['PE']},
            '4P': {w: 4, top: ['L1', 'L2', 'L3', 'N'], bottom: ['PE']},
        },
    },
    meter: {
        style: 'meter',
        def: '1F',
        spec: 'kWh',
        variants: {
            '1F': {w: 2, top: ['L', 'N'], bottom: ['L', 'N']},
            '3F': {
                w: 4,
                top: ['L1', 'L2', 'L3', 'N'],
                bottom: ['L1', 'L2', 'L3', 'N'],
            },
        },
    },
    relay: {
        style: 'relay',
        def: '1NO',
        spec: '',
        variants: {
            '1NO': {w: 1, top: ['A1', '1'], bottom: ['A2', '2']},
            '2NO': {w: 1, top: ['A1', '1', '3'], bottom: ['A2', '2', '4']},
        },
    },
    contactor: {
        style: 'contactor',
        def: '2NO',
        spec: '25A',
        variants: {
            '2NO': {w: 1, top: ['A1', '1', '3'], bottom: ['A2', '2', '4']},
            '4NO': {
                w: 2,
                top: ['A1', '1', '3', '5', '7'],
                bottom: ['A2', '2', '4', '6', '8'],
            },
        },
    },
    smart: {
        style: 'smart',
        def: '1',
        spec: 'Wi-Fi',
        variants: {
            1: {w: 1, top: ['L', 'N', 'SW'], bottom: ['O']},
            2: {w: 2, top: ['L', 'N', 'S1', 'S2'], bottom: ['O1', 'O2']},
            4: {
                w: 2,
                top: ['L', 'N', 'S1', 'S2', 'S3', 'S4'],
                bottom: ['O1', 'O2', 'O3', 'O4'],
            },
        },
    },
    timer: {
        style: 'timer',
        def: '1',
        spec: '',
        variants: {1: {w: 1, top: ['L', 'N'], bottom: ['1', '2']}},
    },
    dimmer: {
        style: 'dimmer',
        def: '1',
        spec: '',
        variants: {1: {w: 2, top: ['L', 'N', 'S'], bottom: ['O']}},
    },
    bell: {
        style: 'transformer',
        def: '1',
        spec: '8/12V',
        variants: {1: {w: 2, top: ['L', 'N'], bottom: ['0', '8', '12']}},
    },
    psu: {
        style: 'psu',
        def: '1',
        spec: '24V DC',
        variants: {1: {w: 2, top: ['L', 'N'], bottom: ['+', '-']}},
    },
    fuse: {
        style: 'fuse',
        def: '1P',
        spec: '10A',
        variants: {
            '1P': {w: 1, top: ['L'], bottom: ['L']},
            '1P+N': {w: 2, top: ['L', 'N'], bottom: ['L', 'N']},
        },
    },
    socket: {
        style: 'socket',
        def: '1',
        spec: '',
        variants: {1: {w: 3, top: ['L', 'N'], bottom: []}},
    },
    lamp: {
        style: 'lamp',
        def: '1',
        spec: '',
        variants: {1: {w: 1, top: ['L'], bottom: ['N']}},
    },
    terminal: {
        style: 'terminal',
        def: '1',
        spec: '',
        variants: {1: {w: 1, top: ['1'], bottom: ['1']}},
    },
    free: {
        style: 'generic',
        def: '1',
        spec: '',
        variants: {1: {w: 2, top: ['1'], bottom: ['2']}},
    },
    blank: {
        style: 'blank',
        def: '1',
        spec: '',
        variants: {1: {w: 1, top: [], bottom: []}},
    },
}
/** The order of the DIN components in the palette. */
export const DIN_TYPE_ORDER = Object.keys(DIN_TYPES)

/** The comb busbars: the conductors they carry. */
export const RAIL_TYPES = {
    L: ['L'],
    LN: ['L', 'N'],
    L3: ['L1', 'L2', 'L3'],
    L3N: ['L1', 'L2', 'L3', 'N'],
}
export const RAIL_TYPE_ORDER = Object.keys(RAIL_TYPES)
/** The wire colour of a conductor (as the cores of a cable: brown, black, grey for the phases, blue for neutral), and its drawing colour. */
export const CONDUCTOR_WIRE_COLOURS = {L: 'brown', L1: 'brown', L2: 'black', L3: 'gray', N: 'blue'}
export const CONDUCTOR_COLOURS = Object.fromEntries(Object.entries(CONDUCTOR_WIRE_COLOURS).map(([conductor, colour]) => [conductor, WIRE_COLOURS[colour]]))
/** How far the connection points of a rail can be dragged past its ends (modules). */
export const FEED_REACH = 2

const round2 = (value) => Math.round(value * 100) / 100
const clamp = (value, [min, max]) => Math.min(max, Math.max(min, value))

/** The variant (pole version) of a device: {w, top, bottom}. */
export const variantOf = (item) => {
    const type = DIN_TYPES[item?.type] || DIN_TYPES.free
    return type.variants[item?.poles] || type.variants[type.def]
}
/** How many modules wide a device is. */
export const widthOf = (item) => Math.max(1, Math.round(Number(item?.w) || variantOf(item).w))

/** A board's size on the sheet for rows × modules at module width mw. */
export const boardSize = (rows, mods, mw) => ({
    width: round2((mods + 2 * PAD) * mw),
    height: round2((HEAD + rows * ROW_PITCH + FOOT) * mw),
})

/** The module width (mm, a multiple of 0.5) at which a new board of rows × modules fits on the drawing area of the sheet, at most 8 mm. */
export const fittingModuleWidth = (rows, mods) => {
    const fit = Math.min(8, 272 / (mods + 2 * PAD), 172 / (HEAD + rows * ROW_PITCH + FOOT))
    return clamp(Math.floor(fit * 2) / 2, MODULE_WIDTH_LIMITS)
}

/** Where everything of a board is on the sheet. */
export const boardGeometry = (board) => {
    const mw = Number(board.mw) || 6,
        {width, height} = boardSize(board.rows, board.mods, mw),
        rowTop = (row) => board.y + (HEAD + row * ROW_PITCH) * mw
    return {
        mw,
        x: board.x,
        y: board.y,
        width,
        height,
        // the left edge of module 0
        x0: board.x + PAD * mw,
        rowTop,
        // the top and bottom edge of the devices of a row; the DIN rail lies in the middle
        deviceTop: (row) => rowTop(row) + ABOVE * mw,
        deviceBottom: (row) => rowTop(row) + (ABOVE + DEVICE) * mw,
        railY: (row) => rowTop(row) + (ABOVE + DEVICE / 2) * mw,
        headY: board.y + HEAD * mw * 0.68,
    }
}

/** A new board with its top left at `point`, kept on the drawing area of the sheet. */
export const newBoard = (id, point, rows, mods, name = '') => {
    rows = Math.round(clamp(rows, BOARD_ROW_LIMITS))
    mods = Math.round(clamp(mods, BOARD_MODULE_LIMITS))
    const mw = fittingModuleWidth(rows, mods),
        {width, height} = boardSize(rows, mods, mw)
    return {
        id,
        kind: 'board',
        x: round2(clamp(point.x, [5, Math.max(5, 292 - width)])),
        y: round2(clamp(point.y, [5, Math.max(5, 185 - height)])),
        rows,
        mods,
        mw,
        name,
    }
}

/** The rectangle of a device on the sheet. */
export const deviceRect = (board, item) => {
    const g = boardGeometry(board)
    return {
        x0: g.x0 + item.mod * g.mw,
        y0: g.deviceTop(item.row),
        x1: g.x0 + (item.mod + widthOf(item)) * g.mw,
        y1: g.deviceBottom(item.row),
    }
}

/** The terminals of a device: [{x, y, label, side}], those on top first, then those at the bottom (the order of the pins of a wire end). */
export const deviceTerminals = (board, item) => {
    const rect = deviceRect(board, item),
        variant = variantOf(item),
        width = rect.x1 - rect.x0,
        along = (labels, y, side) =>
            labels.map((label, index) => ({
                x: round2(rect.x0 + ((index + 0.5) * width) / labels.length),
                y: round2(y),
                label,
                side,
            }))
    return [...along(variant.top, rect.y0, 'top'), ...along(variant.bottom, rect.y1, 'bottom')]
}

/** A rail on the sheet: where it starts and ends and the height of each of its bars. */
export const railGeometry = (board, rail) => {
    const g = boardGeometry(board),
        bottom = rail.side !== 'top',
        conductors = RAIL_TYPES[rail.cond] || RAIL_TYPES.LN,
        edge = bottom ? g.deviceBottom(rail.row) : g.deviceTop(rail.row),
        x0 = g.x0 + rail.from * g.mw,
        x1 = g.x0 + rail.to * g.mw,
        // the connection points: a wire attaches there
        feedX = round2(x0 + (Number(rail.feed) || 0) * g.mw)
    return {
        x0,
        x1,
        feedX,
        // the bars run from end to end, and on to the connection points when they lie past an end
        barX0: round2(Math.min(x0 + 0.12 * g.mw, feedX)),
        barX1: round2(Math.max(x1 - 0.12 * g.mw, feedX)),
        // as thick as a wire of the largest width (thinner on a small board): a wire from it looks like it
        barWidth: barWidthOf(g.mw),
        bottom,
        edge,
        bars: conductors.map((conductor, index) => ({
            conductor,
            y: round2(edge + (bottom ? 1 : -1) * (BAR_FIRST + index * BAR_STEP) * g.mw),
        })),
    }
}

/** The point of a bar of a rail where a wire attaches: `at` modules from its start, on the bar of conductor `pin`. */
export const railPointAt = (board, rail, pin, at) => {
    const geometry = railGeometry(board, rail),
        bar = geometry.bars[pin]
    return bar ? {x: round2(geometry.x0 + at * boardGeometry(board).mw), y: bar.y} : null
}

/** For model/wiring.js endResolver: the point of a wire end along a bar of a rail ({item, pin, at}), or null. */
export const boardEndPoint = (items) => {
    const boards = boardsById(items)
    return (item, end) => (item.kind === 'rail' && boards.has(item.board) ? railPointAt(boards.get(item.board), item, end.pin, end.at) : null)
}

/**
 * A bar of a rail close to a point of the sheet, as the end of a wire: {end: {item, pin, at, x, y}, point}, or null. The end goes straight
 * under (or over) a point of `prefer` (the previous point of the wire) or a terminal of the row when one is close by, so the wire runs
 * straight; else where it was clicked. Up to FEED_REACH modules past the ends of the rail (the bar grows to it).
 */
export const railBarAt = (items, raw, prefer = [], snapDistance = 2.5) => {
    const boards = boardsById(items)
    let best = null
    items.forEach((rail) => {
        if (rail.kind !== 'rail' || !boards.has(rail.board)) return
        const board = boards.get(rail.board),
            g = boardGeometry(board),
            geometry = railGeometry(board, rail),
            low = geometry.x0 - FEED_REACH * g.mw,
            high = geometry.x1 + FEED_REACH * g.mw
        if (raw.x < low || raw.x > high) return
        geometry.bars.forEach((bar, pin) => {
            const distance = Math.abs(raw.y - bar.y)
            if (distance > Math.max(1.2, geometry.barWidth) || (best && distance >= best.distance)) return
            const terminals = items
                    .filter((item) => item.kind === 'din' && item.board === board.id && item.row === rail.row)
                    .flatMap((device) => deviceTerminals(board, device).map((terminal) => terminal.x)),
                candidates = [...prefer.filter(Boolean).map((point) => point.x), ...terminals].filter((x) => x >= low && x <= high),
                aligned = candidates.reduce(
                    (nearest, x) => (Math.abs(x - raw.x) <= snapDistance && (nearest == null || Math.abs(x - raw.x) < Math.abs(nearest - raw.x)) ? x : nearest),
                    null,
                ),
                x = round2(aligned ?? Math.round(raw.x * 2) / 2),
                at = Math.round(((x - geometry.x0) / g.mw) * 1000) / 1000
            best = {distance, end: {item: rail.id, pin, at, x, y: bar.y}, point: {x, y: bar.y}}
        })
    })
    return best && {end: best.end, point: best.point}
}

/**
 * Where each bar of a rail is drawn: from its first to its last tooth or attached wire end (`ends`: [{pin, x}], the ends of the wires on the
 * rail); a bar without teeth runs along the whole rail (and on to its wires). [{conductor, y, x0, x1}]
 */
export const barSpans = (board, rail, devices, ends = []) => {
    const geometry = railGeometry(board, rail),
        teeth = railTeeth(board, rail, devices)
    return geometry.bars.map((bar, pin) => {
        const wired = ends.filter((end) => end.pin === pin).map((end) => end.x),
            toothed = teeth.filter((tooth) => tooth.conductor === bar.conductor).map((tooth) => tooth.x),
            xs = toothed.length
                ? [...toothed, ...wired]
                : [geometry.x0 + 0.12 * boardGeometry(board).mw, geometry.x1 - 0.12 * boardGeometry(board).mw, ...wired]
        return {...bar, x0: round2(Math.min(...xs)), x1: round2(Math.max(...xs))}
    })
}

/**
 * A wire on a terminal of a device that carries a conductor (L, L1, L2, L3, N): {color, w, style}, as on a rail; null for any other end (a
 * coil A1, an output O, ...).
 */
export const terminalWireStyle = (items, end) => {
    if (end?.item == null || end.at != null) return null
    const device = items.find((item) => item.id === end.item && item.kind === 'din'),
        board = device && items.find((item) => item.id === device.board),
        terminal = board && deviceTerminals(board, device)[end.pin],
        color = terminal && CONDUCTOR_WIRE_COLOURS[terminal.label]
    // as thick as the bars of a rail on that board: a thin wire (and its dots behind the DIN rail) would hardly show
    return color ? {color, w: wireWidthOn(board), style: 'solid'} : null
}

/**
 * Does a wire from end `a` to end `b` go through a row of devices: from a terminal on top of a device to one at the bottom of a device of
 * the same row (e.g. from the output of one differential to the input of the next)? Such a wire runs behind the DIN rail: it is drawn
 * straight, not at right angles over the other terminals (and dotted, see behindBands).
 */
export const crossesRow = (items, a, b) => {
    const sideOf = (end) => {
        if (end?.item == null || end.at != null) return null
        const device = items.find((item) => item.id === end.item && item.kind === 'din'),
            board = device && items.find((item) => item.id === device.board)
        const terminal = board && deviceTerminals(board, device)[end.pin]
        return terminal ? {board: board.id, row: device.row, side: terminal.side} : null
    }
    const from = sideOf(a),
        to = sideOf(b)
    return !!from && !!to && from.board === to.board && from.row === to.row && from.side !== to.side
}

/** The thickness of the bars of a rail (mm) on a board with modules mw wide. */
const barWidthOf = (mw) => round2(Math.min(WIRE_WIDTHS[WIRE_WIDTHS.length - 1], 0.2 * mw))

/** Where the connection points of a rail go for a point of the sheet: in half modules along it, at most FEED_REACH past its ends. */
export const feedAt = (board, rail, point) => {
    const g = boardGeometry(board),
        along = Math.round(((point.x - (g.x0 + rail.from * g.mw)) / g.mw) * 2) / 2
    return Math.min(rail.to - rail.from + FEED_REACH, Math.max(-FEED_REACH, along))
}

/**
 * What a wire that starts or ends on a connection point of a rail looks like: the colour of that conductor and the thickness of the bar
 * (the nearest wire width), so it continues the bar. null for any other end.
 */
export const railWireStyle = (items, end) => {
    if (end?.item == null) return null
    const rail = items.find((item) => item.id === end.item && item.kind === 'rail'),
        board = rail && items.find((item) => item.id === rail.board)
    if (!board) return null
    const conductor = (RAIL_TYPES[rail.cond] || RAIL_TYPES.LN)[end.pin]
    if (!conductor) return null
    return {color: CONDUCTOR_WIRE_COLOURS[conductor] || 'black', w: wireWidthOn(board), style: 'solid'}
}

/** The wire width (one of WIRE_WIDTHS) nearest to the thickness of the bars of a rail on a board. */
const wireWidthOn = (board) => {
    const width = barWidthOf(boardGeometry(board).mw)
    return WIRE_WIDTHS.reduce((best, candidate) => (Math.abs(candidate - width) < Math.abs(best - width) ? candidate : best))
}

/**
 * Where wires run behind the devices: per row of every board the band of the devices over its whole width (the DIN rail with its
 * devices and blanking plates). A wire drawn through it is drawn dotted there. [{x0, y0, x1, y1}]
 */
export const behindBands = (items) =>
    items
        .filter((item) => item.kind === 'board')
        .flatMap((board) => {
            const g = boardGeometry(board)
            return Array.from({length: board.rows}, (_, row) => ({
                x0: round2(g.x0 - 0.5 * g.mw),
                y0: round2(g.deviceTop(row)),
                x1: round2(g.x0 + (board.mods + 0.5) * g.mw),
                y1: round2(g.deviceBottom(row)),
            }))
        })

/** The conductor of a rail a terminal goes to, or null. `phase` = the turn of a single-phase device on a three-phase rail (L1, L2, L3, ...). */
const conductorFor = (label, conductors, phase) => {
    if (conductors.includes(label)) return label
    if (label === 'L' && !conductors.includes('L')) return conductors.filter((conductor) => conductor !== 'N')[phase % 3] || null
    if (/^L[123]$/.test(label) && conductors.includes('L')) return 'L'
    return null
}

/**
 * The teeth of a rail: from a terminal of a device it covers down (or up) to the bar of its conductor. [{x, y1, y2, conductor}]. A
 * single-phase device on a three-phase rail takes the next phase (the rail turns L1, L2, L3 as a real comb does).
 */
export const railTeeth = (board, rail, devices) => {
    const geometry = railGeometry(board, rail),
        conductors = geometry.bars.map((bar) => bar.conductor),
        side = geometry.bottom ? 'bottom' : 'top',
        teeth = []
    let phase = 0
    devices
        .filter((device) => device.board === rail.board && device.row === rail.row && device.mod >= rail.from && device.mod + widthOf(device) <= rail.to)
        .sort((a, b) => a.mod - b.mod)
        .forEach((device) => {
            let singlePhase = false
            deviceTerminals(board, device)
                .filter((terminal) => terminal.side === side)
                .forEach((terminal) => {
                    const conductor = conductorFor(terminal.label, conductors, phase)
                    if (terminal.label === 'L') singlePhase = true
                    const bar = conductor && geometry.bars.find((candidate) => candidate.conductor === conductor)
                    if (bar) teeth.push({x: terminal.x, y1: terminal.y, y2: bar.y, conductor})
                })
            if (singlePhase) phase++
        })
    return teeth
}

/** The connection points of a rail: the feed end of each bar. */
export const railTerminals = (board, rail) => {
    const geometry = railGeometry(board, rail)
    return geometry.bars.map((bar) => ({
        x: geometry.feedX,
        y: bar.y,
        label: bar.conductor,
        side: 'feed',
    }))
}

/** The boards of a list of items by id. */
export const boardsById = (items) => new Map(items.filter((item) => item.kind === 'board').map((board) => [board.id, board]))

/** The connection points of a device or rail on the sheet ([{x, y}]); none for a board or an item whose board is gone. */
export const boardItemPins = (item, boards) => {
    const board = boards.get(item.board)
    if (!board) return []
    if (item.kind === 'din') return deviceTerminals(board, item).map(({x, y}) => ({x, y}))
    if (item.kind === 'rail') return railTerminals(board, item).map(({x, y}) => ({x, y}))
    return []
}

/** The box around a board, device or rail on the sheet (to select it with a box, and for the selection bounds); null when its board is gone. */
export const boardItemBox = (item, boards) => {
    if (item.kind === 'board') {
        const g = boardGeometry(item)
        return {x0: g.x, y0: g.y, x1: g.x + g.width, y1: g.y + g.height}
    }
    const board = boards.get(item.board)
    if (!board) return null
    if (item.kind === 'din') return deviceRect(board, item)
    const geometry = railGeometry(board, item),
        ys = geometry.bars.map((bar) => bar.y)
    return {
        x0: geometry.barX0 - 0.5,
        y0: Math.min(...ys, geometry.edge) - 0.5,
        x1: geometry.barX1 + 0.5,
        y1: Math.max(...ys, geometry.edge) + 0.5,
    }
}

/** The board, row and (fractional) module under a point of the sheet, or null. */
export const slotAt = (items, point) => {
    // the last board drawn is on top
    const boards = items.filter((item) => item.kind === 'board').reverse()
    for (const board of boards) {
        const g = boardGeometry(board)
        if (point.x < g.x || point.x > g.x + g.width || point.y < g.y || point.y > g.y + g.height) continue
        const row = Math.floor((point.y - g.rowTop(0)) / (ROW_PITCH * g.mw))
        if (row < 0 || row >= board.rows) return {board, row: null, mod: null}
        return {board, row, mod: (point.x - g.x0) / g.mw}
    }
    return null
}

/** Is modules mod..mod+w-1 of a row free of devices (except those in `ignore`) and on the board? */
export const isFree = (items, board, row, mod, w, ignore = new Set()) =>
    row >= 0 &&
    row < board.rows &&
    mod >= 0 &&
    mod + w <= board.mods &&
    !items.some(
        (item) =>
            item.kind === 'din' && item.board === board.id && item.row === row && !ignore.has(item.id) && item.mod < mod + w && mod < item.mod + widthOf(item),
    )

/** The free start nearest to module `wanted` for a device `w` modules wide in a row, or null when the row has no room. */
export const nearestFree = (items, board, row, wanted, w, ignore) => {
    const start = Math.round(clamp(wanted, [0, Math.max(0, board.mods - w)]))
    for (let step = 0; step <= board.mods; step++)
        for (const mod of step ? [start - step, start + step] : [start]) if (isFree(items, board, row, mod, w, ignore)) return mod
    return null
}

/** The first free place on a board for a device `w` modules wide (row by row, left to right), or null. */
export const firstFree = (items, board, w) => {
    for (let row = 0; row < board.rows; row++) for (let mod = 0; mod + w <= board.mods; mod++) if (isFree(items, board, row, mod, w)) return {row, mod}
    return null
}

/** A new device of type `type` at a point of the sheet: centred on the module clicked, or at the nearest free place of that row; null when it does not fit. */
export const deviceAt = (items, point, type, id) => {
    const slot = slotAt(items, point)
    if (!slot || slot.row == null) return null
    const definition = DIN_TYPES[type] || DIN_TYPES.free,
        poles = definition.def,
        w = definition.variants[poles].w,
        mod = nearestFree(items, slot.board, slot.row, slot.mod - w / 2, w)
    if (mod == null) return null
    return {
        id,
        kind: 'din',
        board: slot.board.id,
        row: slot.row,
        mod,
        type,
        poles,
        ...(definition.spec ? {spec: definition.spec} : {}),
    }
}

/**
 * The items with the devices and rails of `ids` moved `rows` rows down and `modules` modules right on their board; null when one would leave
 * its board or a device would land on another one (the moved devices only make room for each other).
 */
export const shiftBoardItems = (items, ids, rows, modules) => {
    const boards = boardsById(items),
        moving = items.filter((item) => ids.has(item.id) && (item.kind === 'din' || item.kind === 'rail') && boards.has(item.board)),
        movingIds = new Set(moving.map((item) => item.id))
    if (!moving.length || (!rows && !modules)) return null
    const moved = new Map(
        moving.map((item) =>
            item.kind === 'din'
                ? [item.id, {...item, row: item.row + rows, mod: item.mod + modules}]
                : [
                      item.id,
                      {
                          ...item,
                          row: item.row + rows,
                          from: item.from + modules,
                          to: item.to + modules,
                      },
                  ],
        ),
    )
    const others = items.filter((item) => !movingIds.has(item.id))
    for (const item of moved.values()) {
        const board = boards.get(item.board)
        if (item.kind === 'din' && !isFree(others, board, item.row, item.mod, widthOf(item))) return null
        if (item.kind === 'rail' && (item.row < 0 || item.row >= board.rows || item.from < 0 || item.to > board.mods)) return null
    }
    // devices that move together may not land on each other either
    const placed = []
    for (const item of moved.values()) {
        if (item.kind !== 'din') continue
        if (
            placed.some(
                (other) =>
                    other.board === item.board && other.row === item.row && other.mod < item.mod + widthOf(item) && item.mod < other.mod + widthOf(other),
            )
        )
            return null
        placed.push(item)
    }
    return items.map((item) => moved.get(item.id) || item)
}

/** The ids of the devices and rails on a board. */
export const contentsOf = (items, boardIds) =>
    items.filter((item) => (item.kind === 'din' || item.kind === 'rail') && boardIds.has(item.board)).map((item) => item.id)

/** A rail under (or over) modules from..to-1 of a row; `from` and `to` are put in order and kept on the board. */
export const newRail = (id, board, row, from, to, cond = 'LN', side = 'bottom') => {
    const start = Math.max(0, Math.min(from, to)),
        end = Math.min(board.mods, Math.max(from, to))
    return {
        id,
        kind: 'rail',
        board: board.id,
        row,
        from: start,
        to: Math.max(end, start + 1),
        cond,
        side,
    }
}

/** The modules covered by devices: a rail for a selection of devices on one row spans them all; null when they are not on one row of one board. */
export const spanOf = (devices) => {
    if (!devices.length) return null
    const {board, row} = devices[0]
    if (devices.some((device) => device.board !== board || device.row !== row)) return null
    return {
        board,
        row,
        from: Math.min(...devices.map((device) => device.mod)),
        to: Math.max(...devices.map((device) => device.mod + widthOf(device))),
    }
}

/** A board with other rows, modules per row or module width: null when a device or rail would fall off it. */
export const resizedBoard = (items, board, patch) => {
    const next = {...board, ...patch}
    const fallsOff = items.some(
        (item) =>
            item.board === board.id &&
            ((item.kind === 'din' && (item.row >= next.rows || item.mod + widthOf(item) > next.mods)) ||
                (item.kind === 'rail' && (item.row >= next.rows || item.to > next.mods))),
    )
    return fallsOff ? null : next
}

/**
 * The devices and rails of a page as the editor shows them, with `_box` (their box on the sheet): used to select them with a box and for the
 * bounds of the selection. Other items are returned as they are.
 */
export const withBoardBoxes = (items) => {
    if (!items.some(isBoardKind)) return items
    const boards = boardsById(items)
    return items.map((item) => {
        if (!isBoardKind(item)) return item
        const box = boardItemBox(item, boards)
        return box ? {...item, _box: box} : item
    })
}

/** How many modules of a board are taken by devices. */
export const usedModules = (items, board) =>
    items.filter((item) => item.kind === 'din' && item.board === board.id).reduce((sum, item) => sum + widthOf(item), 0)
