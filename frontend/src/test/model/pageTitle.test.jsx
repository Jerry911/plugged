// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The name of a page on its printed sheets.
import {render} from '@testing-library/react'
import {AllSheets} from '../../features/project/pdfExport.jsx'
import {SituationSheet} from '../../features/situation/SituationSheet.jsx'
import {loadAllLanguages} from '../../i18n/translate.js'
import {pageTitle} from '../../model/pageTitle.js'
import {baseProject, node} from '../utils.jsx'

const titles = (container) => [...container.querySelectorAll('svg.sheet')].map((sheet) => sheet.querySelector('.sheet-title')?.textContent ?? null)

test('the name the user gave; not the one a new page gets by itself, in any language', async () => {
    await loadAllLanguages()
    for (const name of ['Kast garage', 'Garage 30 mA', 'Blad 1 garage', 'Kopie van Blad 1', '1ste verdieping', 'Plan (oud)']) expect(pageTitle({name}), name).toBe(name)
    for (const name of ['Blad 1', 'Plattegrond 12', 'Bedrading 2', 'Sheet 3', 'Feuille 1', ' Blad 1 ', '1', '', undefined]) expect(pageTitle({name}), String(name)).toBe('')
    expect(pageTitle(undefined)).toBe('')
})

test('every printed sheet of a page carries its name, on the eendraadschema and on the plans', () => {
    const wide = Array.from({length: 30}, (_, i) => node('K' + i, 'kring', [node('s' + i, 'stopcontact')], {p: {polen: 2, amp: 16}})),
        board = (id, name, circuits) => ({id, name, tree: [node('A' + id, 'aansluiting', [node('B' + id, 'bord', circuits)])]}),
        project = {...baseProject(), een: [board('e1', 'Kast garage', wide), board('e2', 'Blad 2', [])], sit: [{id: 's1', name: 'Gelijkvloers', walls: [], items: []}, {id: 's2', name: 'Plattegrond 2', walls: [], items: []}]},
        {container} = render(<AllSheets project={project} />),
        shown = titles(container)
    expect(shown.length).toBeGreaterThan(4)
    expect(shown.slice(0, -3).every((title) => title === 'Kast garage')).toBe(true)
    expect(shown.slice(-3)).toEqual([null, 'Gelijkvloers', null])
})

test('in the editor of a plan the name is only in its tab: the tools lie there', () => {
    const project = {...baseProject(), sit: [{id: 's1', name: 'Gelijkvloers', walls: [], items: []}]},
        sheet = (editor) => titles(render(<SituationSheet project={project} page={project.sit[0]} number={1} total={1} editor={editor} />).container)
    expect(sheet(undefined)).toEqual(['Gelijkvloers'])
})
