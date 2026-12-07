// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Turning a drawing from portrait to landscape: Ctrl+A selects everything, the selection turns a quarter as a whole (its buttons, Shift+R),
// and the 90° button turns the whole drawing with the plan behind it.
import {fireEvent} from '@testing-library/react'
import SituationSchema from '../../../features/situation/SituationSchema.jsx'
import {baseProject, byId, clickId, getById, mount} from '../../utils.jsx'

// a tall room 40 × 100 around (100, 90) with a symbol on its right wall
const project = (extra = {}) => ({
    ...baseProject(),
    sit: [
        {
            id: 's1',
            name: 'Plan 1',
            walls: [
                {id: 'w1', x1: 80, y1: 40, x2: 120, y2: 40},
                {id: 'w2', x1: 120, y1: 40, x2: 120, y2: 140},
            ],
            items: [{id: 'i1', kind: 'sym', type: 'socket', x: 120, y: 90, r: 90, s: 7}],
            ...extra,
        },
    ],
})
const page = (spy) => spy.project.sit[0]

test('Ctrl+A selects everything on the page; the selection turns a quarter as a whole', () => {
    const {spy} = mount(SituationSchema, project(), {pageIndex: 0})
    fireEvent.keyDown(window, {key: 'a', ctrlKey: true})
    expect(getById('sit-multi-title').textContent).toMatch(/3/)
    clickId('sit-multi-turn-cw')
    expect(page(spy).walls[0]).toMatchObject({
        x1: 150,
        y1: 70,
        x2: 150,
        y2: 110,
    })
    expect(page(spy).items[0]).toMatchObject({x: 100, y: 110, r: 180})
    // still selected: anticlockwise brings it back
    clickId('sit-multi-turn-ccw')
    expect(page(spy).walls).toEqual(project().sit[0].walls)
    // Shift+R does the same as the clockwise button
    fireEvent.keyDown(window, {key: 'R', shiftKey: true})
    expect(page(spy).walls[1]).toMatchObject({
        x1: 150,
        y1: 110,
        x2: 50,
        y2: 110,
    })
})

test('the 90° button turns the whole drawing and the plan behind it', () => {
    const underlay = {
        src: 'data:image/png;base64,AAAA',
        x: 60,
        y: 30,
        w: 80,
        h: 120,
        opacity: 0.5,
    }
    const {spy, container} = mount(SituationSchema, project({underlay}), {
        pageIndex: 0,
    })
    clickId('sit-turn-drawing')
    expect(page(spy).walls[0]).toMatchObject({
        x1: 150,
        y1: 70,
        x2: 150,
        y2: 110,
    })
    expect(page(spy).underlay).toMatchObject({r: 90, w: 80, h: 120})
    expect(container.querySelector('#sit-underlay').getAttribute('transform')).toMatch(/^rotate\(90 /)
})

test('the 90° button is off on an empty page', () => {
    mount(SituationSchema, {...baseProject()}, {pageIndex: 0})
    expect(getById('sit-turn-drawing')).toBeDisabled()
    expect(byId('sit-multi')).toBeNull()
})
