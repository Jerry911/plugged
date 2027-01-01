// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Finding circuits with the breaker: what a tap on a symbol of the plan does.
import {dropPoint, findablePoints, findProgress, foundCircuits, freeNumber, groupAt, isComplete, tapSymbol} from '../../model/findCircuits.js'
import {freeCircuitLetter} from '../../model/circuitPoints.js'
import {generateOneWire} from '../../model/generateOneWire.js'
import {flatten} from '../../model/tree.js'
import {typeOf} from '../../symbols/symbolLibrary.js'
import {baseProject, node} from '../utils.jsx'

const sym = (id, type, extra) => ({id, kind: 'sym', type, x: 50, y: 50, r: 0, s: 7, ...extra})
const house = (items, more = {}) => ({...baseProject(), sit: [{id: 'p1', name: 'Gelijkvloers', walls: [], items, ...more}]})
const plain = () =>
    house([sym('s1', 'stopcontact_pekid'), sym('s2', 'stopcontact_pekid'), sym('l1', 'lichtpunt'), sym('l2', 'lichtpunt'), sym('w1', 'wissel'), sym('w2', 'wissel'), sym('oven', 'oven'), sym('nood', 'noodlicht'), sym('bord', 'bord'), sym('bad', 'bad')])
// taps one after the other while breaker B is off
const taps = (project, ids, letter = 'B') =>
    ids.reduce((state, id) => ({...state, ...(id === 'done' ? {open: null} : tapSymbol(state.project, letter, state.open, id))}), {project, open: null})
const marks = (project) => Object.fromEntries(project.sit.flatMap((page) => page.items).filter((item) => item.mark).map((item) => [item.id, item.mark]))

test('every socket and appliance is the next point; the board and the furniture are not asked for', () => {
    expect(findablePoints(plain()).map((point) => point.id)).toEqual(['s1', 's2', 'l1', 'l2', 'w1', 'w2', 'oven', 'nood'])
    const {project, open} = taps(plain(), ['s2', 'oven', 's1', 'nood'])
    expect(marks(project)).toEqual({s2: 'B1', oven: 'B2', s1: 'B3', nood: 'B4'})
    expect(open).toBeNull()
})
test('lamps and their switches are one point: it stays open until both are there', () => {
    const lamp = taps(plain(), ['s1', 'l1'])
    expect([lamp.open, isComplete(groupAt(findablePoints(lamp.project), 'B', 2))]).toEqual([2, false])
    // a socket first waits for the switch
    expect(tapSymbol(lamp.project, 'B', 2, 's2')).toMatchObject({said: 'needSwitch', project: lamp.project, open: 2})
    const whole = taps(plain(), ['s1', 'l1', 'w1', 'w2', 'l2'])
    expect(marks(whole.project)).toEqual({s1: 'B1', l1: 'B2', w1: 'B2', w2: 'B2', l2: 'B2'})
    expect(isComplete(groupAt(findablePoints(whole.project), 'B', 2))).toBe(true)
    // complete: a socket closes it and is a point of its own
    expect(taps(whole.project, ['s2'])).toMatchObject({open: null})
    expect(marks(tapSymbol(whole.project, 'B', 2, 's2').project).s2).toBe('B3')
})
test('a switch first asks for its lamp; a fan may hang behind it, a socket does not by mistake', () => {
    const {project, open} = taps(plain(), ['w1'])
    expect(tapSymbol(project, 'B', open, 's1').said).toBe('needLamp')
    expect(marks(tapSymbol(project, 'B', open, 'oven').project)).toEqual({w1: 'B1', oven: 'B1'})
    expect(marks(taps(plain(), ['w1', 'l1', 'done', 'l2', 'w2']).project)).toEqual({w1: 'B1', l1: 'B1', l2: 'B2', w2: 'B2'})
})
test('tapped again: a socket goes off the circuit, a light point opens again; the free number is used next', () => {
    const state = taps(plain(), ['s1', 's2', 'l1', 'w1', 'done', 's1'])
    expect(marks(state.project)).toEqual({s2: 'B2', l1: 'B3', w1: 'B3'})
    expect(freeNumber(state.project, 'B')).toBe(1)
    const reopened = tapSymbol(state.project, 'B', null, 'l1')
    expect(reopened).toMatchObject({said: 'reopened', open: 3})
    expect(marks(tapSymbol(reopened.project, 'B', 3, 'l1').project)).toEqual({s2: 'B2', w1: 'B3'})
    expect(marks(dropPoint(state.project, 'B', 3))).toEqual({s2: 'B2'})
})
test('what is on another circuit stays there until the user says so; an element of the eendraadschema is never changed', () => {
    const p = house([sym('s1', 'stopcontact_pekid', {mark: 'A1'}), sym('s2', 'stopcontact_pekid', {type: undefined, node: 'n1'}), sym('q', 'stopcontact_pekid', {mark: '?'})])
    p.een = [{id: 'e', name: 'Kast', tree: [node('b', 'bord', [node('k', 'kring', [node('n1', 'stopcontact_pekid')], {label: 'B'}), node('k2', 'kring', [], {label: 'C'})])]}]
    expect(tapSymbol(p, 'B', null, 's1')).toMatchObject({said: 'taken', project: p})
    // (B1 is in the eendraadschema already)
    expect(marks(tapSymbol(p, 'B', null, 's1', {take: true}).project).s1).toBe('B2')
    expect(tapSymbol(p, 'B', null, 's2').said).toBe('known')
    expect(tapSymbol(p, 'C', null, 's2')).toMatchObject({said: 'linked', project: p})
    // a question mark is no number: it is found now
    expect(marks(tapSymbol(p, 'B', null, 'q').project).q).toBe('B2')
    expect(findProgress(findablePoints(p))).toEqual({done: 2, total: 3})
})
test('symbols connected with Verbinden go together', () => {
    const p = house([sym('l1', 'lichtpunt'), sym('w1', 'wissel')], {links: [{id: 'v', a: 'l1', b: 'w1'}]})
    const {project, open} = taps(p, ['l1'])
    expect(marks(project)).toEqual({l1: 'B1', w1: 'B1'})
    expect(isComplete(groupAt(findablePoints(project), 'B', open))).toBe(true)
    expect(marks(tapSymbol(project, 'B', open, 'w1').project)).toEqual({})
})
test('Eendraadschema maken makes the circuits that were found: the switches in series, the lamps under the last one', () => {
    const b = taps(plain(), ['s1', 'l1', 'w1', 'w2', 'l2', 'done', 's2']),
        {project} = taps(b.project, ['oven'], 'C')
    expect(foundCircuits(findablePoints(project))).toEqual([{letter: 'B', points: 3, symbols: 6}, {letter: 'C', points: 1, symbols: 1}])
    const circuits = flatten(generateOneWire(project, typeOf).project.een[0].tree).filter((element) => element.type === 'kring'),
        shape = (element) => (element.children.length ? {[element.type]: element.children.map(shape)} : element.type)
    expect(circuits.map((circuit) => [circuit.label, circuit.children.map(shape)])).toEqual([
        ['B', ['stopcontact_pekid', {wissel: [{wissel: ['lichtpunt']}]}, 'stopcontact_pekid']],
        ['C', ['oven']],
    ])
})
test('after circuit B comes C, also when A was skipped', () => {
    const {project} = taps(plain(), ['s1'])
    expect([freeCircuitLetter(project), freeCircuitLetter(project, 'B'), freeCircuitLetter(project, 'Z')]).toEqual(['A', 'C', 'AA'])
})
