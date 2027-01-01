// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// A DWG or DXF file as the plan behind a page: which layers, which part of the drawing (a frame drawn on the preview: a file often holds
// several floors next to each other), its unit, and the scale of the sheet. It comes on the sheet at its true size, so no scale has to be set.
import {useEffect, useMemo, useRef, useState} from 'react'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {getLocale} from '../../i18n/translate.js'
import Icon from '../../components/Icon.jsx'
import {CAD_UNITS, cadBounds, drawCad, likelyUnit} from '../../model/cad.js'
import {TEMPLATE_AREA} from '../../model/planTemplates.js'
import {PAGE_SCALES} from '../../model/pageScale.js'
import {DEFAULT_OPACITY, MAX_PIXELS} from '../../model/underlay.js'
import {round2} from '../../model/geometry.js'
import {smallJpeg, whiteCanvas} from './underlayImage.js'

const PREVIEW = {width: 560, height: 400}
const metres = (value) => value.toLocaleString(getLocale(), {minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false})

/** The scale at which width x height (m) fits the drawing area best: the current one when it fits, else the largest that does. */
export const scaleForSize = (width, height, current) => {
    const fits = (scale) => (width * 1000) / scale <= TEMPLATE_AREA.w && (height * 1000) / scale <= TEMPLATE_AREA.h
    return fits(current) ? current : (PAGE_SCALES.find((scale) => scale >= current && fits(scale)) ?? PAGE_SCALES.at(-1))
}

/** The underlay of a part of width x height (m) at 1:scale, in the middle of the drawing area. */
export const cadUnderlay = (src, width, height, scale, name) => {
    const w = round2((width * 1000) / scale),
        h = round2((height * 1000) / scale)
    return {src, x: round2(TEMPLATE_AREA.x + (TEMPLATE_AREA.w - w) / 2), y: round2(TEMPLATE_AREA.y + (TEMPLATE_AREA.h - h) / 2), w, h, opacity: DEFAULT_OPACITY, name}
}

/**
 * cad = the drawing (model/cad.js), name = the file; scale = that of the page, fixedScale: the page has a drawing, so its scale stays.
 * onChoose(underlay, scale), onClose().
 */
