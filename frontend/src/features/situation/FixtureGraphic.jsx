// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The fixtures of a floor plan (model/fixtures.js) as they are drawn from above, in their own frame: the middle at 0, the back (against the
// wall) at -h/2. Stairs go up from the bottom of the drawing; the arrow follows the way up.
import {FIXTURE_TYPES, stepsOf} from '../../model/fixtures.js'
import {round2} from '../../model/geometry.js'

const THIN = 0.25
const seg = (x1, y1, x2, y2) => `M${round2(x1)},${round2(y1)}L${round2(x2)},${round2(y2)}`
const arrowHead = (x, y, dx, dy) => `M${round2(x - dx - dy)},${round2(y - dy - dx)}L${round2(x)},${round2(y)}L${round2(x - dx + dy)},${round2(y - dy + dx)}`
const Way = ({d, end, direction}) => <path className="stairway" d={d + arrowHead(end[0], end[1], direction[0], direction[1])} fill="none" strokeWidth={THIN} />

const Stairs = ({item, w, h}) => {
    const steps = stepsOf(item),
        x = -w / 2,
        y = -h / 2,
        treads = []
    if (item.type === 'stairSpiral') {
        const r = Math.min(w, h) / 2,
            core = r * 0.12
        for (let step = 0; step < steps; step++) {
            const angle = Math.PI / 2 + (step / steps) * 2 * Math.PI
            treads.push(seg(core * Math.cos(angle), core * Math.sin(angle), r * Math.cos(angle), r * Math.sin(angle)))
        }
        const way = r * 0.62,
            tip = [way * Math.cos(Math.PI * 0.2), way * Math.sin(Math.PI * 0.2)]
        return (
            <>
                <circle r={r} fill="#fff" />
                <circle r={core} />
                <path d={treads.join('')} fill="none" strokeWidth={THIN} />
                <Way d={`M0,${round2(way)}A${round2(way)},${round2(way)} 0 1 1 ${round2(tip[0])},${round2(tip[1])}`} end={tip} direction={[-0.6, 0.8]} />
            </>
        )
    }
    if (item.type === 'stairL') {
        // up along the left side, a quarter turn in the corner, on along the back
        const flight = Math.min(w, h) * 0.42,
            each = Math.max(1, Math.round((steps - 3) / 2)),
            other = Math.max(1, steps - 3 - each)
        for (let step = 1; step <= each; step++) treads.push(seg(x, h / 2 - ((h - flight) * step) / each, x + flight, h / 2 - ((h - flight) * step) / each))
        for (let step = 0; step < other; step++) treads.push(seg(x + flight + ((w - flight) * step) / other, y, x + flight + ((w - flight) * step) / other, y + flight))
        // the winders turn around the inner corner
        treads.push(seg(x + flight, y + flight, x, y + flight * 0.42), seg(x + flight, y + flight, x + flight * 0.42, y))
        const middle = flight / 2
        return (
            <>
                <path d={`M${x},${y}H${-x}V${y + flight}H${x + flight}V${-y}H${x}Z`} fill="#fff" />
                <path d={treads.join('')} fill="none" strokeWidth={THIN} />
                <Way d={`M${x + middle},${-y - 1}V${y + flight}Q${x + middle},${y + middle} ${x + flight},${y + middle}H${-x - 1}`} end={[-x - 1, y + middle]} direction={[1, 0]} />
            </>
        )
    }
    if (item.type === 'stairU') {
        // up on the left, a landing at the back, on along the right
        const flight = w * 0.47,
            landing = Math.min(h * 0.4, flight),
            each = Math.max(1, Math.round((steps - 1) / 2)),
            run = h - landing
        for (let step = 0; step < each; step++) {
            const at = y + landing + (run * step) / each
            treads.push(seg(x, at, x + flight, at), seg(-x - flight, at, -x, at))
        }
        const middle = flight / 2,
            turn = y + landing / 2
        return (
            <>
                <rect x={x} y={y} width={w} height={h} fill="#fff" />
                <rect x={x + flight} y={y + landing} width={w - 2 * flight} height={run} fill="none" strokeWidth={THIN} />
                <path d={treads.join('')} fill="none" strokeWidth={THIN} />
                <Way d={`M${x + middle},${-y - 1}V${turn}H${-x - middle}V${-y - 1}`} end={[-x - middle, -y - 1]} direction={[0, 1]} />
            </>
        )
    }
    for (let step = 1; step < steps; step++) treads.push(seg(x, y + (h * step) / steps, -x, y + (h * step) / steps))
    return (
        <>
            <rect x={x} y={y} width={w} height={h} fill="#fff" />
            <path d={treads.join('')} fill="none" strokeWidth={THIN} />
            <Way d={`M0,${-y - 1}V${y + 1}`} end={[0, y + 1]} direction={[0, -1]} />
        </>
    )
}

const Box = ({w, h, r = 0}) => <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={r} fill="#fff" />
// a wash basin in a top of w x h with its middle at x
const Bowl = ({x, w, h}) => (
    <>
        <rect x={x - w * 0.36} y={-h * 0.24} width={w * 0.72} height={h * 0.6} rx={Math.min(w, h) * 0.22} fill="none" strokeWidth={THIN} />
        <circle cx={x} cy={h * 0.04} r={Math.min(w, h) * 0.05} strokeWidth={THIN} fill="none" />
        <line x1={x} y1={-h * 0.42} x2={x} y2={-h * 0.14} />
    </>
)

