// SPDX-License-Identifier: AGPL-3.0-only
import {fireEvent, render} from '@testing-library/react'
import InspectionPage from '../../../features/inspection/InspectionPage.jsx'
import {baseProject, byId, getById, node} from '../../utils.jsx'

const board = (id, circuits) => [node('a' + id, 'aansluiting', [node('b' + id, 'bord', circuits)])]
const circuit = (id, label, tekst = '', amp = 20) => node(id, 'kring', [node('s' + id, 'stopcontact')], {label, p: {polen: 2, amp, curve: 'B', kabel: 'XVB Cca 3G2,5', tekst}})

const sampleProject = (extraFooter = {}) => ({
    ...baseProject(),
    name: 'Verbouwing',
    een: [
        {id: 'e1', name: 'Kast garage', tree: board('1', [circuit('k1', '', 'Oven'), circuit('k2', 'B', 'Living')])},
        {id: 'e2', name: 'Kast berging', tree: board('2', [circuit('k3', '', 'Wasplaats')])},
    ],
    footer: {straat: 'Kerkstraat', postcode: '9000', gemeente: 'Gent', eigenaar: '', tekenaar: '', stelsel: '230V', rev: '0.1', datum: '2026-12-28', ...extraFooter},
})

test('readiness step is shown only when readiness is provided, and navigates to Circuits and Verify', () => {
    const onNavigate = vi.fn(),
        project = sampleProject()
    const {rerender} = render(<InspectionPage project={project} setProject={vi.fn()} onNavigate={onNavigate} />)
    expect(byId('inspect-open')).toBeNull()

    rerender(
        <InspectionPage
            project={project}
            setProject={vi.fn()}
            onNavigate={onNavigate}
            readiness={{tested: 1, total: 3, errors: 2, warnings: 1}}
        />,
    )
    expect(getById('inspect-open')).toBeInTheDocument()
    expect(getById('inspect-open-errors')).toHaveTextContent('2')
    expect(getById('inspect-open-warnings')).toHaveTextContent('1')
    fireEvent.click(getById('inspect-goto-circuits'))
    expect(onNavigate).toHaveBeenCalledWith({to: 'circuits'})
    fireEvent.click(getById('inspect-goto-verify'))
    expect(onNavigate).toHaveBeenCalledWith({to: 'verify'})
})

test('letters are NEVER filled in automatically; only after reviewing the proposal and clicking apply (one setProject call)', () => {
    let current = sampleProject()
    const setProject = vi.fn((next) => (current = typeof next === 'function' ? next(current) : next)),
        onStatus = vi.fn()
    render(<InspectionPage project={current} setProject={setProject} onStatus={onStatus} />)

    // Never auto-applied on mount
    expect(setProject).not.toHaveBeenCalled()
    expect(getById('inspect-letters-note')).toBeInTheDocument()
    expect(byId('inspect-letters-proposal')).toBeNull()

    // Previewing still does not change the project
    fireEvent.click(getById('inspect-letters-preview'))
    expect(setProject).not.toHaveBeenCalled()
    expect(getById('inspect-letters-proposal')).toBeInTheDocument()
    expect(getById('inspect-letters-skipped')).toHaveTextContent('B')

    // Confirming applies all proposed letters in a single setProject call
    fireEvent.click(getById('inspect-letters-apply'))
    expect(setProject).toHaveBeenCalledTimes(1)
    expect(current.een[0].tree[0].children[0].children.map((c) => c.label)).toEqual(['A', 'B'])
    expect(current.een[1].tree[0].children[0].children.map((c) => c.label)).toEqual(['C'])
    expect(onStatus).toHaveBeenCalled()
})

test('Kaderinfo and Metingen open the existing footer dialog focused on the clicked field', () => {
    const onFooter = vi.fn()
    render(<InspectionPage project={sampleProject({aardingsweerstand: '110'})} setProject={vi.fn()} onFooter={onFooter} />)

    fireEvent.click(getById('inspect-footer-eigenaar'))
    expect(onFooter).toHaveBeenCalledWith('eigenaar')

    // High earth resistance >= 100 Ω is flagged as bad
    expect(getById('inspect-measure-aardingsweerstand')).toHaveClass('bad')
    fireEvent.click(getById('inspect-measure-isolatieweerstand'))
    expect(onFooter).toHaveBeenCalledWith('isolatieweerstand')
})

test('board labels CSV downloads cleanly and print/PDF/QR buttons trigger their callbacks', () => {
    const onPdf = vi.fn(),
        onPrint = vi.fn(),
        onQr = vi.fn(),
        onStatus = vi.fn()
    vi.stubGlobal('URL', {createObjectURL: vi.fn(() => 'blob:labels'), revokeObjectURL: vi.fn()})
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    try {
        render(<InspectionPage project={sampleProject()} setProject={vi.fn()} onPdf={onPdf} onPrint={onPrint} onQr={onQr} onStatus={onStatus} />)
        fireEvent.click(getById('inspect-labels-csv'))
        expect(click).toHaveBeenCalledTimes(1)
        expect(onStatus).toHaveBeenCalled()

        fireEvent.click(getById('inspect-pdf'))
        fireEvent.click(getById('inspect-print-btn'))
        fireEvent.click(getById('inspect-qr'))
        expect(onPdf).toHaveBeenCalledTimes(1)
        expect(onPrint).toHaveBeenCalledTimes(1)
        expect(onQr).toHaveBeenCalledTimes(1)
    } finally {
        click.mockRestore()
    }
})

test('target.section scrolls to the matching step', () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    render(<InspectionPage project={sampleProject()} setProject={vi.fn()} target={{section: 'measurements', at: 1}} />)
    expect(scrollIntoView).toHaveBeenCalled()
    expect(getById('inspect-measurements')).toHaveClass('focused')
})
