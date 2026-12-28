// SPDX-License-Identifier: AGPL-3.0-only
import {useState} from 'react'
import {fireEvent, render} from '@testing-library/react'
import PageBar from '../../app/PageBar.jsx'
import {baseProject, byId, getById} from '../utils.jsx'

function Harness({initial, listKey = 'een', verify = null, edit = null}) {
    const [project, setProject] = useState(initial),
        [pageIndex, setPageIndex] = useState(0)
    return <PageBar project={project} setProject={setProject} listKey={listKey} pageIndex={pageIndex} setPageIndex={setPageIndex} verify={verify} edit={edit} />
}

const twoSheets = () => ({
    ...baseProject(),
    een: [
        {id: 'e1', name: 'Kast garage', tree: []},
        {id: 'e2', name: 'Kast berging', tree: []},
    ],
})

beforeEach(() => {
    window.innerWidth = 1440
})

test('actions live in a ⋯ menu that stays in the DOM with hidden and closes on outside click and Escape', () => {
    render(<Harness initial={twoSheets()} verify={{errorCount: 2, warningCount: 1, onToggle: vi.fn()}} />)
    const menu = getById('eds-page-menu')
    expect(menu).toHaveAttribute('hidden')
    // All action ids are always present in the DOM
    for (const id of ['eds-page-rename', 'eds-page-duplicate', 'eds-page-earlier', 'eds-page-later', 'eds-page-delete', 'btn-verify']) {
        expect(getById(id)).toBeInTheDocument()
    }
    fireEvent.click(getById('eds-page-more'))
    expect(menu).not.toHaveAttribute('hidden')
    // Escape closes it
    fireEvent.keyDown(window, {key: 'Escape'})
    expect(menu).toHaveAttribute('hidden')
    // Outside pointerdown closes it
    fireEvent.click(getById('eds-page-more'))
    expect(menu).not.toHaveAttribute('hidden')
    fireEvent.pointerDown(document.body)
    expect(menu).toHaveAttribute('hidden')
    // Choosing rename closes the menu and opens the inline name field
    fireEvent.click(getById('eds-page-more'))
    fireEvent.click(getById('eds-page-rename'))
    expect(menu).toHaveAttribute('hidden')
    expect(getById('eds-page-name')).toHaveValue('Kast garage')
})

test('narrow screens render a choice chip that opens the sheet list and optional edit button', () => {
    window.innerWidth = 390
    const onToggle = vi.fn()
    render(<Harness initial={twoSheets()} edit={{id: 'eds-edit-toggle', on: false, onToggle}} />)
    const picker = getById('eds-page-picker'),
        list = getById('eds-page-list')
    expect(picker).toHaveTextContent('Kast garage')
    expect(picker).toHaveTextContent('1/2')
    expect(list).toHaveAttribute('hidden')
    // Sheet buttons stay in the DOM even while closed
    expect(getById('eds-page-1')).toBeInTheDocument()
    expect(getById('eds-page-2')).toBeInTheDocument()
    fireEvent.click(picker)
    expect(list).not.toHaveAttribute('hidden')
    fireEvent.click(getById('eds-page-2'))
    expect(list).toHaveAttribute('hidden')
    expect(picker).toHaveTextContent('Kast berging')
    expect(picker).toHaveTextContent('2/2')
    fireEvent.click(getById('eds-edit-toggle'))
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(byId('eds-page-menu')).toHaveAttribute('hidden')
})
