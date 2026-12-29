// SPDX-License-Identifier: AGPL-3.0-only
import {render} from '@testing-library/react'
import {expect, test} from 'vitest'
import {SituationSheet} from '../../../features/situation/SituationSheet.jsx'
import {LegendSheet} from '../../../features/project/LegendSheet.jsx'
import {legendEntriesForSheet} from '../../../model/legend.js'
import {baseProject, node} from '../../utils.jsx'

const sampleProject = () => ({
    ...baseProject(),
    footer: {titel: 'Huis', schaal: '1:100', datum: '2026-12-28'},
    een: [
        {
            id: 'e1',
            name: 'Hoofd',
            tree: [
                node('A', 'aansluiting', [
                    node('B', 'bord', [
                        node('K', 'kring', [
                            node('S', 'stopcontact_pekid'),
                            node('L', 'lichtpunt'),
                            node('D', 'drukknop'),
                        ], {label: 'A'}),
                    ]),
                ]),
            ],
        },
    ],
    sit: [
        {
            id: 's1',
            name: 'Gelijkvloers',
            schaal: '1:100',
            symScale: 1,
            walls: [
                {id: 'w1', x1: 30, y1: 20, x2: 250, y2: 20},
                {id: 'w2', x1: 250, y1: 20, x2: 250, y2: 140},
                {id: 'w3', x1: 250, y1: 140, x2: 30, y2: 140},
                {id: 'w4', x1: 30, y1: 140, x2: 30, y2: 20},
            ],
            items: [
                {id: 'i1', kind: 'sym', node: 'S', x: 33.09, y: 60, r: 0, s: 5},
                {id: 'i2', kind: 'sym', node: 'L', x: 140, y: 80, r: 0, s: 7, mark: '?'},
                {id: 'i3', kind: 'sym', node: 'D', x: 100, y: 120, r: 0, s: 7},
                {id: 'i4', kind: 'sym', type: 'wc', x: 230, y: 120, r: 0, s: 7},
                {id: 'd1', kind: 'door', x: 140, y: 140, w: 10, r: 0},
            ],
        },
    ],
})

test('printed plans draw the legend with text >= 2.2 mm; editor and empty plans do not', () => {
    const project = sampleProject(),
        printed = render(<SituationSheet project={project} page={project.sit[0]} number={1} total={1} />).container
    const legend = printed.querySelector('.plan-legend')
    expect(legend).not.toBeNull()
    expect([...legend.querySelectorAll('.plan-legend-entry')].map((el) => el.getAttribute('data-symbol'))).toEqual(['stopcontact_pekid', 'lichtpunt', 'drukknop', '?'])
    // furnishing (wc) is left out, and every text in the legend is at least 2.2 mm
    expect(legend.querySelector('[data-symbol="wc"]')).toBeNull()
    legend.querySelectorAll('text').forEach((text) => expect(Number(text.getAttribute('font-size'))).toBeGreaterThanOrEqual(2.2))

    // in the editor: no legend and no page title
    const editor = {
        prefix: 'sit',
        selection: [],
        interactionProps: () => ({}),
        gridSize: 5,
    }
    const inEditor = render(<SituationSheet project={project} page={project.sit[0]} number={1} total={1} editor={editor} />).container
    expect(inEditor.querySelector('.plan-legend')).toBeNull()
    expect(inEditor.querySelector('.sheet-title')).toBeNull()

    // empty plan: no legend
    const empty = {id: 'empty', name: 'Leeg', walls: [], items: []}
    expect(render(<SituationSheet project={project} page={empty} number={1} total={1} />).container.querySelector('.plan-legend')).toBeNull()
})

test('A3 SituationSheet uses 420 x 297 viewBox, larger scale, scaled wall thickness and door gap, and A3 title block', () => {
    const project = sampleProject(),
        {container} = render(<SituationSheet project={project} page={project.sit[0]} paper="a3" number={2} total={4} />),
        svg = container.querySelector('svg.sheet')
    expect(svg.classList.contains('sheet-a3')).toBe(true)
    expect(svg.getAttribute('viewBox')).toBe('0 0 420 297')
    // 220 x 120 mm drawing at 1:100 enlarges to 1:75 on A3
    expect(svg.querySelector('.sheet-scale').textContent).toContain('1:75')
    // outer wall stroke width grows from 1.6 to ~2.13 mm at 1:75
    const wallStrokes = [...svg.querySelectorAll('.plan-walls line')].map((line) => Number(line.getAttribute('stroke-width')))
    expect(Math.max(...wallStrokes)).toBeCloseTo(1.6 * (100 / 75), 1)
    // door wall gap grows from 2.6 to ~3.47 mm at 1:75
    const gapRect = [...svg.querySelectorAll('rect[fill="#fff"]')].find((rect) => Number(rect.getAttribute('width')) > 12 && Number(rect.getAttribute('height')) < 10)
    expect(Number(gapRect.getAttribute('height'))).toBeCloseTo(2.6 * (100 / 75), 1)
    // title block sits at y = 272, height 20, spanning width 410
    const footerRect = [...svg.querySelectorAll('rect[fill="#fff"]')].find((rect) => Number(rect.getAttribute('height')) === 20)
    expect(Number(footerRect.getAttribute('y'))).toBe(272)
    expect(Number(footerRect.getAttribute('width'))).toBe(410)
    expect(svg.querySelector('.plan-legend')).not.toBeNull()
})

test('duplex kinds + title restrict both the drawn symbols and the legend entries', () => {
    const project = sampleProject(),
        {container} = render(
            <SituationSheet
                project={project}
                page={project.sit[0]}
                kinds={['socket', 'appliance']}
                title="Gelijkvloers: stopcontacten en toestellen"
                number={2}
                total={3}
            />,
        )
    expect(container.querySelector('.sheet-title').textContent).toBe('Gelijkvloers: stopcontacten en toestellen')
    expect([...container.querySelectorAll('.plan-legend-entry')].map((el) => el.getAttribute('data-symbol'))).toEqual(['stopcontact_pekid'])
})

test('PlanLegend avoids symbol links and renders SVG arc-path symbols cleanly; LegendSheet lays out many entries across columns', () => {
    const project = sampleProject()
    project.sit[0].items.push({id: 'sp1', kind: 'sym', type: 'spot', x: 120, y: 80, s: 7})
    project.sit[0].links = [{id: 'lk1', a: 'i3', b: 'i2'}]
    const {container} = render(<SituationSheet project={project} page={project.sit[0]} number={1} total={1} />)
    expect(container.querySelector('.plan-legend-entry[data-symbol="spot"]')).not.toBeNull()

    const entries = legendEntriesForSheet(
        project,
        [
            'stopcontact_pekid',
            'spot',
            'led',
            'lichtpunt',
            'wandlamp',
            'beweging',
            'drukknop',
            'rolluik',
            'thermostaat',
            'airco',
            'rookmelder',
            'oven',
        ].map((type, idx) => ({id: 'x' + idx, kind: 'sym', type, x: 50, y: 50, s: 7, ...(idx === 0 ? {mark: '?'} : {})})),
    )
    const sheet = render(<LegendSheet project={project} entries={entries} number={5} total={5} />).container
    expect(sheet.querySelectorAll('.legend-sheet-entry')).toHaveLength(13)
    expect(sheet.querySelector('.legend-sheet-entry[data-symbol="?"]')).not.toBeNull()
    expect(sheet.querySelector('.sheet-title').textContent).toBe('Legende')
    // LegendSheet leaves the scale value blank
    expect(sheet.querySelector('.sheet-scale').textContent.trim()).toBe('Schaal')
})
