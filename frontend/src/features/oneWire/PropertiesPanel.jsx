// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The Eigenschappen panel of the selected element of the eendraadschema: its texts, type, properties and a toolbar to insert, move,
// duplicate, turn and delete it.
import CircuitCalculation from './CircuitCalculation.jsx'
import {circuitRoomNames} from '../../model/rooms.js'
import {feedChoices} from '../../model/boardFeeds.js'
import {CABLES} from '../../model/generateOneWire.js'
import {useEffect, useRef, useState} from 'react'
import {differentialNote, differentialProperties, differentialText} from '../../model/differentialValues.js'
import {differentialSpecs} from '../../model/boardLayout.js'
import {categoryName, EMPTY_TYPE, symbolName, typeOf} from '../../symbols/symbolLibrary.js'
import {hasIndicator, socketStackOf} from '../../symbols/symbolShapes.js'
import {CABLE_PLACEMENTS, detailLines, hasPlacement, placementLabel} from '../../model/boardLayout.js'
import {isFixedAppliance} from '../../model/rules.js'
import {parentOf} from '../../model/insertion.js'
import {ROTATION_STEP} from '../../model/tree.js'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {DISTRIBUTION_TYPES, fieldRows, fieldsOf} from './elementFields.js'
import {TOOLBAR_ICONS} from './icons.jsx'
import {IconButton, PropertiesBox} from '../../components/PropertiesBox.jsx'
import {useSimpleView} from '../../hooks/useSimpleView.js'

const fullWidth = {width: '100%', boxSizing: 'border-box'}
// rarely used fields kept behind "Meer" so the main controls stay calm
const SECONDARY_KEYS = new Set(['kortsl', 'nr'])

function MoreFields({id, label, defaultOpen = false, children}) {
    const [open, setOpen] = useState(defaultOpen)
    useEffect(() => {
        if (defaultOpen) setOpen(true)
    }, [defaultOpen])
    return (
        <details id={id} className="props-more" open={open}>
            <summary
                onClick={(event) => {
                    event.preventDefault()
                    setOpen((was) => !was)
                }}
            >
                {label}
            </summary>
            <div className="props-more-body">{children}</div>
        </details>
    )
}

// The title of an insert button: what it does, or why it cannot be used.
const insertTitle = (t, possible, isEmpty, whatItDoes, whyNot) => (possible ? t(whatItDoes) : isEmpty ? t('oneWire.insert.chooseTypeFirst') : t(whyNot))

/** The circuits of a group as its choice in the list tells them: their letters, or the names of the first two while they have no letters. */
const circuitsBehind = (group) => {
    const letters = group.children.map((circuit) => circuit.label?.trim()).filter(Boolean),
        names = group.children.map((circuit) => circuit.p?.tekst).filter(Boolean)
    if (letters.length) return letters.join(', ')
    return names.length ? names.slice(0, 2).join(', ') + (names.length > 2 ? ', …' : '') : '–'
}

/**
 * node = the selected element. swapTypes = the types it can become (Type dropdown); canInsertBefore / canInsertAfter / canAddBranch tell which
 * insert buttons work. place = where a circuit hangs (model/differentials.js: placeOfCircuit), to choose the differentieel in front of it.
 * The handlers change the tree in OneWireDiagram.
 */