export default function CadDialog({cad, name, scale, fixedScale, onChoose, onClose}) {
    const {t} = useTranslation()
    const [shown, setShown] = useState(() => new Set(cad.layers.flatMap((layer, index) => (layer.count && !layer.off && !/^defpoints$/i.test(layer.name) ? [index] : [])))),
        // the part that was framed on the preview (drawing units), null: everything
        [part, setPart] = useState(null),
        [frame, setFrame] = useState(null),
        [chosenUnit, setChosenUnit] = useState(null),
        [chosenScale, setChosenScale] = useState(null),
        [error, setError] = useState(''),
        canvas = useRef(null),
        dialog = useRef(null)
    const bounds = useMemo(() => cadBounds(cad, shown), [cad, shown]),
        box = part || bounds,
        unit = chosenUnit || (bounds ? likelyUnit(cad.unit, bounds) : 'mm'),
        width = box ? (box.x1 - box.x0) * CAD_UNITS[unit] : 0,
        height = box ? (box.y1 - box.y0) * CAD_UNITS[unit] : 0,
        pageScale = fixedScale ? scale : chosenScale || scaleForSize(width, height, scale),
        fits = (width * 1000) / pageScale <= TEMPLATE_AREA.w + 0.5 && (height * 1000) / pageScale <= TEMPLATE_AREA.h + 0.5,
        // the preview: pixels per drawing unit, the drawing in the middle
        view = box && (() => {
            const factor = Math.min(PREVIEW.width / (box.x1 - box.x0), PREVIEW.height / (box.y1 - box.y0)) * 0.96,
                w = PREVIEW.width / factor,
                h = PREVIEW.height / factor,
                x0 = (box.x0 + box.x1 - w) / 2,
                y0 = (box.y0 + box.y1 - h) / 2
            return {factor, x0, y0, x1: x0 + w, y1: y0 + h}
        })()
    useEffect(() => dialog.current?.querySelector('#cad-ok')?.focus({preventScroll: true}), [])
    useEffect(() => {
        const context = canvas.current?.getContext('2d')
        if (!context) return
        const ratio = Math.min(2, globalThis.devicePixelRatio || 1)
        canvas.current.width = PREVIEW.width * ratio
        canvas.current.height = PREVIEW.height * ratio
        if (view) drawCad(context, cad, shown, view, canvas.current.width, canvas.current.height, ratio * 0.8)
    }, [cad, shown, part, bounds])
    // the pointer in preview pixels, whatever size the canvas has on the screen
    const at = (event) => {
        const rect = canvas.current.getBoundingClientRect(),
            clamp = (value, max) => Math.max(0, Math.min(max, value))
        return {
            x: clamp(((event.clientX - rect.left) / (rect.width || 1)) * PREVIEW.width, PREVIEW.width),
            y: clamp(((event.clientY - rect.top) / (rect.height || 1)) * PREVIEW.height, PREVIEW.height),
        }
    }
    const finishFrame = () => {
        if (!frame) return
        setFrame(null)
        const [x0, x1] = [frame.from.x, frame.to.x].sort((a, b) => a - b),
            [y0, y1] = [frame.from.y, frame.to.y].sort((a, b) => a - b)
        if (x1 - x0 < 12 || y1 - y0 < 12) return
        setPart({x0: view.x0 + x0 / view.factor, x1: view.x0 + x1 / view.factor, y0: view.y1 - y1 / view.factor, y1: view.y1 - y0 / view.factor})
    }
    const toggle = (index) =>
        setShown((current) => {
            const next = new Set(current)
            if (!next.delete(index)) next.add(index)
            return next
        })
    const choose = () => {
        // drawn anew, as sharp as a plan may be
        const factor = MAX_PIXELS / Math.max(width, height),
            {canvas: large, context} = whiteCanvas(width * factor, height * factor)
        drawCad(context, cad, shown, box, large.width, large.height, 1.6)
        const image = smallJpeg(large)
        if (!image) return setError(t('underlay.imageTooLarge'))
        onChoose(cadUnderlay(image.src, width, height, pageScale, name), pageScale)
    }
    const used = cad.layers.map((layer, index) => ({...layer, index})).filter((layer) => layer.count)
    return (
        <>
            <div className="genback ui" aria-hidden="true" onClick={onClose} />
            <div id="cad-dialog" ref={dialog} className="dlg ui generatedlg caddlg" role="dialog" aria-modal="true" aria-labelledby="cad-title" onKeyDown={(event) => event.key === 'Escape' && onClose()}>
                <header className="genhead">
                    <div className="genheadrow">
                        <h2 id="cad-title">{t('cad.title', {name})}</h2>
                        <button id="cad-close" className="sheetInfoBtn" title={t('common.close')} aria-label={t('common.close')} onClick={onClose}>
                            <Icon name="close" />
                        </button>
                    </div>
                    <p className="genintro">{t('cad.intro')}</p>
                </header>
                <div className="genbody cadbody">
                    <div className="cadpreview">
                        <div className="cadframe">
                            <canvas
                                id="cad-preview"
                                ref={canvas}
                                role="img"
                                aria-label={t('cad.preview')}
                                onPointerDown={(event) => {
                                    if (!view || event.button) return
                                    event.currentTarget.setPointerCapture?.(event.pointerId)
                                    setFrame({from: at(event), to: at(event)})
                                }}
                                onPointerMove={(event) => frame && setFrame({...frame, to: at(event)})}
                                onPointerUp={finishFrame}
                                onPointerCancel={() => setFrame(null)}
                            />
                            {frame && (
                                <div
                                    className="cadcrop"
                                    style={{
                                        left: (Math.min(frame.from.x, frame.to.x) / PREVIEW.width) * 100 + '%',
                                        top: (Math.min(frame.from.y, frame.to.y) / PREVIEW.height) * 100 + '%',
                                        width: (Math.abs(frame.to.x - frame.from.x) / PREVIEW.width) * 100 + '%',
                                        height: (Math.abs(frame.to.y - frame.from.y) / PREVIEW.height) * 100 + '%',
                                    }}
                                />
                            )}
                        </div>
                        <div className="cadpart">
                            <small>{t(part ? 'cad.partChosen' : 'cad.partHint')}</small>
                            {part && (
                                <button id="cad-whole" type="button" onClick={() => setPart(null)}>
                                    {t('cad.whole')}
                                </button>
                            )}
                        </div>
                    </div>
                    <div className="cadside">
                        <div className="cadlayers-head">
                            <b>{t('cad.layers', {shown: used.filter((layer) => shown.has(layer.index)).length, count: used.length})}</b>
                            <button id="cad-layers-all" type="button" onClick={() => setShown(new Set(used.map((layer) => layer.index)))}>
                                {t('cad.all')}
                            </button>
                            <button id="cad-layers-none" type="button" onClick={() => setShown(new Set())}>
                                {t('cad.none')}
                            </button>
                        </div>
                        <div id="cad-layers" className="cadlayers">
                            {used.map((layer) => (
                                <label key={layer.index} title={layer.name}>
                                    <input id={'cad-layer-' + layer.index} type="checkbox" checked={shown.has(layer.index)} onChange={() => toggle(layer.index)} />
                                    <span>{layer.name}</span>
                                    <small>{layer.count}</small>
                                </label>
                            ))}
                        </div>
                        <label className="cadrow">
                            {t('cad.unit')}
                            <select id="cad-unit" value={unit} onChange={(event) => setChosenUnit(event.target.value)}>
                                {Object.keys(CAD_UNITS).map((key) => (
                                    <option key={key} value={key}>
                                        {t('cad.units.' + key)}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="cadrow">
                            {t('cad.scale')}
                            <select id="cad-scale" value={pageScale} disabled={fixedScale} title={fixedScale ? t('cad.scaleFixed') : undefined} onChange={(event) => setChosenScale(+event.target.value)}>
                                {[...new Set([...PAGE_SCALES, pageScale])]
                                    .sort((a, b) => a - b)
                                    .map((value) => (
                                        <option key={value} value={value}>
                                            1:{value}
                                        </option>
                                    ))}
                            </select>
                        </label>
                        <p id="cad-size" className={'cadsize' + (box && !fits ? ' genwarn' : '')}>
                            {box ? t('cad.size', {width: metres(width), height: metres(height)}) : t('cad.nothingShown')} {box && !fits && t('cad.tooLarge', {scale: pageScale})}
                        </p>
                        {cad.missing.length > 0 && <small id="cad-missing">{t('cad.missing', {names: cad.missing.slice(0, 3).join(', ')})}</small>}
                        {cad.cut && <small id="cad-cut">{t('cad.cut')}</small>}
                        {error && (
                            <p id="cad-error" className="genwarn">
                                {error}
                            </p>
                        )}
                    </div>
                </div>
                <footer className="genfoot">
                    <button id="cad-cancel" onClick={onClose}>
                        {t('common.cancel')}
                    </button>
                    <button id="cad-ok" className="accent" disabled={!box} onClick={choose}>
                        {t('cad.ok')}
                    </button>
                </footer>
            </div>
        </>
    )
}
