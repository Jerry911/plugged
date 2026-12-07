// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The panels of the distribution boards of the bedradingsschema (model/dinBoard.js): the palette group with the board, the comb busbar and the
// DIN components, the dialog that asks the rows and modules of a new board, and the properties of a board, a device and a rail.
import {useEffect, useRef, useState} from 'react'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {
    BOARD_MODULE_CHOICES,
    BOARD_MODULE_LIMITS,
    BOARD_ROW_LIMITS,
    DIN_TYPE_ORDER,
    DIN_TYPES,
    MODULE_WIDTH_LIMITS,
    RAIL_TYPE_ORDER,
    usedModules,
    widthOf,
} from '../../model/dinBoard.js'
import Icon from '../../components/Icon.jsx'
import {IconButton, PropertiesBox} from '../../components/PropertiesBox.jsx'
import {TOOLBAR_ICONS} from '../oneWire/icons.jsx'
import {DinTile} from './BoardLayer.jsx'

/** The component key of a board part in the palette: din:board, din:rail or din:<type>. */
export const DIN_PREFIX = 'din:'
export const isDinKey = (key) => typeof key === 'string' && key.startsWith(DIN_PREFIX)
export const dinKeyType = (key) => (isDinKey(key) ? key.slice(DIN_PREFIX.length) : null)

/** The name of a board part in the palette (board, rail or a DIN type). */
export const dinName = (t, type) => (type === 'board' ? t('dinBoard.board') : type === 'rail' ? t('dinBoard.rail') : t('dinBoard.types.' + type))

/** The palette group of the boards: the board itself, the comb busbar, then every DIN component; filtered by the search like the symbols. */
/** The board parts that match the search: every word in their name or in the name of the group. */
export const dinEntries = (t, search) => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean),
        groupName = t('dinBoard.group')
    return ['board', 'rail', ...DIN_TYPE_ORDER].filter((type) => {
        const haystack = (dinName(t, type) + ' ' + groupName + ' din').toLowerCase()
        return words.every((word) => haystack.includes(word))
    })
}

export function DinPaletteGroup({search, activeKey, onChoose}) {
    const {t} = useTranslation()
    const groupName = t('dinBoard.group'),
        entries = dinEntries(t, search)
    if (!entries.length) return null
    return (
        <details id="comp-category-din" className="palgroup" open>
            <summary>
                <b>{groupName}</b> <span className="palcount">{entries.length}</span>
            </summary>
            {entries.map((type) => (
                <button
                    key={type}
                    id={'comp-din-' + type}
                    type="button"
                    className={'compbtn' + (activeKey === DIN_PREFIX + type ? ' on' : '')}
                    title={dinName(t, type)}
                    onClick={() => onChoose(DIN_PREFIX + type)}
                >
                    <DinTile type={type} />
                    <span className="nm">{dinName(t, type)}</span>
                </button>
            ))}
        </details>
    )
}

/** The name of a pole version: 1P+N, 4P, ... as they are; the channels of a smart module and the phases of a meter in words. */
export const variantLabel = (t, type, variant) =>
    type === 'smart' ? t('dinBoard.channels', {count: variant}) : type === 'meter' ? t('dinBoard.meterVariants.' + variant) : variant

const clampNumber = (value, [min, max]) => Math.min(max, Math.max(min, Math.round(Number(value) || min)))

