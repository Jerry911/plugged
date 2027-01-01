// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The values of a differentieel: kept as properties (p: polen, amp, curve, delta, diffType) and as a text (info: '2P 40A 30mA type A'). A
// project may have only the text (typed by hand, an older version), only some properties, or a text that says more than the properties can.

const CURVE = /\b([BCDK])\s*(\d{1,3})\b/i
const PARTS = [/\b\d\s*P\b/i, CURVE, /\b\d{1,3}\s*A\b/i, /\b\d+\s*mA\b/i, /\btype\s+[A-Z][A-Z0-9+-]*/i]

/** The specs text of a differential from its properties, e.g. '2P 40A 30mA type A' ('2P C40 30mA type A' for one with a breaker). */
export const differentialInfo = ({polen, amp, curve, delta, diffType} = {}) =>
    [polen && `${polen}P`, amp && (curve ? `${curve}${amp}` : `${amp}A`), delta && `${delta}mA`, diffType && `type ${diffType}`].filter(Boolean).join(' ')

/** The properties of a differential: its own where they are filled in, else what its text says. */
export const differentialProperties = (node) => {
    const info = node.info || '',
        curve = CURVE.exec(info),
        read = {
            polen: /\b(\d)\s*P\b/i.exec(info)?.[1],
            amp: curve?.[2] ?? /\b(\d{1,3})\s*A\b/i.exec(info)?.[1],
            curve: curve?.[1].toUpperCase(),
            delta: /\b(\d+)\s*mA\b/i.exec(info)?.[1],
            diffType: /\btype\s+([A-Z][A-Z0-9+-]*)/i.exec(info)?.[1],
        },
        own = Object.fromEntries(Object.entries(node.p || {}).filter(([, value]) => value !== undefined && value !== null && value !== '')),
        filled = Object.fromEntries(
            Object.entries(read)
                .filter(([, value]) => value)
                .map(([key, value]) => [key, /^\d+$/.test(value) ? Number(value) : value]),
        )
    return {...node.p, ...filled, ...own}
}

/** What the text says beyond the properties: 'S' (selective), a question mark, any note. '' when there is nothing more. */
export const differentialNote = (node) => {
    // the text written from the properties says nothing more, whatever is in them ('?A')
    const known = differentialInfo(differentialProperties(node)).split(' ')
    return PARTS.reduce((text, part) => text.replace(part, ' '), node.info || '')
        .split(/\s+/)
        .filter((word) => word && !known.includes(word))
        .join(' ')
}

/** The text of a differential with these properties, with its note behind it. */
export const differentialText = (properties, note = '') => [differentialInfo(properties), note.trim()].filter(Boolean).join(' ')
