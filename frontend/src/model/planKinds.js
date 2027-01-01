// SPDX-License-Identifier: AGPL-3.0-only
// The kinds of symbols on a situatieschema: what they have in common for somebody who reads the plan. A plan draws each kind in a colour of its
// own, can show some kinds only, and is printed on two sides by kind. The shape of a symbol always tells what it is as well: a plan in black
// and white, or read by somebody who is colour-blind, misses nothing.
import {CONTROL_TYPES, LIGHT_TYPES} from './circuitTypes.js'

/** The kinds in the order they are listed; `furnishing` (a bath, a table) is part of the building, not of the installation. */
export const PLAN_KINDS = ['socket', 'light', 'control', 'appliance']

/** The colour of each kind: dark enough to stay readable on a black-and-white printer. */
export const KIND_COLOURS = {socket: '#0b4f9e', light: '#b93a08', control: '#0b6b63', appliance: '#6428c8', furnishing: '#8b929a'}

// what does not follow from the category or from the lists of Eendraadschema maken
const OWN_KIND = {rolluik: 'control', thermostaat: 'control', teleruptor: 'control', dimmermodule: 'control', minuterie: 'control', modulaire: 'control', lichtcircuit: 'light'}
const CATEGORY_KIND = {Stopcontacten: 'socket', Inrichting: 'furnishing'}
// a symbol of the user has no category that tells: its name does ("USB-lader", "CO2-sensor")
const NAME_KIND = [
    ['socket', /usb|stopcontact|contactdoos|prise|socket|outlet/i],
    ['control', /sensor|knop|schakel|capteur|bouton|interrupteur|button|switch/i],
    ['light', /lamp|licht|spot|lumi|light/i],
]

/** The kind of a symbol type (an entry of the library): 'socket', 'light', 'control', 'appliance' or 'furnishing'. */
export const kindOfType = (symbolType) => {
    if (!symbolType) return 'appliance'
    const {k, cat, name, builtin, sock} = symbolType
    if (OWN_KIND[k]) return OWN_KIND[k]
    if (LIGHT_TYPES.has(k)) return 'light'
    if (CONTROL_TYPES.has(k)) return 'control'
    if (CATEGORY_KIND[cat]) return CATEGORY_KIND[cat]
    if (sock) return 'socket'
    if (builtin || !String(k).startsWith('custom:')) return 'appliance'
    return NAME_KIND.find(([, pattern]) => pattern.test(name || ''))?.[0] || 'appliance'
}

/** Are the kinds drawn in their colours? On unless the project switched it off (project.planStyle.colours). */
export const showsColours = (project) => project?.planStyle?.colours !== false

/** The project with one of its choices for the plans (planStyle) set; undefined = the default, which is not stored. */
export const withPlanStyle = (project, name, value) => {
    const {planStyle: {[name]: _old, ...style} = {}, ...rest} = project
    if (value !== undefined) style[name] = value
    return Object.keys(style).length ? {...rest, planStyle: style} : rest
}
export const withColours = (project, on) => withPlanStyle(project, 'colours', on ? undefined : false)

/** The colour a symbol is drawn in on a plan. Without colours everything of the installation is black; the furnishing stays in the background. */
export const colourOfKind = (kind, colours = true) => (kind === 'furnishing' || colours ? KIND_COLOURS[kind] : '#000')
