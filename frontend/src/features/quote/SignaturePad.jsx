// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// A signature drawn with a finger, a pen or the mouse, and the form around it (name, "voor akkoord"): on the tablet of the electrician
// (SignatureDialog) and on the page of the link the client signs at home (SignPage).
import {useEffect, useRef, useState} from 'react'
import {useTranslation} from '../../i18n/I18nProvider.jsx'

const WIDTH = 600,
    HEIGHT = 200

/** The canvas: `onChange(dataUrl | null)` after every stroke (null when it is empty again). */
export function SignaturePad({id = 'signature-pad', onChange}) {
    const {t} = useTranslation()
    const canvas = useRef(null),
        drawing = useRef(null),
        [empty, setEmpty] = useState(true)
    useEffect(() => {
        const context = canvas.current?.getContext?.('2d')
        if (!context) return
        context.lineWidth = 2.5
        context.lineCap = 'round'
        context.lineJoin = 'round'
        context.strokeStyle = '#10213d'
    }, [])
    const point = (event) => {
        const box = canvas.current.getBoundingClientRect()
        return {x: ((event.clientX - box.left) / box.width) * WIDTH, y: ((event.clientY - box.top) / box.height) * HEIGHT}
    }
    const start = (event) => {
        event.preventDefault()
        canvas.current.setPointerCapture?.(event.pointerId)
        const context = canvas.current.getContext('2d'),
            at = point(event)
        drawing.current = at
        context?.beginPath()
        context?.arc(at.x, at.y, 1.2, 0, Math.PI * 2)
        context?.fill?.()
    }
    const move = (event) => {
        if (!drawing.current) return
        const context = canvas.current.getContext('2d'),
            at = point(event)
        context?.beginPath()
        context?.moveTo(drawing.current.x, drawing.current.y)
        context?.lineTo(at.x, at.y)
        context?.stroke()
        drawing.current = at
    }
    const end = () => {
        if (!drawing.current) return
        drawing.current = null
        setEmpty(false)
        onChange(canvas.current.toDataURL('image/png'))
    }
    const clear = () => {
        canvas.current.getContext('2d')?.clearRect(0, 0, WIDTH, HEIGHT)
        setEmpty(true)
        onChange(null)
    }
    return (
        <div className="signaturepad">
            <canvas
                id={id}
                ref={canvas}
                width={WIDTH}
                height={HEIGHT}
                aria-label={t('signing.padLabel')}
                onPointerDown={start}
                onPointerMove={move}
                onPointerUp={end}
                onPointerLeave={end}
                onPointerCancel={end}
            />
            {empty && <span className="signaturehint">{t('signing.padHint')}</span>}
            <button type="button" id={id + '-clear'} className="signatureclear" onClick={clear} disabled={empty}>
                {t('signing.clear')}
            </button>
        </div>
    )
}

/**
 * The form: name, the drawn signature and the agreement; `onSign({name, image})` when all three are there. `defaultName`: the client of the
 * offerte, to start from.
 */
export function SignatureForm({idPrefix = 'sign', defaultName = '', busy = false, onSign, agreeText}) {
    const {t} = useTranslation()
    const [name, setName] = useState(defaultName),
        [image, setImage] = useState(null),
        [agreed, setAgreed] = useState(false)
    const ready = name.trim() && image && agreed && !busy
    return (
        <form
            className="signatureform"
            onSubmit={(event) => {
                event.preventDefault()
                if (ready) onSign({name: name.trim(), image})
            }}
        >
            <label>
                {t('signing.name')}
                <input id={idPrefix + '-name'} value={name} maxLength={100} autoComplete="name" onChange={(event) => setName(event.target.value)} />
            </label>
            <SignaturePad id={idPrefix + '-pad'} onChange={setImage} />
            <label className="check">
                <input id={idPrefix + '-agree'} type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} /> {agreeText || t('signing.agree')}
            </label>
            <button id={idPrefix + '-submit'} className="accent" type="submit" disabled={!ready}>
                {t('signing.submit')}
            </button>
        </form>
    )
}
