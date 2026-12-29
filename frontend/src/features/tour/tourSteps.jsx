// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The steps of the guided tour (see Tour.jsx for what a step can contain). The texts are in the translations (tour.steps.<id>); the targets
// are data-tour="..." attributes and ids of the editor.
import {FIT_SHEET_LENGTH, parseLength, scaleOf} from '../../model/geometry.js'
import {flatten} from '../../model/tree.js'
import {translation} from '../../i18n/translate.js'
import RichText from '../../i18n/RichText.jsx'
import {lazyComponent} from '../../components/lazy.jsx'

// the QR code in the step about it: with the QR code library, loaded when the tour shows it
const QrCode = lazyComponent(() => import('../project/QrDialog.jsx').then((module) => module.QrCode))

const countNodes = (project, matches) => project.een.reduce((sum, page) => sum + flatten(page.tree).filter(matches).length, 0)
const countItems = (project, matches) => project.sit.reduce((sum, page) => sum + page.items.filter(matches).length, 0)
const countWalls = (project) => project.sit.reduce((sum, page) => sum + page.walls.length, 0)
const FOOTER_DIALOG = '#footer-dialog'
// the Kaderinfo steps: the second one is finished by closing the dialog, but only when it was seen open (a skipped first step must not finish it)
let footerDialogSeen = false
const tourTarget = (name) => `[data-tour="${name}"]`
// what the example code of the QR step holds: the address of this application itself (scanning it opens Plugged, never somebody's schema)
const exampleQrText = () => window.location.origin + window.location.pathname

// The texts of a step in the active language: title, body (paragraphs with **bold** and [[keys]]) and the optional missing, done, next and
// extra label.
const textsOf = (id) => {
    const texts = translation('tour.steps.' + id) || {}
    return {
        title: texts.title,
        body: <RichText text={texts.body} />,
        ...(texts.missing ? {missing: texts.missing} : {}),
        ...(texts.done ? {done: texts.done} : {}),
        ...(texts.next ? {next: texts.next} : {}),
    }
}

/**
 * The short tour of a first visit: nothing to draw, only where to begin and where everything is. Its first and last card lead to the full tour.
 */
export const shortTourSteps = () => {
    const full = {label: translation('tour.steps.kort-welkom.extra'), run: (context) => context.onFull?.()}
    return [
        {id: 'kort-welkom', tab: 0, extra: full, ...textsOf('kort-welkom')},
        {id: 'kort-start', tab: 0, target: '#start-card', fallback: '#tab-sit', place: 'bottom', ...textsOf('kort-start')},
        {id: 'kort-tabs', tab: 0, target: ['#tab-een', '#tab-sit'], place: 'bottom', ...textsOf('kort-tabs')},
        {id: 'kort-controleer', tab: 0, target: '#btn-verify', place: 'bottom', ...textsOf('kort-controleer')},
        {id: 'kort-bewaren', target: ['#bar-save', '#bar-pdf'], fallback: '#tab-project', place: 'bottom', ...textsOf('kort-bewaren')},
        {id: 'kort-klaar', target: '#tab-info', place: 'bottom', extra: full, ...textsOf('kort-klaar')},
    ]
}

/**
 * The steps in the active language (call it again after the language changed). `place` keeps the card off what the person is about to create:
 * the circuit grows next to the bus, the walls and symbols appear on the plan.
 */
