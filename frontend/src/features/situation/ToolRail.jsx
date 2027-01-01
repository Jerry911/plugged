// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The tools of the situatieschema and the bedradingsschema as a narrow column of icons on the drawing (like drawing programs do): the
// name, the shortcut key and a short help of a tool show when the mouse is on it (or the keyboard focus), and a button folds the column
// away when it is in the way of the drawing.
import {useEffect, useRef, useState} from 'react'
import {useTranslation} from '../../i18n/I18nProvider.jsx'

const ICONS = {
    select: <path d="M6 3.5l12 6.8-5.6 1.4-2.6 5.3z" />,
    wall: <path d="M3 10h18v4H3z" fill="currentColor" />,
    room: (
        <>
            <path d="M4 5h16v14H4z" />
            <path d="M4 12h7" />
        </>
    ),
    door: (
        <>
            <path d="M5 20V5" />
            <path d="M5 5a15 15 0 0 1 15 15" />
            <path d="M2 20h3M20 20h2" />
        </>
    ),
    window: <path d="M3 9h18M3 15h18M3 9v6M21 9v6M12 9v6" />,
    sym: (
        <>
            <path d="M15 6a6 6 0 0 0 0 12" />
            <path d="M9 12H3" />
        </>
    ),
    // a folding rule
    measure: (
        <>
            <path d="M3 15.5L15.5 3l5.5 5.5L8.5 21z" />
            <path d="M7.5 11l2 2M10.5 8l2 2M13.5 5l2 2" />
        </>
    ),
    text: (
        <>
            <path d="M5 7V4h14v3" />
            <path d="M12 4v16M9 20h6" />
        </>
    ),
    erase: (
        <>
            <path d="M15.5 3.5l5 5L10 19H5.5L3 16.5z" />
            <path d="M9 10l5 5" />
            <path d="M10 19h11" />
        </>
    ),
    wire: (
        <>
            <circle cx="5" cy="18" r="2" />
            <circle cx="19" cy="6" r="2" />
            <path d="M5 16V8h14" />
        </>
    ),
    box: <path d="M4 5h16v14H4z" strokeDasharray="4 2.5" />,
    // Verbinden: two symbols joined by a curved dotted line
    link: (
        <>
            <circle cx="5" cy="18" r="2.2" />
            <circle cx="19" cy="6" r="2.2" />
            <path d="M6.8 16.4Q8 7.5 17 6.6" strokeDasharray="2.2 2" />
        </>
    ),
    // Kring tonen: a funnel
    filter: <path d="M4 5h16l-6.2 7.4V19l-3.6-2v-4.6z" />,
    template: (
        <>
            <path d="M3 11l9-7 9 7" />
            <path d="M5 9.5V20h14V9.5" />
            <path d="M10 20v-6h4v6" />
        </>
    ),
    // the drawing tools of a component (Componenten)
    line: <path d="M5 19L19 5" />,
    circle: <circle cx="12" cy="12" r="8" />,
    rect: <path d="M4 6h16v12H4z" />,
    arc: <path d="M4 16a8 8 0 0 1 16 0z" />,
    pins: (
        <>
            <path d="M3 12h5M16 12h5" />
            <circle cx="12" cy="12" r="3.2" />
        </>
    ),
    // the scale of the plan behind the sheet: two points with the distance between them
    scale: (
        <>
            <path d="M4 18L20 6" strokeDasharray="2.5 2" />
            <circle cx="4" cy="18" r="2" />
            <circle cx="20" cy="6" r="2" />
        </>
    ),
    // a plan behind the sheet: a picture
    background: (
        <>
            <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
            <path d="M3.5 16l5-5 4 4 3-3 5 5" />
            <circle cx="15.5" cy="9" r="1.6" />
        </>
    ),
    fold: <path d="M15 6l-6 6 6 6" />,
    unfold: <path d="M9 6l6 6-6 6" />,
}

export const ToolIcon = ({name, size = 20}) => (
    <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
    >
        {ICONS[name]}
    </svg>
)

