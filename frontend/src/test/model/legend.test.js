// SPDX-License-Identifier: AGPL-3.0-only
import {expect, test} from 'vitest'
import {setLanguage, t} from '../../i18n/translate.js'
import {pageNumbering, sheetPlan} from '../../model/boardLayout.js'
import {boxOverlap} from '../../model/labelPlacement.js'
import {
    AREI_TABLE_223,
    LEGEND_FONT_SIZE,
    LEGEND_TITLE_FONT_SIZE,
    QUESTION_MARK_KEY,
    colourKey,
    isInAreiTable,
    legendEntriesForSheet,
    measureLegend,
    placeLegend,
    projectNonStandardEntries,
    sheetTitleBox,
} from '../../model/legend.js'
import {KIND_COLOURS} from '../../model/planKinds.js'
import {SHEET_SIZES, withPlanPaper} from '../../model/planPaper.js'
import {baseProject, node} from '../utils.jsx'

const customSymbol = {
    k: 'custom:usb',
    name: 'USB-lader (vast, 230 V)',
    cat: 'Eigen',
    parents: ['kring'],
    place: true,
    shapes: [{t: 'rect', x: 4, y: 6, w: 16, h: 12}],
}

test('AREI_TABLE_223 classifies standard AREI symbols vs non-table and user symbols', () => {
    for (const key of ['stopcontact', 'stopcontact_pekid', 'lichtpunt', 'spot', 'schakelaar', 'wissel', 'kookplaat', 'wasmachine', 'laadpaal', 'omvormer', 'bord', 'kring', 'diff', 'teller'])
        expect(isInAreiTable(key), key).toBe(true)
    for (const key of ['led', 'airco', 'rookmelder', 'rolluik', 'batterij', 'relais', 'dimmermodule', 'tv', 'overspanning', 'vrij', 'beweging', 'zonnepanelen'])
        expect(isInAreiTable(key), key).toBe(false)
    expect(isInAreiTable('custom:usb')).toBe(false)
    expect(AREI_TABLE_223.size).toBeGreaterThan(40)
})

test('legendEntriesForSheet orders by PLAN_KINDS, omits furnishing, merges sockets of different counts, and adds "?" when marked', () => {
    const project = {
        ...baseProject(),
        symbols: [customSymbol],
        een: [
            {
                id: 'e1',
                name: 'Hoofd',
                tree: [
                    node('A', 'aansluiting', [
                        node('B', 'bord', [
                            node('K', 'kring', [
                                node('s1', 'stopcontact_pekid', [], {p: {aantal: 1}}),
                                node('s2', 'stopcontact_pekid', [], {p: {aantal: 3}}),
                                node('u1', 'custom:usb'),
                                node('l1', 'lichtpunt'),
                                node('c1', 'drukknop'),
                                node('o1', 'oven'),
                            ], {label: 'A'}),
                        ]),
                    ]),
                ],
            },
        ],
    }
    const items = [
        {id: 'i1', kind: 'sym', node: 'o1', x: 50, y: 50, s: 7},
        {id: 'i2', kind: 'sym', node: 'c1', x: 60, y: 50, s: 7},
        {id: 'i3', kind: 'sym', node: 'l1', x: 70, y: 50, s: 7},
        {id: 'i4', kind: 'sym', node: 's1', x: 80, y: 50, s: 7},
        {id: 'i5', kind: 'sym', node: 's2', x: 90, y: 50, s: 7},
        {id: 'i6', kind: 'sym', node: 'u1', x: 100, y: 50, s: 7, mark: '?'},
        {id: 'i7', kind: 'sym', type: 'wc', x: 110, y: 50, s: 7},
    ]

    const entries = legendEntriesForSheet(project, items)
    // socket -> light -> control -> appliance -> ?; sockets with aantal 1 and 3 share one entry; wc is omitted
    expect(entries.map((entry) => entry.key)).toEqual(['stopcontact_pekid', 'custom:usb', 'lichtpunt', 'drukknop', 'oven', QUESTION_MARK_KEY])
    expect(entries.find((entry) => entry.key === 'stopcontact_pekid').colour).toBe(KIND_COLOURS.socket)
    expect(entries.find((entry) => entry.key === QUESTION_MARK_KEY).name).toBe('nog na te kijken')

    // colours off -> installation symbols in black
    const bw = legendEntriesForSheet({...project, planStyle: {colours: false}}, items)
    expect(bw.find((entry) => entry.key === 'lichtpunt').colour).toBe('#000')

    // without a "?" mark, no "?" entry
    const noQuestion = legendEntriesForSheet(project, items.map((item) => ({...item, mark: undefined})))
    expect(noQuestion.some((entry) => entry.questionMark)).toBe(false)

    // translations follow active language
    setLanguage('fr')
    try {
        expect(legendEntriesForSheet(project, items).at(-1).name).toBe('à vérifier')
    } finally {
        setLanguage('nl')
    }
})