/** The dialog of a new board: rows, modules per row and its name. onPlace({rows, mods, name}), onClose(). */
export function BoardDialog({onPlace, onClose}) {
    const {t} = useTranslation()
    const [rows, setRows] = useState('2'),
        [mods, setMods] = useState('13'),
        [name, setName] = useState(t('dinBoard.defaultName')),
        dialog = useRef(null)
    useEffect(() => dialog.current?.querySelector('input')?.focus(), [])
    const rowCount = clampNumber(rows, BOARD_ROW_LIMITS),
        modCount = clampNumber(mods, BOARD_MODULE_LIMITS),
        valid =
            Number(rows) >= BOARD_ROW_LIMITS[0] &&
            Number(rows) <= BOARD_ROW_LIMITS[1] &&
            Number(mods) >= BOARD_MODULE_LIMITS[0] &&
            Number(mods) <= BOARD_MODULE_LIMITS[1],
        place = () => valid && onPlace({rows: rowCount, mods: modCount, name: name.trim()})
    return (
        <>
            <div className="genback" onClick={onClose} />
            <div
                id="board-dialog"
                ref={dialog}
                className="dlg ui boarddlg"
                role="dialog"
                aria-label={t('dinBoard.dialog.title')}
                onKeyDown={(event) => {
                    if (event.key === 'Escape') onClose()
                    if (event.key === 'Enter') place()
                }}
            >
                <div className="tb">
                    <b>{t('dinBoard.dialog.title')}</b>
                    <button id="board-dialog-close" className="sheetInfoBtn" title={t('common.close')} onClick={onClose}>
                        <Icon name="close" />
                    </button>
                </div>
                <p>{t('dinBoard.dialog.intro')}</p>
                <div className="boarddlg-fields">
                    <label>
                        {t('dinBoard.dialog.rows')}
                        <input
                            id="board-rows"
                            type="number"
                            min={BOARD_ROW_LIMITS[0]}
                            max={BOARD_ROW_LIMITS[1]}
                            value={rows}
                            onChange={(event) => setRows(event.target.value)}
                        />
                    </label>
                    <label>
                        {t('dinBoard.dialog.mods')}
                        <input
                            id="board-mods"
                            type="number"
                            min={BOARD_MODULE_LIMITS[0]}
                            max={BOARD_MODULE_LIMITS[1]}
                            value={mods}
                            onChange={(event) => setMods(event.target.value)}
                        />
                    </label>
                </div>
                <div className="tb boarddlg-choices" role="group" aria-label={t('dinBoard.dialog.mods')}>
                    {BOARD_MODULE_CHOICES.map((choice) => (
                        <button
                            key={choice}
                            id={'board-mods-' + choice}
                            type="button"
                            className={Number(mods) === choice ? 'on' : ''}
                            onClick={() => setMods(String(choice))}
                        >
                            {choice}
                        </button>
                    ))}
                </div>
                <label style={{display: 'block', margin: '6px 0'}}>
                    {t('dinBoard.dialog.name')}{' '}
                    <input id="board-name" value={name} placeholder={t('dinBoard.dialog.namePlaceholder')} onChange={(event) => setName(event.target.value)} />
                </label>
                <p id="board-size" className={valid ? 'props-note' : 'dimerr'}>
                    {valid
                        ? t('dinBoard.dialog.size', {
                              rows: rowCount,
                              mods: modCount,
                              total: rowCount * modCount,
                          })
                        : t('dinBoard.dialog.invalid', {
                              maxRows: BOARD_ROW_LIMITS[1],
                              minMods: BOARD_MODULE_LIMITS[0],
                              maxMods: BOARD_MODULE_LIMITS[1],
                          })}
                </p>
                <div className="tb" style={{justifyContent: 'flex-end'}}>
                    <button id="board-cancel" onClick={onClose}>
                        {t('common.cancel')}
                    </button>
                    <button id="board-ok" className="accent" disabled={!valid} onClick={place}>
                        {t('dinBoard.dialog.ok')}
                    </button>
                </div>
            </div>
        </>
    )
}

/**
 * A number field that changes as soon as it holds a whole number within its limits (typed, or with its arrows): it does not wait for Enter or
 * for the field to lose the focus, because a click on the drawing closes the panel before the field would lose it. While a number is being
 * typed (16: first 1) a value outside the limits waits; Enter takes the nearest allowed one. Leaving the field shows the value in force again
 * (a refused one springs back).
 */
function NumberField({id, value, limits, onCommit}) {
    const [text, setText] = useState(String(value))
    useEffect(() => setText(String(value)), [value])
    const whole = (raw) => (/^\s*\d+\s*$/.test(raw) ? Number(raw) : null)
    return (
        <input
            id={id}
            type="number"
            inputMode="numeric"
            min={limits[0]}
            max={limits[1]}
            value={text}
            onChange={(event) => {
                setText(event.target.value)
                const next = whole(event.target.value)
                if (next != null && next >= limits[0] && next <= limits[1] && next !== value) onCommit(next)
            }}
            onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                const next = clampNumber(event.target.value, limits)
                if (next !== value) onCommit(next)
                setText(String(value))
            }}
            onBlur={() => setText(String(value))}
        />
    )
}

