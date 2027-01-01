// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// A CAD drawing (DWG, DXF) as flat lines and texts per layer, so it can go behind a page of the situatieschema (features/situation/
// cad.worker.js reads the file, CadDialog.jsx lets the user choose). Input: the database of libredwg-web; coordinates stay those of the
// drawing (y up). Pure: no file, no canvas.

/** Lengths of a drawing unit in metres, by $INSUNITS. */
const UNIT_OF_CODE = {1: 'in', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm', 14: 'dm'}
export const CAD_UNITS = {mm: 0.001, cm: 0.01, dm: 0.1, m: 1, in: 0.0254, ft: 0.3048}
/** A drawing with more points than this is cut off (a whole site with survey points, not a floor plan). */
export const MAX_POINTS = 3_000_000
const MAX_DEPTH = 12

// affine transforms [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f
const IDENTITY = [1, 0, 0, 1, 0, 0]
const times = (m, n) => [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
]
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
const finite = (point) => point && Number.isFinite(point.x) && Number.isFinite(point.y)
// an entity drawn on the other side of the plane (extrusion 0,0,-1) is mirrored
const sideOf = (entity) => (entity.extrusionDirection?.z < 0 ? [-1, 0, 0, 1, 0, 0] : null)

const arcPoints = (cx, cy, r, from, to) => {
    let sweep = to - from
    while (sweep <= 1e-9) sweep += 2 * Math.PI
    while (sweep > 2 * Math.PI + 1e-9) sweep -= 2 * Math.PI
    const count = Math.max(2, Math.ceil(sweep / (Math.PI / 24)))
    return Array.from({length: count + 1}, (_, index) => {
        const angle = from + (sweep * index) / count
        return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)]
    })
}
// the points between a and b of a polyline segment with a bulge (the tangent of a quarter of its angle), without a itself
const bulgePoints = (a, b, bulge) => {
    if (!bulge || Math.abs(bulge) < 1e-6) return [[b.x, b.y]]
    const angle = 4 * Math.atan(bulge),
        dx = b.x - a.x,
        dy = b.y - a.y,
        chord = Math.hypot(dx, dy)
    if (!chord) return []
    const r = chord / 2 / Math.sin(angle / 2),
        middle = r * Math.cos(angle / 2),
        cx = (a.x + b.x) / 2 - (dy / chord) * middle,
        cy = (a.y + b.y) / 2 + (dx / chord) * middle,
        start = Math.atan2(a.y - cy, a.x - cx),
        count = Math.max(2, Math.ceil(Math.abs(angle) / (Math.PI / 24)))
    return Array.from({length: count}, (_, index) => {
        const at = start + (angle * (index + 1)) / count
        return [cx + Math.abs(r) * Math.cos(at), cy + Math.abs(r) * Math.sin(at)]
    })
}
const polylinePoints = (vertices, closed) => {
    const good = vertices.filter(finite)
    if (good.length < 2) return []
    const points = [[good[0].x, good[0].y]]
    for (let index = 1; index < good.length; index++) points.push(...bulgePoints(good[index - 1], good[index], good[index - 1].bulge))
    if (closed) points.push(...bulgePoints(good.at(-1), good[0], good.at(-1).bulge))
    return points
}
const ellipsePoints = (center, major, ratio, from, to) => {
    let sweep = to - from
    if (sweep <= 1e-9) sweep += 2 * Math.PI
    const count = Math.max(4, Math.ceil(sweep / (Math.PI / 24)))
    return Array.from({length: count + 1}, (_, index) => {
        const angle = from + (sweep * index) / count,
            cos = Math.cos(angle),
            sin = Math.sin(angle) * ratio
        return [center.x + major.x * cos - major.y * sin, center.y + major.y * cos + major.x * sin]
    })
}
// a B-spline by de Boor; one with only its fit points as straight pieces through them
const splinePoints = ({degree = 3, knots = [], controlPoints = [], fitPoints = []}) => {
    const control = controlPoints.filter(finite)
    if (control.length <= degree || knots.length < control.length + degree + 1) return (fitPoints.length > 1 ? fitPoints : control).filter(finite).map(({x, y}) => [x, y])
    const from = knots[degree],
        to = knots[control.length],
        count = Math.min(400, control.length * 8),
        points = []
    for (let index = 0; index <= count; index++) {
        const u = from + ((to - from) * index) / count
        let span = degree
        while (span < control.length - 1 && u >= knots[span + 1]) span++
        const d = Array.from({length: degree + 1}, (_, j) => {
            const point = control[j + span - degree],
                weight = point.weight > 0 ? point.weight : 1
            return [point.x * weight, point.y * weight, weight]
        })
        for (let level = 1; level <= degree; level++)
            for (let j = degree; j >= level; j--) {
                const low = knots[j + span - degree],
                    size = knots[j + 1 + span - level] - low,
                    part = size ? (u - low) / size : 0
                d[j] = d[j].map((value, axis) => (1 - part) * d[j - 1][axis] + part * value)
            }
        points.push([d[degree][0] / d[degree][2], d[degree][1] / d[degree][2]])
    }
    return points
}
const hatchLoop = (path) => {
    if (path.vertices) return polylinePoints(path.vertices, true)
    return (path.edges || []).flatMap((edge) => {
        const ordered = (points) => (edge.isCCW === false ? points.reverse() : points)
        if (edge.type === 1) return finite(edge.start) && finite(edge.end) ? [[edge.start.x, edge.start.y], [edge.end.x, edge.end.y]] : []
        // a clockwise arc has its angles measured the other way round
        const [from, to] = edge.isCCW === false ? [-edge.endAngle, -edge.startAngle] : [edge.startAngle, edge.endAngle]
        if (edge.type === 2 && finite(edge.center)) return ordered(arcPoints(edge.center.x, edge.center.y, edge.radius, from, to))
        if (edge.type === 3 && finite(edge.center)) return ordered(ellipsePoints(edge.center, edge.end, edge.lengthOfMinorAxis, from, to))
        if (edge.type === 4) return splinePoints({...edge, fitPoints: edge.fitDatum || []})
        return []
    })
}
/** The text of an MTEXT without its formatting codes. */
export const plainText = (text) =>
    String(text || '')
        .replace(/\\P/g, '\n')
        .replace(/\\~/g, ' ')
        .replace(/\\[ACcfFHhQTWp][^;\\]*;/g, '')
        .replace(/\\S([^;]*?)[\^/#]([^;]*?);/g, '$1/$2')
        .replace(/\\[LlOoKk]/g, '')
        .replace(/[{}]/g, '')
        .replace(/%%[dD]/g, '°')
        .replace(/%%[cC]/g, '⌀')
        .replace(/%%[pP]/g, '±')
        .replace(/%%[uUoO]/g, '')
        .replace(/\\\\/g, '\\')

/**
 * {layers: [{name, count, off}], lines: [{layer, points: Float64Array x, y, ...}], fills: [{layer, loops: [Float64Array]}],
 * texts: [{layer, text, x, y, height, angle}], unit: 'mm' | ... | null, cut (too many points), missing (blocks of other files)}.
 * layer = the index in layers.
 */
export const flattenCad = (database) => {
    const blocks = new Map((database.tables?.BLOCK_RECORD?.entries || []).map((block) => [String(block.name).toUpperCase(), block])),
        layerIndex = new Map(),
        layers = [],
        lines = [],
        fills = [],
        texts = [],
        missing = new Set()
    let points = 0,
        cut = false
    const layerOf = (name) => {
        const key = String(name || '0')
        if (!layerIndex.has(key)) {
            layerIndex.set(key, layers.length)
            layers.push({name: key, count: 0, off: false})
        }
        return layerIndex.get(key)
    }
    ;(database.tables?.LAYER?.entries || []).forEach((layer) => {
        layers[layerOf(layer.name)].off = !!(layer.off || layer.frozen)
    })
    const placed = (list, matrix) => {
        const out = new Float64Array(list.length * 2)
        list.forEach(([x, y], index) => {
            const [px, py] = apply(matrix, x, y)
            out[index * 2] = px
            out[index * 2 + 1] = py
        })
        return out
    }
    const addLine = (layer, list, matrix) => {
        if (list.length < 2 || !list.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))) return
        points += list.length
        layers[layer].count++
        lines.push({layer, points: placed(list, matrix)})
    }
    const addText = (layer, text, point, height, angle, matrix) => {
        const content = plainText(text).trim()
        if (!content || !finite(point) || !(height > 0)) return
        const [x, y] = apply(matrix, point.x, point.y),
            // its size and direction after the transform of its block
            [dx, dy] = [matrix[0] * Math.cos(angle) + matrix[2] * Math.sin(angle), matrix[1] * Math.cos(angle) + matrix[3] * Math.sin(angle)]
        layers[layer].count++
        points += 2
        texts.push({layer, text: content, x, y, height: height * Math.sqrt(Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2])), angle: Math.atan2(dy, dx)})
    }
    const walk = (entities, matrix, inherited, depth) => {
        for (const entity of entities || []) {
            if (points > MAX_POINTS) return void (cut = true)
            if (entity.isVisible === false) continue
            // layer 0 in a block takes the layer the block is placed on
            const layer = inherited != null && (!entity.layer || entity.layer === '0') ? inherited : layerOf(entity.layer),
                side = sideOf(entity),
                m = side ? times(matrix, side) : matrix
            switch (entity.type) {
                case 'LINE':
                    // a line has its points in the world, whatever its extrusion
                    if (finite(entity.startPoint) && finite(entity.endPoint))
                        addLine(layer, [[entity.startPoint.x, entity.startPoint.y], [entity.endPoint.x, entity.endPoint.y]], matrix)
                    break
                case 'LWPOLYLINE':
                    addLine(layer, polylinePoints(entity.vertices || [], !!(entity.flag & 512)), m)
                    break
                case 'POLYLINE2D':
                    addLine(layer, polylinePoints(entity.vertices || [], !!(entity.flag & 1)), m)
                    break
                case 'POLYLINE3D':
                    addLine(layer, polylinePoints(entity.vertices || [], !!(entity.flag & 1)), matrix)
                    break
                case 'ARC':
                    if (finite(entity.center)) addLine(layer, arcPoints(entity.center.x, entity.center.y, entity.radius, entity.startAngle, entity.endAngle), m)
                    break
                case 'CIRCLE':
                    if (finite(entity.center)) addLine(layer, arcPoints(entity.center.x, entity.center.y, entity.radius, 0, 2 * Math.PI), m)
                    break
                case 'ELLIPSE':
                    if (finite(entity.center) && finite(entity.majorAxisEndPoint))
                        addLine(layer, ellipsePoints(entity.center, entity.majorAxisEndPoint, entity.axisRatio * (side ? -1 : 1), entity.startAngle, entity.endAngle), matrix)
                    break
                case 'SPLINE':
                    addLine(layer, splinePoints(entity), matrix)
                    break
                case 'MLINE':
                    addLine(layer, polylinePoints((entity.vertices || []).map((vertex) => ({x: vertex.vertex?.x, y: vertex.vertex?.y})), !!(entity.flags & 2)), matrix)
                    break
                case 'SOLID':
                case '3DFACE': {
                    const [a, b, c, d] = [entity.corner1, entity.corner2, entity.corner3, entity.corner4 || entity.corner3]
                    if (![a, b, c, d].every(finite)) break
                    // the corners of a solid run in a Z, those of a face around it
                    const ring = (entity.type === 'SOLID' ? [a, b, d, c] : [a, b, c, d]).map(({x, y}) => [x, y])
                    if (entity.type === 'SOLID') {
                        points += 4
                        layers[layer].count++
                        fills.push({layer, loops: [placed(ring, m)]})
                    } else addLine(layer, [...ring, ring[0]], matrix)
                    break
                }
                case 'HATCH': {
                    // the area of a solid hatch (often the walls); a pattern is left out: its outline is drawn already
                    if (!entity.solidFill) break
                    const loops = (entity.boundaryPaths || []).map(hatchLoop).filter((loop) => loop.length > 2 && loop.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)))
                    if (!loops.length) break
                    loops.forEach((loop) => (points += loop.length))
                    layers[layer].count++
                    fills.push({layer, loops: loops.map((loop) => placed(loop, m))})
                    break
                }
                case 'TEXT':
                    addText(layer, entity.text, entity.startPoint, entity.textHeight, entity.rotation || 0, m)
                    break
                case 'MTEXT': {
                    const angle = finite(entity.direction) && (entity.direction.x || entity.direction.y) ? Math.atan2(entity.direction.y, entity.direction.x) : entity.rotation || 0,
                        rows = plainText(entity.text).split('\n'),
                        height = entity.textHeight,
                        // attachment 1-3 top, 4-6 middle, 7-9 bottom: the base line of the first row
                        attach = Math.floor(((entity.attachmentPoint || 1) - 1) / 3),
                        first = attach === 0 ? height : attach === 1 ? height - (rows.length * height * 1.6) / 2 : height - rows.length * height * 1.6
                    rows.forEach((row, index) => {
                        const down = first + index * height * 1.6
                        if (finite(entity.insertionPoint))
                            addText(layer, row, {x: entity.insertionPoint.x + Math.sin(angle) * down, y: entity.insertionPoint.y - Math.cos(angle) * down}, height, angle, matrix)
                    })
                    break
                }
                case 'DIMENSION': {
                    const block = blocks.get(String(entity.name || '').toUpperCase())
                    if (block && depth < MAX_DEPTH) walk(block.entities, matrix, layer, depth + 1)
                    break
                }
                case 'INSERT': {
                    const block = blocks.get(String(entity.name || '').toUpperCase())
                    if (!block || block.xrefPath) {
                        missing.add(String(entity.name || '?'))
                        break
                    }
                    if (depth >= MAX_DEPTH || !finite(entity.insertionPoint)) break
                    const cos = Math.cos(entity.rotation || 0),
                        sin = Math.sin(entity.rotation || 0),
                        sx = entity.xScale || 1,
                        sy = entity.yScale || 1,
                        base = block.basePoint || {x: 0, y: 0},
                        // an array of blocks; bounded, a damaged file can hold any number
                        columns = Math.min(200, Math.max(1, entity.columnCount || 1)),
                        rows = Math.min(200, Math.max(1, entity.rowCount || 1))
                    for (let column = 0; column < columns; column++)
                        for (let row = 0; row < rows; row++) {
                            if (points > MAX_POINTS) break
                            const step = apply([cos, sin, -sin, cos, 0, 0], column * (entity.columnSpacing || 0), row * (entity.rowSpacing || 0)),
                                own = times([cos, sin, -sin, cos, entity.insertionPoint.x + step[0], entity.insertionPoint.y + step[1]], [sx, 0, 0, sy, -(base.x || 0) * sx, -(base.y || 0) * sy])
                            walk(block.entities, times(m, own), layer, depth + 1)
                        }
                    ;(entity.attribs || []).forEach((attrib) => {
                        const text = attrib.text
                        // an invisible attribute (flag 1) is data, not drawing
                        if (text && !(attrib.flags & 1)) addText(layer, text.text, text.startPoint, text.textHeight, text.rotation || 0, matrix)
                    })
                    break
                }
                default: // lines without an end, 3D solids, viewports, attribute definitions: not part of a floor plan
            }
        }
    }
    const space = (name) => blocks.get(name)?.entities || []
    walk(space('*MODEL_SPACE'), IDENTITY, null, 0)
    // everything drawn on a layout
    if (!lines.length && !fills.length) walk(space('*PAPER_SPACE'), IDENTITY, null, 0)
    return {layers, lines, fills, texts, unit: UNIT_OF_CODE[database.header?.INSUNITS] || null, cut, missing: [...missing]}
}

