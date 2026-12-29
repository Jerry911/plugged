// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// An empty project: how do you want to begin? With the floor plan (the easiest: Plugged makes the eendraadschema from it), with the board, or
// with a file. It goes by itself as soon as something is drawn; the cross puts it away.
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import Icon from '../../components/Icon.jsx'

/** onPlan('template' | 'underlay' | 'draw'), onBoard(), onImport() (left out: no import for this user), simple / onSimple(on): the simple view, onClose(). */
export default function StartCard({onPlan, onBoard, onImport, simple, onSimple, onClose}) {
    const {t} = useTranslation()
    return (
        <section id="start-card" className="startcard" aria-labelledby="start-title">
            <div className="starthead">
                <h2 id="start-title">{t('start.title')}</h2>
                <button id="start-close" type="button" className="props-close" title={t('start.close')} aria-label={t('start.close')} onClick={onClose}>
                    <Icon name="close" />
                </button>
            </div>
            <div className="startways">
                <div className="startway first">
                    <h3>
                        {t('start.plan.title')} <span className="startbadge">{t('start.recommended')}</span>
                    </h3>
                    <p>{t('start.plan.text')}</p>
                    <div className="tb">
                        <button id="start-template" type="button" className="accent" onClick={() => onPlan('template')}>
                            <Icon name="home" /> {t('start.plan.template')}
                        </button>
                        <button id="start-underlay" type="button" onClick={() => onPlan('underlay')}>
                            {t('start.plan.underlay')}
                        </button>
                        <button id="start-draw" type="button" onClick={() => onPlan('draw')}>
                            {t('start.plan.draw')}
                        </button>
                    </div>
                </div>
                <div className="startway">
                    <h3>{t('start.board.title')}</h3>
                    <p>{t('start.board.text')}</p>
                    <div className="tb">
                        <button id="start-board" type="button" onClick={onBoard}>
                            {t('start.board.button')}
                        </button>
                    </div>
                </div>
                {onImport && (
                    <div className="startway">
                        <h3>{t('start.file.title')}</h3>
                        <p>{t('start.file.text')}</p>
                        <div className="tb">
                            <button id="start-import" type="button" onClick={onImport}>
                                {t('start.file.button')}
                            </button>
                        </div>
                    </div>
                )}
            </div>
            <label className="startsimple">
                <input id="start-simple" type="checkbox" checked={simple} onChange={(event) => onSimple(event.target.checked)} />
                <span>
                    <b>{t('simple.title')}</b> {t('simple.text')}
                </span>
            </label>
        </section>
    )
}
