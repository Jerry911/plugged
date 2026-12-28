// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
import {describe, expect, it, vi} from 'vitest'
import {fireEvent, render} from '@testing-library/react'
import {I18nProvider} from '../../i18n/I18nProvider.jsx'
import BottomDrawer from '../../components/BottomDrawer.jsx'

const show = (props) =>
    render(
        <I18nProvider>
            <BottomDrawer id="test-drawer" {...props}>
                <p>Inhoud</p>
            </BottomDrawer>
        </I18nProvider>,
    )

describe('BottomDrawer', () => {
    it('closes via the close button, Escape, backdrop click, or dragging the handle down', () => {
        const onClose = vi.fn()
        const {container} = show({title: 'Symbolen', closeId: 'test-close', onClose})
        expect(container.querySelector('#test-drawer')).toHaveTextContent('Symbolen')
        fireEvent.click(container.querySelector('#test-close'))
        expect(onClose).toHaveBeenCalledTimes(1)
        fireEvent.keyDown(window, {key: 'Escape'})
        expect(onClose).toHaveBeenCalledTimes(2)
        fireEvent.click(container.querySelector('.drawer-backdrop'))
        expect(onClose).toHaveBeenCalledTimes(3)
        const handle = container.querySelector('.drawer-handle')
        fireEvent.pointerDown(handle, {clientY: 100})
        fireEvent.pointerMove(handle, {clientY: 170})
        fireEvent.pointerUp(handle, {clientY: 170})
        expect(onClose).toHaveBeenCalledTimes(4)
    })

    it('omits the backdrop and title header when configured for live properties', () => {
        const onClose = vi.fn()
        const {container} = show({backdrop: false, onClose})
        expect(container.querySelector('.drawer-backdrop')).toBeNull()
        expect(container.querySelector('.drawer-head')).toBeNull()
        expect(container.querySelector('.drawer-handle')).not.toBeNull()
    })
})