/** The buttons under the properties of a board part: duplicate and delete. */
const PartButtons = ({prefix, onDuplicate, onDelete}) => {
    const {t} = useTranslation()
    return (
        <div className="tb icons">
            {onDuplicate && (
                <IconButton
                    id={prefix + '-duplicate'}
                    icon={TOOLBAR_ICONS.duplicate}
                    title={t('situation.duplicateTitle')}
                    label={t('situation.duplicate')}
                    onClick={onDuplicate}
                />
            )}
            <IconButton
                id={prefix + '-delete'}
                className="props-delete"
                icon={TOOLBAR_ICONS.trash}
                title={t('situation.deleteSelectionTitle')}
                label={t('common.delete')}
                onClick={onDelete}
            />
        </div>
    )
}

/** The properties of a board: name, rows, modules per row, size on the sheet. onChange(patch) answers false when it is refused. */
export function BoardProperties({board, items, onChange, onDuplicate, onDelete, onClose}) {
    const {t} = useTranslation()
    return (
        <PropertiesBox
            id="wire-board-props"
            title={t('situation.properties')}
            titleId="wire-board-heading"
            subtitle={t('dinBoard.boardSelected', {
                used: usedModules(items, board),
                total: board.rows * board.mods,
            })}
            subtitleId="wire-board-title"
            closeId="wire-board-close"
            closeLabel={t('situation.closeSelection')}
            onClose={onClose}
        >
            <label>
                {t('dinBoard.dialog.name')}
                <input id="board-prop-name" className="props-wide" value={board.name || ''} onChange={(event) => onChange({name: event.target.value})} />
            </label>
            <div className="boarddlg-fields">
                <label>
                    {t('dinBoard.dialog.rows')}
                    <NumberField id="board-prop-rows" value={board.rows} limits={BOARD_ROW_LIMITS} onCommit={(rows) => onChange({rows})} />
                </label>
                <label>
                    {t('dinBoard.dialog.mods')}
                    <NumberField id="board-prop-mods" value={board.mods} limits={BOARD_MODULE_LIMITS} onCommit={(mods) => onChange({mods})} />
                </label>
            </div>
            <label title={t('dinBoard.moduleWidthTitle')}>
                {t('dinBoard.moduleWidth')}
                <input
                    id="board-prop-size"
                    className="props-wide"
                    type="range"
                    min={MODULE_WIDTH_LIMITS[0]}
                    max={MODULE_WIDTH_LIMITS[1]}
                    step=".5"
                    value={board.mw}
                    onChange={(event) => onChange({mw: +event.target.value})}
                />
            </label>
            <PartButtons prefix="board-prop" onDuplicate={onDuplicate} onDelete={onDelete} />
        </PropertiesBox>
    )
}

