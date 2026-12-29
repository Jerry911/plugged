// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The name of a page as it is printed on its sheets, so a set of sheets tells which board or floor each one shows ('Kast garage', 'Gelijkvloers').
import {allTranslations} from '../i18n/translate.js'

const DEFAULT_NAMES = ['pages.sheetName', 'pages.planName', 'pages.wiringName']
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The name the user gave the page; '' for the name a new page gets by itself ('Blad 1', in any language) or a mere number. */
export const pageTitle = (page) => {
    const name = String(page?.name ?? '').trim()
    if (/^\d*$/.test(name)) return ''
    const byItself = DEFAULT_NAMES.flatMap((key) => allTranslations(key)).some((pattern) => new RegExp('^' + pattern.split('{number}').map(escaped).join('\\d+') + '$').test(name))
    return byItself ? '' : name
}
