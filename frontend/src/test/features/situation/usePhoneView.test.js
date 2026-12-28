// SPDX-License-Identifier: AGPL-3.0-only
import {phoneView} from '../../../features/situation/usePhoneView.js'

test('a whole plan is as high as the room there is; a circuit in one room is larger, with that room in the middle', () => {
    expect(phoneView([], 380, 590)).toMatchObject({zoom: 2})
    // a tablet upright has more width
    expect(phoneView([], 780, 700).zoom).toBe(1)
    const kitchen = phoneView([{x: 100, y: 80}, {x: 120, y: 90}], 380, 590)
    expect(kitchen.zoom).toBe(3)
    expect(kitchen.middle.x).toBeCloseTo(110)
    // all over the house: never smaller than the whole plan
    expect(phoneView([{x: 10, y: 10}, {x: 290, y: 180}], 380, 590).zoom).toBe(2)
})
