// SPDX-License-Identifier: AGPL-3.0-only
// Small pieces of the pages about the circuits: how certain a circuit is, what hangs on it in a few words, and a piece of the plan with only
// that circuit in sight.
import {useMemo} from 'react'
import Icon from '../../components/Icon.jsx'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {placeableNodes} from '../../model/project.js'
import {planForPaper, SHEET_SIZES} from '../../model/planPaper.js'
import {SituationSheet} from '../situation/SituationSheet.jsx'

/** Today as it is kept in the project: 2026-12-28, in the time zone of the user. */
export const today = () => {
    const now = new Date()
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
}
/** "28 dec" (with the year when it is another one). */
export const shortDate = (date, locale) => {
    const day = new Date(date + 'T12:00:00')
    if (!date || Number.isNaN(day.getTime())) return ''
    return day.toLocaleDateString(locale, {day: 'numeric', month: 'short', ...(day.getFullYear() === new Date().getFullYear() ? {} : {year: 'numeric'})})
}
/** A text with a number in it: `key`.one or `key`.many. */
export const counted = (t, key, count, params = {}) => t(key + (count === 1 ? '.one' : '.many'), {count, ...params})

/** What something is in plain words: "Stopcontact" (not which kind of the AREI it is), "Oven". `kind`: see pointsOf (model/circuitRows.js). */
export const plainType = (t, {kind, typeName}) => (kind === 'socket' ? t('testing.else.kinds.socket') : typeName)

export const KIND_ICONS = {socket: 'socket', light: 'lamp', appliance: 'bolt'}

/** "6 stopcontacten, 2 lampen": what hangs on a circuit; what it is for when it only feeds a board. */
export const contentsOf = (t, row) => {
    if (row.feeder) return t('circuits.feeds')
    const parts = ['socket', 'light', 'appliance'].map((kind) => [kind, row.points.filter((point) => point.kind === kind).reduce((sum, point) => sum + point.count, 0)]).filter(([, count]) => count)
    // one appliance: its name says more than a count
    const [only] = row.points,
        name = only && (only.name || only.typeName)
    if (row.points.length === 1 && only.kind === 'appliance' && name.toLowerCase() !== row.name.toLowerCase()) return name
    return parts.map(([kind, count]) => counted(t, 'circuits.kinds.' + kind, count)).join(', ') || t('circuits.nothingDrawn')
}
/** "C20" (and the poles when there are more than two). */
export const breakerOf = (row) => row.unprotected ? '–' : (row.curve || '') + (row.amp || '?') + (row.poles > 2 ? ' ' + row.poles + 'P' : '')

export function StatusChip({row, withDate = false}) {
    const {t, locale} = useTranslation()
    if (row.feeder) return <span className="chip">{t('circuits.feeder')}</span>
    const text = row.status === 'tested' ? t('circuits.status.tested') + (withDate && row.date ? ' ' + shortDate(row.date, locale) : '') : t('circuits.status.' + row.status)
    return (
        <span className={'chip ' + row.status} title={t('circuits.statusTitle.' + row.status) + (row.date && row.status === 'tested' ? ' (' + shortDate(row.date, locale) + (row.by ? ', ' + row.by : '') + ')' : '')}>
            {row.status !== 'assumed' && <Icon name={row.status === 'tested' ? 'check' : 'question'} size={13} />}
            {text}
        </span>
    )
}

export function Bar({value, total, label}) {
    const share = total ? Math.round((value / total) * 100) : 0
    return (
        <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={value} aria-label={label}>
            <span style={{width: share + '%'}} />
        </div>
    )
}

const {width: WIDTH, height: HEIGHT} = SHEET_SIZES.a4
// a circuit in one room is not blown up until nobody recognises the room; one all over the house is shown whole
const LARGEST_ZOOM = 3,
    MARGIN = 22