// whether the column is folded away is remembered in this browser (for both tabs)
const FOLDED_KEY = 'plugged.toolRailFolded'
const readFolded = () => {
    try {
        return localStorage.getItem(FOLDED_KEY) === '1'
    } catch {
        return false
    }
}

/** The shortcut key of a tool in the active language (one letter, upper case). */
export const toolKey = (t, name) => t('situation.toolKeys.' + name).toUpperCase()

/**
 * The tool of a key press, or undefined: a single letter without Ctrl, Alt or Cmd, not while typing in a field. tools = the tools of the
 * tab; the letters come from the language (situation.toolKeys).
 */
export const toolOfKey = (event, tools, t) => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.key?.length !== 1) return undefined
    // (a checkbox or button that was just clicked is no field to type in)
    const typed = event.target?.tagName === 'INPUT' ? !['checkbox', 'radio', 'button'].includes(event.target.type) : /TEXTAREA|SELECT/.test(event.target?.tagName)
    if (typed || event.target?.isContentEditable) return undefined
    return tools.find((name) => toolKey(t, name) === event.key.toUpperCase())
}

/**
 * prefix = 'sit', 'wire' or 'comp' (the ids); tools = the tools in their order (null = a separator); tool / onTool = the active one; extra =
 * {id, label, title, onClick, disabled}: the button under the tools (a starter template, a plan to copy). menus = [{id, icon, label, help, on,
 * content(close)}]: entries under the tools that open a small panel beside the rail (content gets a function that closes it); a click
 * outside the rail or Esc closes it too. panels = {[tool]: {label, content(close)}}: a small panel beside a tool while it is the active one (closed
 * with its cross, by content's close or by opening a menu; a click on the active tool opens it again, or closes it). The name, key and help of a tool
 * come from situation.* unless `texts` = {name, key, help} (functions of the tool; key and help may answer null). `docked`: the rail stands
 * beside the drawing instead of on it (the component editor), without the fold button.
 */
