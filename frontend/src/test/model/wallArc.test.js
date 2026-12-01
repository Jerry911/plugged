import {arcOf, bendTowards, isCurved, nearestOnWall, pointOnWall, straightPieces, wallLength, wallMiddle, wallPath, wallPoints} from '../../model/wallArc.js'
import {roomFaces} from '../../model/rooms.js'
import {hitsInBox, wallBox} from '../../model/geometry.js'

// a half circle from (0,0) to (20,0), its middle 10 mm along the left normal (0, 1): at (10, 10)
const half = {id: 'h', x1: 0, y1: 0, x2: 20, y2: 0, b: 10}

test('a wall with a bend is the arc through its ends and its middle', () => {
    expect(isCurved(half)).toBe(true)
    expect(isCurved({...half, b: 0})).toBe(false)
    expect(isCurved({...half, b: 0.01})).toBe(false)
    expect(arcOf(half)).toMatchObject({cx: 10, cy: 0, r: 10})
    expect(wallMiddle(half)).toEqual({x: 10, y: 10})
    expect(pointOnWall(half, 0.5).x).toBeCloseTo(10)
    expect(pointOnWall(half, 0.5).y).toBeCloseTo(10)
    expect(pointOnWall(half, 1).x).toBeCloseTo(20)
    expect(wallLength(half)).toBeCloseTo(Math.PI * 10)
    expect(wallLength({...half, b: undefined})).toBe(20)
    expect(wallPath(half)).toBe('M0,0A10,10 0 0 0 20,0')
    expect(wallPath({x1: 0, y1: 0, x2: 20, y2: 0})).toBe('M0,0L20,0')
    // a bend of more than half the chord: the larger part of the circle
    expect(wallPath({x1: 0, y1: 0, x2: 20, y2: 0, b: 15})).toMatch(/ 0 1 [01] 20,0$/)
    expect(wallPoints(half)).toHaveLength(25)
    expect(straightPieces(half)).toHaveLength(24)
    expect(straightPieces({...half, b: 0})).toEqual([{...half, b: 0}])
})

test('the bend from a dragged middle; the nearest point with the direction and curvature there', () => {
    expect(bendTowards(half, {x: 10, y: 6})).toBe(6)
    expect(bendTowards(half, {x: 3, y: -4})).toBe(-4)
    // close to the straight line: straight
    expect(bendTowards(half, {x: 10, y: 0.4})).toBe(0)
    const near = nearestOnWall(half, {x: 10, y: 14})
    expect(near).toMatchObject({distance: 4, angle: 0})
    expect(near.x).toBeCloseTo(10)
    expect(near.y).toBeCloseTo(10)
    // the centre (10, 0) lies on the left of the direction there (+x): negative curvature, 1 / 10
    expect(near.curvature).toBeCloseTo(-0.1)
    // straight: no curvature
    expect(nearestOnWall({x1: 0, y1: 0, x2: 20, y2: 0}, {x: 5, y: 3})).toEqual({x: 5, y: 0, distance: 3, angle: 0, curvature: 0})
})

test('a room closed by a curved wall: the room follows the arc and its area counts the bulge; box selection and the box of the wall', () => {
    // a 20 x 20 square whose bottom wall (drawn from right to left: its left normal points up, into the room) bulges 10 mm out: a half disc more
    const walls = [
        {id: 'a', x1: 0, y1: 0, x2: 20, y2: 0},
        {id: 'b', x1: 20, y1: 0, x2: 20, y2: 20},
        {id: 'c', x1: 20, y1: 20, x2: 0, y2: 20, b: -10},
        {id: 'd', x1: 0, y1: 20, x2: 0, y2: 0},
    ]
    const [room] = roomFaces(walls)
    expect(room.area).toBeCloseTo(400 + (Math.PI * 100) / 2, -1)
    // bent the other way, into the room: a half disc less
    expect(roomFaces(walls.map((wall) => (wall.id === 'c' ? {...wall, b: 10} : wall)))[0].area).toBeCloseTo(400 - (Math.PI * 100) / 2, -1)
    // the box of the curved wall reaches its bulge (the middle at y 30)
    expect(wallBox(walls[2]).y1).toBeCloseTo(30.8, 1)
    // a selection box that only touches the bulge selects the wall
    expect(hitsInBox({x0: 8, y0: 28, x1: 12, y1: 32}, walls, [])).toEqual([{k: 'wall', id: 'c'}])
})
