// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The simple view: for who only draws the two schemas of the inspection. It hides the bedradingsschema (while nothing is drawn on it), the
// components and the settings hardly anybody needs. Nothing is removed from a project. Chosen on the start card or in Account → Mijn account,
// remembered in this browser.
import {useSyncExternalStore} from 'react'
import {readSetting, writeSetting} from './settings.js'

export const SIMPLE_KEY = 'plugged.simpleView'
const listeners = new Set()
let memory = null // the choice of this page load, also when the browser stores nothing
const read = () => memory ?? readSetting(SIMPLE_KEY, '0') === '1'
const subscribe = (listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
}
export const setSimpleView = (on) => {
    memory = !!on
    writeSetting(SIMPLE_KEY, on ? '1' : '0')
    listeners.forEach((listener) => listener())
}
/** Forgets the choice of this page load (for the tests). */
export const forgetSimpleView = () => {
    memory = null
}
export const useSimpleView = () => useSyncExternalStore(subscribe, read)
