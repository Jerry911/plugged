// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The line icons of the interface (bars, buttons, badges, dialogs): one family on a 24 grid, drawn in the colour of the text (or of the theme
// variable the stylesheet gives `.ico`), instead of emoji and typographic signs that every system draws differently.
const PATHS = {
    add: ['M12 5v14M5 12h14'],
    edit: ['M15.5 4.5l4 4L9 19H5v-4z', 'M13 7l4 4'],
    duplicate: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
    earlier: ['M15 5l-7 7 7 7'],
    later: ['M9 5l7 7-7 7'],
    delete: ['M4 7h16M10 4h4M6 7l1 13h10l1-13', 'M10 11v6M14 11v6'],
    undo: ['M9 14L4 9l5-5', 'M4 9h10a6 6 0 0 1 0 12h-3'],
    redo: ['M15 14l5-5-5-5', 'M20 9H10a6 6 0 0 0 0 12h3'],
    footer: ['M3 5h18v14H3z', 'M3 15h18M12 15v4'],
    split: ['M3 5h18v14H3z', 'M12 5v14'],
    info: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 11v6M12 7.5v.01'],
    user: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21a8 8 0 0 1 16 0'],
    users: ['M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M2.5 20a6.5 6.5 0 0 1 13 0', 'M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6 6 0 0 1 3.5 6'],
    power: ['M12 3v9', 'M6.3 6.3a8 8 0 1 0 11.4 0'],
    cloudOff: ['M7 18h10.5a3.5 3.5 0 0 0 .9-6.9 5.5 5.5 0 0 0-9.6-2.4', 'M5.6 9.6A4.3 4.3 0 0 0 7 18', 'M3 3l18 18'],
    cloudUp: ['M7 18h10.5a3.5 3.5 0 0 0 .9-6.9A5.5 5.5 0 0 0 7.8 9.3 4.3 4.3 0 0 0 7 18', 'M12 16v-5m-2.5 2.5L12 11l2.5 2.5'],
    educational: ['M2 9.5 12 4.5l10 5-10 5z', 'M6 11.5v4.5c3.5 2.5 8.5 2.5 12 0v-4.5', 'M22 9.5V15'],
    close: ['M6 6l12 12M18 6L6 18'],
    star: ['M12 3.5l2.6 5.3 5.9.9-4.25 4.1 1 5.8L12 16.8l-5.25 2.8 1-5.8L3.5 9.7l5.9-.9z'],
    check: ['M5 12.5l4.5 4.5L19 7'],
    error: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M9 9l6 6M15 9l-6 6'],
    warning: ['M12 4 2.5 20h19z', 'M12 10v4.5M12 17.5v.01'],
    refresh: ['M20 11a8 8 0 0 0-14-5L4 8', 'M4 4v4h4', 'M4 13a8 8 0 0 0 14 5l2-2', 'M20 20v-4h-4'],
    download: ['M12 4v11', 'M7 10l5 5 5-5', 'M5 20h14'],
    key: ['M8 15a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M11.5 11H21M18 11v3M15 11v2'],
    lock: ['M5 11h14v10H5z', 'M8 11V8a4 4 0 0 1 8 0v3'],
    // a character and a letter: translating
    language: ['M3 5.5h11', 'M8.5 3v2.5', 'M12 5.5c-1 4-4 7.5-8.5 9.5', 'M5.5 8.5c1.2 2.6 3.2 4.6 6 6', 'M12 21l4.5-10.5L21 21', 'M13.6 17.5h5.8'],
    home: ['M3 11l9-7 9 7', 'M5 9.5V20h14V9.5', 'M10 20v-6h4v6'],
    ruler: ['M3 15 15 3l6 6L9 21z', 'M7 11l2 2M10 8l2 2M13 5l2 2'],
    rotate: ['M4 12a8 8 0 1 0 2.3-5.7', 'M4 4v5h5'],
    heart: ['M12 20s-7.5-4.6-9-9.4C2 7 4.3 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8C19.7 4.5 22 7 21 10.6 19.5 15.4 12 20 12 20z'],
    play: ['M7 4.5v15l12-7.5z'],
    chevronDown: ['M6 9l6 6 6-6'],
    chevronRight: ['M9 6l6 6-6 6'],
    back: ['M19 12H5', 'M11 6l-6 6 6 6'],
    verify: ['M5 12.5l4.5 4.5L19 7'],
    more: ['M5 12v.01M12 12v.01M19 12v.01'],
    list: ['M9 6h11M9 12h11M9 18h11', 'M4.5 6v.01M4.5 12v.01M4.5 18v.01'],
    plan: ['M3 4h18v16H3z', 'M3 12h7M14 12h7M12 4v5M12 16v4'],
    schema: ['M4 19h16', 'M7 19v-6l-2-3M7 7V4M12 19v-6l-2-3M12 7V4M17 19v-6l-2-3M17 7V4'],
    clipboard: ['M8 5H6v16h12V5h-2', 'M9 3h6v4H9z', 'M9 14l2.2 2.2L15.5 12'],
    cable: ['M4 7h5a3 3 0 0 1 3 3v4a3 3 0 0 0 3 3h5', 'M4 5v4M20 15v4'],
    bolt: ['M13 3 5 14h6l-1 7 8-11h-6z'],
    walk: ['M13 5.5v.01', 'M12.5 9l-3 3.5 3 3 1 5M9.5 12.5l-1 4-2.5 3.5M12.5 9l2.5 3h3M12.5 9 9 10.5 8 13'],
    question: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M9.6 9.5a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2.9-1.2 1.7M12 16.8v.01'],
    tools: ['M14.5 6.5a4 4 0 0 0-5.2 5.2L4 17l3 3 5.3-5.3a4 4 0 0 0 5.2-5.2L15 12l-3-3z'],
    socket: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M9 12v.01M15 12v.01M12 7v2'],
    lamp: ['M9 17h6M10 20.5h4', 'M12 3.5a6 6 0 0 1 3.7 10.7c-.6.5-.7 1-.7 1.8H9c0-.8-.1-1.3-.7-1.8A6 6 0 0 1 12 3.5z'],
    note: ['M5 4h14v11l-5 5H5z', 'M14 20v-5h5', 'M8.5 8.5h7M8.5 12h4'],
    phone: ['M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3z', 'M11 18h2'],
    pause: ['M9 5v14M15 5v14'],
    move: ['M4 12h13', 'M12 6l6 6-6 6'],
    save: ['M5 4h11l3 3v13H5z', 'M8 4v5h7V4', 'M8 20v-6h8v6'],
    pdf: ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z', 'M14 3v5h5', 'M12 11v6M9.5 14.5 12 17l2.5-2.5'],
    search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M20 20l-4-4'],
    history: ['M3 12a9 9 0 1 0 3-6.7', 'M3 4v4h4', 'M12 7v5l3 2'],
    palette: [
        'M12 3a9 9 0 1 0 0 18c1 0 1.5-.7 1.5-1.5 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.8.7-1.5 1.5-1.5H16a5 5 0 0 0 5-5c0-4.4-4-7.9-9-7.9z',
        'M7.5 11.5v.01M10 7.5v.01M14.5 7.5v.01M17 11v.01',
    ],
    print: ['M7 9V3h10v6', 'M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2', 'M7 14h10v7H7z'],
    qr: ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M14 14h3v3h-3z', 'M20 14v6h-6'],
    filter: ['M3 5h18l-7 8v5l-4 2v-7z'],
}

/**
 * name: one of the icons above; size in px; filled: a solid icon (the star of a group owner); label: when the icon alone tells something
 * (an icon-only badge), its text for screen readers, else the icon is decoration.
 */
export default function Icon({name, size = 16, filled = false, label, className = ''}) {
    const paths = PATHS[name]
    if (!paths) return null
    return (
        <svg
            className={'ico' + (className ? ' ' + className : '')}
            data-icon={name}
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill={filled ? 'currentColor' : 'none'}
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            {...(label ? {role: 'img', 'aria-label': label} : {'aria-hidden': true})}
        >
            {paths.map((d) => (
                <path key={d} d={d} />
            ))}
        </svg>
    )
}

export const ICON_NAMES = Object.keys(PATHS)

/** A count of problems with its icon (✖ errors, ⚠ warnings) in the bars: `kind` 'error' or 'warning'. */
export function CountBadge({id, kind, count, title}) {
    return (
        <span id={id} className={'count count-' + kind} title={title}>
            <Icon name={kind} size={13} />
            {count}
        </span>
    )
}
