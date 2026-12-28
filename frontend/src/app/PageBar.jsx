// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The bar above the eendraadschema, the situatieschema or the bedradingsschema: one calm line with horizontally scrolling sheet tabs
// (with visible scroll cues and the active tab kept in view), "+ blad", Controleer and a ⋯ menu for rename / duplicate / move / delete.
// On a narrow screen (≤ 900 px) the tabs become a single choice chip with the active sheet name that opens a sheet list.
import {useCallback, useEffect, useRef, useState} from 'react'
import {defaultTree} from '../model/boardLayout.js'
import {newId, withNewIds} from '../model/tree.js'
import {withoutFeeds} from '../model/boardFeeds.js'
import {MAX_PROJECT_IMAGE_BYTES, imageBytes, projectImageBytes} from '../model/underlay.js'
import {emptyWiringPage} from '../model/wiring.js'
import {useTranslation} from '../i18n/I18nProvider.jsx'
import {useNarrowScreen} from '../hooks/useFillHeight.js'
import Icon, {CountBadge} from '../components/Icon.jsx'

/**
 * listKey = 'een' (eendraadschema pages), 'sit' (situatieschema pages) or 'wire' (bedradingsschema pages); pageIndex = the page shown.
 * verify = {errorCount, warningCount, onToggle} shows the Controleer button.
 * extra = shown at the right end of the bar (e.g. the cross that hides a half of Naast elkaar).
 * edit = optional {id, on, onToggle} for the phone view/edit toggle button on the bar.
 */
