// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The bar above the eendraadschema, the situatieschema or the bedradingsschema: one button per page, add / rename / duplicate / move / delete a page and,
// on the eendraadschema, the Controleer button. A page is renamed in its tab (double-click it, or the pencil): no dialog of the browser, which a
// browser may have been told to stop showing.
import {useState} from 'react'
import {defaultTree} from '../model/boardLayout.js'
import {newId, withNewIds} from '../model/tree.js'
import {MAX_PROJECT_IMAGE_BYTES, imageBytes, projectImageBytes} from '../model/underlay.js'
import {withoutFeeds} from '../model/boardFeeds.js'
import {emptyWiringPage} from '../model/wiring.js'
import {useTranslation} from '../i18n/I18nProvider.jsx'
import Icon, {CountBadge} from '../components/Icon.jsx'

/**
 * listKey = 'een' (eendraadschema pages), 'sit' (situatieschema pages) or 'wire' (bedradingsschema pages); pageIndex = the page that is shown.
 * verify = {errorCount, warningCount, onToggle} shows the Controleer button.
 */
// extra: shown at the right end of the bar (App: the button that shows the other schema next to this one); onStatus(message): the toast
export default function PageBar({project, setProject, listKey, pageIndex, setPageIndex, verify, onStatus, extra = null}) {
    const {t} = useTranslation()
    // the name being typed for the page shown (null: not renaming)
    const [renaming, setRenaming] = useState(null)
    const pages = project[listKey],
        idPrefix = {een: 'eds-page', sit: 'sit-page', wire: 'wire-page'}[listKey],
        setPages = (newPages) => setProject({...project, [listKey]: newPages})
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
    return (
        <div id={idPrefix + 'bar'} className="tb ui pagebar" data-tour="pagebar">
            {pages.map((page, index) =>
                index === pageIndex && renaming != null ? (
                    <input
                        key={page.id}
                        id={idPrefix + '-name'}
                        className="pagename"
                        aria-label={t('pages.namePrompt')}
                        value={renaming}
                        maxLength={80}
                        size={Math.max(8, renaming.length + 1)}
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
                ) : (
                    <button
                        key={page.id}
                        id={`${idPrefix}-${index + 1}`}
                        className={index === pageIndex ? 'on' : ''}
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
            <button id={idPrefix + '-add'} onClick={addPage}>
                <Icon name="add" /> {t('pages.add')}
            </button>
            {verify && (
                <button id="btn-verify" onClick={verify.onToggle}>
                    <Icon name="verify" />
                    {t('verify.button')}
                    {verify.errorCount > 0 && <CountBadge kind="error" count={verify.errorCount} />}
                    {verify.warningCount > 0 && <CountBadge kind="warning" count={verify.warningCount} />}
                </button>
            )}
            {/* the buttons for the page shown: in the row of the tabs; on a phone a row of their own (layout.css) */}
            <span className="pageacts">
                <button id={idPrefix + '-rename'} className="pageact" title={t('pages.rename')} aria-label={t('pages.rename')} onClick={renamePage}>
                    <Icon name="edit" />
                </button>
                <button id={idPrefix + '-duplicate'} className="pageact" title={t('pages.duplicate')} aria-label={t('pages.duplicate')} onClick={duplicatePage}>
                    <Icon name="duplicate" />
                </button>
                <button
                    id={idPrefix + '-earlier'}
                    className="pageact"
                    title={t('pages.moveEarlier')}
                    aria-label={t('pages.moveEarlier')}
                    disabled={pageIndex < 1}
                    onClick={() => swapWith(-1)}
                >
                    <Icon name="earlier" />
                </button>
                <button
                    id={idPrefix + '-later'}
                    className="pageact"
                    title={t('pages.moveLater')}
                    aria-label={t('pages.moveLater')}
                    disabled={pageIndex >= pages.length - 1}
                    onClick={() => swapWith(1)}
                >
                    <Icon name="later" />
                </button>
                <button
                    id={idPrefix + '-delete'}
                    className="pageact"
                    title={t('pages.delete')}
                    aria-label={t('pages.delete')}
                    disabled={pages.length < 2}
                    onClick={deletePage}
                >
                    <Icon name="delete" />
                </button>
            </span>
            {extra}
        </div>
    )
}
