// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Reads a DWG or DXF file with LibreDWG (libredwg-web, WebAssembly, GPL-3.0-or-later) in a worker: a large drawing does not freeze the page,
// and only the answer to this file allows what LibreDWG needs (SecurityConfig.CAD_WORKER_CSP): the page itself keeps the strict policy.
import {createModule, Dwg_File_Type, LibreDwg} from '@mlightcad/libredwg-web'
import wasmUrl from '../../../node_modules/@mlightcad/libredwg-web/wasm/libredwg-web.wasm?url'
import {flattenCad} from '../../model/cad.js'

self.onmessage = async ({data: {buffer, dxf}}) => {
    try {
        const library = LibreDwg.createByWasmInstance(await createModule({locateFile: () => wasmUrl})),
            data = library.dwg_read_data(buffer, dxf ? Dwg_File_Type.DXF : Dwg_File_Type.DWG)
        if (!data) throw new Error('unreadable')
        const cad = flattenCad(library.convert(data))
        self.postMessage({cad})
    } catch (error) {
        self.postMessage({error: String(error?.message || error)})
    }
}