export default function ToolRail({prefix, tools, tool, onTool, extra, menus = [], panels = {}, texts, docked = false}) {
    const {t} = useTranslation()
    const nameOf = texts?.name ?? ((name) => t('situation.tools.' + name)),
        keyOf = texts?.key ?? ((name) => toolKey(t, name)),
        helpOf = texts?.help ?? ((name) => t('situation.toolHelp.' + name))
    const [storedFolded, setFolded] = useState(readFolded),
        folded = !docked && storedFolded,
        // the id of the menu whose panel is open
        [openMenu, setOpenMenu] = useState(null),
        // the tool whose panel was closed (it opens again when the tool is chosen anew)
        [closedPanel, setClosedPanel] = useState(null),
        railRef = useRef(null)
    useEffect(() => setClosedPanel(null), [tool])
    useEffect(() => {
        if (!openMenu) return
        const outside = (event) => !railRef.current?.contains(event.target) && setOpenMenu(null),
            escape = (event) => event.key === 'Escape' && setOpenMenu(null)
        document.addEventListener('pointerdown', outside)
        document.addEventListener('keydown', escape)
        return () => {
            document.removeEventListener('pointerdown', outside)
            document.removeEventListener('keydown', escape)
        }
    }, [openMenu])
    useEffect(() => {
        try {
            localStorage.setItem(FOLDED_KEY, storedFolded ? '1' : '0')
        } catch {
            // no storage (private window): it is only for this visit
        }
    }, [storedFolded])
    const tip = (label, key, help) => (
        <span className="railtip" aria-hidden="true">
            <span className="railtip-head">
                {label}
                {key && <kbd>{key}</kbd>}
            </span>
            {help && <span className="railtip-help">{help}</span>}
        </span>
    )
    // panelOpen: the panel of the tool is shown beside it, so no tip over it
    const toolButton = (name, panelOpen = false) => (
        <button
            key={name}
            id={prefix + '-tool-' + name}
            className={'railbtn' + (tool === name ? ' on' : '')}
            aria-pressed={tool === name}
            aria-label={nameOf(name)}
            aria-keyshortcuts={keyOf(name) || undefined}
            data-tour={docked ? undefined : 'tool-' + name}
            onClick={() => {
                // the active tool clicked again opens its panel (closed with its cross, after a choice or by a menu), or closes it
                if (tool === name && panels[name]) {
                    setOpenMenu(null)
                    return setClosedPanel(closedPanel === name ? null : name)
                }
                onTool(name)
            }}
        >
            <ToolIcon name={name} />
            {!panelOpen && tip(nameOf(name), keyOf(name), helpOf(name))}
        </button>
    )
    return (
        <div
            ref={railRef}
            className={'ui toolrail' + (folded ? ' folded' : '') + (docked ? ' docked' : '')}
            id={prefix + '-tools'}
            role="toolbar"
            aria-orientation="vertical"
            aria-label={t('situation.rail.label')}
        >
            {!docked && (
                <button
                    id={prefix + '-rail-toggle'}
                    className="railbtn railfold"
                    aria-expanded={!folded}
                    aria-label={folded ? t('situation.rail.unfold') : t('situation.rail.fold')}
                    onClick={() => setFolded(!folded)}
                >
                    {folded ? (
                        <>
                            <ToolIcon name={tool} size={18} />
                            <ToolIcon name="unfold" size={14} />
                        </>
                    ) : (
                        <ToolIcon name="fold" size={18} />
                    )}
                    {tip(folded ? t('situation.rail.unfold') : t('situation.rail.fold'))}
                </button>
            )}
            {!folded &&
                tools.map((name, index) =>
                    name && panels[name] ? (
                        <div key={name} className="railmenuwrap">
                            {toolButton(name, tool === name && closedPanel !== name)}
                            {tool === name && closedPanel !== name && (
                                <div id={prefix + '-panel-' + name} className="railmenu railpanel" role="group" aria-label={panels[name].label}>
                                    <div className="railmenu-title">
                                        {panels[name].label}
                                        <button
                                            id={prefix + '-panel-' + name + '-close'}
                                            className="railpanel-close"
                                            aria-label={t('common.close')}
                                            onClick={() => setClosedPanel(name)}
                                        >
                                            ×
                                        </button>
                                    </div>
                                    {panels[name].content(() => setClosedPanel(name))}
                                </div>
                            )}
                        </div>
                    ) : name ? (
                        toolButton(name)
                    ) : (
                        <span key={'sep' + index} className="railsep" />
                    ),
                )}
            {!folded && menus.length > 0 && <span className="railsep" />}
            {!folded &&
                menus.map((menu) => (
                    <div key={menu.id} className="railmenuwrap">
                        <button
                            id={menu.id}
                            className={'railbtn railmenubtn' + (menu.on || openMenu === menu.id ? ' on' : '')}
                            aria-haspopup="true"
                            aria-expanded={openMenu === menu.id}
                            aria-label={menu.label}
                            data-tour={'tool-' + menu.id}
                            onClick={() => {
                                // one panel at a time: the panel of the active tool makes way
                                if (openMenu !== menu.id) setClosedPanel(tool)
                                setOpenMenu(openMenu === menu.id ? null : menu.id)
                            }}
                        >
                            <ToolIcon name={menu.icon} />
                            {openMenu !== menu.id && tip(menu.label, null, menu.help)}
                        </button>
                        {openMenu === menu.id && (
                            <div id={menu.id + '-panel'} className="railmenu" role="menu" aria-label={menu.label}>
                                <div className="railmenu-title">{menu.label}</div>
                                {menu.content(() => setOpenMenu(null))}
                            </div>
                        )}
                    </div>
                ))}
            {!folded && extra && (
                <>
                    <span className="railsep" />
                    <button id={extra.id} className="railbtn railextra" aria-label={extra.label} disabled={extra.disabled} onClick={extra.onClick}>
                        <ToolIcon name="template" />
                        {tip(extra.title || extra.label)}
                    </button>
                </>
            )}
        </div>
    )
}