/** The part of a sheet that holds these places: {x, y, width, height} in sheet mm, in the proportions of `ratio` (width / height). */
export const cropAround = (places, ratio) => {
    const xs = places.map((place) => place.x),
        ys = places.map((place) => place.y),
        middle = {x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2}
    let width = Math.max(Math.max(...xs) - Math.min(...xs) + 2 * MARGIN, (Math.max(...ys) - Math.min(...ys) + 2 * MARGIN) * ratio, WIDTH / LARGEST_ZOOM)
    width = Math.min(width, WIDTH, HEIGHT * ratio)
    const height = width / ratio,
        clamp = (value, max) => Math.min(Math.max(value, 0), Math.max(0, max))
    return {x: clamp(middle.x - width / 2, WIDTH - width), y: clamp(middle.y - height / 2, HEIGHT - height), width, height}
}

// how wide a number is, as a part of the piece of plan on a phone
const BUTTON = 0.07
/** The places moved apart until no two numbers cover each other (`size` mm), as little as possible. */
export const spread = (places, size) => {
    const moved = places.map((place) => ({...place}))
    for (let round = 0; round < 12; round++) {
        let apart = true
        moved.forEach((a, index) =>
            moved.slice(index + 1).forEach((b) => {
                const dx = b.x - a.x,
                    dy = b.y - a.y,
                    distance = Math.hypot(dx, dy)
                if (distance >= size) return
                apart = false
                const push = (size - distance) / 2 + 0.01,
                    [ux, uy] = distance > 0.01 ? [dx / distance, dy / distance] : [1, 0]
                a.x -= ux * push
                a.y -= uy * push
                b.x += ux * push
                b.y += uy * push
            }),
        )
        if (apart) break
    }
    return moved
}

/**
 * The points of a circuit on one sheet of the situatieschema: the drawing around them, everything else faded, and on each point a round button
 * with its number. numbers: Map(node id -> number); stateOf(id): 'off' | 'on' | ''; onPoint(id): a tap on it.
 */
export function MiniPlan({id, project, page, row, numbers, stateOf = () => '', onPoint, ratio = 1.5}) {
    const {t} = useTranslation(),
        sheet = project.sit[page]
    const {items, focus, places, crop} = useMemo(() => {
        const drawn = planForPaper(project, sheet, 'a4', placeableNodes(project)).page.items,
            itemIds = new Map(row.points.flatMap((point) => point.places.filter((place) => place.page === page).map((place) => [place.item, point]))),
            found = drawn.filter((item) => itemIds.has(item.id)).map((item) => ({item: item.id, x: item.x, y: item.y, point: itemIds.get(item.id)})),
            around = found.length ? cropAround(found, ratio) : null
        return {items: drawn, focus: new Set(itemIds.keys()), places: around ? spread(found, around.width * BUTTON) : [], crop: around}
    }, [project, sheet, row, page, ratio])
    if (!crop || !items) return null
    const percent = (value, size) => (value / size) * 100 + '%'
    return (
        <figure id={id} className="miniplan">
            <div className="miniplan-window" style={{aspectRatio: String(ratio)}}>
                <div className="miniplan-sheet" aria-hidden="true" style={{width: percent(WIDTH, crop.width), left: '-' + percent(crop.x, crop.width), top: '-' + percent(crop.y, crop.height)}}>
                    <SituationSheet project={project} page={sheet} number={1} total={1} focus={focus} title="" />
                </div>
                {places.map(({item, x, y, point}) => (
                    <button
                        key={item}
                        type="button"
                        className={'planpoint ' + stateOf(point.id)}
                        style={{left: percent(x - crop.x, crop.width), top: percent(y - crop.y, crop.height)}}
                        aria-label={t('testing.pointOnPlan', {number: numbers.get(point.id), name: point.name || point.typeName})}
                        onClick={() => onPoint?.(point.id)}
                    >
                        {numbers.get(point.id)}
                    </button>
                ))}
            </div>
            <figcaption>{sheet.name}</figcaption>
        </figure>
    )
}