test('placeLegend prefers the bottom next to the page name, avoids obstacles, and keeps text >= 2.2 mm', () => {
    expect(LEGEND_FONT_SIZE).toBeGreaterThanOrEqual(2.2)
    expect(LEGEND_TITLE_FONT_SIZE).toBeGreaterThanOrEqual(2.2)
    const project = baseProject(),
        entries = legendEntriesForSheet(project, [
            {id: 'i1', kind: 'sym', type: 'stopcontact', x: 50, y: 50, s: 7},
            {id: 'i2', kind: 'sym', type: 'lichtpunt', x: 80, y: 50, s: 7},
        ]),
        titleBox = sheetTitleBox('Gelijkvloers', 183),
        walls = [{id: 'w1', x1: 20, y1: 20, x2: 260, y2: 20}, {id: 'w2', x1: 20, y1: 140, x2: 260, y2: 140}]

    const result = placeLegend({entries, walls, obstacleBoxes: [], titleBox, area: SHEET_SIZES.a4.area})
    expect(result.placed).not.toBeNull()
    expect(result.placed.reduced).toBe(false)
    // sits at the bottom of the drawing area, clear of the page title
    expect(result.placed.box.y2).toBeGreaterThan(175)
    expect(boxOverlap(result.placed.box, titleBox)).toBe(0)
})

test('placeLegend falls back to non-Table-2.23 symbols when full list does not fit, and reports unplaced when even that does not fit', () => {
    const project = {...baseProject(), symbols: [customSymbol]}
    const manyEntries = legendEntriesForSheet(project, [
        ...['stopcontact', 'stopcontact_pekid', 'data', 'lichtpunt', 'wandlamp', 'tl', 'spot', 'schakelaar', 'wissel', 'kruis', 'dimmer', 'drukknop', 'oven', 'kookplaat', 'wasmachine', 'droogkast', 'vaatwas', 'koelkast', 'diepvries', 'microgolf', 'motor', 'boiler'].map(
            (type, index) => ({id: 's' + index, kind: 'sym', type, x: 50, y: 50, s: 7}),
        ),
        {id: 'u1', kind: 'sym', type: 'custom:usb', x: 60, y: 50, s: 7},
    ])
    // block everything except a small 55 x 14 mm pocket at bottom-right (fits 1 non-table entry, not 23)
    const obstacles = [
        {x1: 5, y1: 5, x2: 292, y2: 168},
        {x1: 5, y1: 168, x2: 230, y2: 185},
    ]
    const reduced = placeLegend({entries: manyEntries, walls: [], obstacleBoxes: obstacles, area: SHEET_SIZES.a4.area})
    expect(reduced.placed).not.toBeNull()
    expect(reduced.placed.reduced).toBe(true)
    expect(reduced.placed.entries.map((entry) => entry.key)).toEqual(['custom:usb'])
    expect(reduced.unplaced).toEqual([])

    // block the entire sheet: even the reduced legend cannot fit -> reported in unplaced
    const blocked = placeLegend({entries: manyEntries, walls: [], obstacleBoxes: [{x1: 5, y1: 5, x2: 292, y2: 185}], area: SHEET_SIZES.a4.area})
    expect(blocked.placed).toBeNull()
    expect(blocked.unplaced.map((entry) => entry.key)).toEqual(['custom:usb'])

    // with only standard Table 2.23 symbols on a completely blocked sheet: no legend and nothing unplaced (no extra Legend sheet)
    const onlyStandard = manyEntries.filter((entry) => entry.key !== 'custom:usb')
    const blockedStd = placeLegend({entries: onlyStandard, walls: [], obstacleBoxes: [{x1: 5, y1: 5, x2: 292, y2: 185}], area: SHEET_SIZES.a4.area})
    expect(blockedStd.placed).toBeNull()
    expect(blockedStd.unplaced).toEqual([])
})

test('projectNonStandardEntries includes een-only non-table symbols and aansluiting surge protection, omits standard and furnishing', () => {
    const project = {
        ...baseProject(),
        symbols: [customSymbol],
        een: [
            {
                id: 'e1',
                name: 'Hoofd',
                tree: [
                    node('A', 'aansluiting', [
                        node('B', 'bord', [
                            node('K', 'kring', [node('S', 'stopcontact'), node('R', 'relais'), node('U', 'custom:usb')]),
                        ]),
                    ], {p: {overspanning: true}}),
                ],
            },
        ],
        sit: [{id: 's1', name: 'Plan', walls: [], items: [{id: 'f1', kind: 'sym', type: 'wc', x: 50, y: 50, s: 7}, {id: 'l1', kind: 'sym', type: 'led', x: 80, y: 50, s: 7}]}],
    }
    expect(projectNonStandardEntries(project).map((entry) => entry.key)).toEqual(['custom:usb', 'led', 'relais', 'overspanning'])
})

