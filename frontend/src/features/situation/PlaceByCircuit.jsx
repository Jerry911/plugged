// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Placing points by circuit on the situatieschema: the choice of a circuit in the palette (every symbol gets its next number) and the bar at
// the bottom of the drawing that says what the next click places. The rules are in model/circuitPoints.js.
import {useTranslation} from '../../i18n/I18nProvider.jsx'
import Icon from '../../components/Icon.jsx'
import {circuitsWithLetter, freeCircuitLetter} from '../../model/circuitPoints.js'
import {parseMark} from '../../model/generateOneWire.js'

const circuitText = ({letter, name}) => letter + (name ? ' · ' + name : '')

/**
 * The circuit the next symbols belong to. value = null (no number) or {letter, id: the circuit of the eendraadschema, or null for a letter
 * that is only on the plans (or new), keep: the same number again}. next = the text the next symbol gets; lighting = the symbol chosen is a
 * lamp or a switch, which share a number.
 */
export function CircuitField({project, value, onChange, next, lighting}) {
    const {t} = useTranslation()
    const circuits = circuitsWithLetter(project),
        letters = new Set(circuits.map((circuit) => circuit.letter.toUpperCase())),
        // the letters typed on the plans that are no circuit of the eendraadschema yet
        loose = [
            ...new Set(
                project.sit
                    .flatMap((page) => page.items)
                    .filter((item) => item.kind === 'sym' && !item.node)
                    .map((item) => parseMark(item.mark, letters)?.letter)
                    .filter((letter) => letter && !letters.has(letter)),
            ),
        ].sort((a, b) => a.length - b.length || a.localeCompare(b)),
        free = freeCircuitLetter(project),
        pages = project.een.map((page, pageIndex) => ({name: page.name, circuits: circuits.filter((circuit) => circuit.pageIndex === pageIndex)})).filter((page) => page.circuits.length)
    // a new letter is only on the list of the plans once a symbol has it: keep it chosen meanwhile
    const chosenIsNew = value && !value.id && value.letter !== free && !loose.includes(value.letter)
    return (
        <div className="circuitfield" id="sit-circuit" title={t('placing.circuitTitle')}>
            <label>
                {t('placing.circuit')}
                <select
                    id="sit-circuit-select"
                    value={value ? (value.id ? 'c:' + value.id : 'l:' + value.letter) : ''}
                    onChange={(event) => {
                        const [kind, key] = [event.target.value.slice(0, 2), event.target.value.slice(2)]
                        // the letters on the keyboard choose a tool again
                        event.target.blur()
                        if (!kind) return onChange(null)
                        onChange(kind === 'c:' ? {id: key, letter: circuits.find((circuit) => circuit.id === key).letter} : {id: null, letter: key})
                    }}
                >
                    <option value="">{t('placing.noCircuit')}</option>
                    <option value={'l:' + free}>{t('placing.newCircuit', {letter: free})}</option>
                    {chosenIsNew && <option value={'l:' + value.letter}>{value.letter}</option>}
                    {loose.length > 0 && (
                        <optgroup label={t('placing.onPlans')}>
                            {loose.map((letter) => (
                                <option key={letter} value={'l:' + letter}>
                                    {letter}
                                </option>
                            ))}
                        </optgroup>
                    )}
                    {pages.map((page, index) => (
                        <optgroup key={index} label={page.name}>
                            {page.circuits.map((circuit) => (
                                <option key={circuit.id} value={'c:' + circuit.id}>
                                    {circuitText(circuit)}
                                </option>
                            ))}
                        </optgroup>
                    ))}
                </select>
            </label>
            {value && (
                <span id="sit-circuit-next" className="circuitnext">
                    {t('placing.next')} <b>{next}</b>
                </span>
            )}
            {value && lighting && (
                <label className="circuitkeep">
                    <input id="sit-circuit-keep" type="checkbox" checked={!!value.keep} onChange={(event) => onChange({...value, keep: event.target.checked})} /> {t('placing.keep')}
                </label>
            )}
        </div>
    )
}

/** What the next click on the drawing does: `text` (and a `note`), with buttons for what else can be done: [{id, label, onClick}]. */
export function PlacingBar({text, note, actions = [], onStop}) {
    const {t} = useTranslation()
    return (
        <div id="sit-placing" className="ui placingbar" role="status">
            <span className="placingbar-text">
                {text}
                {note && <small>{note}</small>}
            </span>
            {actions.map((action) => (
                <button key={action.id} id={action.id} type="button" onClick={action.onClick}>
                    {action.label}
                </button>
            ))}
            <button id="sit-placing-stop" type="button" className="placingbar-stop" title={t('placing.stopTitle')} aria-label={t('placing.stop')} onClick={onStop}>
                <Icon name="close" />
            </button>
        </div>
    )
}
