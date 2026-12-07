// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The version of Plugged: built in from backend/pom.xml, shown on the sign-in and Info pages, written in an exported project file and taken
// out of it again when the file is opened.
import {readFileSync} from 'node:fs'
import {exportStamp, isNewerVersion, PLUGGED_VERSION} from '../../app/version.js'
import {normalizeProject} from '../../app/projectDocument.js'
import {AuthLayout} from '../../features/auth/AuthScreens.jsx'
import {render} from '@testing-library/react'
import {I18nProvider} from '../../i18n/I18nProvider.jsx'
import {getById} from '../utils.jsx'

test('the version is the <version> of the project in backend/pom.xml', () => {
    const pom = readFileSync('../backend/pom.xml', 'utf8') // the tests run in frontend/
    expect(PLUGGED_VERSION).toBe(pom.match(/<artifactId>plugged<\/artifactId>[\s\S]*?<version>([^<]+)<\/version>/)[1])
    expect(PLUGGED_VERSION).toMatch(/^\d+\.\d+\.\d+$/)
})

test('versions compare by their numbers; dev or a missing version is never newer', () => {
    expect(isNewerVersion('1.10.0', '1.9.3')).toBe(true)
    expect(isNewerVersion('1.1.0', '1.1.0')).toBe(false)
    expect(isNewerVersion('1.0.9', '1.1')).toBe(false)
    expect(isNewerVersion('2', '1.9.9')).toBe(true)
    expect(isNewerVersion('dev', '1.0.0')).toBe(false)
    expect(isNewerVersion(undefined, '1.0.0')).toBe(false)
    expect(isNewerVersion('1.2.0', 'dev')).toBe(false)
})

test('an exported file says which Plugged made it; opened again, that is not part of the project', () => {
    expect(exportStamp(new Date('2026-12-07T10:00:00Z'))).toEqual({version: PLUGGED_VERSION, exported: '2026-12-07T10:00:00.000Z'})
    const opened = normalizeProject({een: [{id: 'e1', name: 'Blad 1', tree: []}], sit: [], plugged: {version: '9.9.9', exported: 'x'}})
    expect(opened.plugged).toBeUndefined()
})

test('the sign-in page shows the version next to the name', () => {
    render(
        <I18nProvider>
            <AuthLayout>content</AuthLayout>
        </I18nProvider>,
    )
    expect(getById('plugged-version').textContent).toBe(PLUGGED_VERSION)
    expect(getById('plugged-version').title).toBe('Plugged versie ' + PLUGGED_VERSION)
})