test('sheetPlan handles duplex recto-verso alignment, A3 plans, and the fallback Legende sheet without changing perTab numbering', () => {
    const makeProject = (extraEenNodes = [], sitItems = []) => ({
        ...baseProject(),
        symbols: [customSymbol],
        een: [
            {
                id: 'e1',
                name: 'Hoofd',
                tree: [node('A', 'aansluiting', [node('B', 'bord', [node('K', 'kring', [node('S', 'stopcontact'), node('L', 'lichtpunt'), ...extraEenNodes])])])],
            },
        ],
        sit: [
            {
                id: 's1',
                name: 'Gelijkvloers',
                walls: [{id: 'w1', x1: 30, y1: 30, x2: 120, y2: 30}],
                items: sitItems,
            },
            {id: 's2', name: 'Zolder', walls: [], items: [{id: 'z1', kind: 'sym', type: 'stopcontact', x: 50, y: 50, s: 7}]},
        ],
    })

    // 1. Standard symbols only -> no Legend sheet
    const std = makeProject([], [
        {id: 'i1', kind: 'sym', node: 'S', x: 50, y: 50, s: 7},
        {id: 'i2', kind: 'sym', node: 'L', x: 80, y: 50, s: 7},
    ])
    expect(sheetPlan(std).map((s) => s.kind)).toEqual(['een', 'sit', 'sit'])

    // 2. Duplex with 1 een sheet (odd) + 1 two-group sit page + 1 single-group sit page:
    //    blank page at PDF page 2 so Gelijkvloers front lands on PDF page 3 (odd), back on 4 (even), Zolder stays 1 sheet on 5!
    const dup = withPlanPaper(std, 'duplex')
    const dupPlan = sheetPlan(dup)
    expect(dupPlan.map((s) => s.kind)).toEqual(['een', 'blank', 'sit', 'sit', 'sit'])
    expect(dupPlan.map((s) => s.number)).toEqual([1, null, 2, 3, 4])
    expect(dupPlan.every((s) => s.total === 4)).toBe(true)
    expect(dupPlan[2].kinds).toEqual(['socket', 'appliance'])
    expect(dupPlan[3].kinds).toEqual(['light', 'control'])
    expect(dupPlan[4].kinds).toBeNull()
    // perTab and pageNumbering stay untouched
    expect(sheetPlan(dup, true).map((s) => s.kind)).toEqual(['een', 'sit', 'sit'])
    expect(pageNumbering(dup, dup.sit[0])).toEqual({number: 1, total: 2})
    expect(pageNumbering(dup, dup.sit[1])).toEqual({number: 2, total: 2})

    // 3. Duplex with 2 een sheets (even): no blank page needed before Gelijkvloers front (already PDF page 3, odd)
    const dupEven = {...dup, een: [...dup.een, {id: 'e2', name: 'Tweede', tree: []}]}
    expect(sheetPlan(dupEven).map((s) => s.kind)).toEqual(['een', 'een', 'sit', 'sit', 'sit'])

    // 4. Non-table symbol used on a plan and fits in that plan's legend (not missing anywhere) -> NO Legend sheet
    const coveredOnPlan = makeProject([node('U', 'custom:usb')], [
        {id: 'i1', kind: 'sym', node: 'S', x: 50, y: 50, s: 7},
        {id: 'i2', kind: 'sym', node: 'U', x: 80, y: 50, s: 7},
    ])
    expect(sheetPlan(coveredOnPlan).map((s) => s.kind)).toEqual(['een', 'sit', 'sit'])

    // 5. Non-table symbol used ONLY on eendraadschema (not in any plan legend) -> ONE Legend sheet at the end with all non-table symbols
    const eenOnly = makeProject([node('R', 'relais'), node('U', 'custom:usb')], [{id: 'i1', kind: 'sym', node: 'U', x: 80, y: 50, s: 7}])
    const withLegend = sheetPlan(eenOnly)
    expect(withLegend.map((s) => s.kind)).toEqual(['een', 'sit', 'sit', 'legend'])
    expect(withLegend.at(-1).entries.map((entry) => entry.key)).toEqual(['custom:usb', 'relais'])
    expect(withLegend.at(-1).paper).toBe('a4')

    // 6. A3: sit sheets are A3, een and legend stay A4
    const a3Plan = sheetPlan(withPlanPaper(eenOnly, 'a3'))
    expect(a3Plan.map((s) => [s.kind, s.paper])).toEqual([
        ['een', 'a4'],
        ['sit', 'a3'],
        ['sit', 'a3'],
        ['legend', 'a4'],
    ])
})

test('the meaning of the colours goes beside the title when the box is wide enough; without colours there is none', () => {
    const entry = (key, kind, name, colour = '#123') => ({key, kind, name, colour, shapes: []}),
        entries = [entry('a', 'socket', 'Stopcontact met aarding en kinderveiligheid'), entry('b', 'light', 'Lichtpunt aan het plafond van de kamer')],
        key = colourKey(entries)
    expect(key.map(({kind}) => kind)).toEqual(['socket', 'light'])
    const wide = measureLegend(entries, 2, 'Legende', key),
        narrow = measureLegend([entry('a', 'socket', 'Usb')], 1, 'Legende', key)
    expect(wide.key.map(({text}) => text)).toEqual([t('planView.socket'), t('planView.light')])
    expect(wide.width).toBe(measureLegend(entries, 2, 'Legende').width)
    expect(narrow.key).toEqual([])
    expect(colourKey([entry('a', 'socket', 'Usb', '#000')])).toEqual([])
})