const eachPoint = (cad, shown, visit) => {
    const all = (list) => {
        for (let index = 0; index < list.length; index += 2) visit(list[index], list[index + 1])
    }
    cad.lines.forEach((line) => shown.has(line.layer) && all(line.points))
    cad.fills.forEach((fill) => shown.has(fill.layer) && fill.loops.forEach(all))
    cad.texts.forEach((text) => shown.has(text.layer) && visit(text.x, text.y))
}

/**
 * The box around what is drawn on the layers `shown` (a set of indexes): {x0, y0, x1, y1}, or null. A few stray points far away (forgotten
 * at the origin, say) do not count when they would make the plan tiny.
 */
export const cadBounds = (cad, shown) => {
    const xs = [],
        ys = []
    eachPoint(cad, shown, (x, y) => {
        xs.push(x)
        ys.push(y)
    })
    if (!xs.length) return null
    const range = (values) => {
        const sorted = Float64Array.from(values).sort(),
            at = (part) => sorted[Math.min(sorted.length - 1, Math.floor(part * sorted.length))],
            low = at(0.01),
            high = at(0.99),
            size = high - low,
            [first, last] = [sorted[0], sorted[sorted.length - 1]]
        return size > 0 && last - first > 3 * size ? [Math.max(first, low - size * 0.1), Math.min(last, high + size * 0.1)] : [first, last]
    }
    const [x0, x1] = range(xs),
        [y0, y1] = range(ys)
    return x1 - x0 > 0 && y1 - y0 > 0 ? {x0, y0, x1, y1} : null
}