export default function PageBar({project, setProject, listKey, pageIndex, setPageIndex, verify, onStatus, extra = null, edit = null}) {
    const {t} = useTranslation(),
        narrow = useNarrowScreen()
    // the name being typed for the page shown (null: not renaming)
    const [renaming, setRenaming] = useState(null),
        [menuOpen, setMenuOpen] = useState(false),
        [pickerOpen, setPickerOpen] = useState(false),
        [scrollCue, setScrollCue] = useState({left: false, right: false}),
        tabsRef = useRef(null),
        activeTabRef = useRef(null),
        menuRef = useRef(null),
        pickerRef = useRef(null)

    const pages = project[listKey],
        idPrefix = {een: 'eds-page', sit: 'sit-page', wire: 'wire-page'}[listKey],
        setPages = (newPages) => setProject({...project, [listKey]: newPages})

    // Close the ⋯ menu and the narrow sheet picker on outside pointerdown or Escape
    useEffect(() => {
        if (!menuOpen && !pickerOpen) return
        const outside = (event) => {
            if (menuOpen && menuRef.current && !menuRef.current.contains(event.target)) setMenuOpen(false)
            if (pickerOpen && pickerRef.current && !pickerRef.current.contains(event.target)) setPickerOpen(false)
        }
        const onKey = (event) => {
            if (event.key === 'Escape') {
                setMenuOpen(false)
                setPickerOpen(false)
            }
        }
        addEventListener('pointerdown', outside)
        addEventListener('keydown', onKey)
        return () => {
            removeEventListener('pointerdown', outside)
            removeEventListener('keydown', onKey)
        }
    }, [menuOpen, pickerOpen])

    // Measure whether the horizontal tab strip can scroll left or right
    const updateScrollCue = useCallback(() => {
        const element = tabsRef.current
        if (!element) return setScrollCue({left: false, right: false})
        const left = element.scrollLeft > 2,
            right = element.scrollLeft + element.clientWidth < element.scrollWidth - 2
        setScrollCue((current) => (current.left === left && current.right === right ? current : {left, right}))
    }, [])

    useEffect(() => {
        if (narrow) return
        updateScrollCue()
        const element = tabsRef.current
        if (!element) return
        element.addEventListener('scroll', updateScrollCue, {passive: true})
        addEventListener('resize', updateScrollCue)
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(updateScrollCue) : null
        observer?.observe(element)
        return () => {
            element.removeEventListener('scroll', updateScrollCue)
            removeEventListener('resize', updateScrollCue)
            observer?.disconnect()
        }
    }, [narrow, pages.length, pageIndex, updateScrollCue])

    // Keep the active tab scrolled into view when switching sheets
    useEffect(() => {
        if (narrow || renaming != null) return
        activeTabRef.current?.scrollIntoView?.({block: 'nearest', inline: 'nearest'})
        updateScrollCue()
    }, [narrow, pageIndex, pages.length, renaming, updateScrollCue])

    const scrollTabs = (direction) => {
        const element = tabsRef.current
        if (!element) return
        element.scrollBy?.({left: direction * Math.max(140, element.clientWidth * 0.6), behavior: 'smooth'})
    }

    const swapWith = (offset) => {
        const reordered = [...pages]
        ;[reordered[pageIndex], reordered[pageIndex + offset]] = [reordered[pageIndex + offset], reordered[pageIndex]]
        setPages(reordered)
        setPageIndex(pageIndex + offset)
    }
    const newPage = () =>
        listKey === 'een'
            ? {id: newId(), name: t('pages.sheetName', {number: pages.length + 1}), tree: defaultTree()}
            : listKey === 'wire'
              ? emptyWiringPage(newId(), t('pages.wiringName', {number: pages.length + 1}))
              : {id: newId(), name: t('pages.planName', {number: pages.length + 1}), walls: [], items: []}
    const addPage = () => {
        setPages([...pages, newPage()])
        setPageIndex(pages.length)
    }
    const duplicatePage = () => {
        const page = pages[pageIndex],
            // the wires of a bedradingsschema stay attached to the copies of their symbols
            itemIds = new Map(listKey === 'een' ? [] : page.items.map((item) => [item.id, newId()])),
            copyEnd = (end) => (end?.item != null && itemIds.has(end.item) ? {...end, item: itemIds.get(end.item)} : end),
            copy =
                listKey === 'een'
                    ? {...page, tree: withoutFeeds(withNewIds(page.tree))}
                    : {
                          ...page,
                          walls: page.walls.map((wall) => ({...wall, id: newId()})),
                          items: page.items.map((item) => ({...item, id: itemIds.get(item.id)})),
                          ...(listKey === 'wire'
                              ? {
                                    wires: page.wires.map((wire) => ({...wire, id: newId(), a: copyEnd(wire.a), b: copyEnd(wire.b)})),
                                    boxes: page.boxes.map((box) => ({...box, id: newId()})),
                                }
                              : {}),
                      }
        // the plan behind the page counts again: together the plans have to fit in a save
        if (copy.underlay && projectImageBytes(project) + imageBytes(copy.underlay.src) > MAX_PROJECT_IMAGE_BYTES) {
            delete copy.underlay
            onStatus?.(t('underlay.notCopied', {max: MAX_PROJECT_IMAGE_BYTES / 1024 / 1024}))
        }
        setPages([...pages.slice(0, pageIndex + 1), {...copy, id: newId(), name: t('common.copyOf', {name: page.name})}, ...pages.slice(pageIndex + 1)])
        setPageIndex(pageIndex + 1)
    }
    const renamePage = () => setRenaming(pages[pageIndex].name)
    const finishRename = (keep) => {
        const name = (renaming || '').trim()
        if (keep && name && name !== pages[pageIndex].name) setPages(pages.map((page, index) => (index === pageIndex ? {...page, name} : page)))
        setRenaming(null)
    }
    const deletePage = () => {
        setPages(pages.filter((_, index) => index !== pageIndex))
        setPageIndex(Math.max(0, pageIndex - 1))
    }
    const runMenuAction = (action) => () => {
        setMenuOpen(false)
        action()
    }

    const renameInput = (
        <input
            key={pages[pageIndex]?.id}
            id={idPrefix + '-name'}
            className="pagename"
            aria-label={t('pages.namePrompt')}
            value={renaming ?? ''}
            maxLength={80}
            size={Math.max(8, (renaming || '').length + 1)}
            autoFocus
            onFocus={(event) => event.target.select()}
            onChange={(event) => setRenaming(event.target.value)}
            onKeyDown={(event) => {
                if (event.key === 'Enter') finishRename(true)
                else if (event.key === 'Escape') finishRename(false)
                event.stopPropagation()
            }}
            onBlur={() => finishRename(true)}
        />
    )

    const actionsMenu = (
        <div className="pagebar-more" ref={menuRef}>
            <button
                id={idPrefix + '-more'}
                type="button"
                className={'pageact pagebar-morebtn' + (menuOpen ? ' on' : '')}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label={t('editorUi.pageMenu')}
                title={t('editorUi.pageMenu')}
                onClick={() => {
                    setPickerOpen(false)
                    setMenuOpen((open) => !open)
                }}
            >
                <Icon name="more" size={18} />
            </button>
            {/* Always kept in the DOM with hidden (like TopBar's more menu) so every id remains reachable */}
            <div id={idPrefix + '-menu'} className="pagebar-menu" role="menu" hidden={!menuOpen}>
                <button id={idPrefix + '-rename'} type="button" role="menuitem" className="pagebar-menuitem" onClick={runMenuAction(renamePage)}>
                    <Icon name="edit" size={16} />
                    <span>{t('pages.rename')}</span>
                </button>
                <button id={idPrefix + '-duplicate'} type="button" role="menuitem" className="pagebar-menuitem" onClick={runMenuAction(duplicatePage)}>
                    <Icon name="duplicate" size={16} />
                    <span>{t('pages.duplicate')}</span>
                </button>
                <button
                    id={idPrefix + '-earlier'}
                    type="button"
                    role="menuitem"
                    className="pagebar-menuitem"
                    disabled={pageIndex < 1}
                    onClick={runMenuAction(() => swapWith(-1))}
                >
                    <Icon name="earlier" size={16} />
                    <span>{t('pages.moveEarlier')}</span>
                </button>
                <button
                    id={idPrefix + '-later'}
                    type="button"
                    role="menuitem"
                    className="pagebar-menuitem"
                    disabled={pageIndex >= pages.length - 1}
                    onClick={runMenuAction(() => swapWith(1))}
                >
                    <Icon name="later" size={16} />
                    <span>{t('pages.moveLater')}</span>
                </button>
                <span className="moremenu-line" />
                {/* Deleting a sheet is undoable via Ctrl+Z / Undo; the clear title tells the user so */}
                <button
                    id={idPrefix + '-delete'}
                    type="button"
                    role="menuitem"
                    className="pagebar-menuitem danger"
                    title={t('editorUi.pageDeleteTitle')}
                    disabled={pages.length < 2}
                    onClick={runMenuAction(deletePage)}
                >
                    <Icon name="delete" size={16} />
                    <span>{t('pages.delete')}</span>
                </button>
            </div>
        </div>
    )

    return (
        <div id={idPrefix + 'bar'} className={'tb ui pagebar' + (narrow ? ' narrow' : '')} data-tour="pagebar">
            {narrow ? (
                renaming != null ? (
                    renameInput
                ) : (
                    <div className="pagebar-picker-wrap" ref={pickerRef}>
                        <button
                            id={idPrefix + '-picker'}
                            type="button"
                            className={'pagebar-chip' + (pickerOpen ? ' on' : '')}
                            aria-haspopup="listbox"
                            aria-expanded={pickerOpen}
                            aria-label={t('editorUi.pagePicker')}
                            onClick={() => {
                                setMenuOpen(false)
                                setPickerOpen((open) => !open)
                            }}
                        >
                            <span className="pagebar-chip-name">{pages[pageIndex]?.name}</span>
                            {pages.length > 1 && (
                                <span className="pagebar-chip-count num">{t('editorUi.sheetCount', {current: pageIndex + 1, total: pages.length})}</span>
                            )}
                            <Icon name="chevronDown" size={16} />
                        </button>
                        <div id={idPrefix + '-list'} className="pagebar-menu pagebar-picker-list" role="listbox" hidden={!pickerOpen}>
                            {pages.map((page, index) => (
                                <button
                                    key={page.id}
                                    id={`${idPrefix}-${index + 1}`}
                                    type="button"
                                    role="option"
                                    aria-selected={index === pageIndex}
                                    className={'pagebar-menuitem' + (index === pageIndex ? ' on' : '')}
                                    onClick={() => {
                                        setPageIndex(index)
                                        setPickerOpen(false)
                                    }}
                                >
                                    <span className="pagebar-item-name">{page.name}</span>
                                    {index === pageIndex && <Icon name="check" size={15} />}
                                </button>
                            ))}
                            <span className="moremenu-line" />
                            <button
                                id={idPrefix + '-add'}
                                type="button"
                                className="pagebar-menuitem"
                                onClick={() => {
                                    setPickerOpen(false)
                                    addPage()
                                }}
                            >
                                <Icon name="add" size={16} />
                                <span>{t('pages.add')}</span>
                            </button>
                        </div>
                    </div>
                )
            ) : (
                <>
                    <div className={'pagebar-tabs-wrap' + (scrollCue.left ? ' can-left' : '') + (scrollCue.right ? ' can-right' : '')}>
                        {scrollCue.left && (
                            <button
                                type="button"
                                className="pagebar-scroll left"
                                aria-label={t('editorUi.scrollLeft')}
                                title={t('editorUi.scrollLeft')}
                                onClick={() => scrollTabs(-1)}
                            >
                                <Icon name="earlier" size={14} />
                            </button>
                        )}
                        <div className="pagebar-tabs" ref={tabsRef}>
                            {pages.map((page, index) =>
                                index === pageIndex && renaming != null ? (
                                    renameInput
                                ) : (
                                    <button
                                        key={page.id}
                                        id={`${idPrefix}-${index + 1}`}
                                        ref={index === pageIndex ? activeTabRef : undefined}
                                        type="button"
                                        className={'pagebar-tab' + (index === pageIndex ? ' on' : '')}
                                        aria-current={index === pageIndex ? 'page' : undefined}
                                        title={index === pageIndex ? t('pages.renameHint') : undefined}
                                        onClick={() => setPageIndex(index)}
                                        onDoubleClick={() => {
                                            setPageIndex(index)
                                            setRenaming(page.name)
                                        }}
                                    >
                                        {page.name}
                                    </button>
                                ),
                            )}
                        </div>
                        {scrollCue.right && (
                            <button
                                type="button"
                                className="pagebar-scroll right"
                                aria-label={t('editorUi.scrollRight')}
                                title={t('editorUi.scrollRight')}
                                onClick={() => scrollTabs(1)}
                            >
                                <Icon name="later" size={14} />
                            </button>
                        )}
                    </div>
                    <button id={idPrefix + '-add'} type="button" className="pagebar-add" onClick={addPage}>
                        <Icon name="add" size={15} /> <span>{t('pages.add')}</span>
                    </button>
                </>
            )}

            {narrow && <span className="bar-spacer" />}

            {verify && (
                <button id="btn-verify" type="button" className="pagebar-verify" onClick={verify.onToggle} title={t('verify.button')}>
                    <Icon name="verify" size={16} />
                    <span className="pagebar-verify-label">{t('verify.button')}</span>
                    {verify.errorCount > 0 && <CountBadge kind="error" count={verify.errorCount} />}
                    {verify.warningCount > 0 && <CountBadge kind="warning" count={verify.warningCount} />}
                </button>
            )}

            {actionsMenu}

            {edit && (
                <button
                    id={edit.id}
                    type="button"
                    className={'pagebar-edit' + (edit.on ? ' on' : '')}
                    aria-pressed={edit.on}
                    title={t(edit.on ? 'editorUi.viewModeTitle' : 'editorUi.editModeTitle')}
                    onClick={edit.onToggle}
                >
                    <Icon name={edit.on ? 'check' : 'edit'} size={16} />
                    <span>{t(edit.on ? 'editorUi.viewMode' : 'editorUi.editMode')}</span>
                </button>
            )}

            {extra}
        </div>
    )
}