/** The properties of a device: its kind, poles, width, marking and what is written on it. */
export function DinProperties({item, onChange, onDuplicate, onDelete, onClose}) {
    const {t} = useTranslation()
    const definition = DIN_TYPES[item.type] || DIN_TYPES.free,
        variants = Object.keys(definition.variants)
    return (
        <PropertiesBox
            id="wire-din-props"
            title={t('situation.properties')}
            titleId="wire-din-heading"
            subtitle={t('dinBoard.deviceSelected', {
                name: t('dinBoard.types.' + item.type),
                width: widthOf(item),
            })}
            subtitleId="wire-din-title"
            closeId="wire-din-close"
            closeLabel={t('situation.closeSelection')}
            onClose={onClose}
        >
            <label>
                {t('dinBoard.kind')}
                <select
                    id="din-prop-type"
                    className="props-wide"
                    value={item.type}
                    onChange={(event) => {
                        const next = DIN_TYPES[event.target.value]
                        onChange({
                            type: event.target.value,
                            poles: next.def,
                            w: undefined,
                            spec: next.spec || undefined,
                        })
                    }}
                >
                    {DIN_TYPE_ORDER.map((type) => (
                        <option key={type} value={type}>
                            {t('dinBoard.types.' + type)}
                        </option>
                    ))}
                </select>
            </label>
            {variants.length > 1 && (
                <label>
                    {t('dinBoard.poles')}
                    <select
                        id="din-prop-poles"
                        value={item.poles in definition.variants ? item.poles : definition.def}
                        onChange={(event) => onChange({poles: event.target.value, w: undefined})}
                    >
                        {variants.map((variant) => (
                            <option key={variant} value={variant}>
                                {variantLabel(t, item.type, variant)}
                            </option>
                        ))}
                    </select>
                </label>
            )}
            <label>
                {t('dinBoard.width')}
                <NumberField id="din-prop-width" value={widthOf(item)} limits={[1, 12]} onCommit={(w) => onChange({w})} />
            </label>
            <label>
                {t('dinBoard.mark')}
                <input
                    id="din-prop-mark"
                    className="props-wide"
                    value={item.lbl || ''}
                    placeholder={t('dinBoard.markPlaceholder')}
                    onChange={(event) => onChange({lbl: event.target.value || undefined})}
                />
            </label>
            <label>
                {t('dinBoard.spec')}
                <input
                    id="din-prop-spec"
                    className="props-wide"
                    value={item.spec || ''}
                    placeholder={t('dinBoard.specPlaceholder')}
                    onChange={(event) => onChange({spec: event.target.value || undefined})}
                />
            </label>
            <p className="props-note">{t('dinBoard.moveHint')}</p>
            <PartButtons prefix="din-prop" onDuplicate={onDuplicate} onDelete={onDelete} />
        </PropertiesBox>
    )
}

/** The fields of a comb busbar: its conductors and side (also for a rail still to be made, under a selection of devices). */
export const RailFields = ({value, onChange, idPrefix}) => {
    const {t} = useTranslation()
    return (
        <>
            <label>
                {t('dinBoard.conductors')}
                <select id={idPrefix + '-cond'} value={value.cond} onChange={(event) => onChange({cond: event.target.value})}>
                    {RAIL_TYPE_ORDER.map((type) => (
                        <option key={type} value={type}>
                            {t('dinBoard.railTypes.' + type)}
                        </option>
                    ))}
                </select>
            </label>
            <label>
                {t('dinBoard.side')}
                <select id={idPrefix + '-side'} value={value.side === 'top' ? 'top' : 'bottom'} onChange={(event) => onChange({side: event.target.value})}>
                    <option value="bottom">{t('dinBoard.sides.bottom')}</option>
                    <option value="top">{t('dinBoard.sides.top')}</option>
                </select>
            </label>
        </>
    )
}

/** The properties of a comb busbar: conductors, side, first and last module. */
export function RailProperties({rail, board, onChange, onDuplicate, onDelete, onClose}) {
    const {t} = useTranslation()
    return (
        <PropertiesBox
            id="wire-rail-props"
            title={t('situation.properties')}
            titleId="wire-rail-heading"
            subtitle={t('dinBoard.railSelected', {count: rail.to - rail.from})}
            subtitleId="wire-rail-title"
            closeId="wire-rail-close"
            closeLabel={t('situation.closeSelection')}
            onClose={onClose}
        >
            <RailFields idPrefix="rail-prop" value={rail} onChange={onChange} />
            {board && (
                <div className="boarddlg-fields">
                    <label>
                        {t('dinBoard.from')}
                        <NumberField id="rail-prop-from" value={rail.from + 1} limits={[1, rail.to]} onCommit={(from) => onChange({from: from - 1})} />
                    </label>
                    <label>
                        {t('dinBoard.to')}
                        <NumberField id="rail-prop-to" value={rail.to} limits={[rail.from + 1, board.mods]} onCommit={(to) => onChange({to})} />
                    </label>
                </div>
            )}
            <p className="props-note">{t('dinBoard.railHint')}</p>
            <PartButtons prefix="rail-prop" onDuplicate={onDuplicate} onDelete={onDelete} />
        </PropertiesBox>
    )
}
