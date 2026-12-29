// SPDX-License-Identifier: AGPL-3.0-only
// Two people changed the same thing in different ways while their work is being put together (model/merge.js): per thing, whose version stays.
// Everything else was put together already. Closing it without a choice leaves both as they are: nothing is saved over the other version.
import {useMemo, useState} from 'react'
import Overlay from '../../components/Overlay.jsx'
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import {nodeName} from '../../model/project.js'
import {findNode} from '../../model/tree.js'

// where the thing itself ends in the path of a conflict: an element of the eendraadschema, a symbol on a plan, a circuit's check
const LISTS = new Set(['items', 'walls', 'wires', 'boxes'])
const depthOf = ([list, , part]) => ((list === 'sit' || list === 'wire') && LISTS.has(part) ? 4 : 2)

const elementOf = (projects, id) => {
    for (const project of projects) for (const page of project.een) {
        const node = findNode(page.tree, id)
        if (node) return nodeName(project, node)
    }
    return null
}
// what it is about, in words: the name of the element, circuit, symbol or sheet
const nameOf = (projects, path, t) => {
    const [list, id, part, item] = path
    if (list === 'een' || list === 'checks') return elementOf(projects, id) || projects.flatMap((project) => project.een).find((page) => page.id === id)?.name || t('merge.something')
    if (list === 'sit' || list === 'wire') {
        const page = projects.flatMap((project) => project[list] || []).find((candidate) => candidate.id === id),
            symbol = projects.flatMap((project) => project[list] || []).flatMap((candidate) => candidate[part] || []).find?.((candidate) => candidate.id === item)
        return [symbol?.txt || (symbol?.node && elementOf(projects, symbol.node)) || (LISTS.has(part) ? t('merge.symbol') : ''), page?.name].filter(Boolean).join(' · ')
    }
    if (list === 'footer') return t('app.footer')
    return t('merge.project')
}
const known = (t, key) => {
    const text = t(key)
    return text === key ? null : text
}
const fieldOf = (path, t) => {
    const key = path.at(-1)
    return path[0] === 'footer' ? known(t, 'footer.fields.' + key) || key : known(t, 'merge.fields.' + key) || key
}
const valueOf = (value, t) => {
    if (value === undefined || value === '' || value === null) return t('merge.empty')
    if (value === true || value === false) return t(value ? 'merge.yes' : 'merge.no')
    if (typeof value !== 'object') return String(value)
    return t('merge.changed')
}

/** question: {theirs, conflicts, name} (App.jsx, putTogether); mine: the project here; onDone(choices): whose version of each conflict. */
export default function MergeDialog({question, mine, onDone, onClose}) {
    const {t} = useTranslation(),
        [chosen, setChosen] = useState({}),
        other = question.name || t('merge.other')
    const things = useMemo(() => {
        const found = new Map()
        question.conflicts.forEach((conflict) => {
            const path = conflict.path,
                key = path.slice(0, depthOf(path)).join('/'),
                thing = found.get(key) || {key, name: nameOf([mine, question.theirs], path, t), conflicts: []}
            thing.conflicts.push(conflict)
            found.set(key, thing)
        })
        return [...found.values()]
    }, [question, mine, t])
    const removedBy = ({conflicts: [first]}) => (first.path.length <= depthOf(first.path) && (first.mine === undefined ? 'mine' : first.theirs === undefined ? 'theirs' : null))
    const finish = () => onDone(Object.fromEntries(things.flatMap((thing) => thing.conflicts.map((conflict) => [conflict.key, chosen[thing.key] || 'mine']))))
    return (
        <Overlay
            id="merge-dialog"
            title={t('merge.title')}
            onClose={onClose}
            footer={
                <button id="merge-done" type="button" className="btn go big wide" onClick={finish}>
                    {t('merge.keep')}
                </button>
            }
        >
            <p className="lead">{t('merge.intro', {name: other})}</p>
            <ul className="mergelist">
                {things.map((thing) => {
                    const removed = removedBy(thing),
                        side = (who) =>
                            removed ? t(removed === who ? 'merge.removed' : 'merge.kept') : thing.conflicts.map((conflict) => (thing.conflicts.length > 1 || typeof conflict.mine === 'object' ? fieldOf(conflict.path, t) + ': ' : '') + valueOf(conflict[who], t)).join(', ')
                    return (
                        <li key={thing.key} className="stack" data-conflict={thing.key}>
                            <h3>
                                {thing.name}
                                {!removed && thing.conflicts.length === 1 && <span className="soft"> · {fieldOf(thing.conflicts[0].path, t)}</span>}
                            </h3>
                            <div className="choices" role="radiogroup" aria-label={thing.name}>
                                {['mine', 'theirs'].map((who) => {
                                    const on = (chosen[thing.key] || 'mine') === who
                                    return (
                                        <button key={who} type="button" role="radio" aria-checked={on} className={'choice' + (on ? ' on' : '')} data-side={who} onClick={() => setChosen({...chosen, [thing.key]: who})}>
                                            <small>{who === 'mine' ? t('merge.mine') : t('merge.theirs', {name: other})}</small>
                                            <b>{side(who)}</b>
                                        </button>
                                    )
                                })}
                            </div>
                        </li>
                    )
                })}
            </ul>
        </Overlay>
    )
}