export default function PropertiesPanel({
    project,
    node,
    swapTypes,
    canInsertBefore,
    canInsertAfter,
    canAddBranch,
    onClose,
    onLabelChange,
    onTypeChange,
    onPropertyChange,
    onInfoChange,
    onInsertEmpty,
    onMoveEarlier,
    onMoveLater,
    onOutdent,
    onIndent,
    onDuplicate,
    onDelete,
    onRotate,
    place = null,
    onMoveBehind,
    onAddGroup,
}) {
    const {t} = useTranslation(),
        simple = useSimpleView()
    const symbolType = typeOf(project, node.type),
        properties = node.type === 'diff' ? differentialProperties(node) : node.p || {},
        note = node.type === 'diff' ? differentialNote(node) : '',
        isEmpty = node.type === EMPTY_TYPE.k,
        isDistribution = DISTRIBUTION_TYPES.includes(node.type),
        socketStack = socketStackOf(symbolType, properties),
        // a fixed appliance right behind a socket: it may be one with that socket (a USB charger in the same frame)
        parent = project.een.map((page) => parentOf(page.tree, node.id)).find(Boolean),
        canCountWithSocket = !!parent && !!typeOf(project, parent.type).sock && !symbolType.sock && !isEmpty && isFixedAppliance(node),
        swapCategories = [...new Set(swapTypes.map((candidate) => candidate.cat))],
        // the rooms its points are drawn in on the situatieschema: one click makes that the name of the circuit
        roomNames = node.type === 'kring' ? circuitRoomNames(project, node) : '',
        // a page that is a board of another page: the sub boards it can be (Controleer then knows what lies in front of it)
        isTop = node.type === 'aansluiting' && project.een.some((page) => page.tree.some((top) => top.id === node.id)),
        feeds = isTop ? feedChoices(project, node) : [],
        // a link to a board that is gone, or that would feed itself: it does nothing, and can be taken away
        feedGone = !!properties.voeding && !feeds.some((feed) => feed.id === properties.voeding)
    // a field that is only there because it has a text stays while that text is cleared to type another one
    const textSeen = useRef(null),
        noteSeen = useRef(null)
    if (node.info) textSeen.current = node.id
    if (note) noteSeen.current = node.id
    const noteShown = noteSeen.current === node.id,
        // the simple view leaves the free specs out where there are none; a fuse has nothing else
        specsShown = !simple || node.type === 'zekering' || textSeen.current === node.id,
        allFields = fieldsOf(node),
        primaryFields = allFields.filter((field) => !SECONDARY_KEYS.has(field.key)),
        secondaryFields = allFields.filter((field) => SECONDARY_KEYS.has(field.key)),
        // a type select that can actually change the symbol stays at the top; read-only types go under "Meer"
        typeInMore = !swapTypes.length && !isEmpty,
        specsInMore = node.type !== 'kring' && node.type !== 'diff' && node.type !== 'zekering' && specsShown,
        spdInMore = node.type === 'aansluiting',
        hasMore = secondaryFields.length > 0 || typeInMore || specsInMore || spdInMore || canCountWithSocket,
        moreDefaultOpen =
            (secondaryFields.some((field) => field.key === 'kortsl') && properties.kortsl != null && String(properties.kortsl).trim() !== '' && String(properties.kortsl).trim() !== '3') ||
            (secondaryFields.some((field) => field.key === 'nr') && !!properties.nr) ||
            (spdInMore && !!properties.overspanning) ||
            (canCountWithSocket && !!properties.samen) ||
            (specsInMore && !!node.info)
    const shortField = ({key, label, maxLength}) => (
        <label key={key} style={{display: 'flex', alignItems: 'center', gap: 8}}>
            <span style={{minWidth: '8.5em'}}>{t(label)}</span>
            <input
                id={'eds-field-' + key}
                value={properties[key] ?? ''}
                maxLength={maxLength}
                onChange={(event) => onPropertyChange(key, event.target.value)}
                style={{width: `calc(${maxLength + 1}ch + 28px)`, boxSizing: 'border-box', textAlign: 'center'}}
            />
        </label>
    )
    // where the cable runs (select) and whether it runs in a conduit: both are drawn left of the stem
    const placementField = ({key, label}) => (
        <div key={key} id="eds-plaatsing" style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 4}}>
            <label style={{display: 'flex', alignItems: 'center', gap: 8}}>
                <span>{t(label)}</span>
                <select
                    id="eds-plaatsing-select"
                    aria-label={t(label)}
                    value={properties.plaatsing ?? ''}
                    onChange={(event) => onPropertyChange('plaatsing', event.target.value)}
                >
                    {CABLE_PLACEMENTS.map((placement) => (
                        <option key={placement} value={placement}>
                            {placementLabel(placement)}
                        </option>
                    ))}
                </select>
            </label>
            <label style={{display: 'flex', alignItems: 'center', gap: 4}}>
                <input
                    id="eds-inbuis"
                    type="checkbox"
                    checked={hasPlacement(properties) && !!properties.inbuis}
                    disabled={!hasPlacement(properties)}
                    onChange={(event) => onPropertyChange('inbuis', event.target.checked)}
                />
                {t('oneWire.inConduit')}
            </label>
        </div>
    )
    const wideField = ({key, label}) => (
        <label key={key}>
            {t(label)}
            {/* the cable of a circuit: the usual ones to choose from, any other text can be typed */}
            <input
                id={'eds-field-' + key}
                list={key === 'kabel' && node.type === 'kring' ? 'eds-cables' : undefined}
                value={properties[key] ?? ''}
                onChange={(event) => onPropertyChange(key, event.target.value)}
                style={fullWidth}
            />
            {key === 'kabel' && node.type === 'kring' && (
                <datalist id="eds-cables">
                    {CABLES.map((cable) => (
                        <option key={cable} value={cable} />
                    ))}
                </datalist>
            )}
            {key === 'tekst' && node.type === 'kring' && roomNames && roomNames !== properties.tekst && (
                <button id="eds-rooms" type="button" className="linkbtn" title={t('oneWire.roomsTitle')} onClick={() => onPropertyChange('tekst', roomNames)}>
                    {t('oneWire.roomsFromPlan', {rooms: roomNames})}
                </button>
            )}
        </label>
    )
    const typeSelect = (
        <label>
            {t('oneWire.type')}
            <select
                id="eds-type"
                aria-label={t('oneWire.type')}
                value={node.type}
                disabled={!swapTypes.length}
                onChange={(event) => onTypeChange(event.target.value)}
                style={fullWidth}
            >
                {isEmpty && <option value={EMPTY_TYPE.k}>{t('oneWire.chooseSymbol')}</option>}
                {swapTypes.length
                    ? swapCategories.map((category) => (
                          <optgroup key={category} label={categoryName(category)}>
                              {swapTypes
                                  .filter((candidate) => candidate.cat === category)
                                  .map((candidate) => (
                                      <option key={candidate.k} value={candidate.k}>
                                          {symbolName(candidate)}
                                      </option>
                                  ))}
                          </optgroup>
                      ))
                    : !isEmpty && <option value={node.type}>{symbolName(symbolType)}</option>}
            </select>
        </label>
    )
    const renderRows = (fields) =>
        fieldRows(fields).map((row) =>
            row.short ? (
                <div key={row.fields[0].key} id={'eds-short-' + row.fields[0].key} style={{display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4}}>
                    {row.fields.map(shortField)}
                </div>
            ) : (
                row.fields.map((field) => (field.key === 'plaatsing' ? placementField(field) : wideField(field)))
            ),
        )
    return (
        <PropertiesBox
            id="eds-props"
            data-tour="eds-props"
            title={t('oneWire.properties')}
            titleId="eds-props-title"
            closeId="eds-close"
            closeLabel={t('oneWire.closeProperties')}
            onClose={onClose}
        >
            <label>
                {node.type === 'kring' ? t('oneWire.letter') : t('oneWire.text')}
                <input id="eds-label" value={node.label} onChange={(event) => onLabelChange(event.target.value)} style={fullWidth} />
            </label>
            {!typeInMore && typeSelect}
            {node.type === 'bord' && (
                <label>
                    <input id="eds-earthed" type="checkbox" checked={!!properties.geaard} onChange={(event) => onPropertyChange('geaard', event.target.checked)} />{' '}
                    {t('oneWire.earthed')}
                </label>
            )}
            {node.type === 'aansluiting' && (feeds.length > 0 || properties.voeding) && (
                <label title={t('oneWire.feedTitle')}>
                    {t('oneWire.feed')}
                    <select id="eds-feed" value={properties.voeding || ''} onChange={(event) => onPropertyChange('voeding', event.target.value || undefined)} style={fullWidth}>
                        <option value="">{t('oneWire.feedNone')}</option>
                        {feedGone && <option value={properties.voeding}>{t('oneWire.feedGone')}</option>}
                        {feeds.map((feed) => (
                            <option key={feed.id} value={feed.id}>
                                {t('oneWire.feedOption', {board: feed.name, page: feed.page})}
                            </option>
                        ))}
                    </select>
                </label>
            )}
            {node.type === 'kring' && (
                <label>
                    {t('oneWire.protection')}
                    <select
                        id="eds-protection"
                        aria-label={t('oneWire.protection')}
                        value={properties.bescherming || 'automatisch'}
                        onChange={(event) => onPropertyChange('bescherming', event.target.value)}
                        style={fullWidth}
                    >
                        <option value="automatisch">{t('oneWire.protections.automatisch')}</option>
                        <option value="differentieel">{t('oneWire.protections.differentieel')}</option>
                        <option value="geen">{t('oneWire.protections.geen')}</option>
                    </select>
                </label>
            )}
            {place && onMoveBehind && (
                <label title={t('oneWire.behindTitle')}>
                    {t('oneWire.behind')}
                    <select id="eds-behind" value={place.current ?? ''} onChange={(event) => onMoveBehind(event.target.value || null)} style={fullWidth}>
                        <option value="">{t('oneWire.behindNone')}</option>
                        {place.groups.map((group) => (
                            <option key={group.id} value={group.id}>
                                {[group.label, differentialSpecs(differentialProperties(group), group.info)[0], t('oneWire.behindCount', {circuits: circuitsBehind(group)})].filter(Boolean).join(' · ')}
                            </option>
                        ))}
                        <option value="new">{t('oneWire.behindNew')}</option>
                    </select>
                </label>
            )}
            {onAddGroup && (
                <button id="eds-add-group" type="button" title={t('oneWire.addGroupTitle')} onClick={onAddGroup}>
                    {t('oneWire.addGroup')}
                </button>
            )}
            {renderRows(primaryFields)}
            {node.type === 'kring' && <CircuitCalculation project={project} node={node} onPropertyChange={onPropertyChange} />}
            {socketStack && (
                <label>
                    <div>
                        <input id="eds-horizontal" type="checkbox" checked={socketStack.hor} onChange={(event) => onPropertyChange('hor', event.target.checked)} />{' '}
                        {t('oneWire.horizontal')}
                    </div>
                </label>
            )}
            {/* waterproof is a property of a socket (the small 'h'), not a symbol of its own; it also follows on the situatieschema */}
            {symbolType.sock && (
                <label>
                    <div>
                        <input id="eds-waterproof" type="checkbox" checked={!!properties.h} onChange={(event) => onPropertyChange('h', event.target.checked)} />{' '}
                        {t('oneWire.waterproof')}
                    </div>
                </label>
            )}
            {/* a switch with an indicator (verklikkerlamp): the cross in its circle; it also follows on the situatieschema */}
            {hasIndicator(symbolType) && (
                <label title={t('situation.indicatorHint')}>
                    <div>
                        <input id="eds-indicator" type="checkbox" checked={!!properties.v} onChange={(event) => onPropertyChange('v', event.target.checked)} />{' '}
                        {t('situation.indicator')}
                    </div>
                </label>
            )}
            {/* only for the symbols that have the extended details input (inverter, solar panels, battery, EV charger, or the ones where it is
                switched on in Componenten); existing details of another element stay visible so they can be edited */}
            {!isDistribution && (symbolType.details || detailLines(properties.details).length > 0) && (
                <label>
                    {t('oneWire.details')}
                    <textarea
                        id="eds-details"
                        aria-label={t('oneWire.detailsShort')}
                        rows={4}
                        placeholder={t('oneWire.detailsPlaceholder')}
                        value={properties.details ?? ''}
                        onChange={(event) => onPropertyChange('details', event.target.value)}
                        style={{...fullWidth, resize: 'vertical', fontFamily: 'inherit'}}
                    />
                    <small className="props-hint">{t('oneWire.detailsHint')}</small>
                </label>
            )}
            {/* what the text of a differentieel says more than its fields (selective, a question mark) */}
            {node.type === 'diff' && noteShown && (
                <input
                    id="eds-note"
                    placeholder={t('oneWire.note')}
                    aria-label={t('oneWire.note')}
                    value={note}
                    onChange={(event) => onInfoChange(differentialText(properties, event.target.value))}
                    style={{...fullWidth, marginTop: 4}}
                />
            )}
            {node.type === 'zekering' && specsShown && (
                <input
                    id="eds-specs"
                    placeholder={t('oneWire.specsPlaceholder')}
                    aria-label={t('oneWire.specs')}
                    value={node.info || ''}
                    onChange={(event) => onInfoChange(event.target.value)}
                    style={{...fullWidth, marginTop: 4}}
                />
            )}
            {hasMore && (
                <MoreFields key={node.id} id="eds-more" label={t('editorUi.moreFields')} defaultOpen={moreDefaultOpen}>
                    {renderRows(secondaryFields)}
                    {spdInMore && (
                        <label>
                            <input id="eds-spd" type="checkbox" checked={!!properties.overspanning} onChange={(event) => onPropertyChange('overspanning', event.target.checked)} />{' '}
                            {t('oneWire.surgeProtection')}
                        </label>
                    )}
                    {/* one with the socket it hangs behind: Controleer counts them as one of the 8 of a circuit (model/rules.js: circuitPoints) */}
                    {canCountWithSocket && (
                        <label title={t('oneWire.withSocketHint')}>
                            <div>
                                <input id="eds-with-socket" type="checkbox" checked={!!properties.samen} onChange={(event) => onPropertyChange('samen', event.target.checked)} />{' '}
                                {t('oneWire.withSocket')}
                            </div>
                        </label>
                    )}
                    {specsInMore && (
                        <input
                            id="eds-specs"
                            placeholder={t('oneWire.specsPlaceholder')}
                            aria-label={t('oneWire.specs')}
                            value={node.info || ''}
                            onChange={(event) => onInfoChange(event.target.value)}
                            style={{...fullWidth, marginTop: 4}}
                        />
                    )}
                    {typeInMore && typeSelect}
                </MoreFields>
            )}
            {/* the simple view leaves out what is for special cases: empty symbols, turning, free specs */}
            {!simple && (
                <div className="tb icons" id="eds-insert">
                    <small style={{display: 'block'}}>{t('oneWire.insert.label')}</small>
                    <button
                        id="eds-insert-before"
                        title={insertTitle(t, canInsertBefore, isEmpty, 'oneWire.insert.beforeTitle', 'oneWire.insert.nothingFitsBefore')}
                        aria-label={t('oneWire.insert.beforeLabel')}
                        disabled={!canInsertBefore}
                        onClick={() => onInsertEmpty('before')}
                    >
                        {TOOLBAR_ICONS.before} {t('oneWire.insert.before')}
                    </button>
                    <button
                        id="eds-insert-after"
                        title={insertTitle(t, canInsertAfter, isEmpty, 'oneWire.insert.afterTitle', 'oneWire.insert.nothingFitsAfter')}
                        aria-label={t('oneWire.insert.afterLabel')}
                        disabled={!canInsertAfter}
                        onClick={() => onInsertEmpty('after')}
                    >
                        {t('oneWire.insert.after')} {TOOLBAR_ICONS.after}
                    </button>
                    <button
                        id="eds-insert-branch"
                        title={insertTitle(t, canAddBranch, isEmpty, 'oneWire.insert.branchTitle', 'oneWire.insert.nothingFitsBranch')}
                        aria-label={t('oneWire.insert.branchLabel')}
                        disabled={!canAddBranch}
                        onClick={() => onInsertEmpty('branch')}
                    >
                        {TOOLBAR_ICONS.branch} {t('oneWire.insert.branch')}
                    </button>
                </div>
            )}
            <div className="tb icons">
                <button id="eds-earlier" title={t('oneWire.toolbar.earlierTitle')} aria-label={t('oneWire.toolbar.earlier')} onClick={onMoveEarlier}>
                    {TOOLBAR_ICONS.earlier}
                </button>
                <button id="eds-later" title={t('oneWire.toolbar.laterTitle')} aria-label={t('oneWire.toolbar.later')} onClick={onMoveLater}>
                    {TOOLBAR_ICONS.later}
                </button>
                <button id="eds-outdent" title={t('oneWire.toolbar.outdentTitle')} aria-label={t('oneWire.toolbar.outdent')} onClick={onOutdent}>
                    {TOOLBAR_ICONS.outdent}
                </button>
                <button id="eds-indent" title={t('oneWire.toolbar.indentTitle')} aria-label={t('oneWire.toolbar.indent')} onClick={onIndent}>
                    {TOOLBAR_ICONS.indent}
                </button>
                {/* (a symbol that is turned can always be turned back) */}
                {(!simple || !!node.r) && (
                    <>
                        <IconButton
                            id="eds-rotate-ccw"
                            icon={TOOLBAR_ICONS.counterClockwise}
                            text={ROTATION_STEP + '°'}
                            title={t('oneWire.toolbar.rotateCounterClockwiseTitle', {degrees: ROTATION_STEP})}
                            label={t('oneWire.toolbar.rotateCounterClockwise')}
                            disabled={isDistribution}
                            onClick={() => onRotate(-ROTATION_STEP)}
                        />
                        <IconButton
                            id="eds-rotate-cw"
                            icon={TOOLBAR_ICONS.clockwise}
                            text={ROTATION_STEP + '°'}
                            title={t('oneWire.toolbar.rotateClockwiseTitle', {degrees: ROTATION_STEP})}
                            label={t('oneWire.toolbar.rotateClockwise')}
                            disabled={isDistribution}
                            onClick={() => onRotate(ROTATION_STEP)}
                        />
                    </>
                )}
                <IconButton id="eds-duplicate" icon={TOOLBAR_ICONS.duplicate} title={t('oneWire.toolbar.duplicate')} onClick={onDuplicate} />
                <IconButton
                    id="eds-delete"
                    className="props-delete"
                    icon={TOOLBAR_ICONS.trash}
                    title={t('oneWire.toolbar.deleteTitle')}
                    label={t('common.delete')}
                    onClick={onDelete}
                />
                {!isDistribution && !!node.r && <small id="eds-rotation"> {node.r}°</small>}
            </div>
        </PropertiesBox>
    )
}
