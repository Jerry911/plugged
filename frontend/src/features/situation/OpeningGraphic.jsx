// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// A door or window as it is drawn on a floor plan, in its own frame: the wall along x, the middle of the opening at 0, opening to -y
// (SituationSheet turns, flips and mirrors it). The gap in the wall comes first, then the lines of its type (model/openings.js).
import {defaultOpeningType, openingTypeOf, tiltDepth} from '../../model/openings.js'
import {round2} from '../../model/geometry.js'
import {DEFAULT_THICKNESS} from '../../model/wallArc.js'

const THIN = 0.25
const at = (x, y) => `${round2(x)},${round2(y)}`

// an arrow along x from `from` to `to` at height y: which way a sliding door or window goes
const Arrow = ({from, to, y}) => {
    const head = Math.sign(to - from) * 1.1
    return <path d={`M${at(from, y)}L${at(to, y)}M${at(to - head, y - 0.7)}L${at(to, y)}L${at(to - head, y + 0.7)}`} fill="none" strokeWidth={THIN} />
}

// a leaf hinged at (x, y) that opens `degrees`, with the arc of its free end; dir 1: it lies to the right of its hinge when closed
const Leaf = ({x, y, length, dir = 1, degrees = 90, endY = y, weight = 0.6}) => {
    const angle = (degrees * Math.PI) / 180,
        end = {x: x + dir * length * Math.cos(angle), y: y - length * Math.sin(angle)}
    return (
        <>
            <line x1={round2(x)} y1={round2(y)} x2={round2(end.x)} y2={round2(end.y)} strokeWidth={degrees === 90 ? weight : 0.4} />
            <path
                d={`M${at(end.x, end.y)} A${round2(length)},${round2(length)} 0 0 ${dir > 0 ? 1 : 0} ${at(x + dir * length, endY)}`}
                fill="none"
                strokeWidth={degrees === 90 ? undefined : THIN}
            />
        </>
    )
}

// the lines of a window that opens: on the side it opens to
const WindowLines = ({type, half, width, face, yAt}) => {
    const tilt = tiltDepth(width),
        left = yAt(-half) - face,
        right = yAt(half) - face
    switch (type) {
        case 'turn':
        case 'turntilt':
        case 'tilt':
            return (
                <>
                    {type !== 'tilt' && <Leaf x={-half} y={left} length={width} degrees={45} endY={right} />}
                    {type !== 'turn' && (
                        <path d={`M${at(-half, left)}L${at(0, yAt(0) - face - tilt)}L${at(half, right)}`} fill="none" strokeWidth={THIN} strokeDasharray="1 .7" />
                    )}
                </>
            )
        case 'double':
            return (
                <>
                    <Leaf x={-half} y={left} length={half} degrees={45} endY={yAt(0) - face} />
                    <Leaf x={half} y={right} length={half} dir={-1} degrees={45} endY={yAt(0) - face} />
                </>
            )
        case 'sliding':
            // two sashes that overlap in the middle; the arrow on the one that moves
            return (
                <>
                    <path d={`M${at(-half, yAt(-half / 2) - face * 0.35)}H${round2(half * 0.08)}`} fill="none" strokeWidth=".6" />
                    <path d={`M${at(-half * 0.08, yAt(half / 2) + face * 0.35)}H${round2(half)}`} fill="none" strokeWidth=".6" />
                    <Arrow from={half * 0.75} to={half * 0.2} y={yAt(half / 2) + face + 1.2} />
                </>
            )
        default:
            return null
    }
}