/** The unit of a drawing: the one in the file when it makes a plan of a likely size (2 to 500 m), else the first that does. */
export const likelyUnit = (unit, bounds) => {
    const size = Math.max(bounds.x1 - bounds.x0, bounds.y1 - bounds.y0),
        likely = (candidate) => size * CAD_UNITS[candidate] >= 2 && size * CAD_UNITS[candidate] <= 500
    if (unit && likely(unit)) return unit
    // a house: 4 to 100 m
    return ['mm', 'cm', 'm'].find((candidate) => size * CAD_UNITS[candidate] >= 4 && size * CAD_UNITS[candidate] <= 100) || unit || 'mm'
}

/**
 * Draws the layers `shown` of the part `box` (drawing units) on a canvas context of width x height pixels, black on white.
 */
export const drawCad = (context, cad, shown, box, width, height, lineWidth = 1) => {
    const scale = Math.min(width / (box.x1 - box.x0), height / (box.y1 - box.y0)),
        px = (x) => (x - box.x0) * scale,
        py = (y) => (box.y1 - y) * scale,
        trace = (points) => {
            context.moveTo(px(points[0]), py(points[1]))
            for (let index = 2; index < points.length; index += 2) context.lineTo(px(points[index]), py(points[index + 1]))
        }
    context.fillStyle = '#fff'
    context.fillRect(0, 0, width, height)
    context.fillStyle = '#b5b5b5'
    cad.fills.forEach((fill) => {
        if (!shown.has(fill.layer)) return
        context.beginPath()
        fill.loops.forEach((loop) => {
            trace(loop)
            context.closePath()
        })
        context.fill('evenodd')
    })
    context.strokeStyle = '#000'
    context.lineWidth = lineWidth
    context.lineJoin = 'round'
    context.beginPath()
    cad.lines.forEach((line, index) => {
        if (!shown.has(line.layer)) return
        trace(line.points)
        // one very long path is slow to stroke
        if (index % 500 === 499) {
            context.stroke()
            context.beginPath()
        }
    })
    context.stroke()
    context.fillStyle = '#000'
    cad.texts.forEach((text) => {
        const size = text.height * scale * 1.35
        if (!shown.has(text.layer) || size < 3 || size > height) return
        context.save()
        context.translate(px(text.x), py(text.y))
        context.rotate(-text.angle)
        context.font = `${size}px sans-serif`
        context.fillText(text.text, 0, 0)
        context.restore()
    })
}
