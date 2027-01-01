// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Which symbols make a circuit a lighting circuit.

/** The lamps, and the switches and other controls that turn them on: a circuit of only these is a lighting circuit. */
export const LIGHT_TYPES = new Set(['lichtpunt', 'wandlamp', 'tl', 'spot', 'led', 'noodlicht', 'lichtcircuit'])
export const CONTROL_TYPES = new Set([
    'schakelaar',
    'schakelaar2',
    'schakelaar3',
    'verklikker',
    'wissel',
    'wissel2',
    'omschakelaar',
    'kruis',
    'dimmer',
    'drukknop',
    'beweging',
    'teleruptor',
    'dimmermodule',
    'relais',
    'minuterie',
])
