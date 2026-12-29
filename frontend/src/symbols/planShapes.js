// SPDX-License-Identifier: AGPL-3.0-only
// How a placed symbol is drawn on the situatieschema.
import {translateShape} from './shapeEdit.js'
import {typeOf} from './symbolLibrary.js'
import {placedShapesOf, socketShapes, socketStackOf, waterproofMark} from './symbolShapes.js'

// from one arch of a multiple socket to the next (on the 24 grid): far enough apart to count them, with the heavier lines of a plan
const PLAN_PITCH = 9

// the single socket of the library with the same contacts, so a double socket looks the same as a single one with Aantal 2
const singleOf = ({pe, kid}) => {
    const {sock, shapes} = typeOf({}, 'stopcontact' + (pe && kid ? '_pekid' : kid ? '_kid' : pe ? '' : '_alg'))
    return sock ? shapes : socketShapes({pe, kid})
}

/**
 * The drawing of a placed symbol on the situatieschema: as on the eendraadschema (placedShapesOf). A multiple socket is the symbol of the AREI
 * (table 2.23, F, "Meervoudige contactdoos"): one arch per socket on one supply line, away from the wall. The arches are as large as the one of
 * a single socket: with the small ones of the eendraadschema a double cannot be told from a single on a plan.
 */
export const planShapesOf = (symbolType, properties = {}) => {
    const stack = socketStackOf(symbolType, properties)
    if (!stack || stack.n < 2 || !stack.hor) return placedShapesOf(symbolType, properties)
    const single = (symbolType.sock.n || 1) === 1 ? symbolType.shapes : singleOf(symbolType.sock),
        shapes = Array.from({length: stack.n}, (_, index) => single.map((shape) => translateShape(shape, index * PLAN_PITCH, 0))).flat(),
        marked = single.some((shape) => shape.t === 'text' && shape.s === 'h')
    return (symbolType.sock.h || properties?.h) && !marked ? [...shapes, waterproofMark(single)] : shapes
}