const DoorLines = ({type, half, width, face, yAt, hinge, weight}) => {
    // the leaves turn at the face of a thick wall
    const leafAt = (x) => yAt(x) - hinge
    switch (type) {
        case 'double':
            return (
                <>
                    <Leaf x={-half} y={leafAt(-half)} length={half} endY={leafAt(0)} weight={weight} />
                    <Leaf x={half} y={leafAt(half)} length={half} dir={-1} endY={leafAt(0)} weight={weight} />
                </>
            )
        case 'sliding':
            // in front of the wall
            return (
                <>
                    <rect x={-half} y={round2(yAt(0) - face - 1.1)} width={width} height=".8" fill="#fff" strokeWidth=".35" />
                    <Arrow from={half * 0.5} to={-half * 0.5} y={yAt(0) - face - 2.2} />
                </>
            )
        case 'pocket': {
            // it slides into the wall: the pocket next to the opening, the door half in it
            const slot = Math.max(0.8, face * 0.9)
            return (
                <>
                    <rect x={-half - width} y={-slot / 2} width={width} height={slot} fill="#fff" strokeWidth={THIN} strokeDasharray="1 .7" />
                    <line x1={-half - width / 2} y1="0" x2="0" y2="0" strokeWidth=".6" />
                    <Arrow from={half * 0.9} to={half * 0.2} y={0} />
                </>
            )
        }
        case 'folding':
            return <path d={`M${at(-half, yAt(-half))}${[1, 2, 3, 4].map((fold) => 'L' + at(-half + (fold * width) / 8, yAt(-half) - (fold % 2 ? width / 4 : 0))).join('')}`} fill="none" strokeWidth=".5" />
        case 'garage':
            // it goes up: under the ceiling behind the opening
            return (
                <>
                    <line x1={-half} y1={yAt(-half)} x2={half} y2={yAt(half)} strokeWidth=".6" />
                    <path d={`M${at(-half, yAt(-half) - face)}V${round2(-width * 0.8)}H${round2(half)}V${round2(yAt(half) - face)}`} fill="none" strokeWidth={THIN} strokeDasharray="1.6 1" />
                </>
            )
        case 'open':
            // the opening in the wall alone, the lintel above it dashed
            return <path d={`M${at(-half, yAt(-half) - face)}L${at(half, yAt(half) - face)}M${at(-half, yAt(-half) + face)}L${at(half, yAt(half) + face)}`} fill="none" strokeWidth={THIN} strokeDasharray="1 .7" />
        default:
            return <Leaf x={-half} y={leafAt(-half)} length={width} endY={leafAt(half)} weight={weight} />
    }
}

/**
 * item = the door or window; bend = openingBend(item) on a curved wall, else null; thickness = that of its wall (mm); factor = how much larger the
 * building is drawn than on the page (A3); leaf = the line weight of a door.
 */
export default function OpeningGraphic({item, bend = null, thickness = DEFAULT_THICKNESS, factor = 1, leaf = 0.6}) {
    const width = item.w || 10,
        half = width / 2,
        type = openingTypeOf(item),
        // the faces of the wall from its middle; a window in a wall of the standard line weight is drawn a bit wider than the wall
        face = round2(Math.max((item.kind === 'window' ? 1 : 0.8) * factor, thickness / 2)),
        gap = round2(Math.max(2.6 * factor, thickness + 0.4)),
        yAt = (x) => (bend ? bend.y(x) : 0),
        thick = thickness > DEFAULT_THICKNESS * factor
    return (
        <>
            {bend ? (
                <path d={bend.line(half, 0)} fill="none" stroke="#fff" strokeWidth={gap} />
            ) : (
                <rect x={-half} y={-gap / 2} width={width} height={gap} fill="#fff" stroke="none" />
            )}
            {/* the ends of a thick wall at the opening */}
            {thick && [-half, half].map((x) => <line key={x} x1={x} y1={round2(yAt(x) - thickness / 2)} x2={x} y2={round2(yAt(x) + thickness / 2)} />)}
            {item.kind === 'window' &&
                [-face, face].map((offset) =>
                    bend ? <path key={offset} d={bend.line(half, offset)} fill="none" /> : <line key={offset} x1={-half} y1={offset} x2={half} y2={offset} />,
                )}
            {item.kind === 'window' && thick && type !== 'sliding' && <path d={bend ? bend.line(half, 0) : `M${-half},0H${half}`} fill="none" strokeWidth={THIN} />}
            {item.kind === 'window' ? <WindowLines {...{type, half, width, face, yAt}} /> : <DoorLines {...{type, half, width, face, yAt}} hinge={thick ? thickness / 2 : 0} weight={leaf} />}
        </>
    )
}

/** The type as a small picture for its button. */
export const OpeningIcon = ({kind, type}) => {
    const item = {kind, type: type === defaultOpeningType(kind) ? undefined : type, w: 14}
    return (
        <svg viewBox="-12 -13 24 18" width="40" height="30" aria-hidden="true" stroke="currentColor" strokeWidth=".5">
            <path d="M-12,0H12" strokeWidth="1.6" />
            <g transform={type === 'pocket' ? 'translate(4) scale(.55)' : undefined}>
                <OpeningGraphic item={item} />
            </g>
        </svg>
    )
}
