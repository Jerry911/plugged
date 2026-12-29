// SPDX-License-Identifier: AGPL-3.0-only
import standard from '../fixtures/standardSymbols.js'
import {colourOfKind, KIND_COLOURS, kindOfType, PLAN_KINDS, showsColours} from '../../model/planKinds.js'

const kind = (k) => kindOfType(standard.find((symbolType) => symbolType.k === k))

test('every standard symbol of a plan has a kind that fits it', () => {
    expect(['stopcontact', 'stopcontact_pekid', 'stopcontact3', 'data', 'tv'].map(kind)).toEqual(Array(5).fill('socket'))
    expect(['lichtpunt', 'wandlamp', 'tl', 'spot', 'led', 'lichtcircuit'].map(kind)).toEqual(Array(6).fill('light'))
    expect(['schakelaar', 'wissel', 'dimmer', 'drukknop', 'beweging', 'rolluik', 'thermostaat'].map(kind)).toEqual(Array(7).fill('control'))
    expect(['oven', 'laadpaal', 'bord', 'aftakdoos', 'rookmelder', 'motor', 'trafo'].map(kind)).toEqual(Array(7).fill('appliance'))
    expect(['wc', 'douche', 'tafel'].map(kind)).toEqual(Array(3).fill('furnishing'))
    standard.filter((symbolType) => symbolType.place).forEach((symbolType) => expect([...PLAN_KINDS, 'furnishing']).toContain(kindOfType(symbolType)))
})

test('a symbol of the user gets its kind from its name', () => {
    const own = (name) => kindOfType({k: 'custom:x', cat: 'Eigen', name})
    expect(['USB-lader (vast, 230 V)', 'CO2-sensor (vast, 230 V)', 'Hanglamp', 'Zoneregelaar vloerverwarming'].map(own)).toEqual(['socket', 'control', 'light', 'appliance'])
    expect(kindOfType({k: 'custom:y', cat: 'Eigen', name: 'Vloerdoos', sock: {n: 2}})).toBe('socket')
    expect(kindOfType(null)).toBe('appliance')
})

test('the colours can be switched off: the installation is black then, the furnishing stays grey', () => {
    expect(showsColours({})).toBe(true)
    expect(showsColours({planStyle: {colours: false}})).toBe(false)
    expect(colourOfKind('socket')).toBe(KIND_COLOURS.socket)
    expect(colourOfKind('socket', false)).toBe('#000')
    expect(colourOfKind('furnishing', false)).toBe(KIND_COLOURS.furnishing)
})