const Ware = ({type, w, h}) => {
    const x = -w / 2,
        y = -h / 2,
        small = Math.min(w, h)
    switch (type) {
        case 'counter':
            return <Box w={w} h={h} />
        case 'sink':
            // the bowl on the left, the draining board on the right
            return (
                <>
                    <Box w={w} h={h} />
                    <rect x={x + w * 0.07} y={y + h * 0.22} width={w * 0.4} height={h * 0.62} rx={small * 0.08} fill="none" strokeWidth={THIN} />
                    <circle cx={x + w * 0.27} cy={y + h * 0.53} r={small * 0.05} fill="none" strokeWidth={THIN} />
                    <line x1={x + w * 0.27} y1={y + h * 0.08} x2={x + w * 0.27} y2={y + h * 0.36} />
                    <path d={[0.56, 0.66, 0.76, 0.86].map((part) => seg(x + w * part, y + h * 0.3, x + w * part, y + h * 0.78)).join('')} fill="none" strokeWidth={THIN} />
                </>
            )
        case 'hob':
            return (
                <>
                    <Box w={w} h={h} />
                    {[
                        [-0.22, -0.2, 0.13],
                        [0.22, -0.2, 0.17],
                        [-0.22, 0.22, 0.17],
                        [0.22, 0.22, 0.13],
                    ].map(([cx, cy, r]) => (
                        <circle key={cx + ':' + cy} cx={cx * w} cy={cy * h} r={r * small} fill="none" strokeWidth={THIN} />
                    ))}
                </>
            )
        case 'tall':
            return (
                <>
                    <Box w={w} h={h} />
                    <path d={seg(x, y, -x, -y) + seg(x, -y, -x, y)} fill="none" strokeWidth={THIN} />
                </>
            )
        case 'island':
            return (
                <>
                    <Box w={w} h={h} />
                    <rect x={x + small * 0.08} y={y + small * 0.08} width={w - small * 0.16} height={h - small * 0.16} fill="none" strokeWidth={THIN} />
                </>
            )
        case 'wc':
        case 'bidet': {
            // the toilet has a cistern at the back
            const top = type === 'wc' ? y + h * 0.26 : y,
                deep = -y - top
            return (
                <>
                    {type === 'wc' && <rect x={x} y={y} width={w} height={h * 0.26} fill="#fff" />}
                    <path d={`M${x * 0.9},${top}H${-x * 0.9}V${top + deep * 0.45}A${-x * 0.9},${deep * 0.55} 0 0 1 ${x * 0.9},${top + deep * 0.45}Z`} fill="#fff" />
                    <ellipse cx="0" cy={top + deep * 0.52} rx={w * 0.29} ry={deep * 0.36} fill="none" strokeWidth={THIN} />
                    {type === 'bidet' && <line x1="0" y1={top + deep * 0.08} x2="0" y2={top + deep * 0.3} />}
                </>
            )
        }
        case 'basin':
            return (
                <>
                    <Box w={w} h={h} />
                    <Bowl x={0} w={w} h={h} />
                </>
            )
        case 'basin2':
            return (
                <>
                    <Box w={w} h={h} />
                    <Bowl x={-w / 4} w={w / 2} h={h} />
                    <Bowl x={w / 4} w={w / 2} h={h} />
                </>
            )
        case 'shower':
            return (
                <>
                    <Box w={w} h={h} />
                    <path d={seg(x, y, -x, -y) + seg(x, -y, -x, y)} fill="none" strokeWidth={THIN} />
                    <circle r={small * 0.07} fill="#fff" strokeWidth={THIN} />
                </>
            )
        case 'bath':
            return (
                <>
                    <Box w={w} h={h} />
                    <rect x={x + small * 0.1} y={y + small * 0.1} width={w - small * 0.2} height={h - small * 0.2} rx={small * 0.28} fill="none" strokeWidth={THIN} />
                    <circle cx={x + small * 0.35} cy="0" r={small * 0.05} fill="none" strokeWidth={THIN} />
                    <line x1={x} y1="0" x2={x + small * 0.2} y2="0" />
                </>
            )
        default:
            return <Box w={w} h={h} />
    }
}

/** item = {type, w, h, n} (mm). */
export default function FixtureGraphic({item}) {
    return FIXTURE_TYPES[item.type]?.group === 'stairs' ? <Stairs item={item} w={item.w} h={item.h} /> : <Ware type={item.type} w={item.w} h={item.h} />
}

/** The fixture as a small picture for the palette. */
export const FixtureIcon = ({type}) => {
    const {w, h} = FIXTURE_TYPES[type],
        factor = 18 / Math.max(w, h)
    return (
        <svg className="symtile" width="20" height="20" viewBox="-10 -10 20 20" style={{flex: 'none'}} stroke="#000" strokeWidth=".7" fill="none" aria-hidden="true">
            <FixtureGraphic item={{type, w: w * factor, h: h * factor, n: 7}} />
        </svg>
    )
}
