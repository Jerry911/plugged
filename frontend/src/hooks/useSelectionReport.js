// SPDX-License-Identifier: AGPL-3.0-only
// Tells the other half of side by side what is chosen in this drawing: `report(id)` each time `id` changes, null when nothing is chosen any more.
// Not when the drawing opens with nothing chosen: that changed nothing.
import {useEffect, useRef} from 'react'

export function useSelectionReport(id, report) {
    const last = useRef(null),
        latest = useRef(report)
    latest.current = report
    useEffect(() => {
        if (id === last.current) return
        last.current = id
        latest.current?.(id)
    }, [id])
    // the drawing goes (another page, one schema on the screen): nothing is chosen there any more
    useEffect(
        () => () => {
            if (last.current) latest.current?.(null)
            last.current = null
        },
        [],
    )
}