export const tourSteps = () => [
    {id: 'welkom', tab: 0, ...textsOf('welkom')},
    {id: 'tabs', tab: 0, target: ['#tab-een', '#tab-sit', '#tab-wire', '#tab-comp'], place: 'bottom', ...textsOf('tabs')},
    {id: 'palet', tab: 0, target: tourTarget('eds-palette'), place: 'right', ...textsOf('palet')},
    {
        id: 'kring',
        tab: 0,
        target: tourTarget('pal-kring'),
        place: 'corner',
        watch: ({project}) => countNodes(project, (node) => node.type === 'kring'),
        ...textsOf('kring'),
    },
    {id: 'eigenschappen', tab: 0, target: tourTarget('eds-props'), place: 'right', ...textsOf('eigenschappen')},
    {
        id: 'stopcontact',
        tab: 0,
        target: tourTarget('pal-stopcontact'),
        place: 'corner',
        watch: ({project}) => countNodes(project, (node) => node.type !== 'kring'),
        ...textsOf('stopcontact'),
    },
    {id: 'tekening', tab: 0, target: '#eds-sheet-1', place: 'corner', ...textsOf('tekening')},
    {id: 'bladen', tab: 0, target: tourTarget('pagebar'), place: 'bottom', ...textsOf('bladen')},
    {id: 'naar-situatie', target: '#tab-sit', place: 'bottom', watch: ({tab}) => tab === 1, base: 0, ...textsOf('naar-situatie')},
    {id: 'muur', tab: 1, target: tourTarget('tool-wall'), place: 'corner', watch: ({project}) => countWalls(project), ...textsOf('muur')},
    {
        id: 'muur-lengte',
        tab: 1,
        target: tourTarget('dimbox'),
        fallback: tourTarget('tool-wall'),
        place: 'corner',
        // done when the typed length is large enough for the application to propose another scale, but still fits on the sheet afterwards
        watch: ({project}) => {
            const metres = parseLength(document.querySelector(tourTarget('dim-input'))?.value),
                scale = scaleOf(project.footer),
                longestThatFits = (FIT_SHEET_LENGTH * scale) / 1000
            const needsOtherScale = metres != null && metres > longestThatFits && metres <= Math.floor(longestThatFits) + 2
            return needsOtherScale && document.querySelector(tourTarget('dim-scale')) ? 1 : 0
        },
        ...textsOf('muur-lengte'),
    },
    {
        id: 'schaal-kiezen',
        tab: 1,
        target: tourTarget('dim-scale'),
        fallback: tourTarget('dimbox'),
        place: 'corner',
        watch: ({project}) => scaleOf(project.footer),
        ...textsOf('schaal-kiezen'),
    },
    {
        id: 'muur-bevestig',
        tab: 1,
        target: tourTarget('dimbox'),
        fallback: tourTarget('tool-wall'),
        place: 'corner',
        watch: ({project}) => countWalls(project),
        ...textsOf('muur-bevestig'),
    },
    {
        id: 'kaderinfo',
        // the Schaal box at the bottom of the sheet (clicking it opens the Kaderinfo on the scale), else the Kaderinfo button
        target: tourTarget('sheet-scale'),
        fallback: '#btn-footer',
        place: 'top',
        watch: () => {
            footerDialogSeen = !!document.querySelector(FOOTER_DIALOG)
            return footerDialogSeen ? 1 : 0
        },
        base: 0,
        ...textsOf('kaderinfo'),
    },
    {
        id: 'kaderinfo-schaal',
        target: tourTarget('footer-schaal'),
        fallback: '#btn-footer',
        place: 'left',
        watch: () => {
            if (document.querySelector(FOOTER_DIALOG)) {
                footerDialogSeen = true
                return 0
            }
            return footerDialogSeen ? 1 : 0
        },
        base: 0,
        ...textsOf('kaderinfo-schaal'),
    },
    {id: 'deur', tab: 1, target: tourTarget('tool-door'), place: 'corner', watch: ({project}) => countItems(project, (item) => item.kind === 'door'), ...textsOf('deur')},
    {
        id: 'symbool',
        tab: 1,
        target: tourTarget('comp-palette'),
        place: 'corner',
        watch: ({project}) => countItems(project, (item) => item.kind === 'sym'),
        ...textsOf('symbool'),
    },
    {id: 'nergens-geplaatst', tab: 1, target: tourTarget('unplaced'), place: 'left', ...textsOf('nergens-geplaatst')},
    {
        id: 'selecteer',
        tab: 1,
        target: tourTarget('tool-select'),
        place: 'corner',
        watch: () => (document.getElementById('sit-props') ? 1 : 0),
        base: 0,
        ...textsOf('selecteer'),
    },
    {id: 'eigenschappen-situatie', tab: 1, target: '#sit-props', place: 'corner', ...textsOf('eigenschappen-situatie')},
    {id: 'project', target: '#tab-project', place: 'bottom', ...textsOf('project')},
    // near the end, on purpose: the QR code for the circuit board, with a small example of what gets printed
    (() => {
        const texts = textsOf('qr'),
            example = translation('tour.steps.qr.example')
        return {
            id: 'qr',
            target: '#tab-project',
            place: 'bottom',
            ...texts,
            body: (
                <div className="tour-qr">
                    <figure>
                        <QrCode text={exampleQrText()} label={example} />
                        <figcaption>{example}</figcaption>
                    </figure>
                    {texts.body}
                </div>
            ),
        }
    })(),
    {
        id: 'klaar',
        target: '#tab-info',
        place: 'bottom',
        extra: {label: translation('tour.steps.klaar.extra'), run: (context) => context.onNew?.()},
        ...textsOf('klaar'),
    },
]
